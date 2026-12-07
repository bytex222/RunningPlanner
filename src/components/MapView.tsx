"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type {
  GeoJSONSource,
  Map as MlMap,
  MapMouseEvent,
  MapTouchEvent,
} from "maplibre-gl";
import type { LngLat, MapStyleId, Waypoint } from "@/types/route";
import { distanceMarkers } from "@/lib/geo";
import { applyBasemapMode, getBasemapStyle, makeWetlandPattern } from "@/lib/terrain";

// Worker is copied to /public by scripts/copy-maplibre-worker.mjs (predev/prebuild).
if (typeof window !== "undefined") maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export type MapContextTarget =
  | { kind: "line"; legIndex: number }
  | { kind: "waypoint"; waypointIndex: number }
  | { kind: "map" };

export type MapContextEvent = MapContextTarget & {
  lngLat: LngLat;
  /** viewport (client) coordinates of the click */
  clientX: number;
  clientY: number;
};

/** Highlighted while a context menu is open. */
export interface MapSelection {
  legIndex?: number;
  point: LngLat;
}

export interface MapViewProps {
  waypoints: Waypoint[];
  line: LngLat[];
  legs: { coordinates: LngLat[] }[];
  units: "km" | "mi";
  mapStyle: MapStyleId;
  showDistanceMarkers: boolean;
  selection?: MapSelection | null;
  onContextMenu?: (e: MapContextEvent) => void;
  hoverPoint: { position: LngLat; label: string } | null;
  onMapReady?: (map: MlMap) => void;
  /** `straight` = Ctrl/Cmd-click: draw this leg as a straight line. */
  onAddPoint: (p: LngLat, opts?: { straight?: boolean }) => void;
  onMovePoint: (index: number, p: LngLat) => void;
  onInsertPoint: (legIndex: number, p: LngLat) => void;
  onRemovePoint: (index: number) => void;
  onDragStateChange?: (s: { dragging: boolean; overDelete: boolean }) => void;
  deleteTargetRef?: React.RefObject<HTMLElement | null>;
}

const LONG_PRESS_MS = 500;
const DRAG_THRESHOLD = 3;

const SRC_ROUTE = "route";
const SRC_MARKERS = "km-markers";
const SRC_WAYPOINTS = "waypoints";
const SRC_INSERT = "insert-preview";
const SRC_HOVER = "hover-point";
const SRC_SELECTION = "selection";

type FC = GeoJSON.FeatureCollection;
const EMPTY: FC = { type: "FeatureCollection", features: [] };

function pointFC(positions: LngLat[]): FC {
  return {
    type: "FeatureCollection",
    features: positions.map((p) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: p },
    })),
  };
}

/** Reference shows every 10 units when zoomed far out, every 5 around zoom 10, every 1 when zoomed in. */
const everyNth = (n: number) => ["case", ["==", ["%", ["get", "k"], n], 0], 1, 0];
const KM_VISIBLE = ["step", ["zoom"], everyNth(10), 9, everyNth(5), 11, 1] as unknown as number;

function lineFC(line: LngLat[]): FC {
  if (line.length < 2) return EMPTY;
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } },
    ],
  };
}

function markersFC(line: LngLat[], units: "km" | "mi"): FC {
  return {
    type: "FeatureCollection",
    // One marker per unit; density is thinned by zoom in the layer paint (see KM_VISIBLE).
    features: distanceMarkers(line, units, 1).map((m) => ({
      type: "Feature",
      properties: { label: m.label, k: Number(m.label) },
      geometry: { type: "Point", coordinates: m.position },
    })),
  };
}

function waypointsFC(positions: LngLat[]): FC {
  const n = positions.length;
  return {
    type: "FeatureCollection",
    features: positions.map((p, i) => {
      const kind = i === 0 ? "start" : i === n - 1 ? "end" : "mid";
      return {
        type: "Feature",
        properties: { kind, index: i, sort: kind === "end" ? 2 : kind === "mid" ? 1 : 0 },
        geometry: { type: "Point", coordinates: p },
      };
    }),
  };
}

function setData(map: MlMap, id: string, data: FC) {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function makeKmBox(): ImageData | null {
  const w = 18;
  const h = 14;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const r = 2;
  const x = 0.5;
  const y = 0.5;
  const rw = w - 1;
  const rh = h - 1;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + rw - r, y);
  ctx.arcTo(x + rw, y, x + rw, y + r, r);
  ctx.lineTo(x + rw, y + rh - r);
  ctx.arcTo(x + rw, y + rh, x + rw - r, y + rh, r);
  ctx.lineTo(x + r, y + rh);
  ctx.arcTo(x, y + rh, x, y + rh - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#6e6ef8";
  ctx.stroke();
  return ctx.getImageData(0, 0, w, h);
}

type DragState =
  | {
      kind: "waypoint";
      index: number;
      startX: number;
      startY: number;
      moved: boolean;
      overDelete: boolean;
      lngLat: LngLat;
    }
  | {
      kind: "insert";
      legIndex: number;
      startX: number;
      startY: number;
      moved: boolean;
      lngLat: LngLat;
    };

export default function MapView(props: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const loadedRef = useRef(false);
  const propsRef = useRef(props);
  const syncRef = useRef<(() => void) | null>(null);
  // Keyboard focus on the map shows a centre crosshair where Space/Enter adds a point.
  const [keyboardFocus, setKeyboardFocus] = useState(false);

  // Keep latest props available to map handlers registered once.
  useEffect(() => {
    propsRef.current = props;
  });

  const {
    waypoints,
    line,
    units,
    mapStyle,
    showDistanceMarkers,
    hoverPoint,
    selection,
  } = props;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: getBasemapStyle(),
      center: [-113.4938, 53.5461],
      zoom: 10,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      keyboard: false,
      doubleClickZoom: false,
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;
    loadedRef.current = false;

    let drag: DragState | null = null;
    let suppressClick = false;
    let disposed = false;

    const canvas = () => map.getCanvas();

    const updateHoverLabel = () => {
      const el = labelRef.current;
      if (!el) return;
      const hp = propsRef.current.hoverPoint;
      if (!hp) {
        el.style.display = "none";
        return;
      }
      const pt = map.project(hp.position);
      el.textContent = hp.label;
      el.style.display = "block";
      el.style.left = `${pt.x}px`;
      el.style.top = `${pt.y - 10}px`;
      el.style.transform = "translate(-50%, -100%)";
    };

    const syncAll = () => {
      if (!loadedRef.current) return;
      const p = propsRef.current;
      setData(map, SRC_ROUTE, lineFC(p.line));
      setData(map, SRC_MARKERS, markersFC(p.line, p.units));
      if (map.getLayer("km-markers")) {
        map.setLayoutProperty(
          "km-markers",
          "visibility",
          p.showDistanceMarkers ? "visible" : "none",
        );
      }
      if (!drag || drag.kind !== "waypoint") {
        setData(map, SRC_WAYPOINTS, waypointsFC(p.waypoints.map((w) => w.position)));
      }
      setData(map, SRC_HOVER, p.hoverPoint ? pointFC([p.hoverPoint.position]) : EMPTY);
      const sel = p.selection;
      const selLeg = sel?.legIndex != null ? p.legs[sel.legIndex] : undefined;
      setData(map, SRC_SELECTION, {
        type: "FeatureCollection",
        features: sel
          ? [
              ...(selLeg && selLeg.coordinates.length > 1
                ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: selLeg.coordinates } }]
                : []),
              { type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: sel.point } },
            ]
          : [],
      });
      applyBasemapMode(map, p.mapStyle, p.units);
      updateHoverLabel();
    };

    const ensureLayers = () => {
      if (!map.hasImage("km-box")) {
        const img = makeKmBox();
        if (img) {
          map.addImage("km-box", img, {
            pixelRatio: 1,
            stretchX: [[3, 15]],
            stretchY: [[3, 11]],
            content: [3, 3, 15, 11],
          });
        }
      }
      const addSrc = (id: string) => {
        if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
      };
      [SRC_ROUTE, SRC_MARKERS, SRC_WAYPOINTS, SRC_INSERT, SRC_HOVER, SRC_SELECTION].forEach(addSrc);

      if (!map.getLayer("selected-line")) {
        map.addLayer({
          id: "selected-line",
          type: "line",
          source: SRC_SELECTION,
          filter: ["==", ["geometry-type"], "LineString"],
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#6e6ef8", "line-width": 11, "line-opacity": 0.35 },
        });
      }

      if (!map.getLayer("route-casing")) {
        map.addLayer({
          id: "route-casing",
          type: "line",
          source: SRC_ROUTE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#ffffff", "line-width": 5, "line-opacity": 0.6 },
        });
      }
      if (!map.getLayer("route-line")) {
        map.addLayer({
          id: "route-line",
          type: "line",
          source: SRC_ROUTE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#6e6ef8", "line-width": 3 },
        });
      }
      if (!map.getLayer("route-hit")) {
        map.addLayer({
          id: "route-hit",
          type: "line",
          source: SRC_ROUTE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "rgba(0,0,0,0)", "line-width": 14 },
        });
      }
      if (!map.getLayer("km-markers")) {
        map.addLayer({
          id: "km-markers",
          type: "symbol",
          source: SRC_MARKERS,
          layout: {
            visibility: propsRef.current.showDistanceMarkers ? "visible" : "none",
            "text-field": ["get", "label"],
            "text-font": ["Noto Sans Bold"],
            "text-size": 10,
            "text-allow-overlap": true,
            "icon-allow-overlap": true,
            "icon-image": "km-box",
            "icon-text-fit": "both",
            "icon-text-fit-padding": [1, 3, 1, 3],
          },
          paint: { "text-color": "#6e6ef8", "text-opacity": KM_VISIBLE, "icon-opacity": KM_VISIBLE },
        });
      }
      if (!map.getLayer("waypoints")) {
        map.addLayer({
          id: "waypoints",
          type: "circle",
          source: SRC_WAYPOINTS,
          layout: { "circle-sort-key": ["get", "sort"] },
          paint: {
            "circle-radius": ["match", ["get", "kind"], "mid", 4, 5],
            "circle-color": [
              "match",
              ["get", "kind"],
              "start",
              "#2ca02c",
              "end",
              "#d62728",
              "#ffffff",
            ],
            "circle-stroke-color": ["match", ["get", "kind"], "mid", "#555555", "#ffffff"],
            "circle-stroke-width": 1.5,
          },
        });
      }
      if (!map.getLayer("insert-preview")) {
        map.addLayer({
          id: "insert-preview",
          type: "circle",
          source: SRC_INSERT,
          paint: {
            "circle-radius": 4,
            "circle-color": "#ffffff",
            "circle-stroke-color": "#555555",
            "circle-stroke-width": 1.5,
          },
        });
      }
      if (!map.getLayer("selected-point")) {
        map.addLayer({
          id: "selected-point",
          type: "circle",
          source: SRC_SELECTION,
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": 4,
            "circle-color": "#ffffff",
            "circle-stroke-color": "#555555",
            "circle-stroke-width": 1.5,
          },
        });
      }
      if (!map.getLayer("hover-point")) {
        map.addLayer({
          id: "hover-point",
          type: "circle",
          source: SRC_HOVER,
          paint: {
            "circle-radius": 5,
            "circle-color": "#ffa500",
            "circle-stroke-color": "#333333",
            "circle-stroke-width": 1.5,
          },
        });
      }
    };

    const onStyleReady = () => {
      if (disposed) return;
      ensureLayers();
      loadedRef.current = true;
      syncAll();
    };

    map.on("load", () => {
      onStyleReady();
      propsRef.current.onMapReady?.(map);
    });
    // Re-add custom layers if the style is swapped later via setStyle.
    map.on("style.load", () => {
      if (loadedRef.current) onStyleReady();
    });

    // Images the OpenFreeMap sprite lacks: our generated wetland patterns, otherwise an empty 1px image.
    map.on("styleimagemissing", (e: { id: string }) => {
      if (map.hasImage(e.id)) return;
      const pattern = makeWetlandPattern(e.id);
      map.addImage(e.id, pattern ?? { width: 1, height: 1, data: new Uint8Array(4) });
    });

    // ---- helpers ----
    const hasLayer = (id: string) => !!map.getLayer(id);
    const featuresAt = (point: maplibregl.PointLike, layer: string) =>
      hasLayer(layer) ? map.queryRenderedFeatures(point, { layers: [layer] }) : [];

    const clientToLngLat = (clientX: number, clientY: number): LngLat => {
      const rect = canvas().getBoundingClientRect();
      const ll = map.unproject([clientX - rect.left, clientY - rect.top]);
      return [ll.lng, ll.lat];
    };

    const isOverDelete = (clientX: number, clientY: number) => {
      const el = propsRef.current.deleteTargetRef?.current;
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    };

    const nearestLeg = (x: number, y: number): number => {
      const legs = propsRef.current.legs;
      let best = -1;
      let bestD = Infinity;
      legs.forEach((leg, li) => {
        const pts = leg.coordinates.map((c) => map.project(c));
        for (let i = 1; i < pts.length; i++) {
          const d = distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
          if (d < bestD) {
            bestD = d;
            best = li;
          }
        }
        if (pts.length === 1) {
          const d = Math.hypot(x - pts[0].x, y - pts[0].y);
          if (d < bestD) {
            bestD = d;
            best = li;
          }
        }
      });
      return best;
    };

    const contextTarget = (point: maplibregl.Point): MapContextTarget => {
      const wp = featuresAt(point, "waypoints");
      if (wp.length) {
        const i = Number(wp[0].properties?.index);
        if (Number.isFinite(i)) return { kind: "waypoint", waypointIndex: i };
      }
      if (featuresAt(point, "route-hit").length && propsRef.current.legs.length) {
        const li = nearestLeg(point.x, point.y);
        if (li >= 0) return { kind: "line", legIndex: li };
      }
      return { kind: "map" };
    };

    const openContext = (point: maplibregl.Point, clientX: number, clientY: number) => {
      const ll = map.unproject(point);
      propsRef.current.onContextMenu?.({
        ...contextTarget(point),
        lngLat: [ll.lng, ll.lat],
        clientX,
        clientY,
      });
    };

    // ---- drag lifecycle (window-level listeners so moves over overlays still track) ----
    const dragMove = (clientX: number, clientY: number) => {
      if (!drag) return;
      if (
        !drag.moved &&
        Math.hypot(clientX - drag.startX, clientY - drag.startY) >= DRAG_THRESHOLD
      ) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      const ll = clientToLngLat(clientX, clientY);
      drag.lngLat = ll;
      if (drag.kind === "waypoint") {
        const positions = propsRef.current.waypoints.map((w) => w.position);
        positions[drag.index] = ll;
        setData(map, SRC_WAYPOINTS, waypointsFC(positions));
        const over = isOverDelete(clientX, clientY);
        if (over !== drag.overDelete) {
          drag.overDelete = over;
          propsRef.current.onDragStateChange?.({ dragging: true, overDelete: over });
        }
      } else {
        setData(map, SRC_INSERT, pointFC([ll]));
      }
    };

    const dragEnd = () => {
      const d = drag;
      if (!d) return;
      drag = null;
      window.removeEventListener("mousemove", onWinMouseMove);
      window.removeEventListener("mouseup", onWinMouseUp);
      window.removeEventListener("touchmove", onWinTouchMove);
      window.removeEventListener("touchend", onWinTouchEnd);
      window.removeEventListener("touchcancel", onWinTouchEnd);
      const p = propsRef.current;
      if (d.kind === "waypoint") {
        if (d.moved) {
          if (d.overDelete) p.onRemovePoint(d.index);
          else p.onMovePoint(d.index, d.lngLat);
        }
        // Restore from props (parent update will overwrite again if changed).
        setData(map, SRC_WAYPOINTS, waypointsFC(p.waypoints.map((w) => w.position)));
        p.onDragStateChange?.({ dragging: false, overDelete: false });
      } else {
        setData(map, SRC_INSERT, EMPTY);
        if (d.moved && d.legIndex >= 0) p.onInsertPoint(d.legIndex, d.lngLat);
      }
      if (d.moved) {
        suppressClick = true;
        // In case no click follows (e.g. released off-canvas), clear soon after.
        window.setTimeout(() => {
          suppressClick = false;
        }, 0);
      }
      map.dragPan.enable();
      canvas().style.cursor = "";
    };

    function onWinMouseMove(e: MouseEvent) {
      dragMove(e.clientX, e.clientY);
    }
    function onWinMouseUp() {
      dragEnd();
    }
    function onWinTouchMove(e: TouchEvent) {
      if (e.touches.length !== 1) return;
      dragMove(e.touches[0].clientX, e.touches[0].clientY);
    }
    function onWinTouchEnd() {
      dragEnd();
    }

    const tryStartDrag = (
      point: maplibregl.Point,
      clientX: number,
      clientY: number,
      touch: boolean,
      prevent: () => void,
    ): boolean => {
      if (drag) return false;
      const wp = featuresAt(point, "waypoints");
      if (wp.length) {
        const index = Number(wp[0].properties?.index);
        if (!Number.isFinite(index)) return false;
        prevent();
        const pos = propsRef.current.waypoints[index]?.position ?? clientToLngLat(clientX, clientY);
        drag = {
          kind: "waypoint",
          index,
          startX: clientX,
          startY: clientY,
          moved: false,
          overDelete: false,
          lngLat: pos,
        };
        propsRef.current.onDragStateChange?.({ dragging: true, overDelete: false });
      } else if (featuresAt(point, "route-hit").length && propsRef.current.legs.length) {
        prevent();
        drag = {
          kind: "insert",
          legIndex: nearestLeg(point.x, point.y),
          startX: clientX,
          startY: clientY,
          moved: false,
          lngLat: clientToLngLat(clientX, clientY),
        };
      } else {
        return false;
      }
      map.dragPan.disable();
      if (touch) {
        window.addEventListener("touchmove", onWinTouchMove, { passive: true });
        window.addEventListener("touchend", onWinTouchEnd);
        window.addEventListener("touchcancel", onWinTouchEnd);
      } else {
        window.addEventListener("mousemove", onWinMouseMove);
        window.addEventListener("mouseup", onWinMouseUp);
      }
      return true;
    };

    map.on("mousedown", (e: MapMouseEvent) => {
      if (e.originalEvent.button !== 0) return;
      tryStartDrag(e.point, e.originalEvent.clientX, e.originalEvent.clientY, false, () =>
        e.preventDefault(),
      );
    });

    // Long-press on touch opens the context menu (cancelled by moving or lifting).
    let pressTimer: number | undefined;
    let pressStart: maplibregl.Point | null = null;
    const cancelPress = () => window.clearTimeout(pressTimer);
    map.on("touchstart", (e: MapTouchEvent) => {
      cancelPress();
      if (e.points.length !== 1) return;
      const t = e.originalEvent.touches[0];
      if (!t) return;
      const { clientX, clientY } = t;
      const point = e.point;
      pressStart = point;
      pressTimer = window.setTimeout(() => {
        if (drag?.moved) return;
        if (drag) {
          // Abort the pending (unmoved) drag so release does nothing.
          drag.moved = false;
          dragEnd();
        }
        suppressClick = true;
        openContext(point, clientX, clientY);
      }, LONG_PRESS_MS);
      tryStartDrag(point, clientX, clientY, true, () => e.preventDefault());
    });
    map.on("touchmove", (e: MapTouchEvent) => {
      const t = e.originalEvent.touches[0];
      if (!t || e.points.length !== 1) return cancelPress();
      if (!pressStart || Math.hypot(pressStart.x - e.point.x, pressStart.y - e.point.y) > DRAG_THRESHOLD * 3) cancelPress();
    });
    map.on("touchend", cancelPress);
    map.on("movestart", cancelPress);

    map.on("contextmenu", (e: MapMouseEvent) => {
      e.preventDefault();
      e.originalEvent.preventDefault();
      openContext(e.point, e.originalEvent.clientX, e.originalEvent.clientY);
    });

    map.on("click", (e: MapMouseEvent) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const oe = e.originalEvent;
      const wp = featuresAt(e.point, "waypoints");
      if (wp.length) {
        // Shift-click removes a point.
        const i = Number(wp[0].properties?.index);
        if (oe.shiftKey && Number.isFinite(i)) propsRef.current.onRemovePoint(i);
        return;
      }
      if (featuresAt(e.point, "route-hit").length && !oe.ctrlKey && !oe.metaKey) return;
      propsRef.current.onAddPoint([e.lngLat.lng, e.lngLat.lat], { straight: oe.ctrlKey || oe.metaKey });
    });

    map.on("mousemove", (e: MapMouseEvent) => {
      if (drag) return;
      const c = canvas();
      if (featuresAt(e.point, "waypoints").length) c.style.cursor = "move";
      else if (featuresAt(e.point, "route-hit").length) c.style.cursor = "pointer";
      else c.style.cursor = "";
    });

    map.on("move", updateHoverLabel);

    // ---- keyboard: arrows pan (Shift = nudge), Space/Enter add a point at the centre ----
    const cv = canvas();
    const onFocus = () => setKeyboardFocus(cv.matches(":focus-visible"));
    const onBlur = () => setKeyboardFocus(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey) return;
      const step = e.shiftKey ? 10 : 100;
      const pan: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (pan[e.key] && !e.ctrlKey) {
        map.panBy(pan[e.key], { duration: e.shiftKey ? 0 : 150 });
      } else if (e.key === " " || e.key === "Enter") {
        const c = map.getCenter();
        propsRef.current.onAddPoint([c.lng, c.lat], { straight: e.ctrlKey });
      } else return;
      e.preventDefault();
      e.stopPropagation();
      setKeyboardFocus(true);
    };
    cv.addEventListener("focus", onFocus);
    cv.addEventListener("blur", onBlur);
    cv.addEventListener("keydown", onKeyDown);
    cv.setAttribute("aria-label", "Map. Arrow keys pan, Space adds a point at the crosshair.");

    // Expose sync for prop-change effects.
    syncRef.current = syncAll;

    return () => {
      disposed = true;
      cancelPress();
      cv.removeEventListener("focus", onFocus);
      cv.removeEventListener("blur", onBlur);
      cv.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousemove", onWinMouseMove);
      window.removeEventListener("mouseup", onWinMouseUp);
      window.removeEventListener("touchmove", onWinTouchMove);
      window.removeEventListener("touchend", onWinTouchEnd);
      window.removeEventListener("touchcancel", onWinTouchEnd);
      loadedRef.current = false;
      mapRef.current = null;
      syncRef.current = null;
      map.remove();
    };
  }, []);

  // Push prop changes into map sources (no-op until the map has loaded; load applies them).
  useEffect(() => {
    if (!mapRef.current || !loadedRef.current) return;
    syncRef.current?.();
  }, [waypoints, line, units, mapStyle, showDistanceMarkers, hoverPoint, selection]);

  return (
    <main aria-label="map" className="absolute inset-0">
      {/* inline style: maplibre-gl.css (unlayered) sets .maplibregl-map{position:relative}, which beats Tailwind utilities */}
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      {keyboardFocus && (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="pointer-events-none absolute top-1/2 left-1/2 z-[1] h-6 w-6 -translate-x-1/2 -translate-y-1/2"
        >
          <path d="M11 2h2v7h-2zM11 15h2v7h-2zM2 11h7v2H2zM15 11h7v2h-7z" fill="#000" stroke="#fff" strokeWidth={0.75} paintOrder="stroke" />
        </svg>
      )}
      <div
        ref={labelRef}
        className="ctrl-tooltip absolute z-10 pointer-events-none"
        style={{ display: "none" }}
      />
    </main>
  );
}
