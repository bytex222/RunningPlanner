import type { ElevationSample, ElevationStats, LngLat } from "@/types/route";
import { resample } from "@/lib/geo";

const SAMPLES = 200;

// ---------- primary: AWS Terrain Tiles (terrarium PNG, public open data, no quota) ----------

const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const TILE_SIZE = 256;
const MAX_ZOOM = 13; // same max zoom the hillshade DEM source uses
const MIN_ZOOM = 8;
const MAX_TILES = 48; // drop zoom for very long routes so one profile never needs more tiles than this
const CACHE_LIMIT = 256;

const tileCache = new Map<string, Promise<Uint8ClampedArray>>();

function tileXY(p: LngLat, z: number) {
  const n = 2 ** z;
  const lat = Math.max(-85.0511, Math.min(85.0511, p[1])) * (Math.PI / 180);
  const x = ((p[0] + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
  return { x, y };
}

async function decodePng(blob: Blob): Promise<Uint8ClampedArray> {
  // Avoid colour management/premultiplication, which would corrupt the encoded heights.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(bmp.width, bmp.height)
      : Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) throw new Error("Canvas 2D unavailable");
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
}

// Tiles are shared between callers, so their fetches are never aborted; callers check their own signal.
function loadTile(z: number, x: number, y: number): Promise<Uint8ClampedArray> {
  const key = `${z}/${x}/${y}`;
  const hit = tileCache.get(key);
  if (hit) {
    // Refresh recency for the simple LRU below.
    tileCache.delete(key);
    tileCache.set(key, hit);
    return hit;
  }
  const url = TILE_URL.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  const p = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`tile ${res.status}`);
      return res.blob();
    })
    .then(decodePng);
  p.catch(() => tileCache.delete(key)); // never cache failures
  tileCache.set(key, p);
  while (tileCache.size > CACHE_LIMIT) tileCache.delete(tileCache.keys().next().value as string);
  return p;
}

function heightAt(data: Uint8ClampedArray, px: number, py: number) {
  const i = (Math.min(TILE_SIZE - 1, Math.max(0, py)) * TILE_SIZE + Math.min(TILE_SIZE - 1, Math.max(0, px))) * 4;
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
}

/** Bilinear sample inside one tile (edges clamp rather than reaching into neighbours). */
function bilinear(data: Uint8ClampedArray, fx: number, fy: number) {
  const x = fx * TILE_SIZE - 0.5;
  const y = fy * TILE_SIZE - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const a = heightAt(data, x0, y0);
  const b = heightAt(data, x0 + 1, y0);
  const c = heightAt(data, x0, y0 + 1);
  const d = heightAt(data, x0 + 1, y0 + 1);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

async function sampleTerrarium(points: LngLat[], signal?: AbortSignal): Promise<number[]> {
  let z = MAX_ZOOM;
  const tilesAt = (zoom: number) =>
    new Set(points.map((p) => {
      const { x, y } = tileXY(p, zoom);
      return `${Math.floor(x)}/${Math.floor(y)}`;
    })).size;
  while (z > MIN_ZOOM && tilesAt(z) > MAX_TILES) z--;

  return Promise.all(
    points.map(async (p) => {
      const { x, y } = tileXY(p, z);
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      const data = await loadTile(z, tx, ty);
      signal?.throwIfAborted();
      return bilinear(data, x - tx, y - ty);
    }),
  );
}

// ---------- fallback: Open-Meteo elevation API (Copernicus DEM; shared daily quota) ----------

const MAX_PER_REQUEST = 100;

async function sampleOpenMeteo(points: LngLat[], signal?: AbortSignal): Promise<number[]> {
  const elevations: number[] = [];
  for (let i = 0; i < points.length; i += MAX_PER_REQUEST) {
    const chunk = points.slice(i, i + MAX_PER_REQUEST);
    const lat = chunk.map((p) => p[1].toFixed(5)).join(",");
    const lng = chunk.map((p) => p[0].toFixed(5)).join(",");
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`, { signal });
    if (!res.ok) throw new Error(`elevation ${res.status}`);
    const json = (await res.json()) as { elevation: number[] };
    elevations.push(...json.elevation);
  }
  return elevations;
}

/** Sample elevation along a line: terrain tiles first, Open-Meteo if those fail. */
export async function fetchElevationProfile(
  coords: LngLat[],
  signal?: AbortSignal,
): Promise<ElevationSample[]> {
  if (coords.length < 2) return [];
  const pts = resample(coords, SAMPLES);
  const positions = pts.map((p) => p.position);
  let elevations: number[];
  try {
    elevations = await sampleTerrarium(positions, signal);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    elevations = await sampleOpenMeteo(positions, signal);
  }
  return pts.map((p, i) => ({ distance: p.distance, position: p.position, elevation: Math.round(elevations[i] * 10) / 10 }));
}

/** Total ascent / descent with a small hysteresis to ignore DEM noise. */
export function elevationStats(samples: ElevationSample[], threshold = 1): ElevationStats {
  let gain = 0;
  let loss = 0;
  if (!samples.length) return { gain, loss };
  let ref = samples[0].elevation;
  for (const s of samples) {
    const diff = s.elevation - ref;
    if (Math.abs(diff) >= threshold) {
      if (diff > 0) gain += diff;
      else loss -= diff;
      ref = s.elevation;
    }
  }
  return { gain, loss };
}

/** Percent grade at sample index i (centered difference). */
export function gradeAt(samples: ElevationSample[], i: number): number {
  const a = samples[Math.max(0, i - 1)];
  const b = samples[Math.min(samples.length - 1, i + 1)];
  const run = b.distance - a.distance;
  return run > 0 ? ((b.elevation - a.elevation) / run) * 100 : 0;
}
