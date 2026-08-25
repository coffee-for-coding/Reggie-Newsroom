import { useState } from "react";
import type { Region, Story } from "../types.js";
import RegionBrief from "./RegionBrief.js";

const INCIDENT_LABELS: Record<string, string> = {
  crime: "Crime",
  accident: "Accident",
  fire: "Fire",
};

function relativeTime(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  return `${Math.round(hrs / 24)} day${hrs < 48 ? "" : "s"} ago`;
}

/** Same row shape as the world view's article list: source line, headline, snippet, thumbnail. */
function StoryRow({ story, onOpen }: { story: Story; onOpen: () => void }) {
  // Publisher image URLs rot. On a load failure fall back to the placeholder rather than
  // leaving a broken-image glyph in the row.
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageFailed ? undefined : story.images[0];
  const incident = story.incidentType ? INCIDENT_LABELS[story.incidentType] : null;
  const source = story.links[0];

  return (
    <div className="article-row d-flex gap-3 p-3">
      <div className="flex-grow-1 min-w-0">
        <div className="article-source d-flex align-items-center gap-2 flex-wrap">
          {incident && <span className={`incident-tag ${story.incidentType}`}>{incident}</span>}
          <span>{source ? new URL(source.url).hostname.replace("www.", "") : story.regionName}</span>
        </div>
        <button type="button" className="article-headline text-start d-block mt-1" onClick={onOpen}>
          {story.headline}
        </button>
        {story.bodyPoints[0] && <div className="article-snippet mt-1">{story.bodyPoints[0]}</div>}
        <div className="d-flex align-items-center gap-3 mt-2">
          <span className="article-time">{relativeTime(story.createdAt)}</span>
          {story.hotspot?.label && (
            <span className="article-time text-truncate" title={story.hotspot.label}>
              <i className="bi bi-geo-alt me-1" />
              {story.hotspot.label.split(",")[0]}
            </span>
          )}
        </div>
      </div>
      {/* Fixed-size slot either way: an absent image must not reflow the row against the others. */}
      {image ? (
        <img
          className="article-thumb flex-shrink-0"
          src={image.url}
          alt=""
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="article-thumb article-thumb-empty flex-shrink-0" aria-hidden="true">
          <i className="bi bi-newspaper" />
        </div>
      )}
    </div>
  );
}

function StoryDetail({ story, onBack }: { story: Story; onBack: () => void }) {
  const image = story.images[0];
  const incident = story.incidentType ? INCIDENT_LABELS[story.incidentType] : null;
  return (
    <div className="p-3">
      <button className="btn btn-sm btn-outline-secondary mb-3" onClick={onBack}>
        <i className="bi bi-arrow-left me-1" />
        Back
      </button>
      <article className="article-detail-card p-3 rounded">
        {image && <img className="article-detail-img w-100 rounded mb-3" src={image.url} alt="" />}
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
          {incident && <span className={`incident-tag ${story.incidentType}`}>{incident}</span>}
          <span className="article-time">{relativeTime(story.createdAt)}</span>
        </div>
        <h5 className="article-detail-title mb-3">{story.headline}</h5>
        <ul className="story-points">
          {story.bodyPoints.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
        {story.hotspot?.label && (
          <div className="article-time mt-2">
            <i className="bi bi-geo-alt me-1" />
            {story.hotspot.label}
          </div>
        )}
        {story.links.length > 0 && (
          <div className="d-flex flex-wrap gap-2 mt-3">
            {story.links.slice(0, 4).map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noreferrer" className="source-chip">
                {new URL(l.url).hostname.replace("www.", "")}
              </a>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}

export default function ReporterPanel({ stories, localRegion }: { stories: Story[]; localRegion: Region | null }) {
  const [selected, setSelected] = useState<Story | null>(null);

  if (selected) return <StoryDetail story={selected} onBack={() => setSelected(null)} />;

  const incidentCount = stories.filter((s) => s.incidentType).length;

  return (
    <div className="p-3">
      {localRegion && (
        <RegionBrief
          regionId={localRegion.id}
          regionName={localRegion.name}
          storyCount={stories.length}
          incidentCount={incidentCount}
        />
      )}

      {stories.length === 0 ? (
        <div className="text-muted small">No stories yet for this region.</div>
      ) : (
        <div className="article-list">
          {stories.map((s) => (
            <StoryRow story={s} key={s.id} onOpen={() => setSelected(s)} />
          ))}
        </div>
      )}
    </div>
  );
}
