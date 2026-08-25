// Reporter: drafts the on-air script from a contextualized, ranked candidate.
import type { ContextualizedCandidate, Story, StoryLink } from "../shared/types.js";
import { complete } from "../shared/llm.js";
import { randomUUID } from "node:crypto";

export async function draftStory(candidate: ContextualizedCandidate, regionId: number): Promise<Story> {
  const context = candidate.historicalNote ? `\nHistorical context: ${candidate.historicalNote}` : "";
  const polishedPoints = await complete(
    "You are a TV news anchor. Rewrite the given bullet points into a clear, punchy, spoken-delivery news bulletin. Keep it factual, no invented details. Output JSON only: {\"points\": string[]}.",
    `Headline: ${candidate.headline}\nPoints:\n${candidate.bodyPoints.map((p) => `- ${p}`).join("\n")}${context}`,
  );

  let points = candidate.bodyPoints;
  try {
    // The shape is validated, not trusted. A local model asked for {"points": string[]} will
    // sometimes return a bare string, which propagated downstream and crashed the Prompter's
    // .map() with "story.bodyPoints.map is not a function".
    const parsed = JSON.parse(polishedPoints).points;
    if (Array.isArray(parsed) && parsed.every((p) => typeof p === "string")) points = parsed;
  } catch {
    // fall back to raw points on parse failure
  }

  const links: StoryLink[] = candidate.sourceRefs.map((s) => ({ url: s.url, label: s.title }));

  return {
    id: randomUUID(),
    regionId,
    categorySlug: candidate.categorySlug,
    headline: candidate.headline,
    bodyPoints: points,
    images: candidate.images,
    links,
    sourceRefs: candidate.sourceRefs,
    score: candidate.score,
    scoreReason: candidate.scoreReason,
    relatedStoryIds: candidate.relatedStoryIds,
    hotspot: candidate.hotspot,
    incidentType: candidate.incidentType ?? null,
    status: "draft",
    createdAt: new Date().toISOString(),
  };
}
