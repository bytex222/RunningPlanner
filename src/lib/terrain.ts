import * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import mlcontour from "maplibre-contour";
import baseStyle from "@/lib/basemap-style.json";
// Path paint the reference switches to in terrain mode (wider, dashed trails); captured from its live style.
import terrainPaint from "@/lib/terrain-paint.json";

/**
 * Hillshade + contour lines from AWS Terrain Tiles (terrarium encoding, public open data),
 * generated client-side by maplibre-contour — the same approach the reference uses.
 */
let demSource: InstanceType<typeof mlcontour.DemSource> | null = null;

function getDemSource() {
  if (!demSource) {
    demSource = new mlcontour.DemSource({
      url: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
      encoding: "terrarium",
      maxzoom: 13,
      worker: true,
    });
    demSource.setupMaplibre(maplibregl);
  }
  return demSource;
}

// Thresholds copied from the reference contour sources: zoom -> [minor interval, major interval].
const METRIC: Record<number, [number, number]> = { 10: [100, 500], 12: [50, 200], 13: [20, 100], 14: [10, 50], 15: [5, 20] };
const IMPERIAL: Record<number, [number, number]> = { 10: [200, 1000], 12: [100, 500], 13: [50, 200], 14: [20, 100], 15: [10, 50] };

/** The basemap style with DEM/contour sources bound to maplibre-contour protocols. */
export function getBasemapStyle(): StyleSpecification {
  const dem = getDemSource();
  const style = structuredClone(baseStyle) as unknown as StyleSpecification;
  const contour = (multiplier: number, thresholds: Record<number, [number, number]>) =>
    dem.contourProtocolUrl({
      multiplier,
      thresholds,
      overzoom: 1,
      contourLayer: "contours",
      elevationKey: "ele",
      levelKey: "level",
    });
  Object.assign(style.sources.dem, { tiles: [dem.sharedDemProtocolUrl] });
  Object.assign(style.sources.ctm, { tiles: [contour(1, METRIC)] });
  Object.assign(style.sources.ctft, { tiles: [contour(3.28084, IMPERIAL)] });
  return style;
}

export type BasemapMode = "roads" | "terrain" | "satellite";

/** Toggle the terrain / satellite layers of the basemap style. */
export function applyBasemapMode(map: maplibregl.Map, mode: BasemapMode, units: "km" | "mi") {
  const vis = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  const terrain = mode === "terrain";
  vis("hillshading", terrain);
  vis("contours", terrain && units === "km");
  vis("contours-text", terrain && units === "km");
  vis("contours-ft", terrain && units === "mi");
  vis("contours-text-ft", terrain && units === "mi");
  vis("satellite", mode === "satellite");

  const layers = (baseStyle as unknown as StyleSpecification).layers;
  for (const [id, props] of Object.entries(terrainPaint as Record<string, Record<string, unknown>>)) {
    if (!map.getLayer(id)) continue;
    const roads = (layers.find((l) => l.id === id) as { paint?: Record<string, unknown> } | undefined)?.paint ?? {};
    for (const [k, v] of Object.entries(props)) {
      const want = terrain ? v : roads[k];
      if (JSON.stringify(map.getPaintProperty(id, k as never)) !== JSON.stringify(want)) {
        map.setPaintProperty(id, k as never, (want ?? null) as never);
      }
    }
  }
}

/**
 * Our own light marsh-tuft fill pattern for the style's wetland_16 / wetland_32 / wetland_64 images
 * (tile sizes for low / mid / high zoom). Drawn on a canvas so no third-party sprite art is used.
 */
export function makeWetlandPattern(id: string): ImageData | null {
  const m = /^wetland_(16|32|64)$/.exec(id);
  if (!m) return null;
  const size = Number(m[1]);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const s = size / 16;
  ctx.strokeStyle = "hsla(160, 30%, 40%, 0.45)";
  ctx.lineWidth = Math.max(1, s * 0.6);
  ctx.lineCap = "round";
  // Two offset tufts per tile so the repeat reads as a scatter rather than a grid.
  const tuft = (x: number, y: number) => {
    ctx.beginPath();
    ctx.moveTo(x - 2.5 * s, y);
    ctx.lineTo(x + 2.5 * s, y);
    for (const dx of [-1.5, 0, 1.5]) {
      ctx.moveTo(x + dx * s, y);
      ctx.lineTo(x + dx * 1.4 * s, y - (dx === 0 ? 3 : 2.2) * s);
    }
    ctx.stroke();
  };
  tuft(4 * s, 6 * s);
  tuft(12 * s, 14 * s);
  return ctx.getImageData(0, 0, size, size);
}

/** Supply images the OpenFreeMap sprite lacks: our wetland patterns, otherwise an empty 1px image. */
export function handleMissingImages(map: maplibregl.Map) {
  map.on("styleimagemissing", (e: { id: string }) => {
    if (map.hasImage(e.id)) return;
    const pattern = makeWetlandPattern(e.id);
    map.addImage(e.id, pattern ?? { width: 1, height: 1, data: new Uint8Array(4) });
  });
}
