import type { CrawlProgress } from "../worldTypes.js";

export default function CrawlerLoader({ country, progress }: { country: string; progress: CrawlProgress | null }) {
  const sources = progress?.sources ?? [];
  const percent = progress?.percent ?? 0;
  const phase = progress?.phase ?? "fetching";
  const translating = phase === "translating";

  return (
    <div className="crawler-loader">
      <div className="d-flex align-items-center gap-3 mb-3">
        <div className="crawler-radar">
          <span className="crawler-radar-sweep" />
          <span className="crawler-radar-ring" />
          <span className="crawler-radar-ring delay" />
        </div>
        <div>
          <div className="crawler-loader-title">R&amp;D TEAM WORKING</div>
          <div className="crawler-loader-sub">
            {translating ? `Translating ${country}'s headlines into English…` : `Now searching sources for ${country}…`}
          </div>
        </div>
      </div>

      <div className="progress crawler-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`progress-bar ${translating ? "progress-bar-striped progress-bar-animated" : ""}`}
          style={{ width: `${translating ? 100 : percent}%` }}
        />
      </div>
      <div className="crawler-progress-label mb-3">
        {translating ? "all sources fetched" : `${percent}% of sources searched`}
      </div>

      <div className="crawler-source-log">
        {sources.map((s, i) => (
          <div key={i} className={`crawler-source-row ${s.status}`}>
            <span className="crawler-source-icon">
              {s.status === "done" ? <i className="bi bi-check-lg" /> : s.status === "searching" ? <i className="bi bi-three-dots" /> : <i className="bi bi-dot" />}
            </span>
            <span className="crawler-source-domain">{s.domain}</span>
            <span className="crawler-source-status">
              {s.status === "pending" && "queued"}
              {s.status === "searching" && "reading feed…"}
              {s.status === "done" && `${s.count ?? 0} item${s.count === 1 ? "" : "s"} added`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
