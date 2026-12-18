// Colors come from the mockups. Data: OpenStreetMap in the OpenMapTiles schema, tiles and fonts from OpenFreeMap.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

const mapStyle = (layers: LayerSpecification[]): StyleSpecification => ({
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers,
});
const osm = { source: "osm" } as const;
// Pixels at zoom 12 and 18
const lineWidth = (a: number, b: number): ExpressionSpecification => ["interpolate", ["exponential", 1.6], ["zoom"], 12, a, 18, b];
const localName: ExpressionSpecification = ["coalesce", ["get", "name:pl"], ["get", "name:latin"], ["get", "name"]];
const labelPaint = { "text-color": "#6b6b66", "text-halo-color": "#fff", "text-halo-width": 1.4 };
const font = ["Noto Sans Regular"];
const classIn = (...k: string[]): ExpressionSpecification => ["match", ["get", "class"], k, true, false];

export const MAP_STYLES: Record<"outline" | "streets", StyleSpecification> = {
  outline: mapStyle([
    { id: "land", type: "background", paint: { "background-color": "#f4f4f2" } },
    { id: "water", type: "fill", ...osm, "source-layer": "water", paint: { "fill-color": "#dbe4f0", "fill-antialias": false } },
    { id: "shore", type: "line", ...osm, "source-layer": "water", paint: { "line-color": "#c3cad3", "line-width": 1 } },
    // From afar a clean outline as in the mockup; borders, roads and names after zooming in
    { id: "borders", type: "line", ...osm, "source-layer": "boundary", minzoom: 4.5, filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#c3cad3", "line-dasharray": [3, 2], "line-width": 1 } },
    { id: "roads", type: "line", ...osm, "source-layer": "transportation", minzoom: 6, filter: classIn("motorway", "trunk", "primary"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#dcd7cc", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 12, 3] } },
    { id: "streets", type: "line", ...osm, "source-layer": "transportation", minzoom: 11, filter: classIn("secondary", "tertiary", "minor"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#dcd7cc", "line-width": lineWidth(0.8, 12) } },
    {
      id: "place-names", type: "symbol", ...osm, "source-layer": "place", minzoom: 5, filter: ["any", classIn("city"), ["all", [">=", ["zoom"], 8], classIn("town")], ["all", [">=", ["zoom"], 11], classIn("village", "suburb")]],
      layout: { "text-field": localName, "text-font": font, "text-size": ["match", ["get", "class"], "city", 12.5, 11], "text-max-width": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: labelPaint,
    },
  ]),
  streets: mapStyle([
    { id: "land", type: "background", paint: { "background-color": "#ebe8e1" } },
    { id: "woodland", type: "fill", ...osm, "source-layer": "landcover", filter: classIn("wood", "grass"), paint: { "fill-color": "#d3e2cd", "fill-opacity": 0.7 } },
    { id: "park", type: "fill", ...osm, "source-layer": "park", paint: { "fill-color": "#d3e2cd" } },
    { id: "water", type: "fill", ...osm, "source-layer": "water", paint: { "fill-color": "#c9d9ea" } },
    { id: "rivers", type: "line", ...osm, "source-layer": "waterway", paint: { "line-color": "#c9d9ea", "line-width": lineWidth(1, 5) } },
    { id: "buildings", type: "fill", ...osm, "source-layer": "building", minzoom: 15, paint: { "fill-color": "#e2ded5" } },
    { id: "paths", type: "line", ...osm, "source-layer": "transportation", minzoom: 15, filter: classIn("path", "track"), paint: { "line-color": "#fff", "line-width": lineWidth(0.5, 3) } },
    { id: "streets", type: "line", ...osm, "source-layer": "transportation", minzoom: 12, filter: classIn("minor", "service", "busway"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": lineWidth(0.8, 14) } },
    { id: "roads", type: "line", ...osm, "source-layer": "transportation", filter: classIn("tertiary", "secondary", "primary", "trunk", "motorway"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": lineWidth(2, 24) } },
    { id: "rails", type: "line", ...osm, "source-layer": "transportation", minzoom: 12, filter: classIn("rail", "transit"), paint: { "line-color": "#cfcac0", "line-width": lineWidth(0.8, 3) } },
    {
      id: "street-names", type: "symbol", ...osm, "source-layer": "transportation_name", minzoom: 14,
      layout: { "text-field": localName, "text-font": font, "text-size": 11, "symbol-placement": "line" }, paint: { ...labelPaint, "text-color": "#6b6b73" },
    },
    { id: "water-names", type: "symbol", ...osm, "source-layer": "water_name", layout: { "text-field": localName, "text-font": font, "text-size": 11 }, paint: { ...labelPaint, "text-color": "#52688c" } },
    {
      id: "place-names", type: "symbol", ...osm, "source-layer": "place", filter: classIn("city", "town", "village", "suburb", "quarter", "neighbourhood"),
      layout: { "text-field": localName, "text-font": font, "text-size": ["match", ["get", "class"], "city", 14, "town", 12.5, 11], "text-max-width": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: labelPaint,
    },
  ]),
};
