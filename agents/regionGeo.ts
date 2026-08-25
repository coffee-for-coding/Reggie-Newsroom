// Region geometry: the real boundary of a place, and where its traffic is likely to be heavy.
//
// Boundary comes from OpenStreetMap via Nominatim (free, keyless, 1 req/s). Two traps had to be
// handled, both found by querying real places:
//
//   1. Not every place has a boundary. Jamshedpur exists in OSM only as a `place/city` point —
//      no polygon at all. Its district (East Singhbhum) does have one, so when the place itself
//      has no polygon we fall back to the enclosing district and say which is being drawn.
//
//   2. Names are not unique. Searching "Jamshedpur" also returns a *different* Jamshedpur in
//      Madhya Pradesh which DOES have a polygon — so a naive "first result with a polygon" would
//      confidently draw the wrong city. Every candidate is therefore checked against the
//      coordinates the region was geocoded to before it is accepted.
//
// The traffic shading is OSM's major-road network (motorway/trunk/primary) from Overpass. That
// is a road-classification layer, not measured traffic: it shows the corridors where congestion
// is likely, and the UI labels it that way rather than implying live conditions.
import "dotenv/config";
import type { RegionGeo, RoadCorridor } from "../shared/regionGeoTypes.js";

export type { RegionGeo, RoadCorridor };

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
// Public Overpass instances are free community infrastructure and go down regularly — both of
// these returned 504/502 during development while the same query had succeeded minutes earlier.
// Tried in order so one being overloaded doesn't silently remove the traffic layer.
const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.osm.ch/api/interpreter",
];
const UA = "ReggieNewsroom/0.1 (personal news dashboard)";

interface NominatimHit {
  class: string;
  type: string;
  display_name: string;
  boundingbox: [string, string, string, string];
  geojson?: { type: string; coordinates: unknown };
}

/** Nominatim asks for no more than one request per second. */
function pause(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function nominatim(query: string): Promise<NominatimHit[]> {
  const url = `${NOMINATIM}?q=${encodeURIComponent(query)}&format=json&polygon_geojson=1&limit=8`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) return [];
  return (await res.json()) as NominatimHit[];
}

/** boundingbox is [minLat, maxLat, minLon, maxLon] as strings. A small pad allows for the
 *  geocoder and OSM disagreeing slightly about where a city centre is. */
function boxContains(hit: NominatimHit, lat: number, lng: number): boolean {
  const [minLat, maxLat, minLon, maxLon] = hit.boundingbox.map(Number);
  const pad = 0.05;
  return lat >= minLat - pad && lat <= maxLat + pad && lng >= minLon - pad && lng <= maxLon + pad;
}

function isPolygon(hit: NominatimHit): boolean {
  return hit.geojson?.type === "Polygon" || hit.geojson?.type === "MultiPolygon";
}

async function findBoundary(
  name: string,
  lat: number,
  lng: number,
): Promise<{ geojson: RegionGeo["boundary"]; label: string; level: "place" | "district" } | null> {
  const hits = await nominatim(name);

  // The place itself, only if the polygon actually surrounds where we think the place is.
  const direct = hits.find((h) => isPolygon(h) && boxContains(h, lat, lng));
  if (direct) {
    return {
      geojson: direct.geojson as RegionGeo["boundary"],
      label: direct.display_name.split(",").slice(0, 2).join(",").trim(),
      level: "place",
    };
  }

  // No polygon for the place. Its own display_name carries the administrative hierarchy
  // ("Jamshedpur, Golmuri-Cum-Jugsalai, East Singhbhum, Jharkhand, India"), so walk outward
  // through those parents until one of them has a boundary that contains the point.
  const nearby = hits.find((h) => boxContains(h, lat, lng));
  const parents = (nearby?.display_name ?? "")
    .split(",")
    .map((p) => p.trim())
    .slice(1, -1);

  for (const parent of parents) {
    await pause(1100);
    const parentHits = await nominatim(parent);
    const match = parentHits.find((h) => isPolygon(h) && boxContains(h, lat, lng));
    if (match) {
      return {
        geojson: match.geojson as RegionGeo["boundary"],
        label: match.display_name.split(",").slice(0, 2).join(",").trim(),
        level: "district",
      };
    }
  }

  return null;
}

/** Major-road corridors inside the region's bounding box. `out geom` returns the full geometry
 *  of each way, so no second lookup is needed to resolve node ids to coordinates. */
async function fetchRoadCorridors(
  lat: number,
  lng: number,
  radiusKm: number,
): Promise<{ corridors: RoadCorridor[]; ok: boolean }> {
  // Degrees per km varies with latitude for longitude but not for latitude; close enough for a
  // bounding box that only needs to cover the region.
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const bbox = `${lat - dLat},${lng - dLng},${lat + dLat},${lng + dLng}`;
  const query = `[out:json][timeout:25];(way["highway"~"^(motorway|trunk|primary)$"](${bbox}););out geom;`;

  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "text/plain" },
        body: query,
      });
      if (!res.ok) continue;
      const body = (await res.json()) as {
        elements?: { tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[];
      };
      const corridors = (body.elements ?? [])
        .filter((w) => (w.geometry?.length ?? 0) > 1)
        .slice(0, 400)
        .map((w) => ({
          name: w.tags?.name ?? null,
          highway: (w.tags?.highway ?? "primary") as RoadCorridor["highway"],
          points: w.geometry!.map((p) => [p.lat, p.lon] as [number, number]),
        }));
      return { corridors, ok: true };
    } catch {
      // Try the next mirror.
    }
  }
  // Every mirror failed. Reported as such so the caller can avoid caching an empty layer
  // for a month and the UI can say the data is missing rather than implying no major roads.
  return { corridors: [], ok: false };
}

export async function buildRegionGeo(
  regionId: number,
  regionName: string,
  lat: number,
  lng: number,
  radiusKm: number,
): Promise<RegionGeo> {
  const boundary = await findBoundary(regionName.split(",")[0].trim(), lat, lng);
  const roads = await fetchRoadCorridors(lat, lng, radiusKm);

  return {
    regionId,
    boundary: boundary?.geojson ?? null,
    boundaryLabel: boundary?.label ?? null,
    boundaryLevel: boundary?.level ?? null,
    corridors: roads.corridors,
    corridorsAvailable: roads.ok,
    updatedAt: new Date().toISOString(),
  };
}
