import type { LngLat, RouteLeg, Units } from "@/types/route";

const R = 6371008.8; // mean earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineDistance(coords: LngLat[]): number {
  let d = 0;
  for (let i = 1; i < coords.length; i++) d += haversine(coords[i - 1], coords[i]);
  return d;
}

/** Concatenate leg geometries into one line without duplicate joints. */
export function flattenLegs(legs: RouteLeg[]): LngLat[] {
  const out: LngLat[] = [];
  for (const leg of legs) {
    for (let i = 0; i < leg.coordinates.length; i++) {
      if (i === 0 && out.length) continue;
      out.push(leg.coordinates[i]);
    }
  }
  return out;
}

export function totalDistance(legs: RouteLeg[]): number {
  return legs.reduce((s, l) => s + l.distance, 0);
}

export const METRES_PER_UNIT: Record<Units, number> = { km: 1000, mi: 1609.344 };

/**
 * Distance label as shown in the reference badge ("8.49", "13.67", "52.5"):
 * 0 -> "0", <100 -> 2 decimals, <1000 -> 1 decimal, else integer; trailing zeros trimmed.
 */
export function formatDistanceValue(metres: number, units: Units): string {
  const v = metres / METRES_PER_UNIT[units];
  if (v === 0) return "0";
  const decimals = v < 100 ? 2 : v < 1000 ? 1 : 0;
  return String(Number(v.toFixed(decimals)));
}

/** Interpolate the point at `target` metres along `coords`. */
export function pointAlong(coords: LngLat[], target: number): LngLat {
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const seg = haversine(coords[i - 1], coords[i]);
    if (acc + seg >= target) {
      const t = seg === 0 ? 0 : (target - acc) / seg;
      return [
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t,
      ];
    }
    acc += seg;
  }
  return coords[coords.length - 1];
}

/**
 * Distance markers along the line. Interval grows with route length so labels
 * don't crowd: 1 unit, or 5 units once the route exceeds 20 units, etc.
 */
export function distanceMarkers(
  coords: LngLat[],
  units: Units,
  intervalUnits?: number,
): { position: LngLat; label: string }[] {
  if (coords.length < 2) return [];
  const total = lineDistance(coords);
  const unit = METRES_PER_UNIT[units];
  const totalUnits = total / unit;
  const step = intervalUnits ?? (totalUnits > 100 ? 10 : totalUnits > 20 ? 5 : 1);
  const out: { position: LngLat; label: string }[] = [];
  for (let k = step; k * unit < total; k += step) {
    out.push({ position: pointAlong(coords, k * unit), label: String(k) });
  }
  return out;
}

/** Douglas-free uniform resampling to at most `n` points (keeps endpoints). */
export function resample(coords: LngLat[], n: number): { position: LngLat; distance: number }[] {
  const total = lineDistance(coords);
  if (coords.length < 2 || total === 0) return coords.slice(0, 1).map((p) => ({ position: p, distance: 0 }));
  const out: { position: LngLat; distance: number }[] = [];
  for (let i = 0; i < n; i++) {
    const d = (total * i) / (n - 1);
    out.push({ position: pointAlong(coords, d), distance: d });
  }
  return out;
}

export function bounds(coords: LngLat[]): [LngLat, LngLat] | null {
  if (!coords.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of coords) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [[w, s], [e, n]];
}

/**
 * Douglas–Peucker simplification with a tolerance in metres (local
 * equirectangular projection, accurate enough at route scale). Keeps endpoints.
 */
export function simplify(coords: LngLat[], toleranceM: number): LngLat[] {
  if (coords.length < 3) return coords.slice();
  const lat0 = rad(coords[0][1]);
  const kx = R * rad(1) * Math.cos(lat0);
  const ky = R * rad(1);
  const xy = coords.map(([x, y]) => [x * kx, y * ky] as const);
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const tol2 = toleranceM * toleranceM;
  const stack: [number, number][] = [[0, coords.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const [ax, ay] = xy[s];
    const [bx, by] = xy[e];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = xy[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = px - (ax + t * dx);
      const ey = py - (ay + t * dy);
      const d = ex * ex + ey * ey;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tol2) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

/** Simplify until there are at most `maxPoints`, doubling the tolerance from `startM`. */
export function simplifyTo(coords: LngLat[], maxPoints: number, startM = 5): LngLat[] {
  let tol = startM;
  let out = simplify(coords, tol);
  while (out.length > maxPoints && tol < 1e6) {
    tol *= 2;
    out = simplify(coords, tol);
  }
  return out;
}
