import type { Region, Story } from "../types.js";
import type { VisitedCountry, WorldArticle } from "../worldTypes.js";

function relativeTime(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function Header({
  regions,
  stories,
  view,
  visited,
  worldArticles,
  onViewChange,
  onRefresh,
  refreshing,
  onOpenMemory,
  onHome,
  canGoBack,
  onBack,
}: {
  regions: Region[];
  stories: Story[];
  view: "local" | "world";
  visited: VisitedCountry[];
  worldArticles: WorldArticle[];
  onViewChange: (view: "local" | "world") => void;
  onRefresh: () => void;
  refreshing: boolean;
  onOpenMemory: () => void;
  onHome: () => void;
  canGoBack: boolean;
  onBack: () => void;
}) {
  const local = regions.find((r) => r.scope === "local");
  const latest = stories[0];
  const isFresh = latest ? Date.now() - new Date(latest.createdAt).getTime() < 60 * 60 * 1000 : false;

  // Stats are view-specific: the local pipeline's story/region counts mean nothing in the world
  // dashboard, where countries-in-memory and article count are what matter.
  const stats =
    view === "local"
      ? [
          { value: stories.length, label: "Stories" },
          { value: regions.length, label: "Regions" },
          // Categories were removed from the local view, so the third tile counts what the
          // map now actually marks: crime, accident and fire reports.
          { value: stories.filter((s) => s.incidentType).length, label: "Flagged" },
        ]
      : [
          { value: visited.length, label: "Countries" },
          { value: worldArticles.length, label: "Articles" },
        ];

  return (
    <nav className="navbar navbar-expand-lg app-navbar px-3 py-2">
      <div className="container-fluid gap-2 flex-nowrap">
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <button className="btn btn-sm btn-icon" onClick={onHome} title="Home">
            <i className="bi bi-house" />
          </button>
          <button className="btn btn-sm btn-icon" onClick={onBack} disabled={!canGoBack} title="Back">
            <i className="bi bi-arrow-left" />
          </button>
          {/* Initials below md so the wordmark survives a phone header instead of vanishing. */}
          <span className="app-wordmark">
            <span className="d-md-none">
              R<span className="wm-sep">://</span>N
            </span>
            <span className="d-none d-md-inline">
              REGGIE<span className="wm-sep">://</span>NEWSROOM
            </span>
          </span>
        </div>

        {/* Outside the collapse: view switching and News Memory are primary actions and must stay
            reachable on phone and tablet, where navbar-expand-lg would bury them in the hamburger. */}
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <div className="btn-group btn-group-sm view-toggle" role="group">
            <button
              className={`btn ${view === "local" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => onViewChange("local")}
            >
              Local
            </button>
            <button
              className={`btn ${view === "world" ? "btn-primary" : "btn-outline-secondary"}`}
              onClick={() => onViewChange("world")}
            >
              World
            </button>
          </div>

          <button
            className="btn btn-sm btn-outline-secondary"
            onClick={onOpenMemory}
            title="News Memory"
            aria-label="News Memory"
          >
            <span>🧠</span>
            <span className="d-none d-md-inline ms-1">News Memory</span>
          </button>
        </div>

        <button
          className="navbar-toggler ms-auto d-lg-none"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#appNav"
          aria-controls="appNav"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <i className="bi bi-list" />
        </button>

        <div className="collapse navbar-collapse" id="appNav">
          <div className="d-flex flex-wrap align-items-center gap-2 w-100">
            <button className="btn btn-sm btn-outline-secondary" onClick={onRefresh} disabled={refreshing}>
              <i className={`bi bi-arrow-clockwise me-1 ${refreshing ? "spin" : ""}`} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>

            {view === "local" && (
              <>
                <span className={`badge live-pill ${isFresh ? "fresh" : "stale"}`}>
                  {latest ? relativeTime(latest.createdAt) : "no data"}
                </span>
                {local && <span className="badge badge-region">{local.name}</span>}
              </>
            )}

            <div className="d-flex gap-4 ms-auto">
              {stats.map((s) => (
                <div className="stat-tile text-end" key={s.label}>
                  <div className="stat-value">{s.value}</div>
                  <div className="stat-label">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
