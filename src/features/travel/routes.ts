// Trasy po drogach między punktami planu: klucz, zapis w bazie i linia na mapie. Bez sieci, dla serwera i ekranu.
import { z } from "zod";

import type { LatLon } from "./model";

// walk i car idą po drogach, straight to linia prosta (pociąg, metro, prom)
export const TRAVELS = ["walk", "car", "straight"] as const;
export type Travel = (typeof TRAVELS)[number];
// line: punkty trasy w zapisie „encoded polyline” (5 miejsc po przecinku), kilkanaście razy krótszym niż lista liczb
export type SavedRoute = { key: string; km: number; min: number; line: string };

export const savedRouteSchema = z.object({ key: z.string().max(100), km: z.number().min(0), min: z.number().min(0), line: z.string().max(190_000) });

const punkt = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
// Trasa pasuje, dopóki nie zmieni się początek, koniec ani sposób
export const routeKey = (travel: Travel, from: LatLon, to: LatLon) => `${travel}:${punkt(from)}:${punkt(to)}`;

export function decodeLine(s: string): [lon: number, lat: number][] {
  const wynik: [number, number][] = [];
  let [i, lat, lon] = [0, 0, 0];
  const liczba = () => {
    let [bity, przesuniecie, b] = [0, 0, 32];
    while (b >= 32 && i < s.length) {
      b = s.charCodeAt(i++) - 63;
      bity |= (b & 31) << przesuniecie;
      przesuniecie += 5;
    }
    return bity & 1 ? ~(bity >> 1) : bity >> 1;
  };
  while (i < s.length) {
    lat += liczba();
    lon += liczba();
    wynik.push([lon / 1e5, lat / 1e5]);
  }
  return wynik;
}
