// Seeds the world_country classification table. Idempotent — safe to re-run.
import "dotenv/config";
import { pool } from "./pool.js";
import { WORLD_COUNTRIES } from "../shared/worldCountries.js";

async function seedWorld() {
  for (const c of WORLD_COUNTRIES) {
    await pool.query(
      `INSERT INTO world_country (code, name, world_region, lat, lng, in_batch)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (code) DO UPDATE SET name = $2, world_region = $3, lat = $4, lng = $5, in_batch = $6`,
      [c.code, c.name, c.worldRegion, c.lat, c.lng, c.inBatch],
    );
  }
  console.log(`seeded ${WORLD_COUNTRIES.length} countries (${WORLD_COUNTRIES.filter((c) => c.inBatch).length} in active batch)`);
  await pool.end();
}

seedWorld().catch((err) => {
  console.error(err);
  process.exit(1);
});
