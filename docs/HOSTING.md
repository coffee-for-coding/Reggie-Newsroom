# Hosting Reggie Newsroom for free

Assessed August 2026. Free tiers change often — re-check before committing.

## The short answer

The **World view can go online free almost as-is.** The **Local view cannot**, without swapping
three dependencies. All three already have working replacements inside this repo.

## What blocks a free deploy

| Blocker | Why it breaks | Fix |
|---|---|---|
| **NewsAPI free tier** | Developer plan is **localhost-only** — CORS is refused from any deployed domain, 100 req/day, articles delayed 24h, commercial use forbidden. First paid tier is **$449/month**. | Replace with RSS. `crawler/world_crawler.py` already does exactly this, keyless, for the world view — point it at local outlets. |
| **Ollama (`llama3.1:8b`)** | Needs multiple GB of RAM plus model weights. Free tiers give ~512 MB. | Drop the Reporter/Prompter LLM calls for local stories. They currently *rewrite publisher copy*, which is slower and less accurate than showing it verbatim. This also cuts a region run from ~475s to ~10s. |
| **Google Geocoding** | Requires a billing account even inside the free credit. | Nominatim — already used in `agents/regionGeo.ts` for boundaries. Keyless. Costs: 1 req/sec limit and an attribution requirement. |
| **`node-cron` on a sleeping host** | Free hosts idle out; an in-process cron silently stops firing. | Move the schedule off-box — a GitHub Actions cron hitting `/api/refresh`. Solves the sleep problem and the cron problem together. |
| **Python + Node in one runtime** | Node `spawn`s the Python crawler, so both must exist in the image. | Deploy as a Docker image rather than a Node buildpack. |

## Recommended free stack

```
Frontend   Cloudflare Pages / Netlify   static build, no sleep, no card
Backend    Render (Docker, free web service)   Node + Python in one image
Database   Neon Postgres free tier   already in use, unchanged
Scheduler  GitHub Actions cron   pings /api/refresh, also wakes the host
```

**Render free** is the least-friction backend: deploys from GitHub, needs no card, supports Docker.
Its one real trade is that the service sleeps after ~15 minutes idle, so the first request after a
quiet period is slow. The GitHub Actions ping doubles as a keep-warm.

If a service that never sleeps matters more than avoiding a card, **Koyeb** and **Northflank** both
have genuinely free tiers but require a card for identity verification.

Avoid: **Fly.io** (free tier is now a 2-hour trial for new accounts) and **Railway** (one-time $5
credit for 30 days, then paid).

## Work required

Roughly, in order of how much it unblocks:

1. Point the RSS crawler at local sources and retire the NewsAPI path in `agents/rnd.ts`.
2. Bypass Reporter/Prompter for local stories — publisher headline and description verbatim,
   matching the world view.
3. Swap `shared/geocode.ts` from Google to Nominatim, honouring the 1 req/sec limit.
4. Add a `Dockerfile` with both Node and Python.
5. Replace `orchestrator/scheduler.ts` cron with a GitHub Actions workflow.

Steps 1–3 are each a swap to something the codebase already does elsewhere, not new capability.

## What stays free forever regardless

Every data source the world view depends on is keyless and unmetered: publisher RSS, World Bank
Open Data, Wikidata SPARQL, Wikipedia REST, MyMemory translation, Nominatim, Overpass. None of them
need an account. That is why the world half deploys cleanly and the local half does not — the local
half is the only part that ever depended on a commercial API.

## Sources

- [NewsAPI free-tier restrictions](https://apitube.io/blog/post/best-free-news-apis-honest-limitations)
- [Platforms with a real free tier, 2026](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026)
- [Free cloud deploy platforms ranked, 2026](https://snapdeploy.dev/blog/free-cloud-deployment-platforms-2026-comparison)
- [Fly.io alternatives after the free tier ended](https://expresstech.io/7-fly-io-alternatives-in-2026-real-pricing-after-the-free-tier-died/)
