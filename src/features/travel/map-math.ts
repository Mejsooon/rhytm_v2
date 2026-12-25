// Web Mercator, the same as in MapLibre, so markers and lines are right also without the base layer
import type { LatLon } from "./model";

// [west, south], [east, north]
export type MapBounds = [[lon: number, lat: number], [lon: number, lat: number]];
export type MapView = { lat: number; lon: number; zoom: number };
export type MapSize = { w: number; h: number };
export type MapPadding = { x: number; top: number; bottom: number };
export type MapLine = { id: string; coords: [lon: number, lat: number][]; color: string; dashed: boolean; dotted?: boolean; dim?: boolean };
type XY = { x: number; y: number };

const MAX_LAT = 85;
const MIN_ZOOM = 0;
export const MAX_ZOOM = 18;
// The closest automatic fit: a single place should show its surroundings
const MAX_FIT_ZOOM = 15;

// A position on a world map of side 1; y grows to the south
export const toWorld = ({ lat, lon }: LatLon): XY => {
  const f = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  return { x: (lon + 180) / 360, y: (1 - Math.asinh(Math.tan(f)) / Math.PI) / 2 };
};
export const fromWorld = ({ x, y }: XY): LatLon => ({ lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, lon: x * 360 - 180 });
const worldSize = (zoom: number) => 512 * 2 ** zoom;

export function project(view: MapView, { w, h }: MapSize, at: LatLon): XY {
  const [c, p, s] = [toWorld(view), toWorld(at), worldSize(view.zoom)];
  return { x: w / 2 + (p.x - c.x) * s, y: h / 2 + (p.y - c.y) * s };
}
export function unproject(view: MapView, { w, h }: MapSize, { x, y }: XY): LatLon {
  const [c, s] = [toWorld(view), worldSize(view.zoom)];
  return fromWorld({ x: c.x + (x - w / 2) / s, y: c.y + (y - h / 2) / s });
}

export function fitView([[west, south], [east, north]]: MapBounds, { w, h }: MapSize, padding: number | MapPadding): MapView {
  const { x, top, bottom } = typeof padding === "number" ? { x: padding, top: padding, bottom: padding } : padding;
  const [a, b] = [toWorld({ lat: north, lon: west }), toWorld({ lat: south, lon: east })];
  const fitScale = (d: number, px: number) => (d > 0 ? Math.max(1, px) / d : Infinity);
  const zoom = clampZoom(Math.min(Math.log2(Math.min(fitScale(b.x - a.x, w - 2 * x), fitScale(b.y - a.y, h - top - bottom)) / 512), MAX_FIT_ZOOM));
  return { ...fromWorld({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - (top - bottom) / 2 / worldSize(zoom) }), zoom };
}
export const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

// Markers that would cover each other move apart, in pixels
export function spreadMarks(marks: XY[], gap: number): XY[] {
  const moved = marks.map((mark) => ({ ...mark }));
  for (let round = 0; round < 12; round++)
    for (let i = 1; i < moved.length; i++)
      for (let j = 0; j < i; j++) {
        const [a, b] = [moved[i], moved[j]];
        const [dx, dy] = [a.x - b.x || 0.1, a.y - b.y];
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) continue;
        const push = (gap - distance) / 2 / distance;
        a.x += dx * push;
        a.y += dy * push;
        b.x -= dx * push;
        b.y -= dy * push;
      }
  return moved;
}

export const boundsOf = (points: LatLon[]): MapBounds | null =>
  points.length
    ? [
        [Math.min(...points.map((p) => p.lon)), Math.min(...points.map((p) => p.lat))],
        [Math.max(...points.map((p) => p.lon)), Math.max(...points.map((p) => p.lat))],
      ]
    : null;

// Bent to the north as in the mockup (height 22% of the distance)
export function flightArc(from: LatLon, to: LatLon): [lon: number, lat: number][] {
  const [a, b] = [toWorld(from), toWorld(to)];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const side = dx < 0 ? -1 : 1;
  const c = { x: (a.x + b.x) / 2 + dy * 0.22 * side, y: (a.y + b.y) / 2 - dx * 0.22 * side };
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const bezier = (p: number, q: number, r: number) => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t ** 2 * r;
    const p = fromWorld({ x: bezier(a.x, c.x, b.x), y: bezier(a.y, c.y, b.y) });
    return [p.lon, p.lat];
  });
}

// Degrees between lines, so that they are at least 60 px apart
const STEPS = [30, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005];
export type GridLine = { at: number; px: number; label: string };
export function mapGrid(view: MapView, size: MapSize): { lon: GridLine[]; lat: GridLine[] } {
  const perDegree = worldSize(view.zoom) / 360;
  const step = STEPS.findLast((degrees) => degrees * perDegree >= 60) ?? STEPS[0];
  const [topLeft, bottomRight] = [unproject(view, size, { x: 0, y: 0 }), unproject(view, size, { x: size.w, y: size.h })];
  const ticks = (min: number, max: number) => {
    const n0 = Math.ceil(min / step);
    return Array.from({ length: Math.max(0, Math.floor(max / step) - n0 + 1) }, (_, i) => Number(((n0 + i) * step).toFixed(3)));
  };
  const degreeLabel = (v: number, plus: string, minus: string) => `${String(Math.abs(v)).replace(".", ",")}°${v > 0 ? plus : v < 0 ? minus : ""}`;
  return {
    lon: ticks(topLeft.lon, bottomRight.lon).map((at) => ({ at, px: project(view, size, { lat: view.lat, lon: at }).x, label: degreeLabel(at, "E", "W") })),
    lat: ticks(bottomRight.lat, topLeft.lat).map((at) => ({ at, px: project(view, size, { lat: at, lon: view.lon }).y, label: degreeLabel(at, "N", "S") })),
  };
}

// A round distance of at most 110 px, measured in the middle of the map
export function mapScale(view: MapView): { km: number; px: number } {
  const pxPerKm = worldSize(view.zoom) / (40075 * Math.cos((view.lat * Math.PI) / 180));
  const km = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((option) => option * pxPerKm <= 110) ?? 0.1;
  return { km, px: km * pxPerKm };
}
