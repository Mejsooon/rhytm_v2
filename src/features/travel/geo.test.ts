import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { findAddress, findCity, findRoute, searchPlaces, timezoneAt } from "./geo";

const fetchMock = vi.fn();
const json = (body: unknown, ok = true) => ({ ok, json: async () => body });
const requestedUrl = (n = 0) => new URL(String(fetchMock.mock.calls[n][0]));
const LISBON = { lat: 38.7118, lon: -9.13 };
const nominatimLisbon = { lat: "38.7077507", lon: "-9.1365919", name: "Lizbona", display_name: "Lizbona, Portugalia", category: "boundary", type: "administrative", address: { city: "Lizbona", country: "Portugal", country_code: "pt" } };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("places from Photon near the stay, without the exact position and without user data", async () => {
  fetchMock.mockResolvedValue(
    json({
      features: [
        { geometry: { coordinates: [-9.1316, 38.7099] }, properties: { name: "Clube de Fado", street: "Rua de São João da Praça", housenumber: "92", city: "Lisboa", osm_key: "amenity", osm_value: "restaurant" } },
        { geometry: { coordinates: [-9.1411, 38.7139] }, properties: { name: "Rossio", osm_key: "railway", osm_value: "station" } },
      ],
    }),
  );
  expect(await searchPlaces("fado", LISBON, true)).toEqual([
    { title: "Clube de Fado", address: "Rua de São João da Praça 92, Lisboa", lat: 38.7099, lon: -9.1316, kind: "food" },
    { title: "Rossio", address: "", lat: 38.7139, lon: -9.1411, kind: "transit" },
  ]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(requestedUrl().host).toBe("photon.komoot.io");
  expect(Object.fromEntries(requestedUrl().searchParams)).toEqual({ q: "fado", limit: "8", lat: "38.71", lon: "-9.13" });
  expect(fetchMock.mock.calls[0][1].headers).toEqual({ "User-Agent": "trip-planner/1.0" });
});

it("without Photon results it asks Nominatim only in an exact search", async () => {
  fetchMock.mockResolvedValueOnce(json({ features: [] }));
  expect(await searchPlaces("Lizbona", null, false)).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockClear();
  fetchMock.mockResolvedValueOnce(json({ features: [] })).mockResolvedValueOnce(json([nominatimLisbon]));
  expect(await searchPlaces("Lizbona", null, true)).toMatchObject([{ title: "Lizbona", address: "Lizbona", kind: "see" }]);
  expect(requestedUrl(1).host).toBe("nominatim.openstreetmap.org");
});

it("GEO_DISABLED=1 (e2e tests): no outgoing request", async () => {
  vi.stubEnv("GEO_DISABLED", "1");
  expect([await searchPlaces("x", null, true), await findCity("x"), await findAddress("x", null)]).toEqual([[], undefined, undefined]);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("an outage, a timeout and a bad response differ from an unknown place", async () => {
  fetchMock.mockRejectedValue(new DOMException("za długo", "TimeoutError"));
  expect([await searchPlaces("x", null, true), await findCity("x"), await findAddress("x", null)]).toEqual([[], undefined, undefined]);
  fetchMock.mockResolvedValue(json({}, false));
  expect(await searchPlaces("x", null, true)).toEqual([]);
  fetchMock.mockResolvedValue(json([{ lat: "999", lon: "0", display_name: "x" }]));
  expect(await findCity("x")).toBeUndefined();
  fetchMock.mockResolvedValue(json([]));
  expect([await findCity("x"), await findAddress("x", null)]).toEqual([null, null]);
  expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});

it("the destination has a Polish country name and a timezone, and the User-Agent can be overridden", async () => {
  vi.stubEnv("GEO_USER_AGENT", "inna-nazwa/2");
  fetchMock.mockResolvedValue(json([nominatimLisbon]));
  expect(await findCity("Lizbona")).toEqual({ lat: 38.7077507, lon: -9.1365919, country: "Portugalia", tz: "Europe/Lisbon" });
  expect(fetchMock.mock.calls[0][1].headers).toEqual({ "User-Agent": "inna-nazwa/2" });
  expect(timezoneAt({ lat: 52.23, lon: 21.01 })).toBe("Europe/Warsaw");
});

it("a route on foot and by car, and null for no road or an outage", async () => {
  const belem = { lat: 38.6979, lon: -9.2068 };
  fetchMock.mockResolvedValueOnce(json({ code: "Ok", routes: [{ distance: 7421.6, duration: 5432, geometry: "abc" }] }));
  expect(await findRoute("walk", LISBON, belem)).toEqual({ km: 7.42, min: 91, line: "abc" });
  expect(requestedUrl().pathname).toBe("/routed-foot/route/v1/driving/-9.13000,38.71180;-9.20680,38.69790");
  expect(requestedUrl().searchParams.get("overview")).toBe("full");
  fetchMock.mockResolvedValueOnce(json({ code: "NoRoute", routes: [] }));
  expect(await findRoute("car", LISBON, { lat: 41.15, lon: -8.61 })).toBeNull();
  expect(requestedUrl(1).pathname).toContain("/routed-car/");
  expect(requestedUrl(1).searchParams.get("overview")).toBe("simplified");
  fetchMock.mockRejectedValueOnce(new Error("sieć"));
  expect(await findRoute("car", LISBON, belem)).toBeNull();
});
