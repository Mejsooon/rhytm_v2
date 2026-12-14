import { describe, expect, it } from "vitest";

import { boundsOf, fitView, flightArc, mapGrid, mapScale, project, unproject, type MapBounds } from "./map-math";

const EUROPA: MapBounds = [[-13, 34], [24.4, 58]];
const ROZMIAR = { w: 520, h: 480 };
const WARSZAWA = { lat: 52.2297, lon: 21.0122 };
const LIZBONA = { lat: 38.7223, lon: -9.1393 };

describe("kadr mapy", () => {
  it("mieści cały obszar i zachowuje odstęp", () => {
    const v = fitView(EUROPA, ROZMIAR, 20);
    const [lg, pd] = [project(v, ROZMIAR, { lat: 58, lon: -13 }), project(v, ROZMIAR, { lat: 34, lon: 24.4 })];
    expect(Math.min(lg.x, lg.y, ROZMIAR.w - pd.x, ROZMIAR.h - pd.y)).toBeCloseTo(20, 5);
    expect((lg.x + pd.x) / 2).toBeCloseTo(260, 5);
  });

  it("jedno miejsce dostaje okolicę zamiast nieskończonego przybliżenia", () => {
    expect(fitView(boundsOf([LIZBONA])!, ROZMIAR, 20).zoom).toBe(15);
    expect(boundsOf([])).toBeNull();
  });

  it("piksel i położenie przeliczają się w obie strony", () => {
    const v = fitView(EUROPA, ROZMIAR, 0);
    const wraca = unproject(v, ROZMIAR, project(v, ROZMIAR, LIZBONA));
    expect(wraca.lat).toBeCloseTo(LIZBONA.lat, 6);
    expect(wraca.lon).toBeCloseTo(LIZBONA.lon, 6);
  });
});

describe("linie i podziałka", () => {
  it("łuk lotu zaczyna i kończy się w miastach i wygina się na północ w obie strony", () => {
    for (const [a, b] of [[WARSZAWA, LIZBONA], [LIZBONA, WARSZAWA]]) {
      const luk = flightArc(a, b);
      expect(luk[0][0]).toBeCloseTo(a.lon, 6);
      expect(luk[32][1]).toBeCloseTo(b.lat, 6);
      expect(luk[16][1]).toBeGreaterThan((a.lat + b.lat) / 2 + 2);
    }
  });

  it("w kadrze z makiety siatka jest co 5°, a podziałka ma 500 km", () => {
    const v = fitView(EUROPA, ROZMIAR, 0);
    expect(mapGrid(v, ROZMIAR).lon.map((l) => l.label)).toEqual(["10°W", "5°W", "0°", "5°E", "10°E", "15°E", "20°E"]);
    expect(mapScale(v).km).toBe(500);
  });
});
