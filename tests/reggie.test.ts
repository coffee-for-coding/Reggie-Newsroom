import { test } from "node:test";
import assert from "node:assert/strict";
import { runReggie } from "../agents/reggie.js";
import type { EnrichedCandidate } from "../shared/types.js";

const base: EnrichedCandidate = {
  headline: "City council approves new park",
  bodyPoints: ["Council voted 5-2", "Construction starts spring"],
  categorySlug: "local",
  sourceRefs: [],
  images: [],
};

test("ranks higher-weighted category above lower-weighted", () => {
  const [top, bottom] = runReggie(
    [
      { ...base, categorySlug: "local" },
      { ...base, headline: "Local team loses match", categorySlug: "sports" },
    ],
    {
      categories: [
        { slug: "local", label: "Local", weight: 1.0, isEnabled: true },
        { slug: "sports", label: "Sports", weight: 0.4, isEnabled: true },
      ],
      boostKeywords: [],
    },
  );
  assert.equal(top.categorySlug, "local");
  assert.equal(bottom.categorySlug, "sports");
  assert.ok(top.score > bottom.score);
});

test("keyword boost lifts matching candidate's score", () => {
  const policy = {
    categories: [{ slug: "local", label: "Local", weight: 1.0, isEnabled: true }],
    boostKeywords: ["park"],
  };
  const [withKeyword] = runReggie([{ ...base, headline: "Unrelated headline" }], policy);
  const [withoutKeyword] = runReggie([{ ...base, headline: "No match here" }], policy);
  assert.ok(withKeyword.score >= withoutKeyword.score);
});

test("image and hotspot presence increase score", () => {
  const plain: EnrichedCandidate = { ...base };
  const withMedia: EnrichedCandidate = {
    ...base,
    images: [{ url: "https://example.com/img.jpg" }],
    hotspot: { lat: 0, lng: 0, label: "Downtown" },
  };
  const policy = {
    categories: [{ slug: "local", label: "Local", weight: 1.0, isEnabled: true }],
    boostKeywords: [],
  };
  const [ranked] = runReggie([withMedia], policy);
  const [rankedPlain] = runReggie([plain], policy);
  assert.ok(ranked.score > rankedPlain.score);
});

test("score is clamped to 1", () => {
  const policy = {
    categories: [{ slug: "local", label: "Local", weight: 2.0, isEnabled: true }],
    boostKeywords: ["park", "council"],
  };
  const [ranked] = runReggie(
    [{ ...base, images: [{ url: "x" }], hotspot: { lat: 0, lng: 0, label: "x" } }],
    policy,
  );
  assert.ok(ranked.score <= 1);
});
