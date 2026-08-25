// Run once after migrate to set your initial coverage + starter categories.
import "dotenv/config";
import { pool } from "./pool.js";

const REGIONS = [
  { scope: "local", name: "Dortmund", lat: 51.5136, lng: 7.4653, radiusKm: 25 },
  { scope: "national", name: "Germany", lat: 51.1657, lng: 10.4515, radiusKm: 450 },
] as const;

const CATEGORIES = [
  { slug: "local", label: "Local", weight: 1.0 },
  { slug: "politics", label: "Politics", weight: 0.8 },
  { slug: "tech", label: "Tech", weight: 0.9 },
  { slug: "sports", label: "Sports", weight: 0.6 },
  { slug: "weather", label: "Weather", weight: 0.7 },
];

async function seed() {
  for (const r of REGIONS) {
    await pool.query(
      "INSERT INTO region (scope, name, lat, lng, radius_km) VALUES ($1,$2,$3,$4,$5)",
      [r.scope, r.name, r.lat, r.lng, r.radiusKm],
    );
  }
  for (const c of CATEGORIES) {
    await pool.query(
      "INSERT INTO category (slug, label, weight) VALUES ($1,$2,$3) ON CONFLICT (slug) DO NOTHING",
      [c.slug, c.label, c.weight],
    );
  }
  console.log("seeded regions (Dortmund/local, Germany/national) + categories");
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
