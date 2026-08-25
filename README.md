<div align="center">

# `REGGIE://NEWSROOM`

**A one-person newsroom that reads the world's press for you — and tells you where every number came from.**

Local reporting pinned to the street it happened on. Any country's press, on demand, in English.
No paid APIs. No account. Runs on your own machine.

</div>

---

## Why this exists

Most news apps have the same three problems.

**They decide what you see.** An algorithm optimises for engagement, and you end up with a feed
tuned to keep you scrolling rather than to keep you informed. Reggie has no ranking model and no
engagement objective. You pick a place; it reports that place.

**They flatten the world into a headline list.** Reading that something happened "in Jamshedpur"
tells you far less than seeing it happen *on Marine Drive Road*. Reggie geocodes every story it can
and plants a flag at the actual address — and it plants one **only** when the story names somewhere
specific, so an empty patch of map means "nothing reported here", not "we couldn't be bothered".

**They tell you a number without telling you where it came from.** This is the one that matters
most. Reggie shows a country's GDP growth, life expectancy, debt-to-GDP, who governs it and how long
they've been in power — and every single figure is labelled with its source and its limits. Where a
statistic genuinely doesn't exist, it says so instead of inventing one. The 0–10 health scores are
marked as *this app's own arithmetic*, not an official rating, everywhere they appear.

### What that gets you

- **Two scales in one app.** Your street and the planet, one toggle apart.
- **Any country's press in English**, translated automatically, on demand.
- **Crime, accidents and fires flagged on the map**, detected by an inspectable keyword rule rather
  than a model that might classify the same headline differently tomorrow.
- **Real administrative boundaries** and the road corridors where traffic actually builds up.
- **It remembers.** Click a country once and it stays in News Memory, refreshed hourly — nothing
  else is ever crawled, so it stays fast no matter how long you use it.
- **Zero recurring cost.** Every data source in the world view is keyless and unmetered.

---

## Screenshots

> Images live in [`docs/screenshots/`](docs/screenshots/) — see that folder's README for the
> filenames if they are not yet committed.

### Local view — your city, mapped

![Local view, Dortmund](docs/screenshots/01-local-dortmund-boundary.png)

Dortmund's real city boundary, major-road corridors in amber, and the Region Brief: population,
area, density (red — above the national average), per-capita income, and what the place is known
for. The legend names exactly what the shading is.

### Stories flagged where they happened

![Local view, Jamshedpur](docs/screenshots/03-local-jamshedpur-flags.png)

Jamshedpur. Nine flags, each at a real address — Tata Steel, Dimna Lake, Marine Drive Road. The red
one is a crime report. Five other stories from the same run named no location and are deliberately
absent from the map. Note the boundary here is the **district**: Jamshedpur has no city polygon in
OpenStreetMap, and the legend says so rather than pretending otherwise.

### World view — any country, on demand

![World view, United Kingdom expanded](docs/screenshots/04-world-uk-expanded.png)

Click a country and it crawls that country's press. The Country Brief opens collapsed; expanded it
shows 15 World Bank indicators across five areas, then who governs, the opposition, and the
economy's real sector and export composition.

![World view collapsed](docs/screenshots/05-world-uk-collapsed.png)

The default state — GDP, status, score, momentum. Everything else is one click away.

### Memory, scoped to where you are

| Local | World |
|---|---|
| ![Local memory](docs/screenshots/02-local-news-memory.png) | ![World memory](docs/screenshots/06-world-news-memory.png) |

The same button, two different views. In local it lists regions you've covered; in world, countries
with their editable source lists. They never mix.

---

## How it works

```mermaid
flowchart TB
  B["Browser · React + Leaflet"]
  API["Express API"]
  ORC["Orchestrator + scheduler"]
  AG["Agents"]
  PY["Python crawler"]
  DB[("Postgres")]
  RSS["Publisher RSS"]
  WB["World Bank"]
  WD["Wikidata"]
  OSM["OSM · Nominatim + Overpass"]

  B -->|fetch /api| API
  API --> DB
  API --> ORC
  ORC --> AG
  AG -->|spawn · NDJSON| PY
  PY --> RSS
  AG --> WB
  AG --> WD
  AG --> OSM
```

**The world half** crawls publishers' RSS feeds directly — no API key, no scraping. Each feed gives
headline, publisher-written summary, timestamp and thumbnail as structured data. Non-English
headlines are machine-translated. Stories covering the same event across outlets are grouped by
token overlap, not by a model.

**The local half** runs a six-agent pipeline in sequence: **R&D** finds news that actually mentions
your region → **Cameraman** geocodes it and attaches the publisher's image → **Reggie** ranks it →
**Archivist** links related earlier coverage → **Reporter** drafts → **Prompter** proofreads.

**Nothing is crawled until you ask.** A country you've never clicked costs nothing. One you have
joins News Memory and is refreshed hourly from then on.

Full technical detail, including the traps found while building it, is in
**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

---

## Quick start

```bash
npm install && npm install --prefix web
pip install -r crawler/requirements.txt
cp .env.example .env      # fill in DATABASE_URL and the optional keys
npm run db:migrate
npm run db:seed-world
```

Then two terminals:

```bash
npm run dev:server        # API on :4000
npm run dev --prefix web  # UI on :5173
```

You need Postgres (the [Neon](https://neon.tech) free tier is fine) and, for the local pipeline's
drafting steps, [Ollama](https://ollama.com) running `llama3.1:8b`. The **world view needs neither
an API key nor a model** — it works with just a database.

---

## Documentation

| Document | Contents |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Full system design, data provenance, schema, API surface, engineering decisions |
| [docs/HOSTING.md](docs/HOSTING.md) | Deploying free — what blocks it and how to work around each blocker |
| [docs/screenshots/](docs/screenshots/) | Screenshot manifest |

---

## What it deliberately doesn't do

Stated up front, because each one is a choice rather than an oversight:

- **No full article text.** Summaries are the publisher's own RSS description. Article bodies are
  never scraped — licensing and terms of service.
- **The 0–10 scores are this app's arithmetic**, not an official rating. The underlying indicators
  are real World Bank data; the scoring thresholds are in `shared/pulse.ts` and you can change them.
- **Traffic shading is road classification, not measured traffic.** It shows corridors where
  congestion is likely. No free keyless source publishes live traffic.
- **No city-level per-capita income exists** in any free global dataset — checked for cities,
  districts and states alike. The national figure is shown, uncoloured, and labelled as national.
- **"Best known for" is not a statistic.** It's the opening of the place's Wikipedia article,
  attributed as exactly that.
- **Wikidata politics can lag elections.** The query takes the most recent open term to reduce
  staleness without eliminating it. Missing fields read "not recorded" rather than being guessed.
- **Incident detection matches wording**, so a headline discussing crime policy can be flagged. The
  keyword lists favour precision over recall for that reason.

---

## Licence

Personal project. Not affiliated with any news organisation.
