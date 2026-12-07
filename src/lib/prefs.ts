import type { MapStyleId, RoutingMode, Units } from "@/types/route";

/** User settings that survive reloads, stored in a first-party cookie. */
export interface Prefs {
  units: Units;
  showMarkers: boolean;
  mapStyle: MapStyleId;
  mode: RoutingMode;
  elevationOpen: boolean;
}

const COOKIE = "rp_prefs";
const MAX_AGE = 60 * 60 * 24 * 365; // one year

const UNITS: readonly Units[] = ["km", "mi"];
const STYLES: readonly MapStyleId[] = ["roads", "terrain", "satellite"];
const MODES: readonly RoutingMode[] = ["foot", "bike", "car", "manual"];

/** Read saved settings; anything missing or invalid is left out. */
export function loadPrefs(): Partial<Prefs> {
  if (typeof document === "undefined") return {};
  const raw = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return {};
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(decodeURIComponent(raw));
  } catch {
    return {};
  }
  if (!v || typeof v !== "object") return {};
  const out: Partial<Prefs> = {};
  if (UNITS.includes(v.units as Units)) out.units = v.units as Units;
  if (STYLES.includes(v.mapStyle as MapStyleId)) out.mapStyle = v.mapStyle as MapStyleId;
  if (MODES.includes(v.mode as RoutingMode)) out.mode = v.mode as RoutingMode;
  if (typeof v.showMarkers === "boolean") out.showMarkers = v.showMarkers;
  if (typeof v.elevationOpen === "boolean") out.elevationOpen = v.elevationOpen;
  return out;
}

export function savePrefs(p: Prefs) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(p))}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax${secure}`;
}
