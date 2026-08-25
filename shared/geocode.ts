// Resolves a free-text place name to coordinates via Google Geocoding API.

/** How specific the resolved point is. Drives the local map: only street- or
 *  neighbourhood-level hits are precise enough to flag an incident location, because a
 *  'locality' hit is just the city centroid and would plant every flag in the same spot. */
export type GeocodePrecision = "route" | "neighborhood" | "locality" | "area";

const PRECISION_BY_TYPE: [string, GeocodePrecision][] = [
  ["route", "route"],
  ["intersection", "route"],
  ["street_address", "route"],
  ["premise", "route"],
  ["point_of_interest", "neighborhood"],
  ["sublocality", "neighborhood"],
  ["sublocality_level_1", "neighborhood"],
  ["neighborhood", "neighborhood"],
  ["locality", "locality"],
];

function precisionOf(types: string[]): GeocodePrecision {
  for (const [type, precision] of PRECISION_BY_TYPE) {
    if (types.includes(type)) return precision;
  }
  return "area";
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedName: string;
  country?: string;
  precision: GeocodePrecision;
}

export async function geocodePlace(query: string): Promise<GeocodeResult | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    status: string;
    results: {
      geometry: { location: { lat: number; lng: number } };
      formatted_address: string;
      types: string[];
      address_components: { long_name: string; types: string[] }[];
    }[];
  };
  if (data.status !== "OK" || data.results.length === 0) return null;
  const top = data.results[0];
  const country = top.address_components.find((c) => c.types.includes("country"))?.long_name;
  return {
    lat: top.geometry.location.lat,
    lng: top.geometry.location.lng,
    formattedName: top.formatted_address,
    country,
    precision: precisionOf(top.types ?? []),
  };
}
