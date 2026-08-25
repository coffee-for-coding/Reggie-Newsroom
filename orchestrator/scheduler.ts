import cron from "node-cron";
import "dotenv/config";
import { runPipeline } from "./pipeline.js";
import { refreshVisitedCountries } from "./worldPipeline.js";

const schedule = process.env.PIPELINE_CRON ?? "0 * * * *"; // hourly default
// Now scoped to visited_country only (not a fixed batch), so hourly is cheap regardless of scale.
const worldSchedule = process.env.WORLD_PIPELINE_CRON ?? "0 * * * *";

export function startScheduler() {
  cron.schedule(schedule, async () => {
    console.log(`[scheduler] running local/national pipeline at ${new Date().toISOString()}`);
    try {
      const stories = await runPipeline();
      console.log(`[scheduler] published ${stories.length} stories`);
    } catch (err) {
      console.error("[scheduler] pipeline failed", err);
    }
  });
  console.log(`[scheduler] local/national pipeline started with cron "${schedule}"`);

  cron.schedule(worldSchedule, async () => {
    console.log(`[scheduler] refreshing visited countries at ${new Date().toISOString()}`);
    try {
      const results = await refreshVisitedCountries();
      console.log(`[scheduler] world refresh: ${results.length} countries re-crawled`);
    } catch (err) {
      console.error("[scheduler] world refresh failed", err);
    }
  });
  console.log(`[scheduler] world refresh started with cron "${worldSchedule}"`);
}
