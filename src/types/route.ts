/** [longitude, latitude] — MapLibre/GeoJSON order. */
export type LngLat = [number, number];

export type RoutingMode = "foot" | "bike" | "car" | "manual";

export type Units = "km" | "mi";

export type MapStyleId = "roads" | "terrain" | "satellite";

/** A user-placed control point. */
export interface Waypoint {
  id: string;
  position: LngLat;
  /** Routing mode used for the leg that ARRIVES at this waypoint (ignored for the first). */
  mode: RoutingMode;
}

/**
 * A routed segment between waypoint i and i+1.
 * `coordinates` includes both endpoints (snapped geometry when routed).
 */
export interface RouteLeg {
  coordinates: LngLat[];
  /** metres */
  distance: number;
  mode: RoutingMode;
}

export interface RouteState {
  waypoints: Waypoint[];
  legs: RouteLeg[];
}

export interface ElevationSample {
  /** distance along route in metres */
  distance: number;
  /** elevation in metres */
  elevation: number;
  position: LngLat;
}

export interface ElevationStats {
  /** metres */
  gain: number;
  /** metres */
  loss: number;
}

export interface SearchResult {
  id: string;
  /** Primary name, e.g. "Hawrelak Park" */
  name: string;
  /** Full single-line label, e.g. "Hawrelak Park, Edmonton, AB, CAN" */
  label: string;
  position: LngLat;
  /** [west, south, east, north] if the place has an extent */
  bbox?: [number, number, number, number];
}
