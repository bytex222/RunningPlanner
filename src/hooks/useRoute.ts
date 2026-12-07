"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { LngLat, RouteLeg, RoutingMode, Waypoint } from "@/types/route";
import { routeLeg, straightLeg } from "@/lib/routing";
import { flattenLegs, totalDistance } from "@/lib/geo";

interface RouteState {
  waypoints: Waypoint[];
  /** Mirror the route back to the start. */
  outAndBack: boolean;
}

interface History {
  past: RouteState[];
  present: RouteState;
  future: RouteState[];
}

type Action =
  | { type: "commit"; next: RouteState }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "replacePresent"; next: RouteState };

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

/** One leg to route: from `a` to `b` using `mode`. */
type LegPair = { a: LngLat; b: LngLat; mode: RoutingMode };

const legKey = ({ a, b, mode }: LegPair) =>
  `${mode}|${a[0].toFixed(6)},${a[1].toFixed(6)}|${b[0].toFixed(6)},${b[1].toFixed(6)}`;

function outboundPairs(w: Waypoint[]): LegPair[] {
  const out: LegPair[] = [];
  for (let i = 1; i < w.length; i++) out.push({ a: w[i - 1].position, b: w[i].position, mode: w[i].mode });
  return out;
}

/** Return trip: each outbound leg reversed, last leg first, keeping its mode. */
function returnPairs(w: Waypoint[]): LegPair[] {
  const out: LegPair[] = [];
  for (let i = w.length - 2; i >= 0; i--) out.push({ a: w[i + 1].position, b: w[i].position, mode: w[i + 1].mode });
  return out;
}

export interface UseRoute {
  waypoints: Waypoint[];
  /** Outbound legs; leg i arrives at waypoint i+1. */
  legs: RouteLeg[];
  /** Return legs when `outAndBack` is on (empty otherwise). */
  returnLegs: RouteLeg[];
  outAndBack: boolean;
  toggleOutAndBack: () => void;
  /** Full route geometry (all legs, including the return trip, flattened). */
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
  load: (points: { position: LngLat; mode: RoutingMode }[], outAndBack?: boolean) => void;
}

export function useRoute(): UseRoute {
  const [hist, dispatch] = useReducer(reducer, {
    past: [],
    present: { waypoints: [], outAndBack: false },
    future: [],
  });
  const [mode, setMode] = useState<RoutingMode>("foot");
  // Routed legs keyed by mode + endpoints; immutable Map so undo/redo reuse results without refetching.
  const [cache, setCache] = useState<ReadonlyMap<string, RouteLeg>>(() => new Map());
  const cacheRef = useRef(cache);
  const inflight = useRef(new Set<string>());
  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  const { waypoints, outAndBack } = hist.present;

  const pairs = useMemo(() => {
    const out = outboundPairs(waypoints);
    const back = outAndBack ? returnPairs(waypoints) : [];
    return { out, back };
  }, [waypoints, outAndBack]);

  // Kick off routing for any leg not yet cached.
  useEffect(() => {
    for (const pair of [...pairs.out, ...pairs.back]) {
      const key = legKey(pair);
      if (cacheRef.current.has(key) || inflight.current.has(key)) continue;
      inflight.current.add(key);
      routeLeg(pair.a, pair.b, pair.mode)
        .catch(() => straightLeg(pair.a, pair.b))
        .then((leg) => {
          inflight.current.delete(key);
          setCache((prev) => new Map(prev).set(key, leg));
        });
    }
  }, [pairs]);

  const { legs, returnLegs, routing } = useMemo(() => {
    // Legs still being routed show as straight placeholders.
    const resolve = (list: LegPair[]) =>
      list.map((pair): RouteLeg => cache.get(legKey(pair)) ?? { ...straightLeg(pair.a, pair.b), mode: pair.mode });
    const routing = [...pairs.out, ...pairs.back].some((pair) => !cache.has(legKey(pair)));
    return { legs: resolve(pairs.out), returnLegs: resolve(pairs.back), routing };
  }, [pairs, cache]);

  const line = useMemo(() => {
    if (waypoints.length === 1) return [waypoints[0].position];
    return flattenLegs([...legs, ...returnLegs]);
  }, [legs, returnLegs, waypoints]);

  const commit = useCallback(
    (next: Waypoint[]) => dispatch({ type: "commit", next: { waypoints: next, outAndBack } }),
    [outAndBack],
  );

  const toggleOutAndBack = useCallback(
    () => dispatch({ type: "commit", next: { waypoints, outAndBack: !outAndBack } }),
    [waypoints, outAndBack],
  );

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
    (points: { position: LngLat; mode: RoutingMode }[], ob = false) =>
      dispatch({
        type: "commit",
        next: { waypoints: points.map((p) => ({ id: newId(), position: p.position, mode: p.mode })), outAndBack: ob },
      }),
    [],
  );

  return {
    waypoints,
    legs,
    returnLegs,
    outAndBack,
    toggleOutAndBack,
    line,
    distance: totalDistance(legs) + totalDistance(returnLegs),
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
