// Country profile: who governs, and what the country actually sells to the world.
//
// Politics comes from Wikidata (free, no key). That data is community-maintained and can be
// stale — India's "Leader of the Opposition" still carries an office-holder from 2014 with no
// end date recorded — so the query orders by term start date and takes the most recent, and the
// UI attributes the whole block to Wikidata rather than asserting it as fact.
//
// Sectors come from World Bank Open Data. "Known for" is not a published statistic, so rather
// than invent a reputation we show the country's real export composition; "best performing" is
// the sector with the highest real value-added growth. Both are stated as what they are.
import "dotenv/config";
import type { CountryProfile, PartyInfo, SectorShare } from "../shared/profileTypes.js";

export type { CountryProfile, PartyInfo, SectorShare };

const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";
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

// Wikidata moved person names to the language-neutral "mul" label, so many people (Narendra Modi
// among them) have no "en" rdfs:label at all. Every label lookup here must accept both or it
// silently returns nothing.
const NAME_LANGS = '"en", "mul"';

async function fetchGovernment(code: string): Promise<{ ruling: PartyInfo | null; headOfState: string | null }> {
  // Reached through the p:/ps: statement node rather than the wdt: shortcut so the P580 "start
  // time" qualifier is available; open terms only (no P582 end date), which also skips predecessors.
  const query = `SELECT ?hogName ?partyName ?hogStart ?hosName WHERE {
    ?c wdt:P297 "${code}" .
    OPTIONAL {
      ?c p:P6 ?st . ?st ps:P6 ?hog .
      FILTER NOT EXISTS { ?st pq:P582 ?end }
      OPTIONAL { ?st pq:P580 ?hogStart }
      ?hog rdfs:label ?hogName . FILTER(LANG(?hogName) IN (${NAME_LANGS}))
      OPTIONAL { ?hog wdt:P102 ?party . ?party rdfs:label ?partyName . FILTER(LANG(?partyName) IN (${NAME_LANGS})) }
    }
    OPTIONAL { ?c wdt:P35 ?hos . ?hos rdfs:label ?hosName . FILTER(LANG(?hosName) IN (${NAME_LANGS})) }
  } LIMIT 1`;
  try {
    const rows = await sparql(query);
    const row = rows[0];
    if (!row) return { ruling: null, headOfState: null };
    const ruling =
      row.hogName || row.partyName
        ? {
            leader: row.hogName ?? null,
            party: row.partyName ?? null,
            office: "Head of government",
            since: row.hogStart ?? null,
          }
        : null;
    return { ruling, headOfState: row.hosName ?? null };
  } catch {
    return { ruling: null, headOfState: null };
  }
}

async function fetchOpposition(code: string): Promise<PartyInfo | null> {
  // Ordering by term start and taking the newest avoids stale office-holders that Wikidata
  // never closed out; countries with a bicameral opposition role return the newer chamber's.
  const query = `SELECT ?personName ?partyName ?posName ?start WHERE {
    ?c wdt:P297 "${code}" .
    ?pos wdt:P1001 ?c ; rdfs:label ?posName .
    FILTER(LANG(?posName) = "en" && CONTAINS(LCASE(?posName), "opposition"))
    ?person p:P39 ?st .
    ?st ps:P39 ?pos ; pq:P580 ?start .
    FILTER NOT EXISTS { ?st pq:P582 ?end }
    ?person rdfs:label ?personName . FILTER(LANG(?personName) IN (${NAME_LANGS}))
    OPTIONAL { ?person wdt:P102 ?party . ?party rdfs:label ?partyName . FILTER(LANG(?partyName) IN (${NAME_LANGS})) }
  } ORDER BY DESC(?start) LIMIT 1`;
  try {
    const rows = await sparql(query);
    const row = rows[0];
    if (!row?.personName) return null;
    return {
      leader: row.personName,
      party: row.partyName ?? null,
      office: row.posName ?? null,
      since: row.start ?? null,
    };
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

const ECONOMY_MIX: [string, string][] = [
  ["Services", "NV.SRV.TOTL.ZS"],
  ["Industry", "NV.IND.TOTL.ZS"],
  ["Manufacturing", "NV.IND.MANF.ZS"],
  ["Agriculture", "NV.AGR.TOTL.ZS"],
];

const EXPORT_MIX: [string, string][] = [
  ["Manufactured goods", "TX.VAL.MANF.ZS.UN"],
  ["Fuels", "TX.VAL.FUEL.ZS.UN"],
  ["Food", "TX.VAL.FOOD.ZS.UN"],
  ["Ores & metals", "TX.VAL.MMTL.ZS.UN"],
  ["Agricultural raw", "TX.VAL.AGRI.ZS.UN"],
];

const SECTOR_GROWTH: [string, string][] = [
  ["Services", "NV.SRV.TOTL.KD.ZG"],
  ["Industry", "NV.IND.TOTL.KD.ZG"],
  ["Agriculture", "NV.AGR.TOTL.KD.ZG"],
];

async function collectShares(code: string, specs: [string, string][]): Promise<SectorShare[]> {
  const results = await Promise.all(
    specs.map(async ([label, indicator]) => {
      const latest = await wbLatest(code, indicator);
      return latest ? { label, percent: Math.round(latest.value * 10) / 10, year: latest.year } : null;
    }),
  );
  return results.filter((s): s is SectorShare => s !== null).sort((a, b) => b.percent - a.percent);
}

export async function buildCountryProfile(countryCode: string): Promise<CountryProfile> {
  const [government, opposition, economyMix, exportProfile, growth] = await Promise.all([
    fetchGovernment(countryCode),
    fetchOpposition(countryCode),
    collectShares(countryCode, ECONOMY_MIX),
    collectShares(countryCode, EXPORT_MIX),
    collectShares(countryCode, SECTOR_GROWTH),
  ]);

  return {
    countryCode,
    ruling: government.ruling,
    opposition,
    headOfState: government.headOfState,
    economyMix,
    exportProfile,
    fastestGrowing: growth[0] ? { label: growth[0].label, percent: growth[0].percent, year: growth[0].year } : null,
    updatedAt: new Date().toISOString(),
  };
}
