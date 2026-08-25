// Reggie (Editor-in-Chief): ranks candidates against editorial policy (category weights + keywords).
// v1: rule-based on configured category weights. v2: swap in personal-signal ingestion (YT liked videos, IG export)
// without changing the RankedCandidate contract downstream agents consume.
import type { Category, EnrichedCandidate, RankedCandidate } from "../shared/types.js";

export interface EditorialPolicy {
  categories: Category[];
  boostKeywords: string[]; // topics you're currently into; nudges score up when matched
}

function keywordBoost(text: string, keywords: string[]): number {
  const lower = text.toLowerCase();
  return keywords.reduce((acc, kw) => (lower.includes(kw.toLowerCase()) ? acc + 0.15 : acc), 0);
}

export function runReggie(candidates: EnrichedCandidate[], policy: EditorialPolicy): RankedCandidate[] {
  const weightBySlug = new Map(policy.categories.map((c) => [c.slug, c.weight]));
  return candidates
    .map((c) => {
      const baseWeight = weightBySlug.get(c.categorySlug) ?? 1.0;
      const hasImage = c.images.length > 0 ? 0.1 : 0;
      const hasHotspot = c.hotspot ? 0.1 : 0;
      const boost = keywordBoost(`${c.headline} ${c.bodyPoints.join(" ")}`, policy.boostKeywords);
      const score = Math.min(1, baseWeight * 0.6 + hasImage + hasHotspot + boost);
      const scoreReason = `category weight ${baseWeight.toFixed(2)}${boost > 0 ? ", keyword match" : ""}${hasImage ? ", has image" : ""}${hasHotspot ? ", geolocated" : ""}`;
      return { ...c, score, scoreReason };
    })
    .sort((a, b) => b.score - a.score);
}
