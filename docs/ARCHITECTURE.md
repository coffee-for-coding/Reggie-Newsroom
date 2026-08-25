# Architecture

Technical reference for Reggie Newsroom. For the product overview see the [README](../README.md).

## Contents

- [Shape](#shape)
- [The local pipeline](#the-local-pipeline)
- [The world crawler](#the-world-crawler)
- [Country Pulse](#country-pulse)
- [Government & Sectors](#government--sectors)
- [Region Brief](#region-brief)
- [Map geometry](#map-geometry)
- [Incident detection](#incident-detection)
- [Storage](#storage)
- [HTTP surface](#http-surface)
- [Responsive layout](#responsive-layout)
- [Decisions worth explaining](#decisions-worth-explaining)
- [Known-broken and unverified](#known-broken-and-unverified)

## Shape

```
agents/          rnd.ts, cameraman.ts, reggie.ts, archivist.ts, reporter.ts, prompter.ts (local)
                 worldCrawlerPy.ts, socialSignals.ts, countryPulse.ts, countryProfile.ts,
                 regionProfile.ts, regionGeo.ts (world + region data)
crawler/         world_crawler.py — the Python R&D arm, requirements.txt
orchestrator/    pipeline.ts (local sequence), worldPipeline.ts (on-demand crawl + memory),
                 scheduler.ts (cron for both)
server/          Express API
db/              schema.sql, migrate.ts, seed.ts, seedWorld.ts, pool.ts
shared/          types, per-country sources, pulse scoring, incident rules, geocode, llm
web/             React UI — Leaflet for both maps
docs/            this file, HOSTING.md, screenshots/
```

One Express server owns the database and every outbound call. The browser never talks to an
external API directly, which keeps keys server-side and lets every upstream response be cached.

## The local pipeline

Six agents, fixed order, in `orchestrator/pipeline.ts`:

| # | Agent | Function | Does |
|---|---|---|---|
| 1 | R&D Team | `runRnd()` | Finds news that actually mentions the region |
| 2 | Cameraman | `runCameraman()` | Geocodes to a real address, attaches the publisher's image |
| 3 | Reggie | `runReggie()` | Ranks against editorial policy |
| 4 | Archivist | `runArchivist()` | Links related earlier coverage |
| 5 | Reporter | `draftStory()` | Drafts the bulletin |
| 6 | Prompter | `proofStory()` | Proofreads |

**Relevance is enforced, not assumed.** An earlier version queried NewsAPI per category
(`"Jamshedpur sports"`) and trusted the ranking, which is how German and global stories ended up
filed under an Indian city. Now one query per region, and every candidate must mention the place by
name — or a landmark inside it, pulled from Wikidata `P131`. The country term is deliberately
dropped: a story mentioning only "India" is not local news about Jamshedpur.

**No categories.** The per-category loop cost N queries and N model calls per refresh to produce a
taxonomy nothing displayed. Removing it took R&D from ~135s to under a second.

**Both LLM steps validate their output shape.** A local model asked for `{"points": string[]}` will
sometimes return a bare string; that propagated downstream and crashed the Prompter with
`story.bodyPoints.map is not a function`. Reporter and Prompter now both check for an array of
strings before accepting.

## The world crawler

`crawler/world_crawler.py`, spawned by Node as a child process, streaming NDJSON over stdout for
live progress and one final `result` event.

| Setting | Value | Why |
|---|---|---|
| `MAX_AGE` | 24 h | Anything older isn't news |
| `MAX_PER_SOURCE` | 25 | Stops one prolific outlet dominating |
| `MAX_TOTAL` | 120 | Ceiling per country |
| `SIMILARITY_THRESHOLD` | 0.6 | Jaccard overlap to call two headlines the same story |
| `MAX_TRANSLATIONS` | 40 | Cap on MyMemory calls per crawl |
| `FETCH_TIMEOUT` | 12 s | Per feed |
| `CRAWL_TIMEOUT_MS` | 900 s | Node kills the child past this |

Feed discovery: override map → homepage `<link rel="alternate">` → common path conventions
(`/rss`, `/feed`, `/rss.xml`, `/feed.xml`). About 30 outlets have verified overrides.

## Country Pulse

15 World Bank indicators across five cards (Economy, People, Government, Future, Global Position),
cached 7 days in `country_pulse`.

> **The scores are derived, not official.** No external body publishes a "7.1/10" for a country. The
> raw indicator values are real World Bank data; the 0–10 scores, card averages and status label are
> computed by this app using the piecewise thresholds in `shared/pulse.ts`. Edit a threshold and the
> score changes.

Each indicator maps to 0–10 via piecewise-linear stops — some higher-is-better, some lower, and
fertility/inflation score highest near a target rather than at an extreme. A card score is the mean
of whichever indicators returned data; missing series are omitted, never imputed. Trend arrows
compare latest against oldest in a ~6-point window with a deadband so noise doesn't register.

Rule of Law and Government Effectiveness are excluded: they live in the World Bank's WGI dataset,
which the v2 indicator endpoint doesn't serve.

## Government & Sectors

Wikidata for politics, World Bank for sectors. Cached 24h in `country_profile`.

"In office since" comes from the **P580 start-time qualifier**, reached through the `p:`/`ps:`
statement node rather than the `wdt:` shortcut — the shortcut drops qualifiers. Only open terms
count; statements with a P582 end date are filtered out.

Two Wikidata traps, both hit in practice:

- **Many people have no English label at all.** Narendra Modi's name lives under the
  language-neutral `mul` label, so `LANG(?x) = "en"` returned nothing. Every name lookup accepts
  both `en` and `mul`.
- **Records go stale silently.** India's "Leader of the Opposition" still carried a holder who left
  in 2022 with no end date written. The query orders by start date and takes the newest, which
  mitigates staleness without eliminating it.

**"Sectors known for globally" is not a published statistic.** The card shows real export
composition, explicitly labelled as what the country sells abroad.

## Region Brief

Population and area from Wikidata, description from Wikipedia's REST summary, per-capita income
from World Bank `NY.GDP.PCAP.CN` — already denominated in local currency, so no FX lookup is needed.

The Wikidata query is anchored on the label plus a required `P1082`. An earlier version walked
`wdt:P31/wdt:P279* wd:Q486972` to prove the item was a city; that transitive path timed out the
endpoint on Jamshedpur, and requiring a population statement filters non-places just as well.

**Density** is compared against the country's own average (`EN.POP.DNST`) with a 10% dead band —
red above, green below, cyan within.

**Per-capita income is shown uncoloured.** No free source publishes a city, district *or* state
per-capita figure — `P2132` was checked and is empty for Jamshedpur, Dortmund, Pune, Jharkhand, East
Singhbhum and North Rhine-Westphalia alike. There is nothing local to compare against the national
average, so nothing is claimed.

## Map geometry

`agents/regionGeo.ts`. Boundary from Nominatim, road corridors from Overpass. Cached 30 days.

Two traps, both found against real places:

1. **Not every place has a boundary.** Jamshedpur exists in OSM only as a `place/city` point. When
   the place itself has no polygon, the code walks outward through its administrative hierarchy to
   the enclosing district — and the legend says "District boundary" so it is never mistaken for city
   limits.
2. **Names are not unique.** Searching "Jamshedpur" also returns a *different* Jamshedpur in Madhya
   Pradesh which **does** have a polygon, so a naive "first result with a polygon" would confidently
   draw the wrong city. Every candidate is bounding-box checked against the geocoded coordinates.

**Traffic shading is OSM road classification** (motorway/trunk/primary), not measured traffic.
Public Overpass instances fail regularly — three mirrors are tried in order, and a
`corridorsAvailable` flag distinguishes "no major roads here" from "the service was down" so a
transient outage isn't cached for a month.

## Incident detection

`shared/incidents.ts`. Keyword rules, not a model call — deliberately.

The map makes a factual-looking claim ("a robbery happened on this street"), so the rule that
produced it must be inspectable and identical every run. A local model classifying the same headline
two different ways across refreshes would move flags around the map for no reason.

Three types: `crime`, `accident`, `fire`. Verified against a fixture set including negatives
("council debates budget", "police outreach programme") that must *not* flag.

**A story only earns a map flag if it names somewhere specific.** Anything resolving no better than
`locality` is the city centroid; those are dropped entirely rather than piling every headline onto
one pin. Location extraction prefers phrases after a locational preposition ("at MGMMCH", "near
Dimna Lake") over any capitalised word, since those name where something happened rather than a
person or company.

## Storage

Postgres. Schema in `db/schema.sql`, applied by `npm run db:migrate` (safe to re-run).

| Group | Tables |
|---|---|
| Local newsroom | `region`, `category`, `story`, `story_image`, `story_link`, `story_relation` |
| World reference | `world_country`, `world_country_stat` |
| World content | `world_article` |
| Memory | `visited_country` (per-country sources in JSONB) |
| Cached upstream | `country_pulse` (7d), `country_profile` (24h), `region_profile` (24h), `region_geo` (30d) |

Local memory needs no table — the `region` table already keeps every region ever set, with
`is_active` flagging the current one.

## HTTP surface

| Method | Route | Does |
|---|---|---|
| GET | `/api/stories` | Local bulletins |
| GET | `/api/region` | Active local + national regions |
| POST | `/api/region` | Set a region, kick off a pipeline run |
| GET | `/api/region/progress/:id` | Poll a running local pipeline |
| GET | `/api/region/memory` | Local regions covered |
| DELETE | `/api/region/memory/:id` | Forget a region |
| GET | `/api/region/profile/:id` | Population, income, known-for |
| GET | `/api/region/geo/:id` | Boundary + road corridors |
| GET | `/api/world/countries` | Country list |
| POST | `/api/world/crawl/:code` | Start an on-demand crawl |
| GET | `/api/world/crawl/:code` | Poll crawl progress |
| GET | `/api/world/visited` | News Memory |
| PATCH | `/api/world/visited/:code` | Edit that country's sources |
| DELETE | `/api/world/visited/:code` | Forget one country |
| DELETE | `/api/world/visited` | Wipe all memory |
| GET | `/api/world/pulse/:code` | 15 indicators + derived scores |
| GET | `/api/world/profile/:code` | Government + sectors |
| GET | `/api/world/articles` | Headlines for a country |
| GET | `/api/world/network` | Topic graph across visited countries |
| POST | `/api/refresh` | Manual refresh |
| GET | `/api/health` | Liveness |

## Responsive layout

The shell is a horizontal split (map · drag handle · panel) whose width comes from an inline
percentage set by the drag handler — which is why the breakpoint rules overriding it need
`!important`.

- **Phone (≤767px)** — stacks map over panel, hides the drag handle (mouse-only, no touch
  equivalent). Map height is `min(45vh, 66vw)`, tracking the map's own aspect ratio: at the fitted
  bounds the world renders about 0.66× its width, so a taller box only pads empty ocean. Rows get
  14px padding for a ~44px touch target; grids drop to one column.
- **Tablet (768–1023px)** — keeps the split, floors the panel at 300px.
- **Desktop (≥1024px)** — unchanged.

The view toggle and News Memory render **outside** the Bootstrap navbar collapse. Inside it, a
`navbar-expand-lg` would bury both behind the hamburger on every screen under 992px, tablets
included. The wordmark shortens to `R://N` below md rather than hiding.

## Decisions worth explaining

### RSS instead of scraping homepages

The single biggest change in the project.

| Measure | Scraping | RSS |
|---|---|---|
| Time per country | 190–855 s | 2 s |
| Articles returned | 6–13 | 44 |
| With images | 1 of 13 | 44 of 44 |
| With real timestamps | 0 | 44 of 44 |

It also removed the need for a model to write summaries or extract images, because publishers supply
both as structured fields.

### Deterministic clustering, not a model

Grouping the same story across outlets is token-overlap (Jaccard) in Python. Reproducible, instant,
free — and it means an English-language country needs no inference at all.

### A translation API instead of the local model

An 8B model on this hardware needed ~20s per headline, which blew past the crawl timeout and made
translation fail silently. MyMemory returns in about a second, keyless. Spain's 25 headlines went
from failing to 11 seconds total.

### Fractional map zoom

Leaflet's `zoomSnap` defaults to 1, so a 375px-wide container rounds its true fit zoom of ~0.55 up
to 1 and renders the world 512px wide — cut off on every phone. `zoomSnap={0}` is what makes the
world fit.

### ResizeObserver over Leaflet's resize event

Leaflet's own `resize` rides on the window event, which never fires when only the panel divider
moves. Observing the container catches both. Re-fitting is skipped once the user has panned or
zoomed — detected from raw `pointerdown`/`wheel` input, because `invalidateSize` shifts the centre
and emits a zoom *before* `resize` lands and is otherwise indistinguishable from a real gesture.

### No raster basemap on the world map

Country vectors are painted on a flat ocean colour. A dark tile layer under dark polygons destroyed
land/ocean contrast and introduced tile-seam banding and failed-tile blocks. Dropping it also removed
an external runtime dependency.

### Antimeridian handling

Natural Earth's Russia, Fiji and Antarctica rings cross or encircle the antimeridian, which Leaflet
renders as full-width bands across the map. `countryPolygons.ts` unwraps the wrapped ones and
duplicates the overhang onto the opposite edge. Antarctica genuinely encircles the pole so it can't
be unwrapped, and is excluded — no news, not selectable.

## Known-broken and unverified

- **Times of Israel** and **Arab News** return 403 to non-browser clients.
- **Korea Herald** and **Jakarta Post** documented feed paths 404.
- **GDELT** is wired in as an optional supplementary source but is **unverified** — it returned HTTP
  429 for every request from this network, including after long cooldowns. It fails silently; RSS
  carries the feature.
- **Reddit** requires OAuth client credentials; without them `shared/reddit.ts` degrades to empty.
- **`mentions`** is distinct source-domain count in one crawl, not a public view count.
- **`coverage_pct`** spans visited countries only, not the world.
