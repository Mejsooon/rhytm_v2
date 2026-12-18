import { z } from "zod";

import type { LatLon } from "./model";

// walk and car follow roads, straight is a straight line (train, metro, ferry)
export const TRAVELS = ["walk", "car", "straight"] as const;
export type Travel = (typeof TRAVELS)[number];
// line: an "encoded polyline" (5 decimal places), over ten times shorter than a list of numbers
export type SavedRoute = { key: string; km: number; min: number; line: string };

export const savedRouteSchema = z.object({ key: z.string().max(100), km: z.number().min(0), min: z.number().min(0), line: z.string().max(190_000) });

const coords = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
// A route fits until the start, the end or the mode changes
export const routeKey = (travel: Travel, from: LatLon, to: LatLon) => `${travel}:${coords(from)}:${coords(to)}`;

export function decodeLine(s: string): [lon: number, lat: number][] {
  const result: [number, number][] = [];
  let [i, lat, lon] = [0, 0, 0];
  const nextNumber = () => {
    let [bits, shift, b] = [0, 0, 32];
    while (b >= 32 && i < s.length) {
      b = s.charCodeAt(i++) - 63;
      bits |= (b & 31) << shift;
      shift += 5;
    }
    return bits & 1 ? ~(bits >> 1) : bits >> 1;
  };
  while (i < s.length) {
    lat += nextNumber();
    lon += nextNumber();
    result.push([lon / 1e5, lat / 1e5]);
  }
  return result;
}
