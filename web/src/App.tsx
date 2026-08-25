import { useCallback, useEffect, useRef, useState } from "react";
import Header from "./components/Header.js";
import MapPanel from "./components/MapPanel.js";
import ReporterPanel from "./components/ReporterPanel.js";
import CrawlerLoader from "./components/CrawlerLoader.js";
import WorldMap from "./components/WorldMap.js";
import WorldPanel from "./components/WorldPanel.js";
import NetworkGraph from "./components/NetworkGraph.js";
import NewsMemory, { type RememberedRegion } from "./components/NewsMemory.js";
import type { Region, Story } from "./types.js";
import type { CrawlProgress, VisitedCountry, WorldArticle, WorldCountry } from "./worldTypes.js";

const MIN_PANEL_PCT = 20;
const MAX_PANEL_PCT = 70;

export default function App() {
  const [view, setView] = useState<"local" | "world">("world");
  const [refreshing, setRefreshing] = useState(false);
  const [panelPct, setPanelPct] = useState(38);
  const draggingRef = useRef(false);

  const [regions, setRegions] = useState<Region[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [rememberedRegions, setRememberedRegions] = useState<RememberedRegion[]>([]);
  // Set while a newly-chosen region's pipeline is still running, so the panel shows the crawler
  // animation instead of an empty list that looks like a failure.
  const [regionRun, setRegionRun] = useState<{ id: number; name: string } | null>(null);
  const regionPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [worldCountries, setWorldCountries] = useState<WorldCountry[]>([]);
  const [worldArticles, setWorldArticles] = useState<WorldArticle[]>([]);
  const [visited, setVisited] = useState<VisitedCountry[]>([]);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string | null>(null);
  const [crawlingCode, setCrawlingCode] = useState<string | null>(null);
  const [crawlProgress, setCrawlProgress] = useState<CrawlProgress | null>(null);
  const [networkTopic, setNetworkTopic] = useState<string | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Leaflet binds polygon click handlers once when the GeoJSON layer mounts, so a handler that
  // closed over `visited` would forever see the initial empty array and re-crawl every country
  // on every click. Reading through a ref keeps the check against current state.
  const visitedRef = useRef<VisitedCountry[]>([]);
  const worldCountriesRef = useRef<WorldCountry[]>([]);
  useEffect(() => {
    visitedRef.current = visited;
  }, [visited]);
  useEffect(() => {
    worldCountriesRef.current = worldCountries;
  }, [worldCountries]);

  async function refreshLocal() {
    const [regionsRes, storiesRes, memoryRes] = await Promise.all([
      fetch("/api/region").then((r) => r.json()),
      fetch("/api/stories?limit=20").then((r) => r.json()),
      fetch("/api/region/memory").then((r) => r.json()),
    ]);
    setRegions(regionsRes);
    setStories(storiesRes);
    setRememberedRegions(memoryRes);
  }

  // Called the moment a new region is set. The POST returns before the pipeline has run, so the
  // old behaviour — refetch immediately — always found zero stories and silently showed an empty
  // panel. Poll the run's progress instead and keep the loader up until it finishes.
  function watchRegionRun(regionId: number, regionName: string) {
    setRegionRun({ id: regionId, name: regionName });
    setStories([]);
    refreshLocal();
    if (regionPollRef.current) clearInterval(regionPollRef.current);

    regionPollRef.current = setInterval(async () => {
      const res = await fetch(`/api/region/progress/${regionId}`);
      if (!res.ok) return;
      const state = await res.json();
      if (state.status === "running") return;
      if (regionPollRef.current) clearInterval(regionPollRef.current);
      regionPollRef.current = null;
      // Stories are fetched before the loader clears, so the panel never flashes empty between
      // the run finishing and the data arriving.
      await refreshLocal();
      setRegionRun(null);
    }, 2000);
  }

  async function handleForgetRegion(id: number) {
    const res = await fetch(`/api/region/memory/${id}`, { method: "DELETE" });
    if (res.ok) refreshLocal();
  }

  async function refreshWorld() {
    const [countriesRes, articlesRes, visitedRes] = await Promise.all([
      fetch("/api/world/countries").then((r) => r.json()),
      fetch("/api/world/articles").then((r) => r.json()),
      fetch("/api/world/visited").then((r) => r.json()),
    ]);
    setWorldCountries(countriesRes);
    setWorldArticles(articlesRes);
    setVisited(visitedRes);
  }

  useEffect(() => {
    refreshLocal();
    refreshWorld();
    const interval = setInterval(() => {
      refreshLocal();
      refreshWorld();
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  // Draggable divider between map and panel.
  const onDragMove = useCallback((e: MouseEvent) => {
    if (!draggingRef.current) return;
    const pct = ((window.innerWidth - e.clientX) / window.innerWidth) * 100;
    setPanelPct(Math.min(MAX_PANEL_PCT, Math.max(MIN_PANEL_PCT, pct)));
  }, []);

  useEffect(() => {
    const stop = () => {
      draggingRef.current = false;
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onDragMove);
    window.addEventListener("mouseup", stop);
    return () => {
      window.removeEventListener("mousemove", onDragMove);
      window.removeEventListener("mouseup", stop);
    };
  }, [onDragMove]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await fetch(`/api/refresh/${view}`, { method: "POST" });
      setTimeout(() => (view === "local" ? refreshLocal() : refreshWorld()), 5000);
    } finally {
      setTimeout(() => setRefreshing(false), 5000);
    }
  }

  function handleSelectCountry(code: string) {
    setSelectedCountryCode(code);
    if (visitedRef.current.some((v) => v.countryCode === code)) return; // cached — show immediately

    const country = worldCountriesRef.current.find((c) => c.code === code);
    const now = new Date().toISOString();
    setVisited((prev) => [
      { countryCode: code, name: country?.name ?? code, sources: [], firstVisitedAt: now, lastRefreshedAt: now },
      ...prev,
    ]);
    startCrawl(code);
  }

  function pollCrawlProgress(code: string) {
    setCrawlingCode(code);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const state: CrawlProgress = await fetch(`/api/world/crawl/${code}`).then((r) => r.json());
      setCrawlProgress(state);
      if (!state.crawling) {
        clearInterval(pollRef.current!);
        pollRef.current = null;
        // Load the articles BEFORE clearing the crawling flag, so the country only turns green
        // once its headlines are actually on screen — no green-but-empty flash.
        await refreshWorld();
        setCrawlingCode(null);
        setCrawlProgress(null);
      }
    }, 1000);
  }

  async function startCrawl(code: string) {
    setCrawlProgress({ crawling: true, phase: "fetching", sources: [], percent: 0 });
    setCrawlingCode(code);
    await fetch(`/api/world/crawl/${code}`, { method: "POST" });
    pollCrawlProgress(code);
  }

  async function handleUpdateSources(code: string, sources: string[]) {
    await fetch(`/api/world/visited/${code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sources }),
    });
    setVisited((prev) => prev.map((v) => (v.countryCode === code ? { ...v, sources } : v)));
    setCrawlProgress({ crawling: true, phase: "fetching", sources: [], percent: 0 });
    pollCrawlProgress(code);
  }

  async function handleRemoveVisited(code: string) {
    await fetch(`/api/world/visited/${code}`, { method: "DELETE" });
    if (selectedCountryCode === code) setSelectedCountryCode(null);
    refreshWorld();
  }

  async function handleWipeAllVisited() {
    await fetch("/api/world/visited", { method: "DELETE" });
    setSelectedCountryCode(null);
    refreshWorld();
  }

  const localRegion = regions.find((r) => r.scope === "local") ?? null;
  const selectedCountry = worldCountries.find((c) => c.code === selectedCountryCode) ?? null;

  return (
    <div className="app d-flex flex-column vh-100">
      <Header
        regions={regions}
        stories={stories}
        view={view}
        visited={visited}
        worldArticles={worldArticles}
        onViewChange={setView}
        onRefresh={handleManualRefresh}
        refreshing={refreshing}
        onOpenMemory={() => setMemoryOpen(true)}
        onHome={() => {
          setSelectedCountryCode(null);
          setNetworkTopic(null);
        }}
        canGoBack={selectedCountryCode !== null}
        onBack={() => setSelectedCountryCode(null)}
      />

      <div className="layout flex-grow-1 d-flex overflow-hidden">
        <div className="map-panel flex-grow-1 position-relative">
          {view === "local" ? (
            <MapPanel regions={regions} stories={stories} onRegionSet={watchRegionRun} />
          ) : (
            <WorldMap
              visited={visited}
              crawlingCode={crawlingCode}
              selectedCountryCode={selectedCountryCode ?? undefined}
              onSelectCountry={handleSelectCountry}
            />
          )}
        </div>

        <div
          className="panel-divider"
          onMouseDown={() => {
            draggingRef.current = true;
            document.body.style.userSelect = "none";
          }}
          title="Drag to resize"
        />

        <aside className="right-panel overflow-auto" style={{ width: `${panelPct}%` }}>
          {view === "local" ? (
            regionRun ? (
              <div className="p-3">
                {/* No per-source progress for the local pipeline — it runs six agents, not a
                    list of feeds — so the loader runs indeterminate with just the place name. */}
                <CrawlerLoader country={regionRun.name.split(",")[0]} progress={null} />
              </div>
            ) : (
              <ReporterPanel stories={stories} localRegion={localRegion} />
            )
          ) : (
            <WorldPanel
              country={selectedCountry}
              articles={worldArticles}
              crawlProgress={crawlingCode === selectedCountryCode ? crawlProgress : null}
              onViewNetwork={(a) => setNetworkTopic(a.topicTag)}
            />
          )}
        </aside>
      </div>

      {networkTopic && <NetworkGraph topic={networkTopic} onClose={() => setNetworkTopic(null)} />}
      {memoryOpen && (
        <NewsMemory
          view={view}
          visited={visited}
          regions={rememberedRegions}
          onRemoveRegion={handleForgetRegion}
          onRemove={handleRemoveVisited}
          onWipeAll={handleWipeAllVisited}
          onUpdateSources={handleUpdateSources}
          onClose={() => setMemoryOpen(false)}
        />
      )}
    </div>
  );
}
