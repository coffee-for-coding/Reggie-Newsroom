#!/usr/bin/env python3
"""
World Crawler (R&D Team, Python arm): pulls a country's news from RSS/Atom feeds — every outlet
publishes one, they need no API key or auth, and unlike homepage scraping they hand us the five
fields the UI actually needs (source name, headline, publisher-written summary, publish
timestamp, thumbnail image) as structured data. This also fixes sites like the BBC that render
homepage images via client-side JS but expose them properly in RSS <media:thumbnail>.

Feed URLs are auto-discovered from each source homepage's <link rel="alternate"> tag, with an
override map for outlets that don't advertise one. GDELT is queried as an optional supplementary
source (free, no key, but heavily rate-limited — degrades silently if unavailable).

The local LLM is used only for translating non-English headlines/summaries into English.
Clustering of the same story across sources is deterministic Python (token overlap), not the LLM,
which keeps crawls fast — an all-English country needs no LLM call at all.

Input (stdin, JSON):  {"country": "Germany", "sources": ["https://...", ...]}

Output (stdout): newline-delimited JSON progress events, ending with one {"event": "result", ...}
  {"event": "source_start", "domain": ..., "index": i, "total": n}
  {"event": "source_done", "domain": ..., "index": i, "total": n, "count": N}
  {"event": "translating", "count": N}
  {"event": "result", "articles": [...]}
"""
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from html import unescape
from urllib.parse import urljoin, urlparse

import feedparser
import requests
from bs4 import BeautifulSoup

HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; ReggieNewsroomCrawler/0.1)"}
FETCH_TIMEOUT = 12
MAX_PER_SOURCE = 25
MAX_TOTAL = 120
MAX_AGE = timedelta(hours=24)
SIMILARITY_THRESHOLD = 0.6

# Outlets whose homepage doesn't advertise <link rel="alternate">, or blocks homepage fetches.
# Every entry below was verified to return parseable entries at build time.
FEED_OVERRIDES = {
    # English-language
    "bbc.com": "https://feeds.bbci.co.uk/news/rss.xml",
    "bbc.co.uk": "https://feeds.bbci.co.uk/news/rss.xml",
    "npr.org": "https://feeds.npr.org/1001/rss.xml",
    "cbc.ca": "https://www.cbc.ca/webfeed/rss/rss-topstories",
    "ctvnews.ca": "https://www.ctvnews.ca/rss/ctvnews-ca-top-stories-public-rss-1.822009",
    "aljazeera.com": "https://www.aljazeera.com/xml/rss/all.xml",
    "dw.com": "https://rss.dw.com/rdf/rss-en-all",
    "france24.com": "https://www.france24.com/en/rss",
    "japantimes.co.jp": "https://www.japantimes.co.jp/feed/",
    "thehindu.com": "https://www.thehindu.com/news/national/feeder/default.rss",
    "indianexpress.com": "https://indianexpress.com/feed/",
    "ndtv.com": "https://feeds.feedburner.com/ndtvnews-top-stories",
    "scmp.com": "https://www.scmp.com/rss/91/feed",
    "abc.net.au": "https://www.abc.net.au/news/feed/51120/rss.xml",
    "dawn.com": "https://www.dawn.com/feeds/home",
    "thedailystar.net": "https://www.thedailystar.net/rss.xml",
    "bangkokpost.com": "https://www.bangkokpost.com/rss/data/topstories.xml",
    # Non-English (translated downstream)
    "elpais.com": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada",
    "rtve.es": "https://api2.rtve.es/rss/temas_noticias.xml",
    "lemonde.fr": "https://www.lemonde.fr/rss/une.xml",
    "spiegel.de": "https://www.spiegel.de/schlagzeilen/index.rss",
    "tagesschau.de": "https://www.tagesschau.de/xml/rss2/",
    "corriere.it": "https://xml2.corriereobjects.it/rss/homepage.xml",
    "ansa.it": "https://www.ansa.it/sito/ansait_rss.xml",
    "repubblica.it": "https://www.repubblica.it/rss/homepage/rss2.0.xml",
    "g1.globo.com": "https://g1.globo.com/rss/g1/",
    "clarin.com": "https://www.clarin.com/rss/lo-ultimo/",
    "lanacion.com.ar": "https://www.lanacion.com.ar/arc/outboundfeeds/rss/",
    "nos.nl": "https://feeds.nos.nl/nosnieuwsalgemeen",
}

# Tried (in order) when a source is neither in the override map nor advertises a feed.
FEED_CONVENTIONS = ("/rss", "/feed", "/rss.xml", "/feed.xml")

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "by",
    "from", "as", "is", "are", "was", "were", "be", "been", "has", "have", "had", "will",
    "after", "over", "into", "its", "it", "his", "her", "their", "this", "that", "says", "say",
}


def emit(event: dict):
    print(json.dumps(event), flush=True)


def domain_of(url: str) -> str:
    return urlparse(url).netloc.replace("www.", "")


def discover_feed(url: str) -> str | None:
    """Resolves a source homepage to its feed: verified override first (cheapest and most
    reliable, and works for outlets that 403 homepage fetches), then the site's own
    <link rel="alternate"> advertisement, then a short list of common path conventions."""
    domain = domain_of(url)
    for known_domain, feed in FEED_OVERRIDES.items():
        if known_domain in domain:
            return feed

    try:
        res = requests.get(url, headers=HEADERS, timeout=FETCH_TIMEOUT)
        res.raise_for_status()
        soup = BeautifulSoup(res.content, "html.parser")
        for link in soup.find_all("link", rel=lambda v: v and "alternate" in v):
            if link.get("type") in ("application/rss+xml", "application/atom+xml") and link.get("href"):
                return urljoin(url, link["href"])
    except requests.RequestException as e:
        print(f"[crawler] feed discovery failed for {url}: {e}", file=sys.stderr)

    root = f"https://{urlparse(url).netloc}"
    for path in FEED_CONVENTIONS:
        try:
            res = requests.get(root + path, headers=HEADERS, timeout=8)
            if res.status_code == 200 and feedparser.parse(res.content).entries:
                return root + path
        except requests.RequestException:
            continue
    return None


def strip_html(text: str) -> str:
    if not text:
        return ""
    return " ".join(unescape(BeautifulSoup(text, "html.parser").get_text(" ", strip=True)).split())


def entry_image(entry) -> str | None:
    for key in ("media_thumbnail", "media_content"):
        media = entry.get(key)
        if media and isinstance(media, list) and media[0].get("url"):
            return media[0]["url"]
    for link in entry.get("links", []) or []:
        if link.get("type", "").startswith("image") and link.get("href"):
            return link["href"]
    # Some feeds only embed the image inside the HTML summary.
    summary_html = entry.get("summary", "") or ""
    if "<img" in summary_html:
        img = BeautifulSoup(summary_html, "html.parser").find("img")
        if img and img.get("src"):
            return img["src"]
    return None


def entry_published(entry) -> datetime | None:
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if not parsed:
        return None
    try:
        return datetime(*parsed[:6], tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def fetch_feed_articles(source_url: str) -> list[dict]:
    feed_url = discover_feed(source_url)
    if not feed_url:
        print(f"[crawler] no feed found for {source_url}", file=sys.stderr)
        return []
    try:
        res = requests.get(feed_url, headers=HEADERS, timeout=FETCH_TIMEOUT)
        res.raise_for_status()
    except requests.RequestException as e:
        print(f"[crawler] skip feed {feed_url}: {e}", file=sys.stderr)
        return []

    parsed = feedparser.parse(res.content)
    source_name = strip_html(parsed.feed.get("title", "")) or domain_of(source_url)
    language = (parsed.feed.get("language") or "").lower()
    now = datetime.now(timezone.utc)

    articles = []
    for entry in parsed.entries:
        title = strip_html(entry.get("title", ""))
        link = entry.get("link", "")
        if not title or not link:
            continue
        published = entry_published(entry)
        if published is not None and now - published > MAX_AGE:
            continue
        articles.append(
            {
                "headline": title,
                "url": link,
                "summary": strip_html(entry.get("summary", ""))[:400],
                "image": entry_image(entry),
                "publishedAt": published.isoformat() if published else None,
                "sourceName": source_name,
                "domain": domain_of(source_url),
                "language": language,
            }
        )
        if len(articles) >= MAX_PER_SOURCE:
            break
    return articles


def fetch_gdelt(country_code: str | None) -> list[dict]:
    """Optional supplementary source. Free and keyless but aggressively rate-limited (one request
    per 5s, and it 429s entire IP ranges), so failures are silent — RSS carries the feature."""
    if not country_code:
        return []
    url = (
        "https://api.gdeltproject.org/api/v2/doc/doc?query=sourcecountry:"
        f"{country_code}&mode=artlist&format=json&maxrecords=25&timespan=24h"
    )
    try:
        time.sleep(5)  # respect GDELT's documented one-request-per-5-seconds limit
        res = requests.get(url, headers=HEADERS, timeout=20)
        if res.status_code != 200:
            print(f"[crawler] gdelt unavailable ({res.status_code})", file=sys.stderr)
            return []
        data = res.json()
    except (requests.RequestException, ValueError) as e:
        print(f"[crawler] gdelt skipped: {e}", file=sys.stderr)
        return []

    articles = []
    for a in data.get("articles", []):
        title = strip_html(a.get("title", ""))
        if not title or not a.get("url"):
            continue
        articles.append(
            {
                "headline": title,
                "url": a["url"],
                "summary": "",
                "image": a.get("socialimage") or None,
                "publishedAt": None,
                "sourceName": a.get("domain", "GDELT"),
                "domain": a.get("domain", "gdelt"),
                "language": (a.get("language") or "").lower(),
            }
        )
    return articles


def tokens(title: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", title.lower())
    return {w for w in words if w not in STOPWORDS and len(w) > 2}


def cluster_articles(articles: list[dict]) -> list[dict]:
    """Merges the same story reported by multiple outlets, using token-overlap similarity rather
    than an LLM call — deterministic, instant, and keeps crawl time down. The merged record keeps
    the richest available fields (first real image/summary/timestamp found across the cluster)."""
    clusters: list[dict] = []
    for a in articles:
        a_tokens = tokens(a["headline"])
        if not a_tokens:
            continue
        matched = None
        for c in clusters:
            overlap = len(a_tokens & c["_tokens"]) / max(1, len(a_tokens | c["_tokens"]))
            if overlap >= SIMILARITY_THRESHOLD:
                matched = c
                break
        if matched:
            matched["_members"].append(a)
            matched["_tokens"] |= a_tokens
        else:
            clusters.append({"_tokens": a_tokens, "_members": [a]})

    merged = []
    for c in clusters:
        members = c["_members"]
        primary = members[0]
        merged.append(
            {
                "headline": primary["headline"],
                "url": primary["url"],
                "summary": next((m["summary"] for m in members if m["summary"]), ""),
                "image": next((m["image"] for m in members if m["image"]), None),
                "publishedAt": next((m["publishedAt"] for m in members if m["publishedAt"]), None),
                "sourceName": primary["sourceName"],
                "language": primary["language"],
                "topic": topic_key(c["_tokens"]),
                "sourceDomains": sorted({m["domain"] for m in members}),
                "urls": sorted({m["url"] for m in members}),
            }
        )
    return merged


def topic_key(token_set: set[str]) -> str:
    """Stable, deterministic topic identifier used to match the same story across countries (it
    backs the country-network view). Longest tokens are the most distinctive; sorting makes the
    key order-independent so two countries covering one story produce the same key."""
    distinctive = sorted(token_set, key=len, reverse=True)[:4]
    return " ".join(sorted(distinctive))


def looks_english(text: str, language: str) -> bool:
    if language.startswith("en"):
        return True
    if language:
        return False
    # No language declared — assume English only if it's plain ASCII.
    return all(ord(ch) < 128 for ch in text)


MYMEMORY_URL = "https://api.mymemory.translated.net/get"
MYMEMORY_EMAIL = os.environ.get("MYMEMORY_EMAIL", "")
MAX_TRANSLATIONS = 40


def translate_text(text: str, source_lang: str) -> str | None:
    """One MyMemory call — free, keyless, ~1s. Deliberately NOT the local LLM: an 8B model on
    this class of hardware needs ~20s per headline, which blew past the crawl timeout and made
    translation silently fail. Returns None on any failure so the caller keeps the original."""
    if not text.strip():
        return None
    params = {"q": text[:480], "langpair": f"{source_lang}|en"}
    if MYMEMORY_EMAIL:
        params["de"] = MYMEMORY_EMAIL  # raises the free daily quota
    try:
        res = requests.get(MYMEMORY_URL, params=params, headers=HEADERS, timeout=15)
        if res.status_code != 200:
            return None
        data = res.json()
        translated = (data.get("responseData") or {}).get("translatedText") or ""
        # MyMemory echoes quota/error prose back in this field instead of using a status code.
        if not translated or "MYMEMORY WARNING" in translated.upper() or "QUOTA" in translated.upper():
            return None
        return translated
    except (requests.RequestException, ValueError):
        return None


def translate_articles(articles: list[dict]) -> list[dict]:
    """Translates non-English entries to English. English articles are left untouched, so
    English-language countries incur no translation cost at all."""
    pending = [(i, a) for i, a in enumerate(articles) if not looks_english(a["headline"], a["language"])]
    if not pending:
        return articles

    pending = pending[:MAX_TRANSLATIONS]
    emit({"event": "translating", "count": len(pending)})

    def work(item):
        idx, article = item
        lang = (article["language"] or "auto")[:2] or "auto"
        headline = translate_text(article["headline"], lang)
        summary = translate_text(article["summary"], lang) if article["summary"] else None
        return idx, headline, summary

    try:
        with ThreadPoolExecutor(max_workers=5) as pool:
            for idx, headline, summary in pool.map(work, pending):
                if headline:
                    articles[idx]["headline"] = headline
                if summary:
                    articles[idx]["summary"] = summary
    except Exception as e:  # noqa: BLE001 - translation is an enhancement, never fatal
        print(f"[crawler] translation skipped: {e}", file=sys.stderr)
    return articles


def main():
    payload = json.load(sys.stdin)
    country = payload["country"]
    sources = payload["sources"]
    gdelt_code = payload.get("gdeltCode")

    collected: list[dict] = []
    total = len(sources)
    for i, url in enumerate(sources):
        domain = domain_of(url)
        emit({"event": "source_start", "domain": domain, "index": i, "total": total})
        found = fetch_feed_articles(url)
        collected.extend(found)
        emit({"event": "source_done", "domain": domain, "index": i, "total": total, "count": len(found)})

    collected.extend(fetch_gdelt(gdelt_code))
    collected = collected[:MAX_TOTAL]
    if not collected:
        emit({"event": "result", "articles": []})
        return

    merged = cluster_articles(collected)
    merged = translate_articles(merged)
    emit({"event": "result", "articles": merged, "country": country})


if __name__ == "__main__":
    main()
