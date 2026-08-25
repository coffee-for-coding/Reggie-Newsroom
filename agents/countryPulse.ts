// Fetches the Country Pulse indicator set from World Bank Open Data (free, no API key) and
// derives the card/overall scores defined in shared/pulse.ts.
//
// Indicators are fetched independently and failures are per-indicator: a country missing, say,
// R&D spending still gets a Future card built from the indicators it does have, and scores are
// averaged only over what actually returned. Nothing is imputed or invented to fill a gap.
import "dotenv/config";
import {
  CARD_LABELS,
  CARD_ORDER,
  INDICATORS,
  statusFor,
  type CountryPulse,
  type IndicatorSpec,
  type PulseCard,
  type PulseMetric,
} from "../shared/pulse.js";

const WB_BASE = "https://api.worldbank.org/v2";
const HISTORY_POINTS = 6; // latest + ~5 prior observations, for the trend arrow

interface Observation {
  value: number;
  year: number;
}

async function fetchIndicator(countryCode: string, spec: IndicatorSpec): Promise<Observation[]> {
  const url = `${WB_BASE}/country/${countryCode}/indicator/${spec.code}?format=json&per_page=${HISTORY_POINTS}&mrnev=${HISTORY_POINTS}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body) || body.length < 2 || !Array.isArray(body[1])) return [];
    return (body[1] as { value: number | null; date: string }[])
      .filter((row) => row.value != null)
      .map((row) => ({ value: row.value as number, year: Number(row.date) }))
      .sort((a, b) => b.year - a.year);
  } catch {
    return [];
  }
}

function toMetric(spec: IndicatorSpec, observations: Observation[]): PulseMetric | null {
  if (observations.length === 0) return null;
  const latest = observations[0];
  const oldest = observations[observations.length - 1];
  const change = observations.length > 1 ? latest.value - oldest.value : null;

  // Ignore trivial wobble so the arrow means something.
  const threshold = Math.max(Math.abs(latest.value) * 0.02, 0.05);
  const direction =
    change === null ? null : change > threshold ? "up" : change < -threshold ? "down" : "flat";

  return {
    key: spec.key,
    label: spec.label,
    value: latest.value,
    formatted: spec.format(latest.value),
    year: latest.year,
    score: Math.round(spec.score(latest.value) * 10) / 10,
    change,
    direction,
    risingIsGood: spec.risingIsGood,
  };
}

function cardTrend(metrics: PulseMetric[]): PulseCard["trend"] {
  let net = 0;
  for (const m of metrics) {
    if (!m.direction || m.direction === "flat" || m.risingIsGood === null) continue;
    const good = m.direction === "up" ? m.risingIsGood : !m.risingIsGood;
    net += good ? 1 : -1;
  }
  if (net > 0) return "improving";
  if (net < 0) return "declining";
  return metrics.length > 0 ? "stable" : null;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

export async function buildCountryPulse(countryCode: string): Promise<CountryPulse> {
  const results = await Promise.all(
    INDICATORS.map(async (spec) => ({ spec, metric: toMetric(spec, await fetchIndicator(countryCode, spec)) })),
  );

  const cards: PulseCard[] = CARD_ORDER.map((key) => {
    const metrics = results
      .filter((r) => r.spec.card === key && r.metric !== null)
      .map((r) => r.metric as PulseMetric);
    return {
      key,
      label: CARD_LABELS[key],
      score: mean(metrics.map((m) => m.score)),
      metrics,
      trend: cardTrend(metrics),
    };
  });

  const overall = mean(cards.map((c) => c.score).filter((s): s is number => s !== null));

  return {
    countryCode,
    overall,
    status: statusFor(overall),
    cards,
    updatedAt: new Date().toISOString(),
  };
}
