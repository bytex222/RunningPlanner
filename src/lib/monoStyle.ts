import type { Map as MlMap } from "maplibre-gl";

/**
 * Print-mono restyle of the basemap: white land, grey water with a dark shoreline, stippled parks,
 * roads as black casings with white fill, dark dashed paths, black labels on white halos.
 * Applied to the off-screen print map only, after applyBasemapMode.
 */

const INK = "#1a1a1a";
const WATER = "#d2d2d2";
const SHORE = "#4a4a4a";

/** Stipple used for parks and woods: one dot per tile, offset rows. */
function stipple(): ImageData | null {
  const size = 12;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#8c8c8c";
  for (const [x, y] of [[3, 3], [9, 9]]) {
    ctx.beginPath();
    ctx.arc(x, y, 1, 0, Math.PI * 2);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, size, size);
}

export function applyMonoStyle(map: MlMap) {
  const paint = (id: string, prop: string, value: unknown) => {
    if (map.getLayer(id)) map.setPaintProperty(id, prop as never, value as never);
  };
  const hide = (id: string) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
  };

  if (!map.hasImage("mono-stipple")) {
    const img = stipple();
    if (img) map.addImage("mono-stipple", img, { pixelRatio: 2 });
  }

  for (const layer of map.getStyle().layers) {
    const { id, type } = layer;
    if (type === "symbol") {
      paint(id, "text-color", /water|waterway/.test(id) ? "#333333" : INK);
      paint(id, "text-halo-color", "#ffffff");
      paint(id, "text-halo-width", 1.5);
      paint(id, "text-halo-blur", 0);
      // Colour sprite icons (POIs, shields) are greyed by the final pass; keep them light.
      paint(id, "icon-opacity", 0.6);
      continue;
    }
    if (type !== "line") continue;
    if (/^(road|bridge|tunnel)_/.test(id)) {
      const tunnel = id.startsWith("tunnel_");
      if (/path_pedestrian/.test(id) && !id.endsWith("_casing")) {
        // Running paths: the thing runners most need to see.
        paint(id, "line-color", tunnel ? "#777777" : "#2a2a2a");
      } else if (/rail/.test(id)) {
        paint(id, "line-color", "#555555");
      } else if (/construction/.test(id)) {
        paint(id, "line-color", "#dddddd");
      } else if (id.endsWith("_casing")) {
        paint(id, "line-color", id === "bridge_path_pedestrian_casing" ? "#ffffff" : tunnel ? "#9a9a9a" : "#3c3c3c");
      } else {
        // Major roads get a pale grey fill so they read as more important than residential streets.
        paint(id, "line-color", /motorway|trunk/.test(id) ? "#d0d0d0" : /primary/.test(id) ? "#ececec" : "#ffffff");
      }
    }
  }

  paint("background", "background-color", "#ffffff");
  paint("landuse_residential", "fill-color", "#f6f6f6");
  paint("landuse_building", "fill-color", "#e8e8e8");
  paint("building", "fill-color", "#e4e4e4");
  paint("building", "fill-outline-color", "#b8b8b8");
  paint("park", "fill-pattern", "mono-stipple");
  paint("park", "fill-opacity", 1);
  paint("landcover", "fill-color", "#f2f2f2");
  paint("landcover", "fill-opacity", 1);
  paint("landuse", "fill-color", "#f4f4f4");
  ["wetland_pattern_lo", "wetland_pattern_med", "wetland_pattern_hi", "tree"].forEach(hide);
  paint("pitch_outlne", "line-color", "#bbbbbb");

  paint("water", "fill-color", WATER);
  paint("waterway_river", "line-color", SHORE);
  paint("waterway_other", "line-color", "#777777");
  paint("pier_fill", "fill-color", "#ffffff");
  paint("pier_line", "line-color", "#ffffff");
  paint("aeroway_fill", "fill-color", "#eeeeee");
  paint("aeroway_runway", "line-color", "#bbbbbb");
  paint("aeroway_taxiway", "line-color", "#bbbbbb");
  paint("road_area_pattern", "fill-color", "#ffffff");
  paint("ferries", "line-color", "#888888");
  paint("boundary_2", "line-color", "#777777");
  paint("boundary_3", "line-color", "#999999");

  // Shoreline: the water fill has no outline of its own.
  if (map.getLayer("water") && !map.getLayer("mono-shoreline")) {
    const water = map.getLayer("water")!;
    map.addLayer(
      {
        id: "mono-shoreline",
        type: "line",
        source: water.source as string,
        "source-layer": water.sourceLayer,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": SHORE, "line-width": 0.8 },
      },
      "pier_fill",
    );
  }

  // Terrain: neutral hillshade, kept light so the route dominates; contours in mid grey.
  paint("hillshading", "hillshade-shadow-color", "#000000");
  paint("hillshading", "hillshade-highlight-color", "#ffffff");
  paint("hillshading", "hillshade-accent-color", "#000000");
  for (const id of ["contours", "contours-ft"]) paint(id, "line-color", "#8f8f8f");
  for (const id of ["contours-text", "contours-text-ft"]) {
    paint(id, "text-color", "#666666");
    paint(id, "text-halo-color", "#ffffff");
  }
}
