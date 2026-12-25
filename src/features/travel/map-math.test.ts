import { describe, expect, it } from "vitest";

import { boundsOf, fitView, flightArc, mapGrid, mapScale, project, spreadMarks, unproject, type MapBounds } from "./map-math";

const EUROPE: MapBounds = [[-13, 34], [24.4, 58]];
const SIZE = { w: 520, h: 480 };
const WARSAW = { lat: 52.2297, lon: 21.0122 };
const LISBON = { lat: 38.7223, lon: -9.1393 };

describe("map frame", () => {
  it("fits the whole area and keeps the padding", () => {
    const v = fitView(EUROPE, SIZE, 20);
    const [topLeft, bottomRight] = [project(v, SIZE, { lat: 58, lon: -13 }), project(v, SIZE, { lat: 34, lon: 24.4 })];
    expect(Math.min(topLeft.x, topLeft.y, SIZE.w - bottomRight.x, SIZE.h - bottomRight.y)).toBeCloseTo(20, 5);
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(260, 5);
  });

  it("keeps a bigger padding above for a text over the map", () => {
    const v = fitView([[-9.1393, 38.7223], [21.0122, 52.2297]], SIZE, { x: 40, top: 200, bottom: 40 });
    const [warsaw, lisbon] = [project(v, SIZE, WARSAW), project(v, SIZE, LISBON)];
    expect(warsaw.y).toBeGreaterThanOrEqual(199.9);
    expect(lisbon.y).toBeLessThanOrEqual(440.1);
    expect((warsaw.y + lisbon.y) / 2).toBeCloseTo(320, 5);
  });

  it("moves apart only the marks that cover each other", () => {
    const [a, b, far] = spreadMarks([{ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 300, y: 100 }], 32);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(31);
    expect(far).toEqual({ x: 300, y: 100 });
  });

  it("a single place gets its surroundings instead of an endless zoom", () => {
    expect(fitView(boundsOf([LISBON])!, SIZE, 20).zoom).toBe(15);
    expect(boundsOf([])).toBeNull();
  });

  it("a pixel and a position convert both ways", () => {
    const v = fitView(EUROPE, SIZE, 0);
    const roundTrip = unproject(v, SIZE, project(v, SIZE, LISBON));
    expect(roundTrip.lat).toBeCloseTo(LISBON.lat, 6);
    expect(roundTrip.lon).toBeCloseTo(LISBON.lon, 6);
  });
});

describe("lines and the scale bar", () => {
  it("a flight arc starts and ends in the cities and bends north both ways", () => {
    for (const [a, b] of [[WARSAW, LISBON], [LISBON, WARSAW]]) {
      const arc = flightArc(a, b);
      expect(arc[0][0]).toBeCloseTo(a.lon, 6);
      expect(arc[32][1]).toBeCloseTo(b.lat, 6);
      expect(arc[16][1]).toBeGreaterThan((a.lat + b.lat) / 2 + 2);
    }
  });

  it("in the frame from the mockup the grid is every 5° and the scale bar is 500 km", () => {
    const v = fitView(EUROPE, SIZE, 0);
    expect(mapGrid(v, SIZE).lon.map((l) => l.label)).toEqual(["10°W", "5°W", "0°", "5°E", "10°E", "15°E", "20°E"]);
    expect(mapScale(v).km).toBe(500);
  });
});
