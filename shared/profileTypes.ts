// Shape of the country profile payload. Kept dependency-free and separate from
// agents/countryProfile.ts (which pulls in Node-only modules) so the web bundle can import it.

export interface PartyInfo {
  leader: string | null;
  party: string | null;
  office: string | null;
  /** ISO date the current term began (Wikidata P580 on the office-holder statement), or null
   *  when Wikidata records the holder but not a start date. */
  since: string | null;
}

export interface SectorShare {
  label: string;
  percent: number;
  year: number;
}

export interface CountryProfile {
  countryCode: string;
  ruling: PartyInfo | null;
  opposition: PartyInfo | null;
  headOfState: string | null;
  /** Share of GDP by broad sector. */
  economyMix: SectorShare[];
  /** Share of exports — the defensible stand-in for "what this country is known for". */
  exportProfile: SectorShare[];
  /** Highest real growth among the broad sectors, when growth series are published. */
  fastestGrowing: { label: string; percent: number; year: number } | null;
  updatedAt: string;
}
