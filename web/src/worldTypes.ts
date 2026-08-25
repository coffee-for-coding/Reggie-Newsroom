export interface WorldCountry {
  code: string;
  name: string;
  worldRegion: string;
  lat: number;
  lng: number;
  gdpUsd?: number;
  gdpYear?: number;
}

export interface WorldArticle {
  id: string;
  countryCode: string;
  headline: string;
  article: string;
  url: string;
  imageUrl: string | null;
  sourceName: string | null;
  publishedAt: string | null;
  mentions: number;
  coveragePct: number;
  socialRelevancePct: number;
  sources: { type: string; url: string; title: string }[];
  topicTag: string;
  fetchedAt: string;
}

export interface VisitedCountry {
  countryCode: string;
  name: string;
  sources: string[];
  firstVisitedAt: string;
  lastRefreshedAt: string;
}

export interface SourceStatus {
  domain: string;
  status: "pending" | "searching" | "done";
  count?: number;
}

export interface CrawlProgress {
  crawling: boolean;
  phase?: "fetching" | "translating" | "done";
  sources?: SourceStatus[];
  percent?: number;
}

// Drives the map's per-country color:
//   crawling — dotted breathing white while the R&D crawler is still pulling headlines
//   fresh    — green, refreshed within FRESH_WINDOW_MS (or just loaded this session)
//   stale    — cyan, in News Memory but not recently refreshed
//   none     — never visited
export type CountryState = "crawling" | "fresh" | "stale" | "none";

export const FRESH_WINDOW_MS = 60 * 60 * 1000;

export function countryStateOf(
  code: string,
  visited: VisitedCountry[],
  crawlingCode: string | null,
): CountryState {
  if (crawlingCode === code) return "crawling";
  const entry = visited.find((v) => v.countryCode === code);
  if (!entry) return "none";
  return Date.now() - new Date(entry.lastRefreshedAt).getTime() < FRESH_WINDOW_MS ? "fresh" : "stale";
}
