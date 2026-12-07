import type { LngLat, SearchResult } from "@/types/route";

interface PhotonFeature {
  geometry: { coordinates: LngLat };
  properties: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    city?: string;
    state?: string;
    postcode?: string;
    countrycode?: string;
    extent?: [number, number, number, number]; // [w, n, e, s]
  };
}

/** Place search via Photon (komoot), which supports type-ahead queries. */
export async function searchPlaces(
  query: string,
  near?: LngLat,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ q, limit: "5", lang: "en" });
  if (near) {
    params.set("lon", near[0].toFixed(4));
    params.set("lat", near[1].toFixed(4));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal });
  if (!res.ok) throw new Error(`search ${res.status}`);
  const json = (await res.json()) as { features: PhotonFeature[] };
  return json.features.map((f, i) => {
    const p = f.properties;
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    const parts = [p.name ?? street, p.name && street ? street : undefined, p.city, p.state, p.postcode, p.countrycode]
      .filter(Boolean) as string[];
    const e = p.extent;
    return {
      id: `${p.osm_type ?? "x"}${p.osm_id ?? i}`,
      name: p.name || street || q,
      label: [...new Set(parts)].join(", "),
      position: f.geometry.coordinates,
      bbox: e ? [e[0], e[3], e[2], e[1]] : undefined,
    };
  });
}
