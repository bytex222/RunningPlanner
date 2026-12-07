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

/**
 * Route a single leg. Falls back to a straight line if routing fails.
 * The snapped geometry is bracketed with the exact clicked points so the line
 * visually reaches each waypoint marker.
 */
export async function routeLeg(
  a: LngLat,
  b: LngLat,
  mode: RoutingMode,
  signal?: AbortSignal,
): Promise<RouteLeg> {
  if (mode === "manual") return straightLeg(a, b);
  const url = `${PROFILE_URL[mode]}/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&steps=false`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`routing ${res.status}`);
    const json = await res.json();
    const route = json.routes?.[0];
    if (!route) throw new Error("no route");
    const coords = route.geometry.coordinates as LngLat[];
    const full: LngLat[] = [a, ...coords, b];
    const connectors = haversine(a, coords[0]) + haversine(coords[coords.length - 1], b);
    return { coordinates: full, distance: route.distance + connectors, mode };
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    return straightLeg(a, b);
  }
}
