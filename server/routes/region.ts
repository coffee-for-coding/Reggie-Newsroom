import { Router } from "express";
import { pool } from "../../db/pool.js";
import { geocodePlace } from "../../shared/geocode.js";
import { runPipelineForRegion, getCategories } from "../../orchestrator/pipeline.js";
import { buildRegionProfile } from "../../agents/regionProfile.js";
import { buildRegionGeo } from "../../agents/regionGeo.js";
import type { RegionProfile } from "../../shared/regionProfileTypes.js";
import type { RegionGeo } from "../../shared/regionGeoTypes.js";

export const regionRouter = Router();

const SELECT = 'SELECT id, scope, name, lat, lng, radius_km AS "radiusKm" FROM region';

regionRouter.get("/", async (_req, res) => {
  const { rows } = await pool.query(`${SELECT} WHERE is_active = true ORDER BY scope`);
  res.json(rows);
});

// ---------------------------------------------------------------------------
// Local pipeline progress
//
// Setting a region kicks the pipeline off in the background and returns straight away, so the
// frontend has nothing to show until the run finishes. Without a progress signal it refetched
// instantly, found no stories, and looked broken. This mirrors the world crawl's progress
// registry: in-memory only, because a run that outlives the process is a run nobody is waiting on.
// ---------------------------------------------------------------------------

export type RegionRunState =
  | { status: "running"; regionName: string; startedAt: number }
  | { status: "done"; regionName: string; stories: number; finishedAt: number }
  | { status: "failed"; regionName: string; error: string; finishedAt: number };

const runs = new Map<number, RegionRunState>();

export function trackRegionRun(regionId: number, state: RegionRunState) {
  runs.set(regionId, state);
}

regionRouter.get("/progress/:id", (req, res) => {
  const state = runs.get(Number(req.params.id));
  if (!state) return res.status(404).json({ error: "no run for that region" });
  res.json(state);
});

// Every local region ever set, newest first — this is the local half of News Memory. The region
// table already keeps historical rows (is_active flags the current one), so no extra table is
// needed to remember where the user has been.
regionRouter.get("/memory", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT r.id, r.name, r.lat, r.lng, r.radius_km AS "radiusKm", r.is_active AS "isActive",
            r.created_at AS "createdAt",
            (SELECT COUNT(*)::int FROM story s WHERE s.region_id = r.id) AS "storyCount"
       FROM region r
      WHERE r.scope = 'local'
      ORDER BY r.is_active DESC, r.created_at DESC`,
  );
  res.json(rows);
});

regionRouter.delete("/memory/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await pool.query("SELECT is_active AS \"isActive\" FROM region WHERE id = $1", [id]);
  if (rows.length === 0) return res.status(404).json({ error: "no such region" });
  if (rows[0].isActive) return res.status(409).json({ error: "can't forget the region you're currently viewing" });
  await pool.query("DELETE FROM story WHERE region_id = $1", [id]);
  await pool.query("DELETE FROM region WHERE id = $1", [id]);
  res.json({ ok: true });
});

// Boundaries and road classifications change on a timescale of years, and both upstreams are
// shared community services, so this cache is deliberately long-lived.
const GEO_TTL_MS = 30 * 24 * 60 * 60 * 1000;

regionRouter.get("/geo/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await pool.query(
    'SELECT name, lat, lng, radius_km AS "radiusKm" FROM region WHERE id = $1',
    [id],
  );
  if (rows.length === 0) return res.status(404).json({ error: "no such region" });
  const region = rows[0] as { name: string; lat: number; lng: number; radiusKm: number };

  const cachedRes = await pool.query(
    'SELECT payload, fetched_at AS "fetchedAt" FROM region_geo WHERE region_id = $1',
    [id],
  );
  const cached = cachedRes.rows[0] as { payload: RegionGeo; fetchedAt: string } | undefined;
  // A payload whose road layer failed to build is retried within the hour rather than being
  // treated as good for the full 30 days.
  const ttl = cached?.payload?.corridorsAvailable === false ? 60 * 60 * 1000 : GEO_TTL_MS;
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < ttl) {
    return res.json(cached.payload);
  }

  try {
    const geo = await buildRegionGeo(id, region.name, region.lat, region.lng, region.radiusKm);
    await pool.query(
      `INSERT INTO region_geo (region_id, payload, fetched_at) VALUES ($1, $2, now())
       ON CONFLICT (region_id) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = now()`,
      [id, geo],
    );
    res.json(geo);
  } catch (err) {
    if (cached) return res.json(cached.payload);
    res.status(502).json({ error: String(err) });
  }
});

const PROFILE_TTL_MS = 24 * 60 * 60 * 1000;

regionRouter.get("/profile/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { rows } = await pool.query("SELECT name FROM region WHERE id = $1", [id]);
  if (rows.length === 0) return res.status(404).json({ error: "no such region" });
  const regionName = rows[0].name as string;

  const cachedRes = await pool.query(
    'SELECT payload, fetched_at AS "fetchedAt" FROM region_profile WHERE region_id = $1',
    [id],
  );
  const cached = cachedRes.rows[0] as { payload: RegionProfile; fetchedAt: string } | undefined;
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < PROFILE_TTL_MS) {
    return res.json(cached.payload);
  }

  try {
    const profile = await buildRegionProfile(id, regionName);
    await pool.query(
      `INSERT INTO region_profile (region_id, payload, fetched_at) VALUES ($1, $2, now())
       ON CONFLICT (region_id) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = now()`,
      [id, profile],
    );
    res.json(profile);
  } catch (err) {
    // Serve a stale payload rather than nothing: an upstream outage shouldn't blank the brief.
    if (cached) return res.json(cached.payload);
    res.status(502).json({ error: String(err) });
  }
});

// Sets the active region for a scope ('local' | 'national') from a typed place name — geocodes
// server-side, deactivates the prior region in that scope, and kicks off a fresh pipeline run
// for it in the background so stories start appearing without waiting for the next cron tick.
regionRouter.post("/", async (req, res) => {
  const { scope, name, radiusKm } = req.body as { scope: "local" | "national"; name: string; radiusKm?: number };
  if (scope !== "local" && scope !== "national") return res.status(400).json({ error: "scope must be 'local' or 'national'" });
  if (!name) return res.status(400).json({ error: "name required" });

  const geocoded = await geocodePlace(name);
  if (!geocoded) return res.status(422).json({ error: `couldn't resolve "${name}" to a location` });

  await pool.query("UPDATE region SET is_active = false WHERE is_active = true AND scope = $1", [scope]);
  const { rows } = await pool.query(
    `INSERT INTO region (scope, name, lat, lng, radius_km) VALUES ($1,$2,$3,$4,$5)
     RETURNING id, scope, name, lat, lng, radius_km AS "radiusKm"`,
    [scope, geocoded.formattedName, geocoded.lat, geocoded.lng, radiusKm ?? (scope === "national" ? 450 : 25)],
  );
  const region = rows[0];

  // Registered before responding, so the client's first progress poll can never arrive
  // ahead of the run being tracked and 404 into a "nothing is happening" state.
  trackRegionRun(region.id, { status: "running", regionName: region.name, startedAt: Date.now() });
  res.status(201).json(region);

  getCategories()
    .then((categories) => runPipelineForRegion(region, categories))
    .then((stories) =>
      trackRegionRun(region.id, {
        status: "done",
        regionName: region.name,
        stories: stories.length,
        finishedAt: Date.now(),
      }),
    )
    .catch((err) => {
      console.error(`background pipeline run failed for new region ${region.name}:`, err);
      trackRegionRun(region.id, {
        status: "failed",
        regionName: region.name,
        error: String(err),
        finishedAt: Date.now(),
      });
    });
});
