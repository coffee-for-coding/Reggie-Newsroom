// Orchestrator: R&D -> Cameraman -> Reggie -> Archivist -> Reporter -> Prompter -> persist.
import "dotenv/config";
import { pathToFileURL } from "node:url";
import { pool } from "../db/pool.js";
import { runRnd } from "../agents/rnd.js";
import { runCameraman } from "../agents/cameraman.js";
import { runReggie, type EditorialPolicy } from "../agents/reggie.js";
import { runArchivist } from "../agents/archivist.js";
import { draftStory } from "../agents/reporter.js";
import { proofStory } from "../agents/prompter.js";
import type { Category, Region, Story } from "../shared/types.js";

async function getActiveRegions(): Promise<Region[]> {
  const { rows } = await pool.query(
    'SELECT id, scope, name, lat, lng, radius_km AS "radiusKm" FROM region WHERE is_active = true ORDER BY scope',
  );
  return rows;
}

export async function getCategories(): Promise<Category[]> {
  const { rows } = await pool.query(
    "SELECT slug, label, weight, is_enabled AS \"isEnabled\" FROM category",
  );
  return rows;
}

async function saveStory(story: Story) {
  await pool.query(
    `INSERT INTO story (id, region_id, category_slug, headline, body_points, status, score, score_reason, source_refs, hotspot_lat, hotspot_lng, hotspot_label, hotspot_country, hotspot_precision, incident_type, published_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now())`,
    [
      story.id,
      story.regionId,
      story.categorySlug,
      story.headline,
      JSON.stringify(story.bodyPoints),
      "published",
      story.score,
      story.scoreReason,
      JSON.stringify(story.sourceRefs),
      story.hotspot?.lat ?? null,
      story.hotspot?.lng ?? null,
      story.hotspot?.label ?? null,
      story.hotspot?.country ?? null,
      story.hotspot?.precision ?? null,
      story.incidentType ?? null,
    ],
  );
  for (const img of story.images) {
    await pool.query("INSERT INTO story_image (story_id, url, caption, lat, lng) VALUES ($1,$2,$3,$4,$5)", [
      story.id,
      img.url,
      img.caption ?? null,
      img.lat ?? null,
      img.lng ?? null,
    ]);
  }
  for (const link of story.links) {
    await pool.query("INSERT INTO story_link (story_id, url, label) VALUES ($1,$2,$3)", [story.id, link.url, link.label]);
  }
}

// `categories` is still accepted so the scheduler and the region route call this unchanged,
// but it now only feeds Reggie's ranking weights — the R&D Team no longer searches per category.
export async function runPipelineForRegion(region: Region, categories: Category[] = []): Promise<Story[]> {
  const candidates = await runRnd(region);
  const enriched = await runCameraman(candidates, region);

  const policy: EditorialPolicy = { categories, boostKeywords: [] }; // v2: populate from Reggie's personal-signal source
  const ranked = runReggie(enriched, policy);

  const contextualized = await runArchivist(ranked, region.id);

  const stories: Story[] = [];
  for (const c of contextualized) {
    const draft = await draftStory(c, region.id);
    const polished = await proofStory(draft);
    await saveStory(polished);
    stories.push(polished);
  }
  return stories;
}

export async function runPipeline(): Promise<Story[]> {
  const regions = await getActiveRegions();
  if (regions.length === 0) {
    console.warn("no active region set — skipping pipeline run");
    return [];
  }
  const categories = await getCategories();

  const stories: Story[] = [];
  for (const region of regions) {
    stories.push(...(await runPipelineForRegion(region, categories)));
  }
  return stories;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPipeline()
    .then((stories) => {
      console.log(`pipeline run complete: ${stories.length} stories published`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
