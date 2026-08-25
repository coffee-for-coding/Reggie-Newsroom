// Shape of the region geometry payload. Dependency-free so the web bundle can import it.

export interface RoadCorridor {
  name: string | null;
  /** OSM road classification. Not a traffic measurement — see the note in agents/regionGeo.ts. */
  highway: "motorway" | "trunk" | "primary";
  /** [lat, lng] pairs, ready for Leaflet's Polyline. */
  points: [number, number][];
}

export interface RegionGeo {
  regionId: number;
  /** GeoJSON Polygon or MultiPolygon, or null when OSM has no boundary for the place. */
  boundary: { type: string; coordinates: unknown } | null;
  boundaryLabel: string | null;
  /** Whether the drawn boundary is the place itself or the district it sits in. Surfaced in the
   *  UI so a district outline is never mistaken for the city's own limits. */
  boundaryLevel: "place" | "district" | null;
  corridors: RoadCorridor[];
  /** False when every Overpass mirror failed. Distinguishes "this place genuinely has no major
   *  roads" from "the road service was down", which look identical in an empty array. */
  corridorsAvailable: boolean;
  updatedAt: string;
}
