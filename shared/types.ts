// Shared story artifact contract — every agent reads/writes this shape.
import type { GeocodePrecision } from "./geocode.js";
import type { IncidentType } from "./incidents.js";

export type { GeocodePrecision, IncidentType };

export type RegionScope = "local" | "national";

export interface Region {
  id: number;
  scope: RegionScope;
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
}

export interface Category {
  slug: string;
  label: string;
  weight: number;
  isEnabled: boolean;
}

export interface SourceRef {
  type: "news" | "reddit" | "x" | "article" | "other";
  url: string;
  title: string;
}

export interface StoryImage {
  url: string;
  caption?: string;
  lat?: number;
  lng?: number;
}

export interface StoryLink {
  url: string;
  label: string;
}

export type StoryStatus = "draft" | "prompted" | "published";

// Raw candidate produced by R&D, before ranking/enrichment.
export interface StoryCandidate {
  headline: string;
  bodyPoints: string[];
  categorySlug: string;
  sourceRefs: SourceRef[];
  rawLocationHint?: string; // free-text location mention, resolved by Cameraman
  /** Publisher's own article image, carried from the source feed. */
  imageUrl?: string;
}

// Candidate after Cameraman adds imagery/geo.
export interface EnrichedCandidate extends StoryCandidate {
  images: StoryImage[];
  hotspot?: { lat: number; lng: number; label: string; country?: string; precision?: GeocodePrecision };
  /** Set when the headline reports a crime, accident or fire — drives the map's red flags. */
  incidentType?: IncidentType | null;
}

// Candidate after Reggie ranks it against editorial policy.
export interface RankedCandidate extends EnrichedCandidate {
  score: number;
  scoreReason: string;
}

// Candidate after Archivist attaches historical context.
export interface ContextualizedCandidate extends RankedCandidate {
  relatedStoryIds: string[];
  historicalNote?: string;
}

// Final broadcast-ready story (Reporter draft -> Prompter polish -> published).
export interface Story {
  id: string;
  regionId: number;
  categorySlug: string;
  headline: string;
  bodyPoints: string[];
  images: StoryImage[];
  links: StoryLink[];
  sourceRefs: SourceRef[];
  score: number;
  scoreReason: string;
  relatedStoryIds: string[];
  hotspot?: { lat: number; lng: number; label: string; country?: string; precision?: GeocodePrecision };
  /** Set when the headline reports a crime, accident or fire — drives the map's red flags. */
  incidentType?: IncidentType | null;
  status: StoryStatus;
  createdAt: string;
  publishedAt?: string;
}
