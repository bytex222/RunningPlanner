// Derives src/lib/basemap-style.json from the reference style captured in
// docs/research/reference-style.json (OpenMapTiles schema), re-pointed at
// public/open infrastructure:
//   vector tiles + glyphs + sprite -> OpenFreeMap (OpenMapTiles schema)
//   satellite                      -> Esri World Imagery
//   DEM (hillshade / contours)     -> AWS Terrain Tiles (terrarium), wired at runtime via maplibre-contour
// Run: node scripts/build-basemap-style.mjs
import { readFileSync, writeFileSync } from "node:fs";

let ref = JSON.parse(readFileSync("docs/research/reference-style.json", "utf8"));
if (typeof ref === "string") ref = JSON.parse(ref);

const FONT_MAP = {
  "Robonoto Regular": "Noto Sans Regular",
  "Robonoto Medium": "Noto Sans Bold",
  "Robonoto Bold": "Noto Sans Bold",
  "Robonoto Italic": "Noto Sans Italic",
  "Robonoto Condensed Italic": "Noto Sans Italic",
};

// App-specific or private-infrastructure layers we don't carry over.
const DROP = new Set(["natural_earth", "polar-ice"]);
const firstAppLayer = ref.layers.findIndex((l) => l.id === "search");
// Source-layers OpenFreeMap's planet tiles provide (from its TileJSON); the reference's own
// tiles add a few more (e.g. bathymetry) that we have to drop.
const OFM_LAYERS = new Set("aerodrome_label,aeroway,boundary,building,housenumber,landcover,landuse,mountain_peak,park,place,poi,transportation,transportation_name,water,water_name,waterway".split(","));
const basemapLayers = ref.layers
  .slice(0, firstAppLayer)
  .filter((l) => !DROP.has(l.id) && (l.source !== "openmaptiles" || OFM_LAYERS.has(l["source-layer"])));

/** Deep-replace strings inside style expressions. */
function mapStrings(v, fn) {
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapStrings(x, fn)]));
  return typeof v === "string" ? fn(v) : v;
}

const layers = [];
for (const src of basemapLayers) {
  const l = structuredClone(src);
  if (l.layout?.["text-font"]) l.layout["text-font"] = mapStrings(l.layout["text-font"], (s) => FONT_MAP[s] ?? s);

  // Shields: reference sprite uses default_N / us-highway-N; OpenFreeMap uses road_N / us-highway_N.
  if (l.id === "road_shield" || l.id === "us_state_shield") {
    l.layout["icon-image"] = ["concat", "road_", ["to-string", ["min", 6, ["max", 1, ["get", "ref_length"]]]]];
  }
  if (l.id === "us_highway_shield" || l.id === "interstate_shield") {
    l.layout["icon-image"] = ["concat", ["get", "network"], "_", ["to-string", ["min", 3, ["max", 1, ["get", "ref_length"]]]]];
  }
  // wetland_16/32/64 fill patterns are generated at runtime (src/lib/terrain.ts: makeWetlandPattern).
  layers.push(l);

  // Imperial contour duplicates (reference switches the contour source with units).
  if (l.id === "contours" || l.id === "contours-text") {
    const ft = structuredClone(l);
    ft.id = `${l.id}-ft`;
    ft.source = "ctft";
    if (ft.layout["text-field"]) ft.layout["text-field"] = ["concat", ["number-format", ["get", "ele"], {}], "ft"];
    layers.push(ft);
  }
}

// Satellite imagery sits above land/water fills but under roads and labels (hybrid look).
const firstRoad = layers.findIndex((l) => l.id === "tunnel_construction");
layers.splice(firstRoad, 0, {
  id: "satellite",
  type: "raster",
  source: "esri",
  layout: { visibility: "none" },
  paint: { "raster-fade-duration": 0 },
});

const style = {
  version: 8,
  name: "Running Planner (derived from reference OpenMapTiles style)",
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
  sources: {
    openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    esri: {
      type: "raster",
      tiles: ["https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
    },
    // Tile URLs below are placeholders; src/lib/terrain.ts swaps in maplibre-contour protocol URLs.
    dem: { type: "raster-dem", encoding: "terrarium", tileSize: 256, maxzoom: 13, tiles: ["dem://{z}/{x}/{y}"] },
    ctm: { type: "vector", maxzoom: 15, tiles: ["contour-m://{z}/{x}/{y}"] },
    ctft: { type: "vector", maxzoom: 15, tiles: ["contour-ft://{z}/{x}/{y}"] },
  },
  layers,
};

writeFileSync("src/lib/basemap-style.json", JSON.stringify(style, null, 1) + "\n");
console.log(`wrote src/lib/basemap-style.json — ${layers.length} layers`);
