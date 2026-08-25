-- Reggie Newsroom schema

-- 'local' = one active row max, drives the map + hotspot geocoding.
-- 'national' = one active row max, drives country-wide coverage with no map circle.
CREATE TABLE IF NOT EXISTS region (
  id SERIAL PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'local' CHECK (scope IN ('local', 'national')),
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 25,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS category (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  is_enabled BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS story (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id INTEGER REFERENCES region(id),
  category_slug TEXT REFERENCES category(slug),
  headline TEXT NOT NULL,
  body_points JSONB NOT NULL DEFAULT '[]', -- string[]
  status TEXT NOT NULL DEFAULT 'draft', -- draft | prompted | published
  score DOUBLE PRECISION, -- Reggie ranking score
  score_reason TEXT,
  source_refs JSONB NOT NULL DEFAULT '[]', -- [{type, url, title}]
  hotspot_lat DOUBLE PRECISION,
  hotspot_lng DOUBLE PRECISION,
  hotspot_label TEXT,
  hotspot_country TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS story_image (
  id SERIAL PRIMARY KEY,
  story_id UUID REFERENCES story(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS story_link (
  id SERIAL PRIMARY KEY,
  story_id UUID REFERENCES story(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  label TEXT
);

-- Archivist: links a new story to prior related coverage
CREATE TABLE IF NOT EXISTS story_relation (
  id SERIAL PRIMARY KEY,
  story_id UUID REFERENCES story(id) ON DELETE CASCADE,
  related_story_id UUID REFERENCES story(id) ON DELETE CASCADE,
  relation_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_story_region ON story(region_id);
CREATE INDEX IF NOT EXISTS idx_story_created ON story(created_at DESC);

-- Additive migrations for tables that pre-date these columns.
ALTER TABLE story ADD COLUMN IF NOT EXISTS hotspot_lat DOUBLE PRECISION;
ALTER TABLE story ADD COLUMN IF NOT EXISTS hotspot_lng DOUBLE PRECISION;
ALTER TABLE story ADD COLUMN IF NOT EXISTS hotspot_label TEXT;
ALTER TABLE story ADD COLUMN IF NOT EXISTS hotspot_country TEXT;

-- World data layer: country/region classification + globally-crawled articles,
-- separate from the personal local/national `story` pipeline above.

CREATE TABLE IF NOT EXISTS world_country (
  code TEXT PRIMARY KEY, -- ISO 3166-1 alpha-2
  name TEXT NOT NULL,
  world_region TEXT NOT NULL, -- e.g. 'South Asia', 'North America' (geoscheme classification)
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  in_batch BOOLEAN NOT NULL DEFAULT false -- actively crawled for news vs classification-only
);

CREATE TABLE IF NOT EXISTS world_country_stat (
  country_code TEXT PRIMARY KEY REFERENCES world_country(code),
  gdp_usd DOUBLE PRECISION,
  gdp_year INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- No categorization — a flat article list. mentions/coverage_pct/social_relevance_pct are
-- proxies computed from available free sources — see agents/socialSignals.ts for what backs each.
CREATE TABLE IF NOT EXISTS world_article (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code TEXT NOT NULL REFERENCES world_country(code),
  headline TEXT NOT NULL,
  article TEXT, -- source description/snippet, not full scraped article text
  url TEXT,
  image_url TEXT, -- thumbnail scraped from near the headline link, when the source page has one
  mentions INTEGER NOT NULL DEFAULT 0,
  coverage_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  social_relevance_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  sources JSONB NOT NULL DEFAULT '[]', -- [{type, url, title}]
  topic_tag TEXT, -- LLM-extracted canonical topic, used to cluster same story across countries
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE world_article DROP COLUMN IF EXISTS category;
ALTER TABLE world_article ADD COLUMN IF NOT EXISTS image_url TEXT;
-- RSS gives us the publisher's own name and real publish time, unlike homepage scraping.
ALTER TABLE world_article ADD COLUMN IF NOT EXISTS source_name TEXT;
ALTER TABLE world_article ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_world_article_country ON world_article(country_code);
CREATE INDEX IF NOT EXISTS idx_world_article_topic ON world_article(topic_tag);
CREATE INDEX IF NOT EXISTS idx_world_article_fetched ON world_article(fetched_at DESC);

-- Archivist memory: which countries you've opened. Drives on-demand crawling (only these get
-- refreshed, not the whole country list) and lets the app resume where you left off on reopen.
-- sources: NULL means "use the default COUNTRY_SOURCES + GLOBAL_SOURCES list"; once the user
-- edits a country's sources in the News Memory UI, the customized list is stored here and takes
-- over for all future crawls of that country.
CREATE TABLE IF NOT EXISTS visited_country (
  country_code TEXT PRIMARY KEY REFERENCES world_country(code),
  sources JSONB,
  first_visited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE visited_country ADD COLUMN IF NOT EXISTS sources JSONB;

-- Cached Country Pulse payload (World Bank indicators + this app's derived scores). Cached
-- because the source data only changes annually but costs ~15 HTTP calls to assemble.
CREATE TABLE IF NOT EXISTS country_pulse (
  country_code TEXT PRIMARY KEY REFERENCES world_country(code),
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Governing/opposition parties (Wikidata) + sector and export composition (World Bank).
-- Cached separately from the pulse: politics changes on election timescales, not annually.
CREATE TABLE IF NOT EXISTS country_profile (
  country_code TEXT PRIMARY KEY REFERENCES world_country(code),
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Incident classification for the local map's red flags. Deterministic keyword match, not a
-- model call, so the same headline always yields the same flag.
ALTER TABLE story ADD COLUMN IF NOT EXISTS incident_type TEXT;
-- Most specific place the geocoder could resolve ('route' beats 'neighborhood' beats 'locality'),
-- so a flag can sit on the street a robbery happened on rather than the city centroid.
ALTER TABLE story ADD COLUMN IF NOT EXISTS hotspot_precision TEXT;

-- Population, area, description and per-capita income for a local region. Separate from
-- country_profile: keyed by region row, and its sources are city-level rather than national.
CREATE TABLE IF NOT EXISTS region_profile (
  region_id INTEGER PRIMARY KEY REFERENCES region(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Local stories are no longer separated into categories, but story.category_slug still carries
-- a foreign key. A single 'general' row satisfies it without reintroducing a taxonomy.
INSERT INTO category (slug, label, weight, is_enabled)
VALUES ('general', 'General', 1.0, true)
ON CONFLICT (slug) DO NOTHING;

-- Boundary polygon + major-road corridors for a local region. Cached hard: administrative
-- boundaries and road classifications change on a timescale of years, and Nominatim/Overpass
-- are shared community services that should not be re-queried on every page load.
CREATE TABLE IF NOT EXISTS region_geo (
  region_id INTEGER PRIMARY KEY REFERENCES region(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
