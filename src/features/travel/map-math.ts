// Geometria map Podróży (Web Mercator, ta sama co w MapLibre), więc znaczniki i linie stoją dobrze także bez podkładu
import type { LatLon } from "./model";

// [zachód, południe], [wschód, północ]
export type MapBounds = [[lon: number, lat: number], [lon: number, lat: number]];
export type MapView = { lat: number; lon: number; zoom: number };
export type MapSize = { w: number; h: number };
type Punkt = { x: number; y: number };

const MAKS_SZER = 85;
const MIN_ZOOM = 0;
export const MAX_ZOOM = 18;
// Najbliżej, jak sam ustawia się kadr: pojedyncze miejsce ma mieć wokół siebie okolicę
const MAKS_KADR = 15;

// Położenie na mapie świata o boku 1; y rośnie na południe
export const toWorld = ({ lat, lon }: LatLon): Punkt => {
  const f = (Math.max(-MAKS_SZER, Math.min(MAKS_SZER, lat)) * Math.PI) / 180;
  return { x: (lon + 180) / 360, y: (1 - Math.asinh(Math.tan(f)) / Math.PI) / 2 };
};
export const fromWorld = ({ x, y }: Punkt): LatLon => ({ lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, lon: x * 360 - 180 });
const bok = (zoom: number) => 512 * 2 ** zoom;

// Piksele od lewego górnego rogu mapy i z powrotem
export function project(view: MapView, { w, h }: MapSize, at: LatLon): Punkt {
  const [c, p, s] = [toWorld(view), toWorld(at), bok(view.zoom)];
  return { x: w / 2 + (p.x - c.x) * s, y: h / 2 + (p.y - c.y) * s };
}
export function unproject(view: MapView, { w, h }: MapSize, { x, y }: Punkt): LatLon {
  const [c, s] = [toWorld(view), bok(view.zoom)];
  return fromWorld({ x: c.x + (x - w / 2) / s, y: c.y + (y - h / 2) / s });
}

// Kadr, w którym mieści się cały obszar z odstępem od krawędzi
export function fitView([[zach, pld], [wsch, pln]]: MapBounds, { w, h }: MapSize, padding: number): MapView {
  const [a, b] = [toWorld({ lat: pln, lon: zach }), toWorld({ lat: pld, lon: wsch })];
  const miejsce = (d: number, px: number) => (d > 0 ? Math.max(1, px - 2 * padding) / d : Infinity);
  const zoom = Math.log2(Math.min(miejsce(b.x - a.x, w), miejsce(b.y - a.y, h)) / 512);
  return { ...fromWorld({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), zoom: clampZoom(Math.min(zoom, MAKS_KADR)) };
}
export const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

// Najmniejszy obszar z wszystkimi punktami; null, gdy nie ma żadnego
export const boundsOf = (punkty: LatLon[]): MapBounds | null =>
  punkty.length
    ? [
        [Math.min(...punkty.map((p) => p.lon)), Math.min(...punkty.map((p) => p.lat))],
        [Math.max(...punkty.map((p) => p.lon)), Math.max(...punkty.map((p) => p.lat))],
      ]
    : null;

// Łuk lotu wygięty na północ, jak w makiecie (wysokość 22% odległości)
export function flightArc(from: LatLon, to: LatLon): [lon: number, lat: number][] {
  const [a, b] = [toWorld(from), toWorld(to)];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const strona = dx < 0 ? -1 : 1;
  const c = { x: (a.x + b.x) / 2 + dy * 0.22 * strona, y: (a.y + b.y) / 2 - dx * 0.22 * strona };
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const k = (p: number, q: number, r: number) => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t ** 2 * r;
    const p = fromWorld({ x: k(a.x, c.x, b.x), y: k(a.y, c.y, b.y) });
    return [p.lon, p.lat];
  });
}

// Siatka: co ile stopni, żeby linie były co najmniej 60 px od siebie
const KROKI = [30, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005];
export type GridLine = { at: number; px: number; label: string };
export function mapGrid(view: MapView, size: MapSize): { lon: GridLine[]; lat: GridLine[] } {
  const naStopien = bok(view.zoom) / 360;
  const krok = KROKI.findLast((k) => k * naStopien >= 60) ?? KROKI[0];
  const [lg, pd] = [unproject(view, size, { x: 0, y: 0 }), unproject(view, size, { x: size.w, y: size.h })];
  const co = (od: number, doo: number) => {
    const n0 = Math.ceil(od / krok);
    return Array.from({ length: Math.max(0, Math.floor(doo / krok) - n0 + 1) }, (_, i) => Number(((n0 + i) * krok).toFixed(3)));
  };
  const opis = (v: number, plus: string, minus: string) => `${String(Math.abs(v)).replace(".", ",")}°${v > 0 ? plus : v < 0 ? minus : ""}`;
  return {
    lon: co(lg.lon, pd.lon).map((at) => ({ at, px: project(view, size, { lat: view.lat, lon: at }).x, label: opis(at, "E", "W") })),
    lat: co(pd.lat, lg.lat).map((at) => ({ at, px: project(view, size, { lat: at, lon: view.lon }).y, label: opis(at, "N", "S") })),
  };
}

// Podziałka: okrągła odległość zajmująca najwyżej 110 px, liczona na środku mapy
export function mapScale(view: MapView): { km: number; px: number } {
  const pxNaKm = bok(view.zoom) / (40075 * Math.cos((view.lat * Math.PI) / 180));
  const km = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((k) => k * pxNaKm <= 110) ?? 0.1;
  return { km, px: km * pxNaKm };
}
