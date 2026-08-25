import type { Story } from "./types.js";

export interface CountryAggregate {
  country: string;
  lat: number;
  lng: number;
  total: number;
  dominantCategory: string;
  topHeadline: string;
}

// Groups stories by hotspot country, finds each country's most-covered category and a
// representative point (average of its story coordinates) for the zoomed-out map view.
export function aggregateByCountry(stories: Story[]): CountryAggregate[] {
  const byCountry = new Map<string, Story[]>();
  for (const s of stories) {
    if (!s.hotspot?.country) continue;
    const list = byCountry.get(s.hotspot.country) ?? [];
    list.push(s);
    byCountry.set(s.hotspot.country, list);
  }

  return Array.from(byCountry.entries()).map(([country, list]) => {
    const counts = new Map<string, number>();
    for (const s of list) counts.set(s.categorySlug, (counts.get(s.categorySlug) ?? 0) + 1);
    const dominantCategory = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];

    const lat = list.reduce((sum, s) => sum + s.hotspot!.lat, 0) / list.length;
    const lng = list.reduce((sum, s) => sum + s.hotspot!.lng, 0) / list.length;
    const topHeadline = [...list].sort((a, b) => b.score - a.score)[0].headline;

    return { country, lat, lng, total: list.length, dominantCategory, topHeadline };
  });
}
