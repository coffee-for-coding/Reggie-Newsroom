import { useEffect, useState } from "react";
import type { RegionProfile } from "../../../shared/regionProfileTypes.js";

// Red / cyan / green carry the judgement, so the words next to them say what is being judged
// against what — a colour with no stated benchmark is just decoration.
const DENSITY_NOTE = {
  dense: "densely populated",
  typical: "typical density",
  sparse: "sparsely populated",
} as const;

const INCOME_NOTE = {
  above: "above",
  similar: "in line with",
  below: "below",
} as const;

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
}

/** Grouping follows the currency, not the browser locale: an Indian rupee figure reads as
 *  2,36,000 to the people who use it, and as 236,000 to everyone else. */
function formatMoney(amount: number, code: string | null): string {
  const locale = code === "INR" ? "en-IN" : "en-US";
  const grouped = amount.toLocaleString(locale, { maximumFractionDigits: 0 });
  return code ? `${code} ${grouped}` : grouped;
}

export default function RegionBrief({
  regionId,
  regionName,
  storyCount,
  incidentCount,
}: {
  regionId: number;
  regionName: string;
  storyCount: number;
  incidentCount: number;
}) {
  const [profile, setProfile] = useState<RegionProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setProfile(null);
    setFailed(false);
    setOpen(false);
    fetch(`/api/region/profile/${regionId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => active && setProfile(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [regionId]);

  // The geocoder's formatted address is the honest label for the region the pipeline actually
  // covers; the short name is only for display.
  const shortName = regionName.split(",")[0];
  const income = profile?.perCapitaIncome ?? null;

  return (
    <section className="pulse-panel mb-4">
      <header className="brief-head">
        <div className="brief-id">
          <div className="brief-eyebrow">Local coverage</div>
          <h4 className="brief-name">{shortName}</h4>
          <div className="brief-gdp">{regionName}</div>
        </div>

        <div className="brief-verdict">
          <div className="local-counts">
            <span className="local-count">
              <span className="local-count-v">{storyCount}</span>
              <span className="local-count-l">stories</span>
            </span>
            <span className="local-count">
              <span className={`local-count-v ${incidentCount > 0 ? "flagged" : ""}`}>{incidentCount}</span>
              <span className="local-count-l">flagged</span>
            </span>
          </div>
        </div>
      </header>

      <div className="brief-section-label">Region brief</div>

      <div className="brief-stack">
        <div className="brief-row">
          <span className="brief-row-label">Population</span>
          <div className="brief-momentum">
            {profile?.population ? (
              <>
                <span className="pulse-strip-item">{formatCount(profile.population)}</span>
                {profile.areaKm2 && (
                  <span className="pulse-strip-item muted-item">{Math.round(profile.areaKm2)} km²</span>
                )}
                {profile.densityPerKm2 && (
                  <span className={`pulse-strip-item band-${profile.densityBand ?? "none"}`}>
                    {profile.densityPerKm2.toLocaleString()} / km²
                    {profile.densityBand && <span className="band-note">{DENSITY_NOTE[profile.densityBand]}</span>}
                  </span>
                )}
              </>
            ) : (
              <span className="pulse-strip-item muted-item">
                {failed ? "unavailable" : profile ? "not recorded" : "loading…"}
              </span>
            )}
          </div>
        </div>

        <div className="brief-row">
          <span className="brief-row-label">Per capita</span>
          <div className="brief-momentum">
            {income ? (
              <>
                <span className={`pulse-strip-item band-${income.band ?? "none"}`}>
                  {formatMoney(income.amount, income.currencyCode)}
                </span>
                <span className="pulse-strip-item muted-item">
                  {income.scope === "city" ? "city" : "national"} · {income.year}
                </span>
                {income.band && income.comparedTo ? (
                  <span className={`pulse-strip-item band-${income.band}`}>
                    {INCOME_NOTE[income.band]} national average
                  </span>
                ) : (
                  <span className="pulse-strip-item muted-item">no local figure to compare</span>
                )}
              </>
            ) : (
              <span className="pulse-strip-item muted-item">
                {failed ? "unavailable" : profile ? "not published" : "loading…"}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className="brief-row brief-row-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <span className="brief-row-label">Best known for</span>
          <i className={`bi ${open ? "bi-chevron-up" : "bi-chevron-down"} brief-chevron ms-auto`} />
        </button>

        {open && (
          <div className="brief-body">
            {profile?.knownFor ? (
              <>
                <p className="region-known-for">{profile.knownFor}</p>
                {/* "Best known for" is not a published statistic — this is the opening of the
                    place's encyclopedia entry, and is labelled as exactly that. */}
                <div className="pulse-disclosure mt-2">
                  Opening lines of the {profile.knownForSource} article for {profile.matchedName}. There
                  is no published "known for" statistic; this stands in for one.
                  {" "}
                  Density is this city's people per km² against{" "}
                  {profile.countryName ?? "the country"}'s national average
                  {profile.countryDensityPerKm2 && (
                    <> ({profile.countryDensityPerKm2.toLocaleString()} / km², World Bank)</>
                  )}
                  .
                  {income?.scope === "country" && (
                    <>
                      {" "}
                      Per-capita income is the <strong>national</strong> figure (World Bank, local
                      currency) and is shown uncoloured: no free source publishes a city, district or
                      state per-capita income anywhere in the world, so there is nothing local to
                      compare against the national average.
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="text-muted small">No description found for this place.</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
