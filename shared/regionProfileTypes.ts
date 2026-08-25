// Shape of the local Region Brief payload. Dependency-free so the web bundle can import it —
// agents/regionProfile.ts pulls in Node-only modules and cannot be imported from the browser.

/** Where a value sits relative to its reference. "similar" is a deliberate middle band — a
 *  figure within 10% of the benchmark is not meaningfully above or below it. */
export type IncomeBand = "above" | "similar" | "below";

/** Density relative to the national average. Red/cyan/green in the UI maps to dense/typical/sparse. */
export type DensityBand = "dense" | "typical" | "sparse";

export interface PerCapitaIncome {
  /** Per-capita GDP in the country's own currency (World Bank NY.GDP.PCAP.CN). */
  amount: number;
  year: number;
  /** ISO 4217 code where Wikidata records one, else null. */
  currencyCode: string | null;
  currencyName: string | null;
  /** Scope of the figure. City-level per-capita income is not published by any free global
   *  source, so this is "country" unless Wikidata happens to carry P2132 for the place. */
  scope: "city" | "country";
  /** Only computable when a city figure exists to compare against the national one. */
  vsCountryAverage: "above" | "below" | null;
  countryAmount: number | null;
  /** Colour band for the figure actually shown. */
  band: IncomeBand | null;
  /** What `band` compares against. A city figure is judged against its country; a national
   *  figure (the usual case) is judged against the world average, since comparing a country
   *  to itself would be meaningless. */
  comparedTo: "country" | "world" | null;
  /** Both sides of the comparison in USD, so the ratio is currency-independent. */
  amountUsd: number | null;
  referenceUsd: number | null;
}

export interface RegionProfile {
  regionId: number;
  /** Name as matched upstream, which may differ from the geocoder's formatted address. */
  matchedName: string | null;
  countryCode: string | null;
  countryName: string | null;
  population: number | null;
  populationYear: number | null;
  /** Square kilometres. */
  areaKm2: number | null;
  /** Derived from population and area — stated as computed, not sourced. */
  densityPerKm2: number | null;
  /** National average density (World Bank EN.POP.DNST), the benchmark for densityBand. */
  countryDensityPerKm2: number | null;
  densityBand: DensityBand | null;
  /** Opening line of the place's Wikipedia article. Stands in for "best known for", which is
   *  not a published statistic. */
  knownFor: string | null;
  knownForSource: string | null;
  perCapitaIncome: PerCapitaIncome | null;
  updatedAt: string;
}
