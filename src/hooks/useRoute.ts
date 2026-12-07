"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { LngLat, RouteLeg, RoutingMode, Waypoint } from "@/types/route";
import { routeLeg, straightLeg } from "@/lib/routing";
import { flattenLegs, totalDistance } from "@/lib/geo";

interface History {
  past: Waypoint[][];
  present: Waypoint[];
  future: Waypoint[][];
}

type Action =
  | { type: "commit"; next: Waypoint[] }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "replacePresent"; next: Waypoint[] };

function reducer(h: History, a: Action): History {
  switch (a.type) {
    case "commit":
      return { past: [...h.past, h.present], present: a.next, future: [] };
    case "replacePresent":
      return { ...h, present: a.next };
    case "undo":
      if (!h.past.length) return h;
      return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
    case "redo":
      if (!h.future.length) return h;
      return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
  }
}

let idSeq = 0;
const newId = () => `wp${++idSeq}-${Date.now().toString(36)}`;

const legKey = (a: Waypoint, b: Waypoint) =>
  `${b.mode}|${a.position[0].toFixed(6)},${a.position[1].toFixed(6)}|${b.position[0].toFixed(6)},${b.position[1].toFixed(6)}`;

export interface UseRoute {
  waypoints: Waypoint[];
  legs: RouteLeg[];
  /** Full route geometry (all legs flattened). */
  line: LngLat[];
  /** metres */
  distance: number;
  /** true while any leg is still being routed */
  routing: boolean;
  mode: RoutingMode;
  setMode: (m: RoutingMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Append a point; `mode` overrides the current routing mode for the new leg. */
  addPoint: (p: LngLat, mode?: RoutingMode) => void;
  /** Change the routing mode of leg `legIndex` (arriving at waypoint legIndex+1). */
  setLegMode: (legIndex: number, mode: RoutingMode) => void;
  removeLast: () => void;
  /** Insert a new waypoint inside leg `legIndex` (between waypoint legIndex and legIndex+1). */
  insertPoint: (legIndex: number, p: LngLat) => void;
  movePoint: (index: number, p: LngLat) => void;
  removePoint: (index: number) => void;
  clear: () => void;
  reverse: () => void;
  undo: () => void;
  redo: () => void;
  /** Replace the whole route (e.g. from a shared link or opened file). */
  load: (points: { position: LngLat; mode: RoutingMode }[]) => void;
}

export function useRoute(): UseRoute {
  const [hist, dispatch] = useReducer(reducer, { past: [], present: [], future: [] });
  const [mode, setMode] = useState<RoutingMode>("foot");
  // Routed legs keyed by mode + endpoints; immutable Map so undo/redo reuse results without refetching.
  const [cache, setCache] = useState<ReadonlyMap<string, RouteLeg>>(() => new Map());
  const cacheRef = useRef(cache);
  const inflight = useRef(new Set<string>());
  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  const waypoints = hist.present;

  // Kick off routing for any leg not yet cached.
  useEffect(() => {
    for (let i = 1; i < waypoints.length; i++) {
      const a = waypoints[i - 1];
      const b = waypoints[i];
      const key = legKey(a, b);
      if (cacheRef.current.has(key) || inflight.current.has(key)) continue;
      inflight.current.add(key);
      routeLeg(a.position, b.position, b.mode)
        .catch(() => straightLeg(a.position, b.position))
        .then((leg) => {
          inflight.current.delete(key);
          setCache((prev) => new Map(prev).set(key, leg));
        });
    }
  }, [waypoints]);

  const { legs, routing } = useMemo(() => {
    const out: RouteLeg[] = [];
    let pending = false;
    for (let i = 1; i < waypoints.length; i++) {
      const a = waypoints[i - 1];
      const b = waypoints[i];
      const hit = cache.get(legKey(a, b));
      if (hit) out.push(hit);
      else {
        pending = true;
        out.push({ ...straightLeg(a.position, b.position), mode: b.mode });
      }
    }
    return { legs: out, routing: pending };
  }, [waypoints, cache]);

  const line = useMemo(() => {
    if (waypoints.length === 1) return [waypoints[0].position];
    return flattenLegs(legs);
  }, [legs, waypoints]);

  const commit = useCallback((next: Waypoint[]) => dispatch({ type: "commit", next }), []);

  const addPoint = useCallback(
    (p: LngLat, m?: RoutingMode) => commit([...waypoints, { id: newId(), position: p, mode: m ?? mode }]),
    [waypoints, mode, commit],
  );

  const insertPoint = useCallback(
    (legIndex: number, p: LngLat) => {
      const next = waypoints.slice();
      const after = next[legIndex + 1];
      if (!after) return;
      next.splice(legIndex + 1, 0, { id: newId(), position: p, mode: after.mode });
      commit(next);
    },
    [waypoints, commit],
  );

  const movePoint = useCallback(
    (index: number, p: LngLat) => {
      const next = waypoints.slice();
      if (!next[index]) return;
      next[index] = { ...next[index], position: p };
      commit(next);
    },
    [waypoints, commit],
  );

  const removePoint = useCallback(
    (index: number) => {
      if (!waypoints[index]) return;
      commit(waypoints.filter((_, i) => i !== index));
    },
    [waypoints, commit],
  );

  const setLegMode = useCallback(
    (legIndex: number, m: RoutingMode) => {
      const target = waypoints[legIndex + 1];
      if (!target || target.mode === m) return;
      const next = waypoints.slice();
      next[legIndex + 1] = { ...target, mode: m };
      commit(next);
    },
    [waypoints, commit],
  );

  const removeLast = useCallback(() => {
    if (waypoints.length) commit(waypoints.slice(0, -1));
  }, [waypoints, commit]);

  const clear = useCallback(() => {
    if (waypoints.length) commit([]);
  }, [waypoints, commit]);

  const reverse = useCallback(() => {
    if (waypoints.length < 2) return;
    // Leg modes travel with the legs: the mode arriving at reversed[i] is the
    // mode that originally arrived at reversed[i-1]'s original successor.
    const rev = waypoints.slice().reverse();
    const next = rev.map((w, i) => ({ ...w, mode: i === 0 ? w.mode : rev[i - 1].mode }));
    commit(next);
  }, [waypoints, commit]);

  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const load = useCallback(
    (points: { position: LngLat; mode: RoutingMode }[]) =>
      commit(points.map((p) => ({ id: newId(), position: p.position, mode: p.mode }))),
    [commit],
  );

  return {
    waypoints,
    legs,
    line,
    distance: totalDistance(legs),
    routing,
    mode,
    setMode,
    canUndo: hist.past.length > 0,
    canRedo: hist.future.length > 0,
    addPoint,
    setLegMode,
    removeLast,
    insertPoint,
    movePoint,
    removePoint,
    clear,
    reverse,
    undo,
    redo,
    load,
  };
}
