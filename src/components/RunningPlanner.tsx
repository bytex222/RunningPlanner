"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap } from "maplibre-gl";
import type { ElevationSample, LngLat, MapStyleId, RoutingMode, SearchResult, Units } from "@/types/route";
import { useRoute } from "@/hooks/useRoute";
import { useTracking } from "@/hooks/useTracking";
import { bounds, simplifyTo } from "@/lib/geo";
import { geolocationErrorMessage, geolocationUnavailableReason } from "@/lib/geolocation";
import { fetchElevationProfile } from "@/lib/elevation";
import {
  decodeRoute,
  downloadText,
  encodeRoute,
  looksLikeGpx,
  parseGpx,
  parseSavedRoute,
  toGpx,
  toSavedRoute,
} from "@/lib/serialize";
import { ButtonGroup, ControlButton, TooltipProvider } from "@/components/controls";
import {
  AddLocationIcon,
  BikeIcon,
  CarIcon,
  CloseIcon,
  FitIcon,
  LinkIcon,
  LocationIcon,
  MenuIcon,
  OutAndBackIcon,
  RedoIcon,
  ReverseIcon,
  StraightLineIcon,
  TerrainIcon,
  TrackIcon,
  UndoIcon,
  WalkIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons";
import MapView, { type MapContextEvent } from "@/components/MapView";
import MapContextMenu from "@/components/MapContextMenu";
import HelpDialog from "@/components/HelpDialog";
import SearchBox from "@/components/SearchBox";
import DistanceBadge from "@/components/DistanceBadge";
import ElevationProfile from "@/components/ElevationProfile";
import AppMenu from "@/components/AppMenu";
import Attributions from "@/components/Attributions";
import DeleteTarget from "@/components/DeleteTarget";
import ShortcutsDialog from "@/components/ShortcutsDialog";
import PrintDialog from "@/components/PrintDialog";
import { cn } from "@/lib/utils";
import { loadPrefs, savePrefs } from "@/lib/prefs";

// Narrow screens, and short ones (phones in landscape, where notch insets also eat
// into the width), get the compact layout: secondary actions move into the drawer.
const COMPACT_QUERY = "(max-width: 849.98px), (max-height: 499.98px)";
function useCompact() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(COMPACT_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false,
  );
}

const MODES: { id: RoutingMode; label: string; Icon: typeof WalkIcon }[] = [
  { id: "foot", label: "Snap to shortest walking paths (R)", Icon: WalkIcon },
  { id: "bike", label: "Snap to best biking roads (R)", Icon: BikeIcon },
  { id: "car", label: "Snap to fastest driving roads (R)", Icon: CarIcon },
  { id: "manual", label: "Draw straight lines (R)", Icon: StraightLineIcon },
];

const MAP_STYLES: MapStyleId[] = ["roads", "terrain", "satellite"];

/** Imported GPX tracks are simplified to at most this many editable points. */
const MAX_IMPORT_POINTS = 250;

export default function RunningPlanner() {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  /** Show a toast; it replaces any current one and hides after `ms`. */
  const flash = useCallback((msg: string, ms = 2500) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast((t) => (t === msg ? null : t)), ms);
  }, []);
  /** Hide the toast, but only if it is still showing `msg`. */
  const dismissToast = useCallback((msg: string) => setToast((t) => (t === msg ? null : t)), []);

  const route = useRoute({
    // The leg is drawn straight for now and retried on the next edit.
    onRoutingError: () => flash("Couldn't reach the routing service — showing straight lines for now", 5000),
  });
  const compact = useCompact();
  const [map, setMap] = useState<MlMap | null>(null);
  const [units, setUnits] = useState<Units>("km");
  const [showMarkers, setShowMarkers] = useState(true);
  const [mapStyle, setMapStyle] = useState<MapStyleId>("roads");
  const [elevationOpen, setElevationOpen] = useState(false);
  // Remember which layout the menu was opened in, so switching layout closes it.
  const [menuOpenIn, setMenuOpenIn] = useState<boolean | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [ctx, setCtx] = useState<MapContextEvent | null>(null);
  const [elevationFocus, setElevationFocus] = useState(0);
  const [drag, setDrag] = useState({ dragging: false, overDelete: false });
  const [hoverPoint, setHoverPoint] = useState<{ position: LngLat; label: string } | null>(null);
  const [geo, setGeo] = useState<"idle" | "active" | "error">("idle");
  const [center, setCenter] = useState<LngLat | undefined>(undefined);
  const [elevation, setElevation] = useState<{ line: LngLat[] | null; samples: ElevationSample[]; error: boolean; nonce: number }>({
    line: null,
    samples: [],
    error: false,
    nonce: 0,
  });
  const [elevationNonce, setElevationNonce] = useState(0);
  const deleteRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const hydrated = useRef(false);

  // ---------- settings <-> cookie ----------
  // Restored after mount (the page is statically prerendered, so reading the cookie
  // during render would mismatch hydration); saved on every change after that.
  // `prefsLoaded` is state, not a ref, so the first save happens only once the restored
  // values have rendered — never with the defaults.
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const { setMode } = route;
  useEffect(() => {
    const p = loadPrefs();
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from cookie */
    if (p.units) setUnits(p.units);
    if (p.showMarkers !== undefined) setShowMarkers(p.showMarkers);
    if (p.mapStyle) setMapStyle(p.mapStyle);
    if (p.elevationOpen !== undefined) setElevationOpen(p.elevationOpen);
    setPrefsLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (p.mode) setMode(p.mode);
  }, [setMode]);
  useEffect(() => {
    if (prefsLoaded) savePrefs({ units, showMarkers, mapStyle, mode: route.mode, elevationOpen });
  }, [prefsLoaded, units, showMarkers, mapStyle, route.mode, elevationOpen]);

  const { waypoints, line, legs, distance, routing } = route;
  const hasRoute = waypoints.length > 0;
  const menuOpen = menuOpenIn === compact;
  const setMenuOpen = useCallback(
    (v: boolean | ((o: boolean) => boolean)) =>
      setMenuOpenIn((cur) => {
        const open = typeof v === "function" ? v(cur === compact) : v;
        return open ? compact : null;
      }),
    [compact],
  );

  // ---------- map helpers ----------
  const fit = useCallback(
    (coords = line) => {
      const b = bounds(coords);
      if (!map || !b) return;
      if (coords.length === 1) map.easeTo({ center: coords[0], zoom: Math.max(map.getZoom(), 14) });
      else map.fitBounds(b, { padding: { top: 60, bottom: 110, left: 40, right: 40 }, maxZoom: 16, duration: 600 });
    },
    [map, line],
  );

  /** Move (or create) the blue "you are here" dot; optionally fly the map to it. */
  const showUserPosition = useCallback(
    (p: LngLat, how: "fly" | "ease" | "none" = "none") => {
      if (!map) return;
      setGeo("active");
      if (!userMarker.current) {
        const el = document.createElement("div");
        el.style.cssText =
          "width:14px;height:14px;border-radius:50%;background:#2196f3;border:2px solid #fff;box-shadow:0 0 0 6px rgba(33,150,243,.25)";
        userMarker.current = new maplibregl.Marker({ element: el });
      }
      userMarker.current.setLngLat(p).addTo(map);
      if (how === "fly") map.flyTo({ center: p, zoom: Math.max(map.getZoom(), 14) });
      else if (how === "ease") map.easeTo({ center: p, duration: 500 });
    },
    [map],
  );

  /** One-shot position fix, with on-screen progress and failure messages. */
  const getPosition = useCallback(
    (onOk: (p: LngLat) => void) => {
      const unavailable = geolocationUnavailableReason();
      if (unavailable) {
        setGeo("error");
        flash(unavailable, 6000);
        return;
      }
      const pending = "Finding your location…";
      flash(pending, 15000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          dismissToast(pending);
          onOk([pos.coords.longitude, pos.coords.latitude]);
        },
        (err) => {
          setGeo("error");
          flash(geolocationErrorMessage(err), 6000);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    },
    [flash, dismissToast],
  );

  const locate = useCallback(() => {
    if (!map) return;
    getPosition((p) => showUserPosition(p, "fly"));
  }, [map, getPosition, showUserPosition]);

  // ---------- live tracking: append GPS fixes to the route ----------
  const routeRef = useRef(route);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);
  // The map follows the runner until they pan it themselves.
  const followRef = useRef(true);
  const trackPending = "Tracking started — waiting for GPS…";
  const tracker = useTracking({
    onFix: (p) => {
      dismissToast(trackPending);
      showUserPosition(p, followRef.current ? "ease" : "none");
    },
    onPoint: (p) => routeRef.current.addPoint(p, "manual"),
    onError: (msg) => flash(msg, 6000),
  });
  const { toggle: toggleTrackingRaw, error: trackError, tracking: isTracking } = tracker;
  const toggleTracking = useCallback(() => {
    followRef.current = true;
    if (isTracking) flash("Tracking stopped");
    else if (!geolocationUnavailableReason()) flash(trackPending, 20000);
    toggleTrackingRaw();
  }, [toggleTrackingRaw, isTracking, flash]);
  const geoState = trackError ? "error" : geo;

  const addPointHere = useCallback(() => {
    getPosition((p) => {
      routeRef.current.addPoint(p);
      showUserPosition(p, "fly");
    });
  }, [getPosition, showUserPosition]);

  const onSearchSelect = useCallback(
    (r: SearchResult) => {
      if (!map) return;
      if (r.bbox) map.fitBounds([[r.bbox[0], r.bbox[1]], [r.bbox[2], r.bbox[3]]], { padding: 40, maxZoom: 16 });
      else map.flyTo({ center: r.position, zoom: 15 });
      setMenuOpen(false);
    },
    [map, setMenuOpen],
  );

  const onMapReady = useCallback((m: MlMap) => {
    setMap(m);
    const update = () => {
      const c = m.getCenter();
      setCenter([c.lng, c.lat]);
    };
    update();
    m.on("moveend", update);
    // Any map movement dismisses an open context menu (it is anchored to a map position).
    m.on("movestart", () => setCtx(null));
    // Panning by hand stops the map following the tracked position.
    m.on("dragstart", () => {
      followRef.current = false;
    });
  }, []);

  // ---------- URL hash <-> route ----------
  const lastHash = useRef<string | null>(null);
  const loadFromHash = useCallback(() => {
    const m = /^#\/route\/(.+)$/.exec(window.location.hash);
    if (!m) return;
    const { points, outAndBack } = decodeRoute(decodeURIComponent(m[1]));
    if (points.length) {
      route.load(points, outAndBack);
      fit(points.map((p) => p.position));
    }
  }, [route, fit]);

  useEffect(() => {
    if (!map || hydrated.current) return;
    hydrated.current = true;
    loadFromHash();
  }, [map, loadFromHash]);

  // A link pasted into an already-open tab only changes the hash; load it too.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash !== lastHash.current) loadFromHash();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [loadFromHash]);

  useEffect(() => {
    if (!hydrated.current) return;
    const hash = waypoints.length ? `#/route/${encodeRoute(waypoints, route.outAndBack)}` : "#/create";
    lastHash.current = hash;
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
  }, [waypoints, route.outAndBack]);

  // ---------- elevation ----------
  useEffect(() => {
    if (!elevationOpen || line.length < 2 || routing) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      fetchElevationProfile(line, ctrl.signal)
        .then((samples) => setElevation({ line, samples, error: false, nonce: elevationNonce }))
        .catch((err: Error) => {
          if (err.name !== "AbortError") setElevation({ line, samples: [], error: true, nonce: elevationNonce });
        });
    }, 400);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [elevationOpen, line, routing, elevationNonce]);

  // map canvas must resize when the bottom panel appears/disappears
  useEffect(() => {
    map?.resize();
  }, [elevationOpen, map]);

  const elevationCurrent = elevation.line === line && elevation.nonce === elevationNonce;
  const elevationView =
    line.length < 2
      ? { samples: [], loading: false, error: false }
      : elevationCurrent
        ? { samples: elevation.samples, loading: false, error: elevation.error }
        : { samples: [], loading: true, error: false };

  // ---------- actions ----------
  const cycleMode = useCallback(() => {
    const i = MODES.findIndex((m) => m.id === route.mode);
    route.setMode(MODES[(i + 1) % MODES.length].id);
  }, [route]);

  const share = useCallback(async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      flash("Link copied to clipboard");
    } catch {
      window.prompt("Copy this link", url);
    }
  }, [flash]);

  const exportGpx = useCallback(() => {
    if (line.length < 1) return;
    downloadText("route.gpx", toGpx(line, "Running Planner route"), "application/gpx+xml");
  }, [line]);

  const saveRoute = useCallback(() => {
    if (!waypoints.length) return;
    downloadText("route.json", JSON.stringify(toSavedRoute(waypoints, "Running Planner route", route.outAndBack), null, 2), "application/json");
  }, [waypoints, route.outAndBack]);

  /** Open a saved route (.json) or import a GPX track as an editable route. */
  const openRoute = useCallback(async (file: File) => {
    const text = await file.text();
    if (looksLikeGpx(file.name, text)) {
      const track = parseGpx(text);
      if (!track?.length) return flash("No track found in that GPX file");
      const pts = simplifyTo(track, MAX_IMPORT_POINTS);
      // Straight legs keep the recorded geometry; change a leg's mode from its context menu.
      route.load(pts.map((position) => ({ position, mode: "manual" as RoutingMode })));
      fit(pts);
      return;
    }
    const saved = parseSavedRoute(text);
    if (!saved?.points.length) return flash("That file isn't a route or GPX");
    route.load(saved.points, saved.outAndBack);
    fit(saved.points.map((p) => p.position));
  }, [route, fit, flash]);

  // ---------- adding points (click, keyboard, context menu) ----------
  const addPoint = useCallback(
    (p: LngLat, opts?: { straight?: boolean }) => route.addPoint(p, opts?.straight ? "manual" : undefined),
    [route],
  );
  const followRoadsMode: RoutingMode = route.mode === "manual" ? "foot" : route.mode;
  const ctxTarget = (e: MapContextEvent): LngLat => e.lngLat;
  const closeCtx = useCallback(() => setCtx(null), []);

  const focusSearch = useCallback(() => {
    if (compact) setMenuOpen(true);
    // The drawer's search box mounts on open; wait a frame for it.
    window.requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('form[role="search"] input')?.focus(),
    );
  }, [compact, setMenuOpen]);

  const canPrint = line.length > 1;
  const openPrint = useCallback(() => {
    if (canPrint) setPrintOpen(true);
    else flash("Draw a route to print it");
  }, [canPrint, flash]);

  const openElevation = useCallback(() => {
    setElevationOpen(true);
    setElevationFocus((n) => n + 1);
  }, []);

  // ---------- keyboard shortcuts (see ShortcutsDialog for the list) ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      // Modal dialogs own the keyboard while open.
      if (t?.closest("dialog") || document.querySelector("dialog[open]")) return;
      if (e.altKey || e.metaKey) return;
      if (e.ctrlKey) {
        const k = e.key.toLowerCase();
        if (e.key === "Delete" || e.key === "Backspace") route.clear();
        else if (k === "z") route.undo();
        else if (k === "y") route.redo();
        // The app page itself prints badly; offer the route print instead.
        else if (k === "p") openPrint();
        else return;
        e.preventDefault();
        return;
      }
      // Let focused buttons/links keep Space/Enter; arrows belong to the focused map/profile.
      switch (e.key) {
        case "/": focusSearch(); break;
        case "z": case "Z": route.undo(); break;
        case "y": case "Y": route.redo(); break;
        case "v": case "V": route.reverse(); break;
        case "o": case "O": if (waypoints.length > 1) route.toggleOutAndBack(); break;
        case "t": case "T": toggleTracking(); break;
        case "w": case "W": addPointHere(); break;
        case "f": case "F": fit(); break;
        case "Delete": case "Backspace": route.removeLast(); break;
        case "l": case "L": locate(); break;
        case "u": case "U": setUnits((u) => (u === "km" ? "mi" : "km")); break;
        case "d": case "D": setShowMarkers((m) => !m); break;
        case "r": case "R": cycleMode(); break;
        case "s": case "S": setMapStyle((s) => MAP_STYLES[(MAP_STYLES.indexOf(s) + 1) % MAP_STYLES.length]); break;
        case "a": case "A": void share(); break;
        case "g": case "G": exportGpx(); break;
        case "p": case "P": openPrint(); break;
        case ".": setMenuOpen((o) => !o); break;
        case "h": case "H": setHelpOpen(true); break;
        case "?": setShortcutsOpen(true); break;
        case "m": case "M": map?.getCanvas().focus(); break;
        case "e": case "E": openElevation(); break;
        case "+": case "=": map?.zoomIn(); break;
        case "-": case "_": map?.zoomOut(); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [route, waypoints.length, cycleMode, fit, locate, toggleTracking, addPointHere, share, exportGpx, openPrint, map, setMenuOpen, focusSearch, openElevation]);


  const mapTipSide = compact ? "right" : "top";
  const routeTipSide = compact ? "right" : "bottom";
  const mapLegs = useMemo(() => legs.map((l) => ({ coordinates: l.coordinates })), [legs]);

  const menu = (
    <AppMenu
      open={menuOpen}
      variant={compact ? "drawer" : "dropdown"}
      onClose={() => setMenuOpen(false)}
      searchSlot={compact ? <SearchBox fluid near={center} onSelect={onSearchSelect} /> : undefined}
      canUndo={route.canUndo}
      canRedo={route.canRedo}
      hasRoute={hasRoute}
      canReverse={waypoints.length > 1}
      outAndBack={route.outAndBack}
      tracking={tracker.tracking}
      mode={route.mode}
      units={units}
      mapStyle={mapStyle}
      showDistanceMarkers={showMarkers}
      elevationOpen={elevationOpen}
      onUndo={route.undo}
      onRedo={route.redo}
      onReverse={route.reverse}
      onToggleOutAndBack={route.toggleOutAndBack}
      onClear={route.clear}
      onSave={saveRoute}
      onOpen={() => fileRef.current?.click()}
      onMode={route.setMode}
      onMapStyle={setMapStyle}
      onUnits={setUnits}
      onToggleDistanceMarkers={() => setShowMarkers((s) => !s)}
      onFit={() => fit()}
      onToggleElevation={() => setElevationOpen((o) => !o)}
      onLocate={locate}
      onToggleTracking={toggleTracking}
      onAddPointHere={addPointHere}
      onShare={() => void share()}
      onExportGpx={exportGpx}
      onPrint={openPrint}
      canPrint={canPrint}
      onShortcuts={() => setShortcutsOpen(true)}
    />
  );

  return (
    <TooltipProvider delay={500}>
    <div
      className="absolute inset-0 flex h-full w-full flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const f = e.dataTransfer.files?.[0];
        if (!f) return;
        e.preventDefault();
        void openRoute(f);
      }}
    >
      <div className="relative flex-1">
        <MapView
          waypoints={waypoints}
          line={line}
          legs={mapLegs}
          units={units}
          mapStyle={mapStyle}
          showDistanceMarkers={showMarkers}
          hoverPoint={elevationOpen ? hoverPoint : null}
          selection={ctx ? { legIndex: ctx.kind === "line" ? ctx.legIndex : undefined, point: ctxTarget(ctx) } : null}
          onContextMenu={(e) =>
            // A point's menu reports (and copies) the point's own coordinates, not the pointer's.
            setCtx(e.kind === "waypoint" ? { ...e, lngLat: waypoints[e.waypointIndex]?.position ?? e.lngLat } : e)
          }
          onMapReady={onMapReady}
          onAddPoint={addPoint}
          onMovePoint={route.movePoint}
          onInsertPoint={route.insertPoint}
          onRemovePoint={route.removePoint}
          onDragStateChange={setDrag}
          deleteTargetRef={deleteRef}
        />

        {/* Top-left: route actions (stacked on compact screens; reverse / out-and-back move to the drawer) */}
        <nav aria-label="route action" className="control-group top-2 left-[max(8px,env(safe-area-inset-left))] z-[1] items-start">
          <ButtonGroup orientation={compact ? "vertical" : "horizontal"}>
            <ControlButton label="Clear route (Ctrl+Del)" tooltipSide={routeTipSide} disabled={!hasRoute} onClick={route.clear}>
              <CloseIcon />
            </ControlButton>
            <ControlButton label="Undo (Z)" tooltipSide={routeTipSide} disabled={!route.canUndo} onClick={route.undo}>
              <UndoIcon />
            </ControlButton>
            <ControlButton label="Redo (Y)" tooltipSide={routeTipSide} disabled={!route.canRedo} onClick={route.redo}>
              <RedoIcon />
            </ControlButton>
            {!compact && (
              <>
                <ControlButton label="Reverse route (V)" disabled={waypoints.length < 2} onClick={route.reverse}>
                  <ReverseIcon />
                </ControlButton>
                <ControlButton
                  label="Out and back (O)"
                  active={route.outAndBack}
                  disabled={waypoints.length < 2}
                  onClick={route.toggleOutAndBack}
                >
                  <OutAndBackIcon />
                </ControlButton>
              </>
            )}
          </ButtonGroup>
        </nav>

        {/* Top-center: routing mode */}
        <nav aria-label="routing mode" className="control-group top-2 left-1/2 z-[1] -translate-x-1/2">
          <ButtonGroup role="radiogroup">
            {MODES.map(({ id, label, Icon }) => (
              <ControlButton key={id} label={label} active={route.mode === id} onClick={() => route.setMode(id)}>
                <Icon />
              </ControlButton>
            ))}
          </ButtonGroup>
        </nav>

        {/* Top-right: search / share / menu */}
        <nav aria-label="share/menu" className="control-group top-2 right-[max(8px,env(safe-area-inset-right))] z-[40]">
          <div className="relative">
            <ButtonGroup>
              {!compact && <SearchBox near={center} onSelect={onSearchSelect} />}
              {!compact && (
                <ControlButton label="Share route (A)" onClick={() => void share()}>
                  <LinkIcon />
                </ControlButton>
              )}
              <ControlButton label="Open menu (.)" active={menuOpen && !compact} onClick={() => setMenuOpen((o) => !o)}>
                <MenuIcon />
              </ControlButton>
            </ButtonGroup>
            {!compact && menu}
          </div>
        </nav>
        {compact && menu}

        {/* Bottom-left: map controls (stacked on compact screens so they clear the distance badge) */}
        <div className="control-group bottom-0 left-[max(8px,env(safe-area-inset-left))] z-[1] mb-5 items-start">
          <ButtonGroup as="nav" aria-label="map control" orientation={compact ? "vertical" : "horizontal"}>
            <ControlButton
              label="Show your location on the map (L)"
              tooltipSide={mapTipSide}
              onClick={locate}
              className={cn(geoState === "active" && "is-geo-active", geoState === "error" && "is-geo-error")}
            >
              <LocationIcon />
            </ControlButton>
            <ControlButton
              label={tracker.tracking ? "Stop tracking (T)" : "Track your position as a route (T)"}
              tooltipSide={mapTipSide}
              active={tracker.tracking}
              onClick={toggleTracking}
              className={cn(tracker.tracking && "is-geo-active")}
            >
              <TrackIcon />
            </ControlButton>
            <ControlButton label="Add point at your location (W)" tooltipSide={mapTipSide} onClick={addPointHere}>
              <AddLocationIcon />
            </ControlButton>
            <ControlButton
              label="Toggle elevation profile (E)"
              tooltipSide={mapTipSide}
              active={elevationOpen}
              onClick={() => setElevationOpen((o) => !o)}
            >
              <TerrainIcon />
            </ControlButton>
            <ControlButton label="Fit route to viewport (F)" tooltipSide={mapTipSide} disabled={!hasRoute} onClick={() => fit()}>
              <FitIcon />
            </ControlButton>
          </ButtonGroup>
        </div>

        {/* Bottom-center: delete target */}
        <div className="control-group bottom-2 left-1/2 z-[1] -translate-x-1/2">
          <DeleteTarget ref={deleteRef} visible={drag.dragging} active={drag.dragging && drag.overDelete} />
        </div>

        {/* Bottom-right: zoom / distance / attribution */}
        <div className="control-group right-0 bottom-0 z-[1] mr-[max(8px,env(safe-area-inset-right))]">
          <ButtonGroup as="nav" orientation="vertical" aria-label="zoom">
            <ControlButton square label="Zoom in (+)" tooltipSide="left" onClick={() => map?.zoomIn()}>
              <ZoomInIcon />
            </ControlButton>
            <ControlButton square label="Zoom out (-)" tooltipSide="left" onClick={() => map?.zoomOut()}>
              <ZoomOutIcon />
            </ControlButton>
          </ButtonGroup>
          <DistanceBadge metres={distance} units={units} onToggleUnits={() => setUnits((u) => (u === "km" ? "mi" : "km"))} />
          <Attributions esri={mapStyle === "satellite"} onHelp={() => setHelpOpen(true)} />
        </div>

        {toast && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-24 left-1/2 z-[60] w-max max-w-[min(420px,calc(100vw-32px))] -translate-x-1/2 rounded-[4px] bg-[#323232] px-4 py-2.5 text-center text-sm text-white shadow-6"
          >
            {toast}
          </div>
        )}
      </div>

      {elevationOpen && (
        <ElevationProfile
          samples={elevationView.samples}
          loading={elevationView.loading}
          error={elevationView.error}
          onRetry={() => setElevationNonce((n) => n + 1)}
          units={units}
          onHover={setHoverPoint}
          onClose={() => setElevationOpen(false)}
          focusNonce={elevationFocus}
        />
      )}

      {ctx && (
        <MapContextMenu
          event={ctx}
          legMode={ctx.kind === "line" ? waypoints[ctx.legIndex + 1]?.mode : undefined}
          hasRoute={hasRoute}
          onClose={closeCtx}
          onSetLegMode={route.setLegMode}
          onFollowRoadsTo={() => route.addPoint(ctxTarget(ctx), followRoadsMode)}
          onStraightLineTo={() => route.addPoint(ctxTarget(ctx), "manual")}
          onAddMidpoint={(li) => route.insertPoint(li, ctx.lngLat)}
          onRemovePoint={route.removePoint}
          onExportGpx={exportGpx}
          onCopied={() => flash("Coordinates copied to clipboard")}
        />
      )}

      {printOpen && (
        <PrintDialog
          onClose={() => setPrintOpen(false)}
          line={line}
          units={units}
          mapStyle={mapStyle}
          distance={distance}
          showMarkers={showMarkers}
          elevation={elevationCurrent && !elevation.error && elevation.samples.length ? elevation.samples : null}
        />
      )}
      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onHelp={() => {
          setShortcutsOpen(false);
          setHelpOpen(true);
        }}
      />
      <HelpDialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onShortcuts={() => {
          setHelpOpen(false);
          setShortcutsOpen(true);
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".json,.gpx,application/json,application/gpx+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openRoute(f);
          e.target.value = "";
        }}
      />
    </div>
    </TooltipProvider>
  );
}
