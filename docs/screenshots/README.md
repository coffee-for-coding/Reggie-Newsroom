# Screenshots

Captures of the running app, for the documentation draft.

**These files are not in the repo yet.** The images were shared in a chat session, which is not a
filesystem I can read from — save them here yourself using the filenames below and everything that
references them will line up.

| Filename | What it shows |
|---|---|
| `01-local-dortmund-boundary.png` | Local view, Dortmund. City boundary (place-level polygon), major-road corridors, Region Brief with density flagged red, legend bottom-left. |
| `02-local-news-memory.png` | News Memory drawer in **local** view — regions only (Dortmund current, Jamshedpur), with story counts. Proves the local/world memory split. |
| `03-local-jamshedpur-flags.png` | Local view, Jamshedpur. **District** boundary (city has no polygon in OSM), 9 story flags at real addresses, one red incident flag. |
| `04-world-uk-expanded.png` | World view, United Kingdom. Country Brief expanded: momentum strip, 5 indicator cards, Government & Sectors. |
| `05-world-uk-collapsed.png` | Same country, everything collapsed — the default state. GDP, status pill, score and momentum only. |
| `06-world-news-memory.png` | News Memory in **world** view — countries only, with per-country editable source lists and Update & re-crawl. |

## Notes for the documentation

Two things in these captures are worth calling out rather than glossing:

- **02 vs 06** are the same button in different views. That is the point — memory is scoped, so
  local regions never appear on the world map and vice versa.
- **01 vs 03** show the boundary fallback working. Dortmund resolves to its own city polygon;
  Jamshedpur has none in OpenStreetMap, so the map draws the enclosing district and the legend
  says "District boundary" rather than implying those are city limits.
- **03** shows `Major-road corridors (0)` — that capture was taken while the public Overpass
  mirrors were failing. A current capture should show a non-zero count; if it says
  "Road corridors unavailable" the upstream is down, not the app.
