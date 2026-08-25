// World pipeline (on-demand): crawling only ever happens for a country the user has actually
// opened — see visited_country. Clicking a new country crawls it once and remembers it forever;
// the hourly scheduler and the manual refresh button only ever re-crawl that remembered set,
// never the full country list, to keep this fast and light on external requests.
import "dotenv/config";
import { pathToFileURL } from "node:url";
import { pool } from "../db/pool.js";
import { runPythonCrawler, type CrawlProgressEvent } from "../agents/worldCrawlerPy.js";
import { computeSocialSignal } from "../agents/socialSignals.js";
import { COUNTRY_SOURCES } from "../shared/countrySources.js";
import { WORLD_COUNTRIES } from "../shared/worldCountries.js";

// Deliberately country-only, not merged with GLOBAL_SOURCES — mixing in international wire
// services flooded every country's feed with unrelated foreign stories (Iran, Hong Kong, etc.
// showing up under, say, Canada). A country's own domestic outlets already cover major world
// events from their own angle; global sources stay available as an explicit add-on via the
// News Memory source editor for anyone who wants that broader mix back.
export function defaultSourcesFor(countryCode: string): string[] | null {
  return COUNTRY_SOURCES[countryCode] ?? null;
}

async function fetchGDP(countryCode: string): Promise<{ gdpUsd: number; gdpYear: number } | null> {
  const url = `https://api.worldbank.org/v2/country/${countryCode}/indicator/NY.GDP.MKTP.CD?format=json&per_page=5&mrnev=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as [unknown, { value: number | null; date: string }[] | null];
  const entry = data[1]?.find((d) => d.value != null);
  return entry ? { gdpUsd: entry.value!, gdpYear: Number(entry.date) } : null;
}

async function ensureGDP(countryCode: string) {
  const { rows } = await pool.query("SELECT 1 FROM world_country_stat WHERE country_code = $1", [countryCode]);
  if (rows.length > 0) return; // fetched once, doesn't change often enough to refetch every crawl
  const gdp = await fetchGDP(countryCode);
  if (!gdp) return;
  await pool.query(
    `INSERT INTO world_country_stat (country_code, gdp_usd, gdp_year, updated_at) VALUES ($1,$2,$3, now())
     ON CONFLICT (country_code) DO UPDATE SET gdp_usd = $2, gdp_year = $3, updated_at = now()`,
    [countryCode, gdp.gdpUsd, gdp.gdpYear],
  );
}

async function markVisited(countryCode: string) {
  await pool.query(
    `INSERT INTO visited_country (country_code, first_visited_at, last_refreshed_at) VALUES ($1, now(), now())
     ON CONFLICT (country_code) DO UPDATE SET last_refreshed_at = now()`,
    [countryCode],
  );
}

export async function getCountrySources(countryCode: string): Promise<string[] | null> {
  const { rows } = await pool.query("SELECT sources FROM visited_country WHERE country_code = $1", [countryCode]);
  const stored = rows[0]?.sources as string[] | null | undefined;
  return stored && stored.length > 0 ? stored : defaultSourcesFor(countryCode);
}

export async function setCountrySources(countryCode: string, sources: string[]): Promise<void> {
  await pool.query(
    `INSERT INTO visited_country (country_code, sources, first_visited_at, last_refreshed_at) VALUES ($1,$2, now(), now())
     ON CONFLICT (country_code) DO UPDATE SET sources = $2`,
    [countryCode, JSON.stringify(sources)],
  );
}

async function coveragePct(topic: string): Promise<number> {
  const [{ rows: topicRows }, { rows: totalRows }] = await Promise.all([
    pool.query("SELECT DISTINCT country_code FROM world_article WHERE lower(topic_tag) = lower($1)", [topic]),
    pool.query("SELECT count(*)::int AS n FROM visited_country"),
  ]);
  const total = totalRows[0]?.n ?? 1;
  return total > 0 ? (topicRows.length / total) * 100 : 0;
}

export async function crawlCountryOnDemand(
  countryCode: string,
  onProgress?: (event: CrawlProgressEvent) => void,
): Promise<number> {
  const country = WORLD_COUNTRIES.find((c) => c.code === countryCode);
  if (!country) throw new Error(`unknown country code "${countryCode}"`);
  const sources = (await getCountrySources(countryCode)) ?? defaultSourcesFor(countryCode);
  if (!sources) throw new Error(`no source list configured for country code "${countryCode}"`);

  const crawled = await runPythonCrawler(country.name, sources, onProgress);

  await pool.query("DELETE FROM world_article WHERE country_code = $1", [countryCode]);
  await markVisited(countryCode);
  await ensureGDP(countryCode);

  let saved = 0;
  for (const a of crawled) {
    const [coverage, social] = await Promise.all([coveragePct(a.topic), computeSocialSignal(a.topic, a.urls.length)]);
    const articleSources = [
      ...a.urls.map((url, i) => ({ type: "article" as const, url, title: a.sourceDomains[i] ?? a.sourceDomains[0] ?? "" })),
      ...social.sources,
    ];
    await pool.query(
      `INSERT INTO world_article (country_code, headline, article, url, image_url, source_name, published_at, mentions, coverage_pct, social_relevance_pct, sources, topic_tag)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        countryCode,
        a.headline,
        a.summary,
        a.url ?? a.urls[0] ?? null,
        a.image,
        a.sourceName,
        a.publishedAt,
        a.urls.length,
        coverage,
        social.socialRelevancePct,
        JSON.stringify(articleSources),
        a.topic,
      ],
    );
    saved++;
  }
  return saved;
}

export async function refreshVisitedCountries(): Promise<{ country: string; saved: number }[]> {
  const { rows } = await pool.query("SELECT country_code FROM visited_country");
  const results: { country: string; saved: number }[] = [];
  for (const { country_code } of rows) {
    try {
      const saved = await crawlCountryOnDemand(country_code);
      results.push({ country: country_code, saved });
    } catch (err) {
      console.error(`[worldPipeline] refresh failed for ${country_code}:`, err);
    }
  }
  return results;
}

export async function removeVisitedCountry(countryCode: string): Promise<void> {
  await pool.query("DELETE FROM world_article WHERE country_code = $1", [countryCode]);
  await pool.query("DELETE FROM visited_country WHERE country_code = $1", [countryCode]);
}

export async function wipeAllVisited(): Promise<void> {
  await pool.query("DELETE FROM world_article");
  await pool.query("DELETE FROM visited_country");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const code = process.argv[2];
  if (!code) {
    console.error("usage: tsx orchestrator/worldPipeline.ts <COUNTRY_CODE>");
    process.exit(1);
  }
  crawlCountryOnDemand(code, (e) => console.log(JSON.stringify(e)))
    .then((saved) => {
      console.log(`crawled ${code}: ${saved} articles saved`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
