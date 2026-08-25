// Archivist: finds related past stories so new coverage carries history/context.
import { pool } from "../db/pool.js";
import type { ContextualizedCandidate, RankedCandidate } from "../shared/types.js";

interface PastStoryRow {
  id: string;
  headline: string;
}

async function findRelated(candidate: RankedCandidate, regionId: number): Promise<PastStoryRow[]> {
  // v1: naive keyword overlap via ILIKE on headline words. v2: swap for embedding similarity search.
  const words = candidate.headline
    .split(/\s+/)
    .filter((w) => w.length > 4)
    .slice(0, 5);
  if (words.length === 0) return [];
  const pattern = words.map((w) => `%${w}%`);
  const { rows } = await pool.query<PastStoryRow>(
    `SELECT id, headline FROM story
     WHERE region_id = $1 AND category_slug = $2
       AND (${pattern.map((_, i) => `headline ILIKE $${i + 3}`).join(" OR ")})
     ORDER BY created_at DESC LIMIT 3`,
    [regionId, candidate.categorySlug, ...pattern],
  );
  return rows;
}

export async function runArchivist(candidates: RankedCandidate[], regionId: number): Promise<ContextualizedCandidate[]> {
  const results: ContextualizedCandidate[] = [];
  for (const c of candidates) {
    const related = await findRelated(c, regionId);
    results.push({
      ...c,
      relatedStoryIds: related.map((r) => r.id),
      historicalNote: related.length > 0 ? `Follows up on: ${related.map((r) => r.headline).join("; ")}` : undefined,
    });
  }
  return results;
}
