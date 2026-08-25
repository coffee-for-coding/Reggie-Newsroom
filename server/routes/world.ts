import { Router } from "express";
import { pool } from "../../db/pool.js";
import {
  crawlCountryOnDemand,
  defaultSourcesFor,
  getCountrySources,
  removeVisitedCountry,
  setCountrySources,
  wipeAllVisited,
} from "../../orchestrator/worldPipeline.js";
import type { CrawlProgressEvent } from "../../agents/worldCrawlerPy.js";
import { buildCountryPulse } from "../../agents/countryPulse.js";
import { buildCountryProfile } from "../../agents/countryProfile.js";

export const worldRouter = Router();

interface SourceStatus {
  domain: string;
  status: "pending" | "searching" | "done";
  count?: number;
}

interface CrawlProgress {
  phase: "fetching" | "translating" | "done";
  sources: SourceStatus[];
  percent: number;
}

// Tracks live per-source progress for each in-flight crawl so the frontend can poll and render
// "R&D Team working" — which source is active, how many are done, and a completion percentage.
const progress = new Map<string, CrawlProgress>();

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function applyProgress(code: string, event: CrawlProgressEvent) {
  const state = progress.get(code);
  if (!state) return;
  if (event.event === "source_start") {
    state.sources[event.index] = { domain: event.domain, status: "searching" };
  } else if (event.event === "source_done") {
    state.sources[event.index] = { domain: event.domain, status: "done", count: event.count };
    const doneCount = state.sources.filter((s) => s.status === "done").length;
    state.percent = Math.round((doneCount / state.sources.length) * 100);
  } else if (event.event === "translating") {
    state.phase = "translating";
  }
}

function startCrawl(code: string, sources: string[]) {
  progress.set(code, {
    phase: "fetching",
    sources: sources.map((s) => ({ domain: domainOf(s), status: "pending" as const })),
    percent: 0,
  });
  crawlCountryOnDemand(code, (event) => applyProgress(code, event))
    .catch((err) => console.error(`[world] crawl failed for ${code}:`, err))
    .finally(() => {
      const state = progress.get(code);
      if (state) state.phase = "done";
      setTimeout(() => progress.delete(code), 5000); // brief grace window for a final poll to see "done"
    });
}

worldRouter.get("/countries", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT c.code, c.name, c.world_region AS "worldRegion", c.lat, c.lng,
            s.gdp_usd AS "gdpUsd", s.gdp_year AS "gdpYear"
     FROM world_country c LEFT JOIN world_country_stat s ON s.country_code = c.code
     ORDER BY c.name`,
  );
  res.json(rows);
});

// Kicks off (or re-runs) a crawl for one country. Fire-and-forget — crawling takes too long
// (site fetches + LLM call) to hold the request open; the frontend polls /crawl/:code for
// live progress and /articles once phase reaches "done".
worldRouter.post("/crawl/:code", async (req, res) => {
  const code = req.params.code.toUpperCase();
  const sources = await getCountrySources(code);
  if (!sources) return res.status(404).json({ error: `no source list for "${code}"` });

  res.status(202).json({ status: "started" });
  startCrawl(code, sources);
});

worldRouter.get("/crawl/:code", (req, res) => {
  const code = req.params.code.toUpperCase();
  const state = progress.get(code);
  res.json({ crawling: !!state && state.phase !== "done", ...state });
});

// Archivist memory: which countries the user has opened, and when they were last refreshed.
worldRouter.get("/visited", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT v.country_code AS "countryCode", c.name, v.sources, v.first_visited_at AS "firstVisitedAt",
            v.last_refreshed_at AS "lastRefreshedAt"
     FROM visited_country v JOIN world_country c ON c.code = v.country_code
     ORDER BY v.last_refreshed_at DESC`,
  );
  for (const row of rows) {
    if (!row.sources) row.sources = defaultSourcesFor(row.countryCode) ?? [];
  }
  res.json(rows);
});

// Saves a custom source list for a visited country and immediately re-crawls with it.
worldRouter.patch("/visited/:code", async (req, res) => {
  const code = req.params.code.toUpperCase();
  const sources = req.body?.sources;
  if (!Array.isArray(sources) || sources.some((s) => typeof s !== "string")) {
    return res.status(400).json({ error: "sources must be a string[]" });
  }
  await setCountrySources(code, sources);
  res.status(202).json({ status: "started" });
  startCrawl(code, sources);
});

worldRouter.delete("/visited/:code", async (req, res) => {
  await removeVisitedCountry(req.params.code.toUpperCase());
  res.status(204).end();
});

worldRouter.delete("/visited", async (_req, res) => {
  await wipeAllVisited();
  res.status(204).end();
});

// Country Pulse: World Bank indicators + derived scores. Cached for a week — the underlying
// series update annually, and assembling one costs ~15 upstream calls.
const PULSE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

worldRouter.get("/pulse/:code", async (req, res) => {
  const code = req.params.code.toUpperCase();
  const { rows } = await pool.query(
    "SELECT payload, fetched_at AS \"fetchedAt\" FROM country_pulse WHERE country_code = $1",
    [code],
  );
  const cached = rows[0];
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < PULSE_TTL_MS) {
    return res.json(cached.payload);
  }

  try {
    const pulse = await buildCountryPulse(code);
    await pool.query(
      `INSERT INTO country_pulse (country_code, payload, fetched_at) VALUES ($1,$2, now())
       ON CONFLICT (country_code) DO UPDATE SET payload = $2, fetched_at = now()`,
      [code, JSON.stringify(pulse)],
    );
    res.json(pulse);
  } catch (err) {
    console.error(`[world] pulse failed for ${code}:`, err);
    // Serve stale data rather than nothing if we have any.
    if (cached) return res.json(cached.payload);
    res.status(502).json({ error: "could not build country pulse" });
  }
});

// Governing parties + sector composition. Cached a day: Wikidata edits land continuously and
// elections shift leadership, so this shouldn't be pinned as long as the annual pulse series.
const PROFILE_TTL_MS = 24 * 60 * 60 * 1000;

worldRouter.get("/profile/:code", async (req, res) => {
  const code = req.params.code.toUpperCase();
  const { rows } = await pool.query(
    'SELECT payload, fetched_at AS "fetchedAt" FROM country_profile WHERE country_code = $1',
    [code],
  );
  const cached = rows[0];
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < PROFILE_TTL_MS) {
    return res.json(cached.payload);
  }

  try {
    const profile = await buildCountryProfile(code);
    await pool.query(
      `INSERT INTO country_profile (country_code, payload, fetched_at) VALUES ($1,$2, now())
       ON CONFLICT (country_code) DO UPDATE SET payload = $2, fetched_at = now()`,
      [code, JSON.stringify(profile)],
    );
    res.json(profile);
  } catch (err) {
    console.error(`[world] profile failed for ${code}:`, err);
    if (cached) return res.json(cached.payload);
    res.status(502).json({ error: "could not build country profile" });
  }
});

// All articles sharing a topic tag across countries — powers the country-network graph view.
worldRouter.get("/network", async (req, res) => {
  const topic = typeof req.query.topic === "string" ? req.query.topic : undefined;
  if (!topic) return res.status(400).json({ error: "topic required" });
  const { rows } = await pool.query(
    `SELECT wa.country_code AS "countryCode", c.name AS "countryName", wa.headline
     FROM world_article wa JOIN world_country c ON c.code = wa.country_code
     WHERE lower(wa.topic_tag) = lower($1)`,
    [topic],
  );
  res.json(rows);
});

worldRouter.get("/articles", async (req, res) => {
  const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : undefined;
  const where = country ? "WHERE country_code = $1" : "";
  const { rows } = await pool.query(
    `SELECT id, country_code AS "countryCode", headline, article, url, image_url AS "imageUrl",
            source_name AS "sourceName", published_at AS "publishedAt",
            mentions, coverage_pct AS "coveragePct", social_relevance_pct AS "socialRelevancePct",
            sources, topic_tag AS "topicTag", fetched_at AS "fetchedAt"
     FROM world_article ${where}
     ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT 500`,
    country ? [country] : [],
  );
  res.json(rows);
});
