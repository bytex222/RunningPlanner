import type { LngLat, RouteLeg, RoutingMode } from "@/types/route";
import { haversine } from "@/lib/geo";

/**
 * Public OSRM instances run by FOSSGIS (routing.openstreetmap.de).
 * Fair-use: one request per leg, no bulk use.
 */
const PROFILE_URL: Record<Exclude<RoutingMode, "manual">, string> = {
  foot: "https://routing.openstreetmap.de/routed-foot/route/v1/foot",
  bike: "https://routing.openstreetmap.de/routed-bike/route/v1/bike",
  car: "https://routing.openstreetmap.de/routed-car/route/v1/driving",
};

export function straightLeg(a: LngLat, b: LngLat): RouteLeg {
  return { coordinates: [a, b], distance: haversine(a, b), mode: "manual" };
}

/** OSRM answers that mean "these points can't be routed": retrying won't help. */
const NO_ROUTE_CODES = new Set(["NoRoute", "NoSegment"]);

/**
 * Route a single leg. The snapped geometry is bracketed with the exact clicked
 * points so the line visually reaches each waypoint marker.
 *
 * When the points genuinely can't be routed this resolves to a straight leg.
 * When the service itself fails (network error, 5xx, rate limit) it rejects,
 * so the caller can show a placeholder and retry later instead of keeping a
 * straight line for good.
 */
export async function routeLeg(
  a: LngLat,
  b: LngLat,
  mode: RoutingMode,
  signal?: AbortSignal,
): Promise<RouteLeg> {
  if (mode === "manual") return straightLeg(a, b);
  const url = `${PROFILE_URL[mode]}/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&steps=false`;
  const res = await fetch(url, { signal });
  const json = await res.json().catch(() => null);
  if (NO_ROUTE_CODES.has(json?.code)) return straightLeg(a, b);
  if (!res.ok) throw new Error(`routing ${res.status}`);
  const route = json?.routes?.[0];
  const coords = route?.geometry?.coordinates as LngLat[] | undefined;
  if (!coords?.length) return straightLeg(a, b);
  const full: LngLat[] = [a, ...coords, b];
  const connectors = haversine(a, coords[0]) + haversine(coords[coords.length - 1], b);
  return { coordinates: full, distance: route.distance + connectors, mode };
}
