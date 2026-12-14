// Dwa style MapLibre dla Podróży, kolory z makiet: kontur lądu (CMTravel, CMTrip) i stonowane ulice (okno „Wybierz miejsce”).
// Dane: OpenStreetMap w schemacie OpenMapTiles, kafelki i czcionki z OpenFreeMap.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

const styl = (layers: LayerSpecification[]): StyleSpecification => ({
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers,
});
const osm = { source: "osm" } as const;
// Grubość rosnąca z przybliżeniem: piksele przy zoomie 12 i 18
const grubosc = (a: number, b: number): ExpressionSpecification => ["interpolate", ["exponential", 1.6], ["zoom"], 12, a, 18, b];
const nazwa: ExpressionSpecification = ["coalesce", ["get", "name:pl"], ["get", "name:latin"], ["get", "name"]];
const napis = { "text-color": "#6b6b66", "text-halo-color": "#fff", "text-halo-width": 1.4 };
const czcionka = ["Noto Sans Regular"];
const klasa = (...k: string[]): ExpressionSpecification => ["match", ["get", "class"], k, true, false];

export const MAP_STYLES: Record<"outline" | "streets", StyleSpecification> = {
  outline: styl([
    { id: "lad", type: "background", paint: { "background-color": "#f4f4f2" } },
    { id: "woda", type: "fill", ...osm, "source-layer": "water", paint: { "fill-color": "#dbe4f0", "fill-antialias": false } },
    { id: "brzeg", type: "line", ...osm, "source-layer": "water", paint: { "line-color": "#c3cad3", "line-width": 1 } },
    // Z daleka czysty kontur jak w makiecie; po przybliżeniu granice, drogi i nazwy
    { id: "granice", type: "line", ...osm, "source-layer": "boundary", minzoom: 4.5, filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#c3cad3", "line-dasharray": [3, 2], "line-width": 1 } },
    { id: "drogi", type: "line", ...osm, "source-layer": "transportation", minzoom: 6, filter: klasa("motorway", "trunk", "primary"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#dcd7cc", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 12, 3] } },
    { id: "ulice", type: "line", ...osm, "source-layer": "transportation", minzoom: 11, filter: klasa("secondary", "tertiary", "minor"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#dcd7cc", "line-width": grubosc(0.8, 12) } },
    {
      id: "nazwy-miejsc", type: "symbol", ...osm, "source-layer": "place", minzoom: 5, filter: ["any", klasa("city"), ["all", [">=", ["zoom"], 8], klasa("town")], ["all", [">=", ["zoom"], 11], klasa("village", "suburb")]],
      layout: { "text-field": nazwa, "text-font": czcionka, "text-size": ["match", ["get", "class"], "city", 12.5, 11], "text-max-width": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: napis,
    },
  ]),
  streets: styl([
    { id: "lad", type: "background", paint: { "background-color": "#ebe8e1" } },
    { id: "las", type: "fill", ...osm, "source-layer": "landcover", filter: klasa("wood", "grass"), paint: { "fill-color": "#d3e2cd", "fill-opacity": 0.7 } },
    { id: "park", type: "fill", ...osm, "source-layer": "park", paint: { "fill-color": "#d3e2cd" } },
    { id: "woda", type: "fill", ...osm, "source-layer": "water", paint: { "fill-color": "#c9d9ea" } },
    { id: "rzeki", type: "line", ...osm, "source-layer": "waterway", paint: { "line-color": "#c9d9ea", "line-width": grubosc(1, 5) } },
    { id: "domy", type: "fill", ...osm, "source-layer": "building", minzoom: 15, paint: { "fill-color": "#e2ded5" } },
    { id: "sciezki", type: "line", ...osm, "source-layer": "transportation", minzoom: 15, filter: klasa("path", "track"), paint: { "line-color": "#fff", "line-width": grubosc(0.5, 3) } },
    { id: "ulice", type: "line", ...osm, "source-layer": "transportation", minzoom: 12, filter: klasa("minor", "service", "busway"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": grubosc(0.8, 14) } },
    { id: "drogi", type: "line", ...osm, "source-layer": "transportation", filter: klasa("tertiary", "secondary", "primary", "trunk", "motorway"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": grubosc(2, 24) } },
    { id: "tory", type: "line", ...osm, "source-layer": "transportation", minzoom: 12, filter: klasa("rail", "transit"), paint: { "line-color": "#cfcac0", "line-width": grubosc(0.8, 3) } },
    {
      id: "nazwy-ulic", type: "symbol", ...osm, "source-layer": "transportation_name", minzoom: 14,
      layout: { "text-field": nazwa, "text-font": czcionka, "text-size": 10.5, "symbol-placement": "line" }, paint: { ...napis, "text-color": "#8a8a86" },
    },
    { id: "nazwy-wody", type: "symbol", ...osm, "source-layer": "water_name", layout: { "text-field": nazwa, "text-font": czcionka, "text-size": 11 }, paint: { ...napis, "text-color": "#7d93b5" } },
    {
      id: "nazwy-miejsc", type: "symbol", ...osm, "source-layer": "place", filter: klasa("city", "town", "village", "suburb", "quarter", "neighbourhood"),
      layout: { "text-field": nazwa, "text-font": czcionka, "text-size": ["match", ["get", "class"], "city", 14, "town", 12.5, 11], "text-max-width": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint: napis,
    },
  ]),
};
