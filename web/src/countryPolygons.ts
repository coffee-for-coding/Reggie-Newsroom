// Country boundary polygons for the world map, bundled locally (no runtime fetch to a
// third-party host). world-atlas ships Natural Earth 110m data keyed by English name, which
// doesn't always match our country list verbatim — aliased here for the handful that differ.
import { feature } from "topojson-client";
import worldTopo from "world-atlas/countries-110m.json";
import { WORLD_COUNTRIES } from "../../shared/worldCountries.js";

const NAME_ALIASES: Record<string, string> = {
  "United States": "United States of America",
  "DR Congo": "Dem. Rep. Congo",
};

type Ring = [number, number][];

export interface CountryFeature {
  type: "Feature";
  properties: { name: string; countryCode?: string };
  geometry: unknown;
}

const nameToCode = new Map(WORLD_COUNTRIES.map((c) => [NAME_ALIASES[c.name] ?? c.name, c.code]));

/** Rewrites a ring's longitudes so consecutive points never jump more than 180° — i.e. undoes
 *  the ±180 wrap. Russia, Fiji and Antarctica each cross the antimeridian, and in raw form each
 *  has a ring spanning a full 360°, which Leaflet draws as a band straight across the whole map. */
function unwrapRing(ring: Ring): Ring {
  const out: Ring = [];
  let prevLon: number | null = null;
  for (const [lon, lat] of ring) {
    let adjusted = lon;
    if (prevLon !== null) {
      while (adjusted - prevLon > 180) adjusted -= 360;
      while (prevLon - adjusted > 180) adjusted += 360;
    }
    out.push([adjusted, lat]);
    prevLon = adjusted;
  }
  return out;
}

function shiftRing(ring: Ring, delta: number): Ring {
  return ring.map(([lon, lat]) => [lon + delta, lat] as [number, number]);
}

/** Returns the ring plus, when it runs past ±180 after unwrapping, a copy shifted a full turn so
 *  the overhanging part still appears on the opposite edge of the map instead of vanishing. */
function normalizeRing(ring: Ring): Ring[] {
  const unwrapped = unwrapRing(ring);
  const lons = unwrapped.map(([lon]) => lon);
  const min = Math.min(...lons);
  const max = Math.max(...lons);

  const rings: Ring[] = [unwrapped];
  if (max > 180) rings.push(shiftRing(unwrapped, -360));
  if (min < -180) rings.push(shiftRing(unwrapped, 360));
  return rings;
}

function normalizeGeometry(geometry: unknown): unknown {
  const geom = geometry as { type?: string; coordinates?: unknown };
  if (geom?.type === "Polygon") {
    const polygons = normalizeRing((geom.coordinates as Ring[])[0]).map((outer) => [outer]);
    return polygons.length === 1
      ? { type: "Polygon", coordinates: polygons[0] }
      : { type: "MultiPolygon", coordinates: polygons };
  }
  if (geom?.type === "MultiPolygon") {
    const polygons: Ring[][] = [];
    for (const poly of geom.coordinates as Ring[][]) {
      for (const outer of normalizeRing(poly[0])) polygons.push([outer]);
    }
    return { type: "MultiPolygon", coordinates: polygons };
  }
  return geometry;
}

// Antarctica encircles the south pole, so its ring legitimately spans a full 360° — that isn't a
// wrap artifact and unwrapping can't fix it; Leaflet still draws it as a band across the map.
// It carries no news and isn't selectable, so it's excluded rather than rendered broken.
const EXCLUDED = new Set(["Antarctica"]);

export function loadCountryPolygons(): CountryFeature[] {
  const topology = worldTopo as unknown as Parameters<typeof feature>[0];
  const collection = feature(topology, topology.objects.countries as Parameters<typeof feature>[1]) as unknown as {
    features: CountryFeature[];
  };
  const features = collection.features.filter((f) => !EXCLUDED.has(f.properties.name));
  for (const f of features) {
    f.properties.countryCode = nameToCode.get(f.properties.name);
    f.geometry = normalizeGeometry(f.geometry);
  }
  return features;
}
