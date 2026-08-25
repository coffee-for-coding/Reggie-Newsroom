import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function migrate() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8");
  await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";'); // gen_random_uuid()
  await client.query(sql);
  await client.end();
  console.log("migration applied");
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
