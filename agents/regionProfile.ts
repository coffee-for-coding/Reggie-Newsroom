// Region profile: how big a place is, what it is known for, and what people there earn.
//
// Three free, keyless sources. Each is queried for what it actually publishes, and anything
// missing is reported as missing rather than filled in:
//
//   Wikidata   population (P1082), area (P2046), country (P17), currency (P38 -> P498)
//   Wikipedia  REST summary, whose opening line stands in for "best known for"
//   World Bank NY.GDP.PCAP.CN — per-capita GDP already denominated in the local currency,
//              which avoids needing an FX API at all
//
// The one thing deliberately NOT invented is city-level per-capita income. No free global
// source publishes it: Wikidata's P2132 is empty for every city checked (Jamshedpur, Dortmund,
// Pune), so the figure shown is the national one, labelled as such. Where P2132 does happen to
// exist the city figure is used and compared against the national average; otherwise the
// comparison is null rather than a guess.
import "dotenv/config";
import type { DensityBand, PerCapitaIncome, RegionProfile } from "../shared/regionProfileTypes.js";

export type { DensityBand, PerCapitaIncome, RegionProfile };

const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";
const WIKIPEDIA_SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary";
const WB_BASE = "https://api.worldbank.org/v2";
const UA = "ReggieNewsroom/0.1 (personal news dashboard)";

async function sparql(query: string): Promise<Record<string, string>[]> {
  const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/sparql-results+json" } });
  if (!res.ok) throw new Error(`wikidata ${res.status}`);
  const body = (await res.json()) as { results: { bindings: Record<string, { value: string }>[] } };
  return body.results.bindings.map((row) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.value])),
  );
}

/** A geocoder's formatted address ("Sidhgora, Jamshedpur, Jharkhand 831009, India") never matches
 *  a Wikidata label. The first comma-separated part usually does. */
function placeCandidates(regionName: string): string[] {
  const parts = regionName
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && !/^\d/.test(p));
  return [...new Set(parts)].slice(0, 3);
}

interface WikidataPlace {
  matchedName: string;
  population: number | null;
  areaKm2: number | null;
  countryCode: string | null;
  countryName: string | null;
  cityGdpPerCapita: number | null;
}

async function fetchPlace(name: string): Promise<WikidataPlace | null> {
  // Anchored on the label plus a required P1082, which is selective enough to return instantly.
  // An earlier version walked `wdt:P31/wdt:P279* wd:Q486972` to prove the item was a city; that
  // transitive path timed out the endpoint on Jamshedpur, and requiring a population statement
  // filters out non-places just as effectively.
  const query = `SELECT ?pop ?area ?iso ?countryLabel ?gdppc WHERE {
    ?place rdfs:label "${name.replace(/"/g, "")}"@en ; wdt:P1082 ?pop .
    OPTIONAL { ?place wdt:P2046 ?area }
    OPTIONAL { ?place wdt:P2132 ?gdppc }
    OPTIONAL {
      ?place wdt:P17 ?country .
      ?country wdt:P297 ?iso ; rdfs:label ?countryLabel . FILTER(LANG(?countryLabel) = "en")
    }
  } LIMIT 1`;
  try {
    const row = (await sparql(query))[0];
    if (!row) return null;
    return {
      matchedName: name,
      population: row.pop ? Math.round(Number(row.pop)) : null,
      areaKm2: row.area ? Number(row.area) : null,
      countryCode: row.iso ?? null,
      countryName: row.countryLabel ?? null,
      cityGdpPerCapita: row.gdppc ? Number(row.gdppc) : null,
    };
  } catch {
    return null;
  }
}

async function fetchCurrency(countryCode: string): Promise<{ code: string | null; name: string | null }> {
  const query = `SELECT ?code ?curLabel WHERE {
    ?c wdt:P297 "${countryCode}" ; wdt:P38 ?cur .
    OPTIONAL { ?cur wdt:P498 ?code }
    ?cur rdfs:label ?curLabel . FILTER(LANG(?curLabel) = "en")
  } LIMIT 1`;
  try {
    const row = (await sparql(query))[0];
    return { code: row?.code ?? null, name: row?.curLabel ?? null };
  } catch {
    return { code: null, name: null };
  }
}

/** Opening sentence of the Wikipedia article. Attributed in the UI — it is encyclopedia prose,
 *  not a statistic, and that distinction is the whole reason it stands in for "known for". */
async function fetchKnownFor(name: string): Promise<string | null> {
  try {
    const res = await fetch(`${WIKIPEDIA_SUMMARY}/${encodeURIComponent(name)}`, {
      headers: { "User-Agent": UA },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { extract?: string; type?: string };
    if (body.type === "disambiguation" || !body.extract) return null;
    const sentences = body.extract.split(/(?<=\.)\s+/).slice(0, 2).join(" ");
    return sentences.trim() || null;
  } catch {
    return null;
  }
}

async function wbLatest(code: string, indicator: string): Promise<{ value: number; year: number } | null> {
  try {
    const res = await fetch(`${WB_BASE}/country/${code}/indicator/${indicator}?format=json&per_page=1&mrnev=1`);
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body) || body.length < 2 || !Array.isArray(body[1])) return null;
    const row = (body[1] as { value: number | null; date: string }[])[0];
    return row?.value == null ? null : { value: row.value, year: Number(row.date) };
  } catch {
    return null;
  }
}

/** A 10% dead band either side of the benchmark. Without it a figure 2% above average would
 *  render green and one 2% below would render red, implying a difference that isn't there. */
function bandFor(value: number, reference: number) {
  const ratio = value / reference;
  if (ratio >= 1.1) return "above" as const;
  if (ratio <= 0.9) return "below" as const;
  return "similar" as const;
}

async function buildIncome(
  countryCode: string,
  cityGdpPerCapita: number | null,
): Promise<PerCapitaIncome | null> {
  // NY.GDP.PCAP.CN is already in local currency units, so no exchange-rate lookup is involved.
  const national = await wbLatest(countryCode, "NY.GDP.PCAP.CN");
  if (!national) return null;
  const currency = await fetchCurrency(countryCode);

  if (cityGdpPerCapita !== null) {
    return {
      amount: Math.round(cityGdpPerCapita),
      year: national.year,
      currencyCode: currency.code,
      currencyName: currency.name,
      scope: "city",
      vsCountryAverage: cityGdpPerCapita >= national.value ? "above" : "below",
      countryAmount: Math.round(national.value),
      band: bandFor(cityGdpPerCapita, national.value),
      comparedTo: "country",
      amountUsd: null,
      referenceUsd: null,
    };
  }

  // No sub-national income figure exists to compare against the national average — P2132 is
  // empty not just for cities but for states and districts too (Jharkhand, East Singhbhum,
  // North Rhine-Westphalia all checked). So the national figure is shown uncoloured rather
  // than judged against a benchmark that would either be itself or a different question.
  return {
    amount: Math.round(national.value),
    year: national.year,
    currencyCode: currency.code,
    currencyName: currency.name,
    scope: "country",
    vsCountryAverage: null,
    countryAmount: Math.round(national.value),
    band: null,
    comparedTo: null,
    amountUsd: null,
    referenceUsd: null,
  };
}

export async function buildRegionProfile(regionId: number, regionName: string): Promise<RegionProfile> {
  const candidates = placeCandidates(regionName);

  let place: WikidataPlace | null = null;
  for (const candidate of candidates) {
    place = await fetchPlace(candidate);
    if (place) break;
  }

  const nameForPedia = place?.matchedName ?? candidates[0] ?? regionName;
  const [knownFor, income, countryDensity] = await Promise.all([
    fetchKnownFor(nameForPedia),
    place?.countryCode ? buildIncome(place.countryCode, place.cityGdpPerCapita) : Promise.resolve(null),
    place?.countryCode ? wbLatest(place.countryCode, "EN.POP.DNST") : Promise.resolve(null),
  ]);

  const density =
    place?.population && place?.areaKm2 ? Math.round(place.population / place.areaKm2) : null;

  // Straight above/below the national average, with a 10% dead band so a near-identical
  // figure reads as "typical" rather than tipping red or green on noise.
  let densityBand: DensityBand | null = null;
  if (density !== null && countryDensity) {
    const ratio = density / countryDensity.value;
    densityBand = ratio >= 1.1 ? "dense" : ratio <= 0.9 ? "sparse" : "typical";
  }

  return {
    regionId,
    matchedName: place?.matchedName ?? null,
    countryCode: place?.countryCode ?? null,
    countryName: place?.countryName ?? null,
    population: place?.population ?? null,
    populationYear: null,
    areaKm2: place?.areaKm2 ?? null,
    densityPerKm2: density,
    countryDensityPerKm2: countryDensity ? Math.round(countryDensity.value) : null,
    densityBand,
    knownFor,
    knownForSource: knownFor ? "Wikipedia" : null,
    perCapitaIncome: income,
    updatedAt: new Date().toISOString(),
  };
}
