import { useState } from "react";
import type { VisitedCountry } from "../worldTypes.js";

/** A local region the pipeline has covered. Local memory is derived from the region table —
 *  every region ever set is already a row there, so remembering places needs no extra table. */
export interface RememberedRegion {
  id: number;
  name: string;
  isActive: boolean;
  storyCount: number;
  createdAt: string;
}

function RegionRow({
  region,
  onRemove,
}: {
  region: RememberedRegion;
  onRemove: () => void;
}) {
  return (
    <div className="memory-item">
      <div className="memory-item-header as-row">
        <i className="bi bi-geo-alt memory-chevron" />
        <span className="memory-name">{region.name.split(",")[0]}</span>
        {region.isActive && <span className="memory-active-tag">current</span>}
        <span className="memory-count">{region.storyCount}</span>
      </div>
      <div className="memory-item-sub">{region.name}</div>
      <div className="memory-item-body">
        <button
          className="btn btn-sm btn-outline-danger w-100"
          onClick={onRemove}
          disabled={region.isActive}
          title={region.isActive ? "Switch region before forgetting this one" : "Forget this region"}
        >
          <i className="bi bi-trash3 me-1" />
          {region.isActive ? "Currently viewing" : "Forget region"}
        </button>
      </div>
    </div>
  );
}

function flagOf(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function CountryRow({
  country,
  expanded,
  onToggle,
  onRemove,
  onUpdateSources,
}: {
  country: VisitedCountry;
  expanded: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onUpdateSources: (sources: string[]) => void;
}) {
  const [draft, setDraft] = useState<string[]>(country.sources);
  const [newSource, setNewSource] = useState("");

  const dirty = draft.length !== country.sources.length || draft.some((s, i) => s !== country.sources[i]);

  function addSource() {
    const url = newSource.trim();
    if (!url) return;
    setDraft((prev) => [...prev, url]);
    setNewSource("");
  }

  return (
    <div className="memory-item">
      <button
        className="memory-item-header"
        onClick={() => {
          setDraft(country.sources);
          onToggle();
        }}
        aria-expanded={expanded}
      >
        <i className={`bi ${expanded ? "bi-chevron-down" : "bi-chevron-right"} memory-chevron`} />
        <span className="memory-flag">{flagOf(country.countryCode)}</span>
        <span className="memory-name">{country.name}</span>
        <span className="memory-count">{country.sources.length}</span>
      </button>

      <div className="memory-item-sub">
        refreshed {new Date(country.lastRefreshedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </div>

      {expanded && (
        <div className="memory-editor">
          <ul className="memory-source-list">
            {draft.map((url, i) => (
              <li key={i} className="memory-source">
                <i className="bi bi-rss memory-source-icon" />
                <span className="memory-source-host" title={url}>
                  {hostOf(url)}
                </span>
                <button
                  className="memory-source-remove"
                  onClick={() => setDraft((prev) => prev.filter((_, j) => j !== i))}
                  title="Remove source"
                >
                  <i className="bi bi-x" />
                </button>
              </li>
            ))}
            {draft.length === 0 && <li className="memory-source-empty">No sources — add one below.</li>}
          </ul>

          <div className="input-group input-group-sm mb-2">
            <input
              type="text"
              className="form-control memory-input"
              placeholder="https://example.com/news"
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addSource()}
            />
            <button className="btn btn-outline-secondary" onClick={addSource}>
              <i className="bi bi-plus-lg" />
            </button>
          </div>

          <div className="d-flex gap-2">
            <button className="btn btn-sm btn-primary flex-grow-1" disabled={!dirty} onClick={() => onUpdateSources(draft)}>
              <i className="bi bi-arrow-repeat me-1" /> Update &amp; re-crawl
            </button>
            <button className="btn btn-sm btn-outline-danger" onClick={onRemove} title="Forget this country">
              <i className="bi bi-trash" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewsMemory({
  view,
  visited,
  regions,
  onRemove,
  onRemoveRegion,
  onWipeAll,
  onUpdateSources,
  onClose,
}: {
  view: "local" | "world";
  visited: VisitedCountry[];
  regions: RememberedRegion[];
  onRemove: (code: string) => void;
  onRemoveRegion: (id: number) => void;
  onWipeAll: () => void;
  onUpdateSources: (code: string, sources: string[]) => void;
  onClose: () => void;
}) {
  const [openCode, setOpenCode] = useState<string | null>(null);

  // Memory is scoped to the view it belongs to: countries are meaningless while reading local
  // news, and local regions are meaningless on the world map.
  const isLocal = view === "local";
  const count = isLocal ? regions.length : visited.length;

  return (
    <div className="news-memory-backdrop" onClick={onClose}>
      <aside className="news-memory" onClick={(e) => e.stopPropagation()}>
        <header className="memory-header">
          <div className="d-flex align-items-center gap-2">
            <span className="memory-brain">🧠</span>
            <div>
              <div className="memory-title">News Memory</div>
              <div className="memory-subtitle">
                {count} {isLocal ? (count === 1 ? "region" : "regions") : count === 1 ? "country" : "countries"} remembered
              </div>
            </div>
          </div>
          <button className="btn btn-sm btn-icon" onClick={onClose} title="Close">
            <i className="bi bi-x-lg" />
          </button>
        </header>

        <div className="memory-body">
          {count === 0 ? (
            <p className="text-muted small px-3 py-4 mb-0">
              {isLocal
                ? "No regions yet — set a local region and it'll be remembered here."
                : "No countries yet — click one on the map and it'll be remembered here."}
            </p>
          ) : isLocal ? (
            regions.map((r) => <RegionRow key={r.id} region={r} onRemove={() => onRemoveRegion(r.id)} />)
          ) : (
            visited.map((v) => (
              <CountryRow
                key={v.countryCode}
                country={v}
                expanded={openCode === v.countryCode}
                onToggle={() => setOpenCode(openCode === v.countryCode ? null : v.countryCode)}
                onRemove={() => onRemove(v.countryCode)}
                onUpdateSources={(sources) => onUpdateSources(v.countryCode, sources)}
              />
            ))
          )}
        </div>

        {!isLocal && visited.length > 0 && (
          <footer className="memory-footer">
            <button className="btn btn-sm btn-outline-danger w-100" onClick={onWipeAll}>
              <i className="bi bi-trash3 me-1" /> Wipe all memory
            </button>
          </footer>
        )}
      </aside>
    </div>
  );
}
