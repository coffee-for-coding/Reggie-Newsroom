import { useState } from "react";
import type L from "leaflet";
import type { Story } from "../types.js";
import { categoryColor } from "../categoryColors.js";

function dayKey(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

function dayLabel(key: string): string {
  return new Date(key).toLocaleDateString([], { month: "short", day: "2-digit" }).toUpperCase();
}

export default function TimelineStrip({ stories, map }: { stories: Story[]; map: L.Map | null }) {
  const [selected, setSelected] = useState<Story | null>(null);

  if (stories.length === 0) return null;

  const days = new Map<string, Story[]>();
  for (const s of stories) {
    const key = dayKey(s.createdAt);
    const list = days.get(key) ?? [];
    list.push(s);
    days.set(key, list);
  }
  const sortedKeys = Array.from(days.keys()).sort();

  function selectStory(s: Story) {
    setSelected(s);
    if (map && s.hotspot) map.flyTo([s.hotspot.lat, s.hotspot.lng], 12, { duration: 0.6 });
  }

  return (
    <div className="map-timeline">
      {selected && (
        <div className="map-timeline-preview">
          <span className="badge badge-category" style={{ marginBottom: 6, display: "inline-block" }}>
            {selected.categorySlug}
          </span>
          <div className="headline-sm">{selected.headline}</div>
          <div style={{ color: "#9aa2b2" }}>{selected.bodyPoints[0]}</div>
        </div>
      )}
      <div className="map-timeline-days">
        {sortedKeys.map((key) => (
          <div className="timeline-day" key={key}>
            <div className="timeline-day-label">{dayLabel(key)}</div>
            <div className="timeline-dots">
              {days.get(key)!.map((s) => (
                <button
                  key={s.id}
                  className="timeline-dot"
                  title={s.headline}
                  style={{ background: categoryColor(s.categorySlug) }}
                  onClick={() => selectStory(s)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
