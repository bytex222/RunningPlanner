"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap } from "maplibre-gl";
import type { ElevationSample, LngLat, MapStyleId, RoutingMode, SearchResult, Units } from "@/types/route";
import { useRoute } from "@/hooks/useRoute";
import { bounds } from "@/lib/geo";
import { fetchElevationProfile } from "@/lib/elevation";
import { decodeRoute, downloadText, encodeRoute, parseSavedRoute, toGpx, toSavedRoute } from "@/lib/serialize";
import { ButtonGroup, ControlButton } from "@/components/controls";
import {
  BikeIcon,
  CarIcon,
  CloseIcon,
  FitIcon,
  LinkIcon,
  LocationIcon,
  MenuIcon,
  RedoIcon,
  ReverseIcon,
  StraightLineIcon,
  TerrainIcon,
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
import { cn } from "@/lib/utils";

const COMPACT_QUERY = "(max-width: 749.98px)";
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

export default function RunningPlanner() {
  const route = useRoute();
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
  const [ctx, setCtx] = useState<MapContextEvent | null>(null);
  const [elevationFocus, setElevationFocus] = useState(0);
  const [drag, setDrag] = useState({ dragging: false, overDelete: false });
  const [hoverPoint, setHoverPoint] = useState<{ position: LngLat; label: string } | null>(null);
  const [geo, setGeo] = useState<"idle" | "active" | "error">("idle");
  const [toast, setToast] = useState<string | null>(null);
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

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2500);
  }, []);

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

  const locate = useCallback(() => {
    if (!map || !navigator.geolocation) return setGeo("error");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: LngLat = [pos.coords.longitude, pos.coords.latitude];
        setGeo("active");
        if (!userMarker.current) {
          const el = document.createElement("div");
          el.style.cssText =
            "width:14px;height:14px;border-radius:50%;background:#2196f3;border:2px solid #fff;box-shadow:0 0 0 6px rgba(33,150,243,.25)";
          userMarker.current = new maplibregl.Marker({ element: el });
        }
        userMarker.current.setLngLat(p).addTo(map);
        map.flyTo({ center: p, zoom: Math.max(map.getZoom(), 14) });
      },
      () => setGeo("error"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [map]);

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
  }, []);

  // ---------- URL hash <-> route ----------
  const lastHash = useRef<string | null>(null);
  const loadFromHash = useCallback(() => {
    const m = /^#\/route\/(.+)$/.exec(window.location.hash);
    if (!m) return;
    const pts = decodeRoute(decodeURIComponent(m[1]));
    if (pts.length) {
      route.load(pts);
      fit(pts.map((p) => p.position));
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
    const hash = waypoints.length ? `#/route/${encodeRoute(waypoints)}` : "#/create";
    lastHash.current = hash;
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
  }, [waypoints]);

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
    downloadText("route.json", JSON.stringify(toSavedRoute(waypoints, "Running Planner route"), null, 2), "application/json");
  }, [waypoints]);

  const openRoute = useCallback(async (file: File) => {
    const pts = parseSavedRoute(await file.text());
    if (!pts?.length) return flash("That file isn't a saved route");
    route.load(pts);
    fit(pts.map((p) => p.position));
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
        case "f": case "F": fit(); break;
        case "Delete": case "Backspace": route.removeLast(); break;
        case "l": case "L": locate(); break;
        case "u": case "U": setUnits((u) => (u === "km" ? "mi" : "km")); break;
        case "d": case "D": setShowMarkers((m) => !m); break;
        case "r": case "R": cycleMode(); break;
        case "s": case "S": setMapStyle((s) => MAP_STYLES[(MAP_STYLES.indexOf(s) + 1) % MAP_STYLES.length]); break;
        case "a": case "A": void share(); break;
        case "g": case "G": exportGpx(); break;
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
  }, [route, cycleMode, fit, locate, share, exportGpx, map, setMenuOpen, focusSearch, openElevation]);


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
      mode={route.mode}
      units={units}
      mapStyle={mapStyle}
      showDistanceMarkers={showMarkers}
      elevationOpen={elevationOpen}
      onUndo={route.undo}
      onRedo={route.redo}
      onReverse={route.reverse}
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
      onShare={() => void share()}
      onExportGpx={exportGpx}
      onShortcuts={() => setShortcutsOpen(true)}
    />
  );

  return (
    <div className="absolute inset-0 flex h-full w-full flex-col">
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

        {/* Top-left: route actions */}
        <nav aria-label="route action" className="control-group top-2 left-[max(8px,env(safe-area-inset-left))] z-[1]">
          <ButtonGroup>
            {!compact && (
              <ControlButton label="Clear route (Ctrl+Del)" disabled={!hasRoute} onClick={route.clear}>
                <CloseIcon />
              </ControlButton>
            )}
            <ControlButton label="Undo (Z)" disabled={!route.canUndo} onClick={route.undo}>
              <UndoIcon />
            </ControlButton>
            {!compact && (
              <>
                <ControlButton label="Redo (Y)" disabled={!route.canRedo} onClick={route.redo}>
                  <RedoIcon />
                </ControlButton>
                <ControlButton label="Reverse route (V)" disabled={waypoints.length < 2} onClick={route.reverse}>
                  <ReverseIcon />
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

        {/* Bottom-left: map controls */}
        <div className="control-group bottom-0 left-[max(8px,env(safe-area-inset-left))] z-[1] mb-5 items-start">
          <ButtonGroup as="nav" aria-label="map control">
            <ControlButton
              label="Show your location on the map (L)"
              onClick={locate}
              className={cn(geo === "active" && "is-geo-active", geo === "error" && "is-geo-error")}
            >
              <LocationIcon />
            </ControlButton>
            <ControlButton
              label="Toggle elevation profile (E)"
              active={elevationOpen}
              onClick={() => setElevationOpen((o) => !o)}
            >
              <TerrainIcon />
            </ControlButton>
            <ControlButton label="Fit route to viewport (F)" disabled={!hasRoute} onClick={() => fit()}>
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
            <ControlButton square label="Zoom in (+)" onClick={() => map?.zoomIn()}>
              <ZoomInIcon />
            </ControlButton>
            <ControlButton square label="Zoom out (-)" onClick={() => map?.zoomOut()}>
              <ZoomOutIcon />
            </ControlButton>
          </ButtonGroup>
          <DistanceBadge metres={distance} units={units} onToggleUnits={() => setUnits((u) => (u === "km" ? "mi" : "km"))} />
          <Attributions esri={mapStyle === "satellite"} onHelp={() => setHelpOpen(true)} />
        </div>

        {toast && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-[4px] bg-[#323232] px-4 py-2.5 text-sm text-white shadow-6"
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
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openRoute(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
