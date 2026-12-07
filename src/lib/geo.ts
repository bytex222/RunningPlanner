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
 * Distance label as shown in the reference badge:
 * 0 -> "0", <10 -> 2 decimals ("8.49"), <100 -> 1 decimal ("52.5"), else integer.
 * Trailing zeros are trimmed ("13.70" -> "13.7").
 */
export function formatDistanceValue(metres: number, units: Units): string {
  const v = metres / METRES_PER_UNIT[units];
  if (v === 0) return "0";
  const decimals = v < 10 ? 2 : v < 100 ? 1 : 0;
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
