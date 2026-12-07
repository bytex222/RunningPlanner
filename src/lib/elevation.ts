import type { ElevationSample, ElevationStats, LngLat } from "@/types/route";
import { resample } from "@/lib/geo";

const MAX_PER_REQUEST = 100; // Open-Meteo elevation API limit
const SAMPLES = 200;

/** Sample elevation along a line using the Open-Meteo elevation API (Copernicus DEM). */
export async function fetchElevationProfile(
  coords: LngLat[],
  signal?: AbortSignal,
): Promise<ElevationSample[]> {
  if (coords.length < 2) return [];
  const pts = resample(coords, SAMPLES);
  const elevations: number[] = [];
  for (let i = 0; i < pts.length; i += MAX_PER_REQUEST) {
    const chunk = pts.slice(i, i + MAX_PER_REQUEST);
    const lat = chunk.map((p) => p.position[1].toFixed(5)).join(",");
    const lng = chunk.map((p) => p.position[0].toFixed(5)).join(",");
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`,
      { signal },
    );
    if (!res.ok) throw new Error(`elevation ${res.status}`);
    const json = (await res.json()) as { elevation: number[] };
    elevations.push(...json.elevation);
  }
  return pts.map((p, i) => ({ distance: p.distance, position: p.position, elevation: elevations[i] }));
}

/** Total ascent / descent with a small hysteresis to ignore DEM noise. */
export function elevationStats(samples: ElevationSample[], threshold = 1): ElevationStats {
  let gain = 0;
  let loss = 0;
  if (!samples.length) return { gain, loss };
  let ref = samples[0].elevation;
  for (const s of samples) {
    const diff = s.elevation - ref;
    if (Math.abs(diff) >= threshold) {
      if (diff > 0) gain += diff;
      else loss -= diff;
      ref = s.elevation;
    }
  }
  return { gain, loss };
}

/** Percent grade at sample index i (centered difference). */
export function gradeAt(samples: ElevationSample[], i: number): number {
  const a = samples[Math.max(0, i - 1)];
  const b = samples[Math.min(samples.length - 1, i + 1)];
  const run = b.distance - a.distance;
  return run > 0 ? ((b.elevation - a.elevation) / run) * 100 : 0;
}
