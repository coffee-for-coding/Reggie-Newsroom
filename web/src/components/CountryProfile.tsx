import { useEffect, useState } from "react";
import type { CountryProfile as Profile } from "../../../shared/profileTypes.js";

/** Wikidata start dates are full timestamps but only the day is meaningful, and some records
 *  carry day/month precision of 1 January. Rendered as month + year, with the elapsed span, so a
 *  placeholder day never reads as a precise claim. */
function sinceLabel(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const when = d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const months = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
  if (months < 1) return `${when} (this month)`;
  if (months < 24) return `${when} (${months} mo)`;
  return `${when} (${Math.floor(months / 12)} yr)`;
}

function Leadership({ title, info, icon }: { title: string; info: Profile["ruling"]; icon: string }) {
  const since = info?.since ? sinceLabel(info.since) : null;
  return (
    <div className="profile-leader">
      <div className="profile-leader-title">
        <i className={`bi ${icon} me-1`} />
        {title}
      </div>
      {info?.leader || info?.party ? (
        <>
          <div className="profile-leader-name">{info.leader ?? "Leader not recorded"}</div>
          <div className="profile-leader-party">{info.party ?? "Party not recorded"}</div>
          {info.office && <div className="profile-leader-office">{info.office}</div>}
          <div className="profile-leader-since">
            <i className="bi bi-clock-history me-1" />
            {since ? `In office since ${since}` : "Start date not recorded"}
          </div>
        </>
      ) : (
        <div className="profile-leader-empty">Not recorded in Wikidata</div>
      )}
    </div>
  );
}

function ShareBar({ shares }: { shares: Profile["economyMix"] }) {
  if (shares.length === 0) return <div className="profile-empty">No data published</div>;
  const max = Math.max(...shares.map((s) => s.percent), 1);
  return (
    <div className="profile-shares">
      {shares.map((s) => (
        <div className="profile-share" key={s.label}>
          <div className="d-flex justify-content-between">
            <span className="profile-share-label">{s.label}</span>
            <span className="profile-share-value">{s.percent}%</span>
          </div>
          <div className="profile-share-track">
            <div className="profile-share-fill" style={{ width: `${(s.percent / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CountryProfile({ countryCode }: { countryCode: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  // Collapsed by default, so the fetch is deferred until the section is actually opened —
  // otherwise every country click would spend a Wikidata round-trip and twelve World Bank
  // requests on a panel nobody expanded.
  useEffect(() => {
    setOpen(false);
    setProfile(null);
    setFailed(false);
  }, [countryCode]);

  useEffect(() => {
    if (!open || profile || failed) return;
    let active = true;
    fetch(`/api/world/profile/${countryCode}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => active && setProfile(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [open, countryCode, profile, failed]);

  // Renders as a row of the parent's .brief-stack, not a card of its own, so its label and left
  // edge line up with the Momentum and Indicator detail rows above it.
  const header = (
    <button
      type="button"
      className="brief-row brief-row-toggle"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
    >
      <span className="brief-row-label">Government &amp; sectors</span>
      <i className={`bi ${open ? "bi-chevron-up" : "bi-chevron-down"} brief-chevron ms-auto`} />
    </button>
  );

  if (!open) return header;
  if (failed)
    return (
      <>
        {header}
        <div className="brief-body text-muted small">Government &amp; sectors unavailable.</div>
      </>
    );
  if (!profile)
    return (
      <>
        {header}
        <div className="brief-body text-muted small">Loading government &amp; sectors…</div>
      </>
    );

  return (
    <>
      {header}
      <div className="brief-body">
      <div className="profile-leaders mb-3">
        <Leadership title="Governing" info={profile.ruling} icon="bi-building" />
        <Leadership title="Opposition" info={profile.opposition} icon="bi-people" />
      </div>

      {profile.headOfState && (
        <div className="profile-hos mb-3">
          <span className="profile-leader-title">Head of state</span> {profile.headOfState}
        </div>
      )}

      <div className="profile-sectors">
        <div>
          <div className="profile-section-title">Economy by sector (% of GDP)</div>
          <ShareBar shares={profile.economyMix} />
        </div>
        <div>
          <div className="profile-section-title">Exports — what it sells abroad</div>
          <ShareBar shares={profile.exportProfile.slice(0, 4)} />
        </div>
      </div>

      {profile.fastestGrowing && (
        <div className="profile-fastest mt-3">
          <i className="bi bi-graph-up-arrow me-1" />
          Fastest-growing sector: <strong>{profile.fastestGrowing.label}</strong>{" "}
          <span className="profile-fastest-value">+{profile.fastestGrowing.percent}%</span>{" "}
          <span className="text-muted">({profile.fastestGrowing.year})</span>
        </div>
      )}

      {/* Political data is community-edited and can lag real events; export shares stand in for
          "known for" because no dataset publishes national reputation. Both are labelled. */}
      <div className="pulse-disclosure mt-3">
        Government from Wikidata (community-edited — may lag recent elections). Sector and export
        shares from World Bank Open Data; export mix is shown in place of "known for", which is
        not a published statistic.
      </div>
      </div>
    </>
  );
}
