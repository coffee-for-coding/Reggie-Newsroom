// Local pipeline category -> color mapping used by the map markers and story badges.
const COLORS: Record<string, string> = {
  local: "#6ea8fe",
  politics: "#ff6b6b",
  tech: "#4dd0e1",
  sports: "#ffd166",
  weather: "#7ee787",
};
const FALLBACK = "#b8bcc6";

export function categoryColor(slug: string): string {
  return COLORS[slug] ?? FALLBACK;
}
