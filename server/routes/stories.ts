import { Router } from "express";
import { pool } from "../../db/pool.js";

export const storiesRouter = Router();

storiesRouter.get("/", async (req, res) => {
  const limit = Number(req.query.limit ?? 20);
  const { rows: stories } = await pool.query(
    `SELECT s.id, s.region_id AS "regionId", r.name AS "regionName", r.scope AS "regionScope",
            s.category_slug AS "categorySlug", s.headline, s.body_points AS "bodyPoints",
            s.status, s.score, s.score_reason AS "scoreReason", s.source_refs AS "sourceRefs",
            s.hotspot_lat AS "hotspotLat", s.hotspot_lng AS "hotspotLng", s.hotspot_label AS "hotspotLabel",
            s.hotspot_country AS "hotspotCountry", s.hotspot_precision AS "hotspotPrecision",
            s.incident_type AS "incidentType",
            s.created_at AS "createdAt", s.published_at AS "publishedAt"
     FROM story s JOIN region r ON r.id = s.region_id
     WHERE r.is_active = true
     ORDER BY s.created_at DESC LIMIT $1`,
    [limit],
  );
  if (stories.length === 0) return res.json([]);

  const ids = stories.map((s) => s.id);
  const [{ rows: images }, { rows: links }] = await Promise.all([
    pool.query("SELECT story_id, url, caption, lat, lng FROM story_image WHERE story_id = ANY($1)", [ids]),
    pool.query("SELECT story_id, url, label FROM story_link WHERE story_id = ANY($1)", [ids]),
  ]);

  for (const story of stories) {
    story.images = images.filter((i) => i.story_id === story.id).map(({ story_id, ...rest }) => rest);
    story.links = links.filter((l) => l.story_id === story.id).map(({ story_id, ...rest }) => rest);
    story.hotspot =
      story.hotspotLat != null
        ? {
            lat: story.hotspotLat,
            lng: story.hotspotLng,
            label: story.hotspotLabel,
            country: story.hotspotCountry,
            precision: story.hotspotPrecision,
          }
        : undefined;
    delete story.hotspotLat;
    delete story.hotspotLng;
    delete story.hotspotLabel;
    delete story.hotspotCountry;
    delete story.hotspotPrecision;
  }

  res.json(stories);
});
