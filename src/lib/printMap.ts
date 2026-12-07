import * as maplibregl from "maplibre-gl";
import type { ElevationSample, LngLat, MapStyleId, Units } from "@/types/route";
import { bounds, formatDistanceValue, haversine, METRES_PER_UNIT, pointAlong, lineDistance } from "@/lib/geo";
import { elevationStats } from "@/lib/elevation";
import { applyBasemapMode, getBasemapStyle, handleMissingImages } from "@/lib/terrain";
import { applyMonoStyle } from "@/lib/monoStyle";

export type PaperSize = "a4" | "letter";
export type Orientation = "portrait" | "landscape";
export type ColorMode = "color" | "bw";

export interface PrintOptions {
  line: LngLat[];
  units: Units;
  mapStyle: MapStyleId;
  color: ColorMode;
  paper: PaperSize;
  orientation: Orientation;
  title: string;
  /** metres */
  distance: number;
  include: { markers: boolean; elevation: boolean; scale: boolean };
  elevation?: ElevationSample[];
  /** 1 = full print resolution (150 dpi); smaller for previews. Framing is identical at any scale. */
  scale?: number;
  signal?: AbortSignal;
}

/** Page size in pixels at 150 dpi, portrait. */
const PAPER_PX: Record<PaperSize, [number, number]> = {
  a4: [1240, 1754],
  letter: [1275, 1650],
};

/** Map tiles are rendered at this device-pixel ratio at full scale, so basemap labels print at a readable size. */
const MAP_PIXEL_RATIO = 2;
const IDLE_TIMEOUT_MS = 25000;

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const ROUTE_COLOR = "#6e6ef8";
const ELEVATION_COLOR = "#4683b4";

export function pageSize(paper: PaperSize, orientation: Orientation): [number, number] {
  const [w, h] = PAPER_PX[paper];
  return orientation === "portrait" ? [w, h] : [h, w];
}

/** Landscape for routes wider than they are tall (in Web Mercator), else portrait. */
export function autoOrientation(line: LngLat[]): Orientation {
  const b = bounds(line);
  if (!b) return "landscape";
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const w = ((b[1][0] - b[0][0]) * Math.PI) / 180;
  const h = Math.abs(y(b[1][1]) - y(b[0][1]));
  return w >= h ? "landscape" : "portrait";
}

const abortError = () => new DOMException("Aborted", "AbortError");

/** Render the route as a printable page image. */
export async function renderRouteImage(o: PrintOptions): Promise<HTMLCanvasElement> {
  const scale = o.scale ?? 1;
  const [W0, H0] = pageSize(o.paper, o.orientation);
  // Layout is computed at full size (k = unit length) then everything is drawn scaled.
  const k = Math.min(W0, H0) / 1240;
  const margin = 48 * k;
  const headerH = 104 * k;
  const footerH = 34 * k;
  const samples = o.include.elevation && o.elevation && o.elevation.length > 1 ? o.elevation : null;
  const elevH = samples ? 250 * k : 0;
  const gap = 20 * k;

  const map = {
    x: margin,
    y: margin + headerH,
    w: W0 - 2 * margin,
    h: H0 - 2 * margin - headerH - footerH - (samples ? elevH + gap : 0),
  };

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W0 * scale);
  canvas.height = Math.round(H0 * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W0, H0);

  const bw = o.color === "bw";
  // Vector styles are redrawn in mono; satellite photos can only be greyed and lightened.
  const mono = bw && o.mapStyle !== "satellite";
  const ink = bw ? "#000000" : ROUTE_COLOR;

  // ---------- map ----------
  const rendered = await renderMap(o, map.w, map.h, scale);
  const { image, project, metresPerPx } = rendered;
  ctx.save();
  ctx.beginPath();
  ctx.rect(map.x, map.y, map.w, map.h);
  ctx.clip();
  ctx.drawImage(bw ? toGreyscale(image, mono ? 1 : 0.7) : image, map.x, map.y, map.w, map.h);

  const pts = o.line.map((p) => {
    const [x, y] = project(p);
    return [map.x + x, map.y + y] as const;
  });
  drawRoute(ctx, pts, k, bw);

  if (o.include.markers && o.line.length > 1) {
    drawDistanceMarkers(ctx, o, pts, (p) => {
      const [x, y] = project(p);
      return [map.x + x, map.y + y];
    }, k, ink);
  }
  if (pts.length) {
    const s = pts[0];
    const f = pts[pts.length - 1];
    if (pts.length > 1) drawEndpoint(ctx, f[0], f[1], "F", k, bw ? "#000000" : "#d62728", "square");
    drawEndpoint(ctx, s[0], s[1], "S", k, bw ? "#000000" : "#2ca02c", "circle");
  }

  if (o.include.scale) {
    drawScaleBar(ctx, map.x + 16 * k, map.y + map.h - 16 * k, metresPerPx, o.units, k);
    drawNorthArrow(ctx, map.x + map.w - 40 * k, map.y + 44 * k, k);
  }
  ctx.restore();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.5 * k;
  ctx.strokeRect(map.x, map.y, map.w, map.h);

  // ---------- header ----------
  ctx.fillStyle = "#000000";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `700 ${42 * k}px ${FONT}`;
  ctx.fillText(fitText(ctx, o.title || "Route", map.w), margin, margin + 44 * k);
  const unitLabel = o.units === "km" ? "km" : "mi";
  const parts = [`${formatDistanceValue(o.distance, o.units)} ${unitLabel}`];
  if (samples) {
    const { gain, loss } = elevationStats(samples);
    const f = o.units === "km" ? 1 : 3.28084;
    const eu = o.units === "km" ? "m" : "ft";
    parts.push(`↑ ${Math.round(gain * f)} ${eu}`, `↓ ${Math.round(loss * f)} ${eu}`);
  }
  ctx.font = `500 ${26 * k}px ${FONT}`;
  ctx.fillStyle = "#333333";
  ctx.fillText(parts.join("   ·   "), margin, margin + 86 * k);

  // ---------- elevation ----------
  if (samples) {
    drawElevation(ctx, samples, o.units, { x: margin, y: map.y + map.h + gap, w: map.w, h: elevH }, k, bw);
  }

  // ---------- footer ----------
  const credits = ["Map data © OpenFreeMap © OpenMapTiles © OpenStreetMap contributors"];
  if (o.mapStyle === "satellite") credits.push("Imagery © Esri");
  if (o.mapStyle === "terrain") credits.push("Terrain: AWS Terrain Tiles");
  credits.push("Routing: FOSSGIS OSRM");
  if (samples) credits.push("Elevation: Open-Meteo");
  ctx.font = `400 ${15 * k}px ${FONT}`;
  ctx.fillStyle = "#555555";
  ctx.textAlign = "left";
  ctx.fillText(fitText(ctx, credits.join("  ·  "), map.w), margin, H0 - margin + 4 * k);

  return canvas;
}

// ---------------------------------------------------------------------------

interface RenderedMap {
  image: HTMLCanvasElement;
  /** LngLat -> position in page px (unscaled), relative to the map box. */
  project: (p: LngLat) => [number, number];
  /** ground metres per page px at the map centre */
  metresPerPx: number;
}

let activeMap: maplibregl.Map | null = null;

/** Draw the basemap off-screen, framed to the route, and copy it out. */
function renderMap(o: PrintOptions, boxW: number, boxH: number, scale: number): Promise<RenderedMap> {
  // One off-screen map at a time; a newer render supersedes an older one.
  activeMap?.remove();
  activeMap = null;

  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(abortError());
    // The CSS size is fixed regardless of scale so previews frame exactly like the print.
    const cssW = Math.round(boxW / MAP_PIXEL_RATIO);
    const cssH = Math.round(boxH / MAP_PIXEL_RATIO);
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:-100000px;top:0;width:${cssW}px;height:${cssH}px;pointer-events:none;visibility:hidden`;
    document.body.appendChild(container);

    const map = new maplibregl.Map({
      container,
      style: getBasemapStyle(),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: MAP_PIXEL_RATIO * scale,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    activeMap = map;
    handleMissingImages(map);

    let done = false;
    let timer = 0;
    const cleanup = () => {
      done = true;
      window.clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
      if (activeMap === map) activeMap = null;
      map.remove();
      container.remove();
    };
    const fail = (err: unknown) => {
      if (done) return;
      cleanup();
      reject(err);
    };
    const onAbort = () => fail(abortError());
    o.signal?.addEventListener("abort", onAbort);
    // A newer render removed this map before it finished.
    map.on("remove", () => {
      if (!done) fail(abortError());
    });

    const capture = () => {
      if (done) return;
      try {
        const src = map.getCanvas();
        const image = document.createElement("canvas");
        image.width = src.width;
        image.height = src.height;
        image.getContext("2d")!.drawImage(src, 0, 0);
        // Map CSS px -> page px (unscaled): stretch the CSS box onto the layout box.
        const sx = boxW / cssW;
        const sy = boxH / cssH;
        const projected = new Map<string, [number, number]>();
        const project = (p: LngLat): [number, number] => {
          const key = `${p[0]},${p[1]}`;
          let v = projected.get(key);
          if (!v) {
            const pt = map.project(p);
            v = [pt.x * sx, pt.y * sy];
            projected.set(key, v);
          }
          return v;
        };
        // Pre-project everything we may need before the map goes away.
        o.line.forEach(project);
        const c = map.getCenter();
        const a = map.unproject([cssW / 2 - 50, cssH / 2]);
        const b = map.unproject([cssW / 2 + 50, cssH / 2]);
        const metresPerCss = haversine([a.lng, a.lat], [b.lng, b.lat]) / 100;
        const metresPerPx = metresPerCss / sx;
        // Distance markers are projected after the map is gone: same Web Mercator maths.
        const zoom = map.getZoom();
        const fallbackProject = (p: LngLat): [number, number] =>
          projected.get(`${p[0]},${p[1]}`) ?? mercatorProject(p, c, zoom, cssW, cssH, sx, sy);
        cleanup();
        resolve({ image, project: fallbackProject, metresPerPx });
      } catch (err) {
        fail(err);
      }
    };

    map.on("error", (e) => console.warn("print map:", e.error?.message ?? e));
    map.on("load", () => {
      if (done) return;
      applyBasemapMode(map, o.mapStyle, o.units);
      if (o.color === "bw" && o.mapStyle !== "satellite") applyMonoStyle(map);
      const b = bounds(o.line);
      if (b) {
        const pad = Math.round(Math.min(cssW, cssH) * 0.08);
        if (o.line.length === 1 || (b[0][0] === b[1][0] && b[0][1] === b[1][1])) {
          map.jumpTo({ center: o.line[0], zoom: 15 });
        } else {
          map.fitBounds(b, { padding: pad, maxZoom: 17, animate: false });
        }
      }
      map.once("idle", capture);
      // Some tiles may never arrive; print what we have.
      timer = window.setTimeout(capture, IDLE_TIMEOUT_MS);
    });
  });
}

/** Web Mercator projection matching MapLibre's for an unrotated, unpitched map (512px tiles). */
function mercatorProject(
  p: LngLat,
  center: maplibregl.LngLat,
  zoom: number,
  cssW: number,
  cssH: number,
  sx: number,
  sy: number,
): [number, number] {
  const world = 512 * Math.pow(2, zoom);
  const mx = (lng: number) => ((lng + 180) / 360) * world;
  const my = (lat: number) =>
    ((1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2) * world;
  const x = mx(p[0]) - mx(center.lng) + cssW / 2;
  const y = my(p[1]) - my(center.lat) + cssH / 2;
  return [x * sx, y * sy];
}

/**
 * Greyscale. `contrast` < 1 compresses towards white, so a black route stands out on
 * a greyed colour map; the mono style is already light, so it only needs the icons greyed.
 */
function toGreyscale(src: HTMLCanvasElement, contrast: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const c = out.getContext("2d")!;
  c.drawImage(src, 0, 0);
  const img = c.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // Compress towards white: darkest map ink ends up mid-grey.
    const v = 255 - (255 - g) * contrast;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  c.putImageData(img, 0, 0);
  return out;
}

type Pt = readonly [number, number];

function tracePath(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

function drawRoute(ctx: CanvasRenderingContext2D, pts: readonly Pt[], k: number, bw: boolean) {
  if (pts.length < 2) return;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  tracePath(ctx, pts);
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = (bw ? 13 : 12) * k;
  ctx.stroke();
  ctx.strokeStyle = bw ? "#000000" : ROUTE_COLOR;
  ctx.lineWidth = (bw ? 7 : 6.5) * k;
  ctx.stroke();
}

function drawEndpoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  letter: string,
  k: number,
  fill: string,
  shape: "circle" | "square",
) {
  const r = 15 * k;
  ctx.beginPath();
  if (shape === "circle") ctx.arc(x, y, r, 0, Math.PI * 2);
  else ctx.rect(x - r, y - r, 2 * r, 2 * r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3.5 * k;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${17 * k}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, x, y + 1 * k);
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500];

function drawDistanceMarkers(
  ctx: CanvasRenderingContext2D,
  o: PrintOptions,
  pts: readonly Pt[],
  project: (p: LngLat) => [number, number],
  k: number,
  ink: string,
) {
  let pagePx = 0;
  for (let i = 1; i < pts.length; i++) pagePx += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const unit = METRES_PER_UNIT[o.units];
  const total = lineDistance(o.line);
  const totalUnits = total / unit;
  if (totalUnits < 1 || pagePx === 0) return;
  const pxPerUnit = pagePx / totalUnits;
  const step = STEPS.find((s) => s * pxPerUnit >= 60 * k) ?? STEPS[STEPS.length - 1];

  ctx.font = `700 ${16 * k}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let n = step; n * unit < total; n += step) {
    const [x, y] = project(pointAlong(o.line, n * unit));
    const label = String(n);
    const w = ctx.measureText(label).width + 12 * k;
    const h = 22 * k;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 4 * k);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 2 * k;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(label, x, y + 1 * k);
  }
}

/** Largest 1/2/5 x 10^n not above `max`. */
function niceFloor(max: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [5, 2, 1]) if (m * p <= max) return m * p;
  return p;
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  left: number,
  bottom: number,
  metresPerPx: number,
  units: Units,
  k: number,
) {
  const target = 240 * k;
  const maxMetres = target * metresPerPx;
  let value: number;
  let label: string;
  let metres: number;
  if (units === "km") {
    if (maxMetres >= 1000) {
      value = niceFloor(maxMetres / 1000);
      metres = value * 1000;
      label = `${value} km`;
    } else {
      value = niceFloor(maxMetres);
      metres = value;
      label = `${value} m`;
    }
  } else {
    const miles = maxMetres / METRES_PER_UNIT.mi;
    if (miles >= 0.5) {
      value = niceFloor(miles);
      metres = value * METRES_PER_UNIT.mi;
      label = `${value} mi`;
    } else {
      value = niceFloor(maxMetres * 3.28084);
      metres = value / 3.28084;
      label = `${value} ft`;
    }
  }
  const w = metres / metresPerPx;
  const h = 10 * k;
  const pad = 10 * k;
  ctx.font = `600 ${16 * k}px ${FONT}`;
  const boxW = w + 2 * pad;
  const boxH = h + 34 * k;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(left, bottom - boxH, boxW, boxH);
  const y = bottom - pad - h;
  // Alternating black/white halves, like a printed map scale.
  ctx.fillStyle = "#000000";
  ctx.fillRect(left + pad, y, w / 2, h);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(left + pad + w / 2, y, w / 2, h);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.5 * k;
  ctx.strokeRect(left + pad, y, w, h);
  ctx.fillStyle = "#000000";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("0", left + pad, y - 5 * k);
  ctx.textAlign = "right";
  ctx.fillText(label, left + pad + w, y - 5 * k);
}

function drawNorthArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, k: number) {
  const r = 26 * k;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fill();
  ctx.lineWidth = 1.5 * k;
  ctx.strokeStyle = "#000000";
  ctx.stroke();
  // Arrow: left half filled, right half outlined.
  const top = cy - 18 * k;
  const base = cy + 8 * k;
  const half = 10 * k;
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx - half, base);
  ctx.lineTo(cx, base - 5 * k);
  ctx.closePath();
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx + half, base);
  ctx.lineTo(cx, base - 5 * k);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 1.2 * k;
  ctx.stroke();
  ctx.fillStyle = "#000000";
  ctx.font = `700 ${12 * k}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", cx, cy + 15 * k);
}

function drawElevation(
  ctx: CanvasRenderingContext2D,
  samples: ElevationSample[],
  units: Units,
  box: { x: number; y: number; w: number; h: number },
  k: number,
  bw: boolean,
) {
  const f = units === "km" ? 1 : 3.28084;
  const eu = units === "km" ? "m" : "ft";
  const unit = METRES_PER_UNIT[units];
  const elev = samples.map((s) => s.elevation * f);
  let lo = Math.min(...elev);
  let hi = Math.max(...elev);
  // Keep flat routes from looking mountainous.
  const minSpan = units === "km" ? 50 : 150;
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const total = samples[samples.length - 1].distance;

  const left = box.x + 70 * k;
  const right = box.x + box.w;
  const top = box.y + 10 * k;
  const bottom = box.y + box.h - 34 * k;
  const X = (d: number) => left + (total ? (d / total) * (right - left) : 0);
  const Y = (e: number) => bottom - ((e - lo) / (hi - lo)) * (bottom - top);

  // Grid + labels
  ctx.font = `500 ${15 * k}px ${FONT}`;
  ctx.fillStyle = "#333333";
  ctx.strokeStyle = "#d0d0d0";
  ctx.lineWidth = 1 * k;
  const eStep = niceFloor((hi - lo) / 3) || 1;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let e = Math.ceil(lo / eStep) * eStep; e <= hi; e += eStep) {
    const y = Y(e);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(e)} ${eu}`, left - 8 * k, y);
  }
  const totalUnits = total / unit;
  const dStep = niceFloor(totalUnits / 5) || 1;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let d = 0; d <= totalUnits + 1e-9; d += dStep) {
    const x = X(d * unit);
    // Leave room for the unit label at the right end of the axis.
    if (right - x < 36 * k) continue;
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, bottom + 5 * k);
    ctx.strokeStyle = "#666666";
    ctx.stroke();
    ctx.fillText(`${Number(d.toFixed(2))}`, x, bottom + 8 * k);
  }
  ctx.textAlign = "right";
  ctx.fillText(units === "km" ? "km" : "mi", right, bottom + 8 * k);

  // Area
  ctx.beginPath();
  ctx.moveTo(X(samples[0].distance), bottom);
  samples.forEach((s, i) => ctx.lineTo(X(s.distance), Y(elev[i])));
  ctx.lineTo(X(total), bottom);
  ctx.closePath();
  ctx.fillStyle = bw ? "rgba(0,0,0,0.18)" : "rgba(70,131,180,0.35)";
  ctx.fill();
  ctx.beginPath();
  samples.forEach((s, i) => (i ? ctx.lineTo(X(s.distance), Y(elev[i])) : ctx.moveTo(X(s.distance), Y(elev[i]))));
  ctx.strokeStyle = bw ? "#000000" : ELEVATION_COLOR;
  ctx.lineWidth = 2.5 * k;
  ctx.lineJoin = "round";
  ctx.stroke();

  // Axis
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.5 * k;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.stroke();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}
