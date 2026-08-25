// Incident classification for the local map's red flags.
//
// Deliberately a keyword match rather than a model call. The map is making a factual-looking
// claim — "a robbery happened on this street" — so the rule that produced it needs to be
// inspectable and identical every run. A local 8B model classifying the same headline two
// different ways across refreshes would move flags around the map for no reason.
//
// The trade-off is honest and worth stating: this matches on wording, so a headline that
// discusses crime policy without reporting an incident ("city debates robbery statistics") can
// still be flagged. Precision is preferred over recall in the keyword lists below for that
// reason — generic words like "police" and "court" are excluded.

export type IncidentType = "crime" | "accident" | "fire";

const PATTERNS: [IncidentType, RegExp][] = [
  [
    "crime",
    /\b(robber(?:y|ies)|robs?|robbed|burglar(?:y|ies)|theft|stolen|steals?|murder(?:s|ed)?|homicide|stabb(?:ed|ing)|shot dead|shooting|assault(?:s|ed)?|attack(?:s|ed|ers?)?|firing|encounter|riot(?:s|ing)?|clash(?:es|ed)?|bomb(?:s|ing)?|terror|kidnap(?:s|ped|ping)?|loot(?:s|ed|ing)?|snatching|dacoity|gang|molest(?:s|ed|ation))\b/i,
  ],
  [
    "accident",
    // Every tense of the verbs, not just the past: headlines use the historic present
    // ("truck collides with bike") at least as often as the past tense.
    /\b(road accident|accident|collision|collid(?:e|es|ed|ing)|crash(?:es|ed|ing)?|derail(?:s|ed|ing|ment)?|hit[- ]and[- ]run|run over|overturn(?:s|ed|ing)?|mishap|rams? into|toppl(?:e|es|ed))\b/i,
  ],
  [
    "fire",
    /\b(fire broke out|blaze|caught fire|gutted|explosion|explod(?:e|es|ed)|blast|cylinder burst)\b/i,
  ],
];

/** Returns the incident type a headline reports, or null. Order matters: a story about a fire
 *  after a crash should read as an accident, so accident patterns are tested before fire. */
export function classifyIncident(text: string): IncidentType | null {
  for (const [type, pattern] of PATTERNS) {
    if (pattern.test(text)) return type;
  }
  return null;
}

export const INCIDENT_LABELS: Record<IncidentType, string> = {
  crime: "Crime",
  accident: "Accident",
  fire: "Fire",
};
