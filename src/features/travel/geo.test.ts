import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { findAddress, findCity, searchPlaces, timezoneAt } from "./geo";

const pobierz = vi.fn();
const json = (dane: unknown, ok = true) => ({ ok, json: async () => dane });
const adres = (n = 0) => new URL(String(pobierz.mock.calls[n][0]));
const LIZBONA = { lat: 38.7118, lon: -9.13 };
const lizbonaZNominatim = { lat: "38.7077507", lon: "-9.1365919", name: "Lizbona", display_name: "Lizbona, Portugalia", category: "boundary", type: "administrative", address: { city: "Lizbona", country: "Portugal", country_code: "pt" } };

beforeEach(() => {
  pobierz.mockReset();
  vi.stubGlobal("fetch", pobierz);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("miejsca z Photona w pobliżu noclegu, bez dokładnego położenia i bez danych użytkownika", async () => {
  pobierz.mockResolvedValue(
    json({
      features: [
        { geometry: { coordinates: [-9.1316, 38.7099] }, properties: { name: "Clube de Fado", street: "Rua de São João da Praça", housenumber: "92", city: "Lisboa", osm_key: "amenity", osm_value: "restaurant" } },
        { geometry: { coordinates: [-9.1411, 38.7139] }, properties: { name: "Rossio", osm_key: "railway", osm_value: "station" } },
      ],
    }),
  );
  expect(await searchPlaces("fado", LIZBONA, true)).toEqual([
    { title: "Clube de Fado", address: "Rua de São João da Praça 92, Lisboa", lat: 38.7099, lon: -9.1316, kind: "food" },
    { title: "Rossio", address: "", lat: 38.7139, lon: -9.1411, kind: "transit" },
  ]);
  expect(pobierz).toHaveBeenCalledTimes(1);
  expect(adres().host).toBe("photon.komoot.io");
  expect(Object.fromEntries(adres().searchParams)).toEqual({ q: "fado", limit: "8", lat: "38.71", lon: "-9.13" });
  expect(pobierz.mock.calls[0][1].headers).toEqual({ "User-Agent": "trip-planner/1.0" });
});

it("bez wyników z Photona pyta Nominatim tylko przy dokładnym szukaniu", async () => {
  pobierz.mockResolvedValueOnce(json({ features: [] }));
  expect(await searchPlaces("Lizbona", null, false)).toEqual([]);
  expect(pobierz).toHaveBeenCalledTimes(1);
  pobierz.mockClear();
  pobierz.mockResolvedValueOnce(json({ features: [] })).mockResolvedValueOnce(json([lizbonaZNominatim]));
  expect(await searchPlaces("Lizbona", null, true)).toMatchObject([{ title: "Lizbona", address: "Lizbona", kind: "see" }]);
  expect(adres(1).host).toBe("nominatim.openstreetmap.org");
});

it("GEO_DISABLED=1 (testy e2e): żadnego zapytania na zewnątrz", async () => {
  vi.stubEnv("GEO_DISABLED", "1");
  expect([await searchPlaces("x", null, true), await findCity("x"), await findAddress("x", null)]).toEqual([[], undefined, undefined]);
  expect(pobierz).not.toHaveBeenCalled();
});

it("awaria, przekroczony czas i zła odpowiedź to nie to samo co nieznane miejsce", async () => {
  pobierz.mockRejectedValue(new DOMException("za długo", "TimeoutError"));
  expect([await searchPlaces("x", null, true), await findCity("x"), await findAddress("x", null)]).toEqual([[], undefined, undefined]);
  pobierz.mockResolvedValue(json({}, false));
  expect(await searchPlaces("x", null, true)).toEqual([]);
  pobierz.mockResolvedValue(json([{ lat: "999", lon: "0", display_name: "x" }]));
  expect(await findCity("x")).toBeUndefined();
  pobierz.mockResolvedValue(json([]));
  expect([await findCity("x"), await findAddress("x", null)]).toEqual([null, null]);
  expect(pobierz.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});

it("cel ma polską nazwę kraju i strefę, a User-Agent można nadpisać", async () => {
  vi.stubEnv("GEO_USER_AGENT", "inna-nazwa/2");
  pobierz.mockResolvedValue(json([lizbonaZNominatim]));
  expect(await findCity("Lizbona")).toEqual({ lat: 38.7077507, lon: -9.1365919, country: "Portugalia", tz: "Europe/Lisbon" });
  expect(pobierz.mock.calls[0][1].headers).toEqual({ "User-Agent": "inna-nazwa/2" });
  expect(timezoneAt({ lat: 52.23, lon: 21.01 })).toBe("Europe/Warsaw");
});
