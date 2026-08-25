import { useEffect, useState } from "react";
import type { CountryPulse as Pulse, PulseCard, PulseMetric } from "../../../shared/pulse.js";
import { toneFor } from "../../../shared/pulse.js";
import CountryProfile from "./CountryProfile.js";

/** Real flag images rather than regional-indicator emoji: Windows ships no flag emoji font, so
 *  the emoji form degrades to bare letters ("IN"). flagcdn is free and needs no key. */
function Flag({ code, name }: { code: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !/^[A-Z]{2}$/.test(code)) return <span className="pulse-flag-fallback">{code}</span>;
  return (
    <img
      src={`https://flagcdn.com/w80/${code.toLowerCase()}.png`}
      alt={`${name} flag`}
      className="pulse-flag-img"
      onError={() => setFailed(true)}
    />
  );
}

function formatGdp(usd?: number): string {
  if (!usd) return "no data";
  if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`;
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
  return `$${(usd / 1e6).toFixed(0)}M`;
}

function MetricRow({ metric }: { metric: PulseMetric }) {
  // Arrow shows raw direction; its color shows whether that direction is healthy for this metric.
  const good =
    metric.direction && metric.direction !== "flat" && metric.risingIsGood !== null
      ? (metric.direction === "up") === metric.risingIsGood
      : null;
  const arrow = metric.direction === "up" ? "↑" : metric.direction === "down" ? "↓" : "";

  return (
    <div className="pulse-metric d-flex justify-content-between align-items-baseline gap-2">
      <span className="pulse-metric-label">{metric.label}</span>
      <span className="pulse-metric-value">
        {metric.formatted}
        {arrow && (
          <span className={`pulse-arrow ${good === null ? "" : good ? "good" : "bad"}`} title={`vs ${metric.year - 5}`}>
            {arrow}
          </span>
        )}
      </span>
    </div>
  );
}

function TrendLabel({ trend }: { trend: PulseCard["trend"] }) {
  if (!trend) return null;
  const map = {
    improving: { icon: "bi-graph-up-arrow", cls: "good", text: "Improving" },
    declining: { icon: "bi-graph-down-arrow", cls: "bad", text: "Needs attention" },
    stable: { icon: "bi-arrow-left-right", cls: "muted", text: "Stable" },
  } as const;
  const t = map[trend];
  return (
    <div className={`pulse-trend ${t.cls}`}>
      <i className={`bi ${t.icon} me-1`} />
      {t.text}
    </div>
  );
}

function Card({ card }: { card: PulseCard }) {
  const tone = toneFor(card.score);
  return (
    <div className="pulse-card">
      <div className="pulse-card-label">{card.label}</div>
      <div className="d-flex align-items-center gap-2 mb-2">
        <span className={`pulse-dot ${tone}`} />
        <span className="pulse-card-score">{card.score ?? "—"}</span>
      </div>
      <div className="pulse-metrics mb-2">
        {card.metrics.length === 0 ? (
          <div className="pulse-metric-label">No data published</div>
        ) : (
          card.metrics.map((m) => <MetricRow key={m.key} metric={m} />)
        )}
      </div>
      <TrendLabel trend={card.trend} />
    </div>
  );
}

export default function CountryPulse({
  countryCode,
  countryName,
  worldRegion,
  gdpUsd,
  gdpYear,
}: {
  countryCode: string;
  countryName: string;
  worldRegion: string;
  gdpUsd?: number;
  gdpYear?: number;
}) {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  // The pulse fetch stays eager even while collapsed: the status label, overall score and
  // momentum strip are part of the collapsed summary, so the data is needed either way.
  useEffect(() => {
    let active = true;
    setPulse(null);
    setFailed(false);
    setOpen(false);
    fetch(`/api/world/pulse/${countryCode}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => active && setPulse(data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [countryCode]);

  const tone = toneFor(pulse?.overall ?? null);

  return (
    <section className="pulse-panel mb-4">
      {/* Identity left, verdict right, both on one baseline grid: the score belongs to the status
          pill, so they sit as a single right-hand unit rather than drifting apart. */}
      <header className="brief-head">
        <Flag code={countryCode} name={countryName} />
        <div className="brief-id">
          <div className="brief-eyebrow">{worldRegion}</div>
          <h4 className="brief-name">{countryName}</h4>
          <div className="brief-gdp">
            GDP {formatGdp(gdpUsd)}
            {gdpYear ? <span className="brief-gdp-year"> · {gdpYear}</span> : null}
          </div>
        </div>

        {pulse && (
          <div className="brief-verdict">
            <div className={`pulse-status ${tone}`}>
              <i className="bi bi-hexagon-fill me-2" />
              {pulse.status.toUpperCase()}
            </div>
            <div className="brief-overall">
              <span className="pulse-overall-score">{pulse.overall ?? "—"}</span>
              <span className="pulse-overall-max">/ 10</span>
            </div>
          </div>
        )}
      </header>

      {failed && <div className="text-muted small">Country Pulse unavailable — World Bank data could not be loaded.</div>}
      {!pulse && !failed && <div className="text-muted small">Loading indicators…</div>}

      <div className="brief-section-label">Country brief</div>

      {/* One bordered stack with shared dividers, so every row — static or expandable — starts at
          the same left edge and uses the same label treatment. */}
      <div className="brief-stack">
        {pulse && (
          <>
            {/* Momentum stays outside the collapse: with the detail cards hidden it is the only
                thing showing which way each area is moving. */}
            <div className="brief-row">
              <span className="brief-row-label">Momentum</span>
              <div className="brief-momentum">
                {pulse.cards.map((c) => (
                  <span key={c.key} className="pulse-strip-item">
                    {c.label}
                    <span
                      className={`ms-1 ${c.trend === "improving" ? "good" : c.trend === "declining" ? "bad" : "muted"}`}
                    >
                      {c.trend === "improving" ? "▲" : c.trend === "declining" ? "▼" : "→"}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="brief-row brief-row-toggle"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
            >
              <span className="brief-row-label">Indicator detail</span>
              <span className="brief-row-meta">{pulse.cards.length} areas</span>
              <i className={`bi ${open ? "bi-chevron-up" : "bi-chevron-down"} brief-chevron`} />
            </button>

            {open && (
              <div className="brief-body">
                <div className="pulse-grid mb-3">
                  {pulse.cards.map((c) => (
                    <Card key={c.key} card={c} />
                  ))}
                </div>

                {/* The raw indicators are real World Bank data; the 0-10 scores are this app's own
                    normalization of them, so the disclosure sits directly under the numbers. */}
                <div className="pulse-disclosure">
                  Indicators: World Bank Open Data (latest available year per series, shown above).
                  Scores and status are derived by this app from those indicators, not official ratings.
                </div>
              </div>
            )}
          </>
        )}

        <CountryProfile countryCode={countryCode} />
      </div>
    </section>
  );
}
