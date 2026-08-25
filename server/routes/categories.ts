import { Router } from "express";
import { pool } from "../../db/pool.js";

export const categoriesRouter = Router();

categoriesRouter.get("/", async (_req, res) => {
  const { rows } = await pool.query(
    'SELECT slug, label, weight, is_enabled AS "isEnabled" FROM category ORDER BY weight DESC',
  );
  res.json(rows);
});

categoriesRouter.post("/", async (req, res) => {
  const { slug, label, weight } = req.body as { slug: string; label: string; weight?: number };
  if (!slug || !label) return res.status(400).json({ error: "slug, label required" });
  await pool.query(
    `INSERT INTO category (slug, label, weight) VALUES ($1,$2,$3)
     ON CONFLICT (slug) DO UPDATE SET label = $2, weight = $3`,
    [slug, label, weight ?? 1.0],
  );
  res.status(201).json({ slug, label, weight: weight ?? 1.0 });
});

categoriesRouter.patch("/:slug", async (req, res) => {
  const { isEnabled, weight } = req.body as { isEnabled?: boolean; weight?: number };
  await pool.query(
    "UPDATE category SET is_enabled = COALESCE($2, is_enabled), weight = COALESCE($3, weight) WHERE slug = $1",
    [req.params.slug, isEnabled ?? null, weight ?? null],
  );
  res.status(204).end();
});
