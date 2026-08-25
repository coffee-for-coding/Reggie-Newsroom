import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Circle, CircleMarker, GeoJSON, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import type { Region, Story } from "../types.js";
import type { RegionGeo } from "../../../shared/regionGeoTypes.js";
import { aggregateByCountry } from "../countryAggregate.js";
import RegionSearch from "./RegionSearch.js";

// Below this zoom, individual article pins would be too dense/distant to be useful —
// switch to one hoverable point per country, colored by that country's dominant category.
const COUNTRY_ZOOM_THRESHOLD = 7;

const STORY_COLOR = "#6ea8fe";

/** Only these count as "has an address". A 'locality' hit is the city itself. */
const ADDRESS_PRECISION = new Set(["route", "neighborhood"]);

// Trunk roads carry more through-traffic than primary ones, so they are drawn heavier and
// warmer. This is OSM's road classification, not a live traffic feed — the map says so.
const CORRIDOR_STYLE = {
  motorway: { color: "#f97316", weight: 7, opacity: 0.34 },
  trunk: { color: "#fb923c", weight: 6, opacity: 0.3 },
  primary: { color: "#fbbf24", weight: 4, opacity: 0.24 },
} as const;

// Fits the map to the real boundary once it arrives, so the view frames the actual district
// rather than an arbitrary radius around a point.
function FitBoundary({ geo }: { geo: RegionGeo | null }) {
  const map = useMap();
  useEffect(() => {
    if (!geo?.boundary) return;
    try {
      const layer = L.geoJSON(geo.boundary as never);
      const bounds = layer.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], animate: false });
    } catch {
      // A malformed polygon should not take the map down with it.
    }
  }, [geo, map]);
  return null;
}

// Every plotted story gets a planted flag; the anchor sits at the pole's base so it points at
// the exact address the geocoder resolved. Red marks a crime/accident/fire, blue everything else.
function flagIcon(isIncident: boolean): L.DivIcon {
  const flag = isIncident ? "#ef4444" : "#6ea8fe";
  const edge = isIncident ? "#fca5a5" : "#bfdbfe";
  return L.divIcon({
    className: "incident-marker",
    html: `<svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true">
             <line x1="2.5" y1="1" x2="2.5" y2="19" stroke="#e5e7eb" stroke-width="1.5" />
             <path d="M3.5 2 L14 5.5 L3.5 9 Z" fill="${flag}" stroke="${edge}" stroke-width="0.6" />
           </svg>`,
    iconSize: [16, 20],
    iconAnchor: [2, 19],
  });
}

function ZoomTracker({ onChange }: { onChange: (zoom: number) => void }) {
  const map = useMapEvents({ zoomend: () => onChange(map.getZoom()) });
  useEffect(() => onChange(map.getZoom()), [map]);
  return null;
}

/** Escapes text bound for a Leaflet tooltip, which takes an HTML string. Headlines routinely
 *  contain quotes and ampersands, and one containing a tag would otherwise inject markup. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Speech bubble shown on hover: photo above, headline, then the resolved address. */
function bubbleHtml(story: Story): string {
  const image = story.images[0];
  const label = story.hotspot?.label ?? "";
  const incident = story.incidentType;
  return `
    <div class="map-bubble">
      ${image ? `<img class="map-bubble-img" src="${escapeHtml(image.url)}" alt="" />` : ""}
      <div class="map-bubble-body">
        ${incident ? `<span class="map-bubble-tag ${escapeHtml(incident)}">${escapeHtml(incident)}</span>` : ""}
        <div class="map-bubble-headline">${escapeHtml(story.headline)}</div>
        ${label ? `<div class="map-bubble-where">${escapeHtml(label)}</div>` : ""}
      </div>
    </div>`;
}

function StoryMarkers({ stories }: { stories: Story[] }) {
  const map = useMap();
  const flagsRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    // No clustering. Only stories with a real street- or neighbourhood-level address are
    // plotted now, so there is no longer a pile of centroid pins to collapse — and clustering
    // would hide the very markers worth seeing behind a numbered bubble.
    const flags = L.layerGroup();
    flagsRef.current = flags;
    map.addLayer(flags);
    return () => {
      map.removeLayer(flags);
    };
  }, [map]);

  useEffect(() => {
    const flags = flagsRef.current;
    if (!flags) return;
    flags.clearLayers();
    for (const story of stories) {
      // A story earns a flag only if it named somewhere specific. Rows created before this rule
      // still carry a city-centroid hotspot, so the precision is checked here as well as in the
      // Cameraman — otherwise old stories would all pin to the middle of the city.
      if (!story.hotspot || !ADDRESS_PRECISION.has(story.hotspot.precision ?? "")) continue;
      const isIncident = Boolean(story.incidentType);
      const marker = L.marker([story.hotspot.lat, story.hotspot.lng], {
        icon: flagIcon(isIncident),
        // Incidents sit above routine stories so a flagged location is never covered.
        zIndexOffset: isIncident ? 1000 : 0,
      });
      marker.bindTooltip(bubbleHtml(story), {
        direction: "top",
        // Anchored to the flag rather than following the cursor: a bubble with an image in it
        // chasing the pointer is unreadable.
        sticky: false,
        opacity: 1,
        className: "map-bubble-tip",
        offset: [6, -14],
      });
      flags.addLayer(marker);
    }
  }, [stories]);

  return null;
}

// One hoverable point per country, colored by its most-covered category — shown when zoomed out.
function CountryPoints({ stories }: { stories: Story[] }) {
  const countries = aggregateByCountry(stories);
  return (
    <>
      {countries.map((c) => (
        <CircleMarker
          key={c.country}
          center={[c.lat, c.lng]}
          radius={8 + Math.min(c.total, 10)}
          pathOptions={{ color: STORY_COLOR, fillColor: STORY_COLOR, fillOpacity: 0.5, weight: 2 }}
        >
          <Tooltip direction="top" sticky opacity={0.95}>
            <strong>{c.country}</strong>
            <br />
            {c.total} {c.total === 1 ? "story" : "stories"}
            <br />
            <span style={{ fontSize: 12, opacity: 0.8 }}>{c.topHeadline}</span>
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}

export default function MapPanel({
  regions,
  stories,
  onRegionSet,
}: {
  regions: Region[];
  stories: Story[];
  onRegionSet: (regionId: number, regionName: string) => void;
}) {
  const local = regions.find((r) => r.scope === "local");
  const [zoom, setZoom] = useState(11);
  const [geo, setGeo] = useState<RegionGeo | null>(null);

  // Boundary and corridors are cached server-side for 30 days, so this is a cheap call on all
  // but the first view of a region.
  useEffect(() => {
    if (!local) return;
    let active = true;
    setGeo(null);
    fetch(`/api/region/geo/${local.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => active && setGeo(d))
      .catch(() => active && setGeo(null));
    return () => {
      active = false;
    };
  }, [local?.id]);

  return (
    <div className="map-panel">
      <RegionSearch onRegionSet={onRegionSet} />
      {!local ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>No local region set</div>
      ) : (
        <>
          <MapContainer key={local.id} center={[local.lat, local.lng]} zoom={11} style={{ height: "100%", width: "100%" }}>
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
              attribution="&copy; OpenStreetMap contributors &copy; CARTO"
            />
            {/* Real administrative boundary when OSM has one; the radius circle is only a
                fallback for places with no polygon at all. */}
            {geo?.boundary ? (
              <GeoJSON
                key={`${local.id}-boundary`}
                data={geo.boundary as never}
                style={{ color: "#6ea8fe", weight: 2, fillColor: "#6ea8fe", fillOpacity: 0.06 }}
              />
            ) : (
              <Circle
                center={[local.lat, local.lng]}
                radius={local.radiusKm * 1000}
                pathOptions={{ color: "#6ea8fe", fillOpacity: 0.04, weight: 1, dashArray: "5 5" }}
              />
            )}

            {geo?.corridors.map((c, i) => (
              <Polyline key={i} positions={c.points} pathOptions={CORRIDOR_STYLE[c.highway]}>
                <Tooltip sticky opacity={0.95}>
                  {c.name ?? "Unnamed road"} — {c.highway}
                  <br />
                  <span style={{ fontSize: 11, opacity: 0.75 }}>major-road corridor</span>
                </Tooltip>
              </Polyline>
            ))}

            <FitBoundary geo={geo} />
            <ZoomTracker onChange={setZoom} />
            {zoom < COUNTRY_ZOOM_THRESHOLD ? <CountryPoints stories={stories} /> : <StoryMarkers stories={stories} />}
          </MapContainer>
          {/* Names what the shading actually is. "Traffic" from a road-classification layer is
              a likelihood, not a measurement, and the legend has to say so. */}
          {geo && (
            <div className="map-legend">
              {geo.boundary && (
                <div className="map-legend-row">
                  <span className="legend-swatch boundary" />
                  {geo.boundaryLevel === "district" ? "District boundary" : "Boundary"}
                  {geo.boundaryLabel && <span className="legend-sub">{geo.boundaryLabel}</span>}
                </div>
              )}
              <div className="map-legend-row">
                <span className="legend-swatch corridor" />
                {geo.corridorsAvailable
                  ? `Major-road corridors (${geo.corridors.length})`
                  : "Road corridors unavailable"}
                <span className="legend-sub">
                  {geo.corridorsAvailable
                    ? "OSM road class — congestion-prone, not live traffic"
                    : "OpenStreetMap road service did not respond"}
                </span>
              </div>
            </div>
          )}

        </>
      )}
    </div>
  );
}
