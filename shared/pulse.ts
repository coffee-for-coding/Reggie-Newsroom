// Country Pulse — a compact health read on a country, built from World Bank Open Data
// (free, no API key).
//
// IMPORTANT, and stated plainly because the UI shows confident-looking numbers: the 0-10 scores,
// the card scores and the overall status label are NOT official ratings and no external body
// publishes them. They are derived here from the raw indicators below using the explicit
// piecewise thresholds in this file. The underlying indicator values are real World Bank data;
// the scoring on top is this app's own opinionated normalization, and changing a threshold below
// changes the score. Treat scores as a rough scan aid, and the raw values as the real content.

export type PulseCardKey = "economy" | "people" | "government" | "future" | "global";

export interface IndicatorSpec {
  key: string;
  label: string;
  /** World Bank indicator code. */
  code: string;
  card: PulseCardKey;
  unit: "percent" | "years" | "rate" | "usd" | "ratio";
  /** Score 0-10 from the raw value. Higher score always means "healthier". */
  score: (value: number) => number;
  /** Whether a rising raw value is good, bad, or neither — drives the trend arrow's color. */
  risingIsGood: boolean | null;
  format: (value: number) => string;
}

/** Piecewise-linear interpolation across (value, score) stops. Stops must ascend by value. */
function scale(stops: [number, number][]): (v: number) => number {
  return (v: number) => {
    if (v <= stops[0][0]) return stops[0][1];
    const last = stops[stops.length - 1];
    if (v >= last[0]) return last[1];
    for (let i = 1; i < stops.length; i++) {
      const [x1, y1] = stops[i - 1];
      const [x2, y2] = stops[i];
      if (v <= x2) return y1 + ((v - x1) / (x2 - x1)) * (y2 - y1);
    }
    return last[1];
  };
}

const pct = (v: number) => `${v.toFixed(1)}%`;

export const INDICATORS: IndicatorSpec[] = [
  // ---- ECONOMY ----
  {
    key: "gdpGrowth",
    label: "GDP Growth",
    code: "NY.GDP.MKTP.KD.ZG",
    card: "economy",
    unit: "percent",
    risingIsGood: true,
    format: pct,
    score: scale([
      [-4, 0],
      [0, 3],
      [2, 6],
      [5, 9],
      [8, 10],
    ]),
  },
  {
    key: "inflation",
    label: "Inflation",
    code: "FP.CPI.TOTL.ZG",
    card: "economy",
    unit: "percent",
    risingIsGood: false,
    format: pct,
    // Both deflation and high inflation are unhealthy; ~2% is the target.
    score: scale([
      [-2, 3],
      [0, 6],
      [2, 10],
      [5, 7],
      [10, 4],
      [25, 1],
    ]),
  },
  {
    key: "unemployment",
    label: "Unemployment",
    code: "SL.UEM.TOTL.ZS",
    card: "economy",
    unit: "percent",
    risingIsGood: false,
    format: pct,
    score: scale([
      [2, 10],
      [5, 8],
      [8, 6],
      [15, 3],
      [25, 1],
    ]),
  },

  // ---- PEOPLE ----
  {
    key: "lifeExpectancy",
    label: "Life Expectancy",
    code: "SP.DYN.LE00.IN",
    card: "people",
    unit: "years",
    risingIsGood: true,
    format: (v) => `${v.toFixed(1)} yrs`,
    score: scale([
      [50, 1],
      [65, 5],
      [75, 7.5],
      [82, 9.5],
      [86, 10],
    ]),
  },
  {
    key: "homicide",
    label: "Homicide Rate",
    code: "VC.IHR.PSRC.P5",
    card: "people",
    unit: "rate",
    risingIsGood: false,
    format: (v) => `${v.toFixed(1)} /100k`,
    score: scale([
      [0.3, 10],
      [2, 8],
      [5, 6],
      [15, 3],
      [40, 0],
    ]),
  },
  {
    key: "incomeGrowth",
    label: "Income Growth",
    code: "NY.GNP.PCAP.KD.ZG",
    card: "people",
    unit: "percent",
    risingIsGood: true,
    format: pct,
    score: scale([
      [-4, 0],
      [0, 4],
      [3, 7],
      [6, 9],
      [10, 10],
    ]),
  },

  // ---- GOVERNMENT ----
  {
    key: "debtToGdp",
    label: "Debt to GDP",
    code: "GC.DOD.TOTL.GD.ZS",
    card: "government",
    unit: "percent",
    risingIsGood: false,
    format: (v) => `${v.toFixed(0)}%`,
    score: scale([
      [10, 10],
      [40, 8],
      [70, 6],
      [110, 3.5],
      [180, 1],
    ]),
  },
  {
    key: "healthSpend",
    label: "Health Spend",
    code: "SH.XPD.CHEX.GD.ZS",
    card: "government",
    unit: "percent",
    risingIsGood: true,
    format: pct,
    score: scale([
      [2, 2],
      [5, 5],
      [8, 7.5],
      [12, 9.5],
    ]),
  },
  {
    key: "educationSpend",
    label: "Education Spend",
    code: "SE.XPD.TOTL.GD.ZS",
    card: "government",
    unit: "percent",
    risingIsGood: true,
    format: pct,
    score: scale([
      [1.5, 2],
      [3.5, 5],
      [5, 7.5],
      [7, 9.5],
    ]),
  },

  // ---- FUTURE ----
  {
    key: "fertility",
    label: "Fertility Rate",
    code: "SP.DYN.TFRT.IN",
    card: "future",
    unit: "ratio",
    risingIsGood: null, // healthy near replacement (~2.1) in both directions
    format: (v) => v.toFixed(2),
    score: scale([
      [0.8, 2],
      [1.5, 5],
      [2.1, 10],
      [3.5, 6],
      [6, 3],
    ]),
  },
  {
    key: "aging",
    label: "Population 65+",
    code: "SP.POP.65UP.TO.ZS",
    card: "future",
    unit: "percent",
    risingIsGood: false,
    format: pct,
    score: scale([
      [3, 9],
      [8, 8],
      [15, 6],
      [22, 4],
      [30, 2],
    ]),
  },
  {
    key: "rnd",
    label: "R&D (% of GDP)",
    code: "GB.XPD.RSDV.GD.ZS",
    card: "future",
    unit: "percent",
    risingIsGood: true,
    format: (v) => `${v.toFixed(2)}%`,
    score: scale([
      [0.1, 1],
      [0.7, 3.5],
      [2, 7],
      [3.5, 9.5],
      [5, 10],
    ]),
  },

  // ---- GLOBAL POSITION ----
  {
    key: "exportsGrowth",
    label: "Exports Growth",
    code: "NE.EXP.GNFS.KD.ZG",
    card: "global",
    unit: "percent",
    risingIsGood: true,
    format: pct,
    score: scale([
      [-8, 0],
      [0, 4],
      [5, 7],
      [12, 9.5],
    ]),
  },
  {
    key: "fdi",
    label: "FDI Inflow",
    code: "BX.KLT.DINV.WD.GD.ZS",
    card: "global",
    unit: "percent",
    risingIsGood: true,
    format: (v) => `${v.toFixed(1)}% GDP`,
    score: scale([
      [-1, 2],
      [0.5, 4],
      [2, 6.5],
      [5, 9],
      [10, 10],
    ]),
  },
  {
    key: "tradeOpenness",
    label: "Trade (% of GDP)",
    code: "NE.TRD.GNFS.ZS",
    card: "global",
    unit: "percent",
    risingIsGood: true,
    format: (v) => `${v.toFixed(0)}%`,
    score: scale([
      [15, 3],
      [40, 5.5],
      [80, 8],
      [140, 10],
    ]),
  },
];

export const CARD_LABELS: Record<PulseCardKey, string> = {
  economy: "Economy",
  people: "People",
  government: "Government",
  future: "Future",
  global: "Global Position",
};

export const CARD_ORDER: PulseCardKey[] = ["economy", "people", "government", "future", "global"];

export interface PulseMetric {
  key: string;
  label: string;
  value: number;
  formatted: string;
  year: number;
  score: number;
  /** Change vs the earliest observation in the fetched window, in raw units. */
  change: number | null;
  /** "up" | "down" | "flat" on the raw value; interpret with risingIsGood. */
  direction: "up" | "down" | "flat" | null;
  risingIsGood: boolean | null;
}

export interface PulseCard {
  key: PulseCardKey;
  label: string;
  score: number | null;
  metrics: PulseMetric[];
  /** Aggregate direction of the card's metrics, weighted by whether rising is good. */
  trend: "improving" | "declining" | "stable" | null;
}

export interface CountryPulse {
  countryCode: string;
  overall: number | null;
  status: string;
  cards: PulseCard[];
  updatedAt: string;
}

/** Human label for the overall score. Thresholds are this app's own, not an external standard. */
export function statusFor(overall: number | null): string {
  if (overall === null) return "No data";
  if (overall >= 8) return "Strong & Stable";
  if (overall >= 6.5) return "Broadly Healthy";
  if (overall >= 5) return "Mixed";
  if (overall >= 3.5) return "Under Strain";
  return "Serious Strain";
}

export function toneFor(score: number | null): "good" | "warn" | "bad" | "none" {
  if (score === null) return "none";
  if (score >= 7) return "good";
  if (score >= 5) return "warn";
  return "bad";
}
