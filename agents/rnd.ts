// R&D Team: finds news that is actually about the region.
//
// Two deliberate changes from the earlier design:
//
//   No categories. It used to loop every enabled category, run a separate NewsAPI query and a
//   separate LLM synthesis per category, then keep one story from each. That was N queries and
//   N model calls per refresh to produce a taxonomy nothing displays any more.
//
//   Relevance is enforced, not assumed. Querying "Jamshedpur sports" returns whatever NewsAPI
//   thinks is close enough, which is how German and global stories ended up filed under an
//   Indian city. Every candidate now has to mention the place by name (or a place inside it)
//   in its title or description, checked here rather than trusted from the search ranking.
import "dotenv/config";
import type { Region, SourceRef, StoryCandidate } from "../shared/types.js";
import { searchReddit } from "../shared/reddit.js";

interface RawItem {
  title: string;
  url: string;
  source: "news" | "reddit";
  snippet?: string;
  /** Publisher-supplied article image. The world view gets these from RSS media:thumbnail;
   *  NewsAPI exposes the same thing as urlToImage. */
  image?: string;
}

const MAX_STORIES = 15;

/** "Jamshedpur, Jharkhand, India" -> ["jamshedpur", "jharkhand"]. The country is dropped: a
 *  story mentioning only "India" is not local news about Jamshedpur, and keeping it was the
 *  single biggest source of irrelevant results. */
export function regionTerms(regionName: string): string[] {
  const parts = regionName
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 2 && !/^\d/.test(p));
  return parts.slice(0, Math.max(1, parts.length - 1));
}

/** True when the text names the place itself. The primary term (the city) is required — a
 *  match on the state alone is state news, not local news. */
export function mentionsRegion(text: string, terms: string[]): boolean {
  if (terms.length === 0) return false;
  const haystack = text.toLowerCase();
  return haystack.includes(terms[0]);
}

async function fetchNews(region: Region, extraTerms: string[]): Promise<RawItem[]> {
  const key = process.env.NEWSAPI_KEY;
  if (!key) return [];
  const primary = regionTerms(region.name)[0] ?? region.name;
  // Quoted so NewsAPI treats it as a phrase, OR'd with landmarks and localities inside the
  // place so coverage that names a neighbourhood rather than the city still surfaces.
  const terms = [primary, ...extraTerms].map((t) => `"${t}"`).join(" OR ");
  const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(terms)}&language=en&sortBy=publishedAt&pageSize=40&apiKey=${key}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    articles?: { title: string; url: string; description?: string; urlToImage?: string | null }[];
  };
  return (data.articles ?? []).map((a) => ({
    title: a.title,
    url: a.url,
    source: "news" as const,
    snippet: a.description ?? undefined,
    image: a.urlToImage ?? undefined,
  }));
}

async function fetchReddit(region: Region): Promise<RawItem[]> {
  const primary = regionTerms(region.name)[0] ?? region.name;
  const posts = await searchReddit(primary);
  return posts.map((p) => ({ title: p.title, url: p.url, source: "reddit" as const }));
}

/** Places inside the region — neighbourhoods, landmarks, businesses — so a story about
 *  "Bistupur market" counts as Jamshedpur news even if it never says "Jamshedpur".
 *  Sourced from Wikidata (P131: located in this administrative entity), free and keyless. */
async function localPlaces(regionName: string): Promise<string[]> {
  // Original casing, not the lowercased search term: rdfs:label matching is case-sensitive, so
  // "jamshedpur"@en matches nothing and this quietly returned an empty list.
  const primary = regionName.split(",")[0].trim();
  if (!primary) return [];
  const query = `SELECT ?name WHERE {
    ?city rdfs:label "${primary.replace(/[^a-z\s]/gi, "")}"@en ; wdt:P1082 [] .
    ?place wdt:P131 ?city ; rdfs:label ?name .
    FILTER(LANG(?name) = "en")
  } LIMIT 25`;
  try {
    const res = await fetch(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent": "ReggieNewsroom/0.1 (personal news dashboard)",
          Accept: "application/sparql-results+json",
        },
      },
    );
    if (!res.ok) return [];
    const body = (await res.json()) as { results: { bindings: { name: { value: string } }[] } };
    // Short names are dropped: a neighbourhood called "Bazar" or "Park" would match half the
    // world's news and undo the whole point of the relevance filter.
    return body.results.bindings
      .map((b) => b.name.value)
      .filter((n) => n.length >= 6 || n.includes(" "));
  } catch {
    return [];
  }
}

export async function runRnd(region: Region): Promise<StoryCandidate[]> {
  const places = await localPlaces(region.name);
  const [news, reddit] = await Promise.all([fetchNews(region, places.slice(0, 8)), fetchReddit(region)]);

  const terms = regionTerms(region.name);
  const placeTerms = places.map((p) => p.toLowerCase());
  const seen = new Set<string>();
  const candidates: StoryCandidate[] = [];

  for (const item of [...news, ...reddit]) {
    const text = `${item.title} ${item.snippet ?? ""}`;
    // Either the place itself, or somewhere inside it.
    const relevant =
      mentionsRegion(text, terms) || placeTerms.some((p) => text.toLowerCase().includes(p));
    if (!relevant) continue;

    const key = item.title.toLowerCase().replace(/\W+/g, " ").trim();
    if (seen.has(key)) continue;
    seen.add(key);

    const sourceRefs: SourceRef[] = [{ type: item.source, url: item.url, title: item.title }];
    candidates.push({
      headline: item.title,
      // The publisher's own description, not a model's paraphrase. One article is one story
      // now, so there is nothing to synthesize and no reason to spend an LLM call here.
      bodyPoints: item.snippet ? [item.snippet] : [],
      categorySlug: "general",
      sourceRefs,
      // Deliberately unset. Passing the region name here made every story geocode to the city
      // centroid, so all of them looked like they had a location when none actually did. The
      // Cameraman now derives a location from the story text or leaves it off the map.
      imageUrl: item.image,
    });
    if (candidates.length >= MAX_STORIES) break;
  }

  return candidates;
}
