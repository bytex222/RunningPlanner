import type { LngLat, RoutingMode, Waypoint } from "@/types/route";

const MODE_CODE: Record<RoutingMode, string> = { foot: "f", bike: "b", car: "c", manual: "m" };
const CODE_MODE: Record<string, RoutingMode> = { f: "foot", b: "bike", c: "car", m: "manual" };

/** Compact URL-safe form: "f53.47928,-113.55099;b53.44651,-113.4823" (mode, lat, lng). */
export function encodeRoute(waypoints: Waypoint[]): string {
  return waypoints
    .map((w) => `${MODE_CODE[w.mode]}${w.position[1].toFixed(5)},${w.position[0].toFixed(5)}`)
    .join(";");
}

export function decodeRoute(s: string): { position: LngLat; mode: RoutingMode }[] {
  const out: { position: LngLat; mode: RoutingMode }[] = [];
  for (const part of s.split(";")) {
    const m = /^([fbcm])(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(part.trim());
    if (!m) continue;
    const lat = Number(m[2]);
    const lng = Number(m[3]);
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    out.push({ position: [lng, lat], mode: CODE_MODE[m[1]] });
  }
  return out;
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
}

export function toSavedRoute(waypoints: Waypoint[], name: string): SavedRoute {
  return { version: 1, name, waypoints: waypoints.map((w) => ({ position: w.position, mode: w.mode })) };
}

export function parseSavedRoute(text: string): { position: LngLat; mode: RoutingMode }[] | null {
  try {
    const json = JSON.parse(text) as Partial<SavedRoute>;
    if (!Array.isArray(json.waypoints)) return null;
    return json.waypoints
      .filter(
        (w) =>
          Array.isArray(w?.position) &&
          typeof w.position[0] === "number" &&
          typeof w.position[1] === "number" &&
          w.mode in MODE_CODE,
      )
      .map((w) => ({ position: [w.position[0], w.position[1]] as LngLat, mode: w.mode }));
  } catch {
    return null;
  }
}

export function downloadText(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
