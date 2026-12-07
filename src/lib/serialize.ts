import type { LngLat, RoutingMode, Waypoint } from "@/types/route";

const MODE_CODE: Record<RoutingMode, string> = { foot: "f", bike: "b", car: "c", manual: "m" };
const CODE_MODE: Record<string, RoutingMode> = { f: "foot", b: "bike", c: "car", m: "manual" };

/**
 * Compact URL-safe form: "f53.47928,-113.55099;b53.44651,-113.4823" (mode, lat, lng).
 * A trailing ";ob" marks an out-and-back route.
 */
export function encodeRoute(waypoints: Waypoint[], outAndBack = false): string {
  const s = waypoints
    .map((w) => `${MODE_CODE[w.mode]}${w.position[1].toFixed(5)},${w.position[0].toFixed(5)}`)
    .join(";");
  return outAndBack ? `${s};ob` : s;
}

export function decodeRoute(s: string): { points: { position: LngLat; mode: RoutingMode }[]; outAndBack: boolean } {
  const out: { position: LngLat; mode: RoutingMode }[] = [];
  let outAndBack = false;
  for (const part of s.split(";")) {
    if (part.trim() === "ob") {
      outAndBack = true;
      continue;
    }
    const m = /^([fbcm])(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(part.trim());
    if (!m) continue;
    const lat = Number(m[2]);
    const lng = Number(m[3]);
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    out.push({ position: [lng, lat], mode: CODE_MODE[m[1]] });
  }
  return { points: out, outAndBack };
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

export function toGpx(line: LngLat[], name: string, elevations?: (number | undefined)[]): string {
  const pts = line
    .map((p, i) => {
      const ele = elevations?.[i];
      return `      <trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}">${
        ele !== undefined ? `<ele>${ele.toFixed(1)}</ele>` : ""
      }</trkpt>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Running Planner" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

export interface SavedRoute {
  version: 1;
  name: string;
  waypoints: { position: LngLat; mode: RoutingMode }[];
  outAndBack?: boolean;
}

export function toSavedRoute(waypoints: Waypoint[], name: string, outAndBack = false): SavedRoute {
  return {
    version: 1,
    name,
    waypoints: waypoints.map((w) => ({ position: w.position, mode: w.mode })),
    ...(outAndBack ? { outAndBack: true } : {}),
  };
}

export function parseSavedRoute(
  text: string,
): { points: { position: LngLat; mode: RoutingMode }[]; outAndBack: boolean } | null {
  try {
    const json = JSON.parse(text) as Partial<SavedRoute>;
    if (!Array.isArray(json.waypoints)) return null;
    const points = json.waypoints
      .filter(
        (w) =>
          Array.isArray(w?.position) &&
          typeof w.position[0] === "number" &&
          typeof w.position[1] === "number" &&
          w.mode in MODE_CODE,
      )
      .map((w) => ({ position: [w.position[0], w.position[1]] as LngLat, mode: w.mode }));
    return { points, outAndBack: json.outAndBack === true };
  } catch {
    return null;
  }
}

/** True when the text looks like a GPX document. */
export const looksLikeGpx = (name: string, text: string) => /\.gpx$/i.test(name) || /<gpx[\s>]/i.test(text);

/**
 * Read the geometry from a GPX file: all track points, or failing that route
 * points, or failing that waypoints. Returns null when nothing usable is found.
 */
export function parseGpx(text: string): LngLat[] | null {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return null;
  for (const tag of ["trkpt", "rtept", "wpt"]) {
    const out: LngLat[] = [];
    for (const el of Array.from(doc.getElementsByTagNameNS("*", tag))) {
      const lat = Number(el.getAttribute("lat"));
      const lon = Number(el.getAttribute("lon"));
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      if (el.getAttribute("lat") === null || el.getAttribute("lon") === null) continue;
      out.push([lon, lat]);
    }
    if (out.length) return out;
  }
  return null;
}

export function downloadText(filename: string, text: string, mime: string) {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
