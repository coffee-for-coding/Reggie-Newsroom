// Cameraman: resolves location hints to coordinates (hotspots) and attaches imagery.
import "dotenv/config";
import type { EnrichedCandidate, Region, StoryCandidate } from "../shared/types.js";
import { geocodePlace, type GeocodePrecision } from "../shared/geocode.js";
import { classifyIncident } from "../shared/incidents.js";

interface Hotspot {
  lat: number;
  lng: number;
  label: string;
  country?: string;
  precision: GeocodePrecision;
}

/** Place-like fragments a headline mentions: "Robbery reported in Sidhgora, Jamshedpur" yields
 *  "Sidhgora". Capitalised runs, minus the sentence-initial word, which is usually just the
 *  first word of the headline rather than a place. */
function placeMentions(text: string): string[] {
  // Fragments introduced by a locational preposition come first — "at MGMMCH", "near Dimna
  // Lake", "in Sidhgora" name where something happened, whereas a capitalised word elsewhere in
  // the sentence is as likely to be a person or an organisation.
  const prepositional = [
    ...text.matchAll(/\b(?:at|near|in|on|outside|along)\s+([A-Z][\w']*(?:\s+[A-Z][\w']*){0,3})/g),
  ]
    .map((m) => m[1])
    .filter((m) => m.length > 3);
  const capitalised = (text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b/g) ?? [])
    .slice(1)
    .filter((m) => m.length > 3);
  return [...new Set([...prepositional, ...capitalised])];
}

async function geocodeAt(hint: string, region: Region): Promise<Hotspot | undefined> {
  const result = await geocodePlace(`${hint}, ${region.name}`);
  if (!result) return undefined;
  return {
    lat: result.lat,
    lng: result.lng,
    label: result.formattedName,
    country: result.country,
    precision: result.precision,
  };
}

const PRECISION_RANK: Record<GeocodePrecision, number> = {
  route: 3,
  neighborhood: 2,
  locality: 1,
  area: 0,
};

/** Resolves where a story actually happened, or nothing.
 *
 *  A story only earns a point on the map if it names somewhere specific — a street, a landmark,
 *  a neighbourhood. Anything that resolves no better than 'locality' is just the city centroid,
 *  and plotting those put every headline on the same pin, which told the reader nothing. Those
 *  now return undefined and stay off the map entirely. */
async function locate(candidate: StoryCandidate, region: Region): Promise<Hotspot | undefined> {
  const text = `${candidate.headline}. ${candidate.bodyPoints.join(". ")}`;
  let best = candidate.rawLocationHint ? await geocodeAt(candidate.rawLocationHint, region) : undefined;

  if (!best || best.precision !== "route") {
    for (const mention of placeMentions(text).slice(0, 4)) {
      const hit = await geocodeAt(mention, region);
      if (!hit) continue;
      if (!best || PRECISION_RANK[hit.precision] > PRECISION_RANK[best.precision]) best = hit;
      if (best.precision === "route") break;
    }
  }

  // The bar for appearing on the map: better than a whole-city match.
  return best && PRECISION_RANK[best.precision] >= PRECISION_RANK.neighborhood ? best : undefined;
}

// Placeholder image source: Wikimedia Commons search by keyword. Swap for a licensed image API as needed.
async function findImage(query: string): Promise<{ url: string; caption?: string } | undefined> {
  const q = encodeURIComponent(query);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=1&prop=imageinfo&iiprop=url&format=json`;
  const res = await fetch(url);
  if (!res.ok) return undefined;
  const data = (await res.json()) as { query?: { pages: Record<string, { imageinfo?: { url: string }[]; title: string }> } };
  const pages = data.query?.pages;
  if (!pages) return undefined;
  const first = Object.values(pages)[0];
  const imgUrl = first?.imageinfo?.[0]?.url;
  return imgUrl ? { url: imgUrl, caption: first.title } : undefined;
}

export async function runCameraman(candidates: StoryCandidate[], region: Region): Promise<EnrichedCandidate[]> {
  const enriched: EnrichedCandidate[] = [];
  for (const c of candidates) {
    // Headline plus body, since a headline alone often omits the incident word.
    const incidentType = classifyIncident(`${c.headline} ${c.bodyPoints.join(" ")}`);
    const hotspot = await locate(c, region);
    // The publisher's own image first. Wikimedia Commons keyword search was the only source
    // before, and it matched nothing across 281 stories — every local story rendered imageless.
    const image = c.imageUrl ? { url: c.imageUrl, caption: undefined } : await findImage(c.headline);
    enriched.push({
      ...c,
      images: image ? [{ url: image.url, caption: image.caption }] : [],
      hotspot,
      incidentType,
    });
  }
  return enriched;
}
