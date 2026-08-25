import { useEffect, useMemo, useRef } from "react";
import { MapContainer, GeoJSON, useMap } from "react-leaflet";
import { point } from "leaflet";
import type { GeoJSON as LeafletGeoJSON, Layer, LatLngBoundsExpression, PathOptions } from "leaflet";
import { loadCountryPolygons, type CountryFeature } from "../countryPolygons.js";
import { countryStateOf, type CountryState, type VisitedCountry } from "../worldTypes.js";

// Flat political map (conflicts.app style) — every country is a clickable polygon.
//
// Deliberately no raster TileLayer: the country shapes are already vectors, so a basemap added
// nothing but visual mud (dark tiles under dark polygons) plus tile-seam banding and occasional
// failed-tile blocks. Painting land on a flat ocean background gives full control of contrast
// and removes the external tile dependency entirely.
const OCEAN = "#0d1b2e";

const STATE_STYLE: Record<CountryState, PathOptions> = {
  crawling: { fillColor: "#f8fafc", fillOpacity: 0.9, color: "#ffffff", weight: 1.5, dashArray: "4 4" },
  fresh: { fillColor: "#22c55e", fillOpacity: 0.9, color: "#86efac", weight: 1 },
  stale: { fillColor: "#22d3ee", fillOpacity: 0.85, color: "#a5f3fc", weight: 1 },
  // Unvisited land still needs to read clearly as land against the ocean.
  none: { fillColor: "#3c4c66", fillOpacity: 1, color: "#64789a", weight: 0.7 },
};

const SELECTED_OUTLINE: PathOptions = { color: "#ffd166", weight: 2.5 };

// Inhabited latitudes only — Antarctica is excluded from the polygon set, so fitting to ±85
// would waste a third of the height on empty ocean.
const WORLD_BOUNDS: LatLngBoundsExpression = [
  [-56, -180],
  [84, 180],
];

/** Sizes the view to the container instead of trusting a fixed zoom.
 *
 *  A hardcoded `zoom={2}` renders the world 1024px wide, so on a 375px phone only a third of it
 *  fits and `minZoom={2}` left no way to zoom out. This derives both the initial view and the
 *  floor from the actual container width.
 *
 *  On resize it only re-fits when the user is still at the fitted-out level; once they have
 *  zoomed in, dragging the panel divider must not throw away their view. */
function FitWorld() {
  const map = useMap();
  const userInteractedRef = useRef(false);

  useEffect(() => {
    const container = map.getContainer();
    // Padding keeps the outermost coastlines off the container edge at the exact fit zoom.
    // getBoundsZoom wants a Point, fitBounds wants a PointExpression — hence the two forms.
    const PAD = point(8, 8);
    const fitZoom = () => map.getBoundsZoom(WORLD_BOUNDS, false, PAD);

    const fit = () => {
      map.setMinZoom(fitZoom());
      map.fitBounds(WORLD_BOUNDS, { animate: false, padding: PAD });
    };

    // Raw input on the container, rather than Leaflet's own move/zoom events: invalidateSize
    // shifts the centre and emits a zoom before 'resize' lands, so map events cannot distinguish
    // a real gesture from the container simply changing size. Pointer and wheel input can only
    // come from the user.
    const markInteracted = () => {
      userInteractedRef.current = true;
    };

    // Observing the element rather than Leaflet's own 'resize' (which rides on the window event):
    // the panel divider resizes this container without the window ever changing, and the window
    // event did not reach the map reliably here either.
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      // The floor always follows the container, so the whole world stays reachable at any width.
      map.setMinZoom(fitZoom());
      if (!userInteractedRef.current) fit();
    });

    fit();
    observer.observe(container);
    container.addEventListener("pointerdown", markInteracted);
    container.addEventListener("wheel", markInteracted, { passive: true });
    return () => {
      observer.disconnect();
      container.removeEventListener("pointerdown", markInteracted);
      container.removeEventListener("wheel", markInteracted);
    };
  }, [map]);

  return null;
}

export default function WorldMap({
  visited,
  crawlingCode,
  selectedCountryCode,
  onSelectCountry,
}: {
  visited: VisitedCountry[];
  crawlingCode: string | null;
  selectedCountryCode?: string;
  onSelectCountry: (code: string) => void;
}) {
  const polygons = useMemo(() => loadCountryPolygons(), []);
  const layerRef = useRef<LeafletGeoJSON | null>(null);

  function styleFor(feature?: CountryFeature): PathOptions {
    const code = feature?.properties.countryCode;
    if (!code) return STATE_STYLE.none;
    const base = STATE_STYLE[countryStateOf(code, visited, crawlingCode)];
    return code === selectedCountryCode ? { ...base, ...SELECTED_OUTLINE } : base;
  }

  // Re-style in place whenever crawl/visited state changes — cheaper than remounting the layer,
  // and keeps the user's current pan/zoom.
  useEffect(() => {
    layerRef.current?.setStyle((f) => styleFor(f as CountryFeature));
  }, [visited, crawlingCode, selectedCountryCode]);

  function onEachFeature(feature: CountryFeature, layer: Layer) {
    const { countryCode, name } = feature.properties;
    if (!countryCode) return;
    layer.bindTooltip(name, { sticky: true, direction: "top", className: "map-tooltip" });
    layer.on({
      click: () => onSelectCountry(countryCode),
      mouseover: (e) => e.target.setStyle({ weight: 2, color: "#ffffff" }),
      mouseout: (e) => e.target.setStyle(styleFor(feature)),
    });
  }

  return (
    <MapContainer
      center={[25, 10]}
      zoom={2}
      maxZoom={6}
      /* Fractional zoom. At the default zoomSnap of 1 a 375px-wide container rounds its true fit
         zoom of ~0.55 up to 1, rendering the world 512px wide and cutting it off on a phone. */
      zoomSnap={0}
      maxBounds={[
        [-85, -180],
        [85, 180],
      ]}
      maxBoundsViscosity={1}
      style={{ height: "100%", width: "100%", background: OCEAN }}
      attributionControl={false}
    >
      <FitWorld />
      <GeoJSON
        ref={layerRef}
        data={{ type: "FeatureCollection", features: polygons } as never}
        style={(f) => styleFor(f as CountryFeature)}
        onEachFeature={(f, l) => onEachFeature(f as CountryFeature, l)}
      />
    </MapContainer>
  );
}
