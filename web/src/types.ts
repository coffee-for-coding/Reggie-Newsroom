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

export interface Story {
  id: string;
  headline: string;
  bodyPoints: string[];
  categorySlug: string;
  regionName: string;
  regionScope: RegionScope;
  images: StoryImage[];
  links: StoryLink[];
  score: number;
  hotspot?: { lat: number; lng: number; label: string; country?: string; precision?: string };
  /** 'crime' | 'accident' | 'fire' when the story reports one — drives the map's red flags. */
  incidentType?: string | null;
  createdAt: string;
}
