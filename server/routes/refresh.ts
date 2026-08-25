import { Router } from "express";
import { runPipeline } from "../../orchestrator/pipeline.js";
import { refreshVisitedCountries } from "../../orchestrator/worldPipeline.js";

export const refreshRouter = Router();

// Both trigger a background run and respond immediately — the pipelines take too long
// (LLM + multiple site/API calls) to hold the request open for.

refreshRouter.post("/local", (_req, res) => {
  res.status(202).json({ status: "started" });
  runPipeline().catch((err) => console.error("[refresh] local pipeline failed", err));
});

// Re-crawls only countries already in memory (visited_country) — never the full country list.
refreshRouter.post("/world", (_req, res) => {
  res.status(202).json({ status: "started" });
  refreshVisitedCountries().catch((err) => console.error("[refresh] world pipeline failed", err));
});
