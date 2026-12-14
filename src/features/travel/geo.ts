// Wyszukiwanie miejsc (OpenStreetMap: Photon i Nominatim). Tylko z serwera i bez danych użytkownika; błąd albo brak odpowiedzi to undefined,
// a null = serwer odpowiedział, że takiego miejsca nie zna.
import "server-only";

import tzlookup from "@photostructure/tz-lookup";
import { z } from "zod";

import { distanceKm, type LatLon, type PointKind } from "./model";
import type { SavedRoute } from "./routes";

export type Place = LatLon & { title: string; address: string; kind: PointKind };
export type FoundCity = LatLon & { country: string; tz: string | null };

const LIMIT_MS = 4000;
const TYDZIEN_S = 7 * 24 * 3600;
const krotko = (s: string, n: number) => s.slice(0, n).trim();

// Powtórzone pytanie bierze się z pamięci podręcznej: publiczne serwery mają ostre limity
async function pobierz<T>(url: URL, schema: z.ZodType<T>): Promise<T | null> {
  // Testy e2e nie pytają cudzych serwerów
  if (process.env.GEO_DISABLED === "1") return null;
  try {
    const odp = await fetch(url, {
      headers: { "User-Agent": process.env.GEO_USER_AGENT || "trip-planner/1.0" },
      signal: AbortSignal.timeout(LIMIT_MS),
      next: { revalidate: TYDZIEN_S },
    });
    if (!odp.ok) return null;
    const wynik = schema.safeParse(await odp.json());
    return wynik.success ? wynik.data : null;
  } catch {
    return null;
  }
}

const szer = z.number().min(-90).max(90);
const dlug = z.number().min(-180).max(180);
const tekst = z.string().optional();
const photonSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([dlug, szer]) }),
      properties: z.object({ name: tekst, street: tekst, housenumber: tekst, city: tekst, osm_key: tekst, osm_value: tekst }),
    }),
  ),
});
const nominatimSchema = z.array(
  z.object({
    lat: z.coerce.number().pipe(szer),
    lon: z.coerce.number().pipe(dlug),
    name: tekst,
    display_name: z.string(),
    category: tekst,
    type: tekst,
    address: z.object({ road: tekst, house_number: tekst, city: tekst, town: tekst, village: tekst, country: tekst, country_code: tekst }).optional(),
  }),
);

const JEDZENIE = ["restaurant", "cafe", "bar", "pub", "fast_food", "food_court", "ice_cream", "biergarten", "bakery", "pastry", "confectionery", "marketplace"];
const NOCLEGI = ["hotel", "hostel", "guest_house", "apartment", "motel", "chalet", "camp_site", "alpine_hut"];
function rodzaj(klucz = "", wartosc = ""): PointKind {
  if (klucz === "aeroway") return "air";
  if (klucz === "railway" || klucz === "public_transport" || ["bus_station", "bus_stop", "ferry_terminal"].includes(wartosc)) return "transit";
  if (klucz === "tourism" && NOCLEGI.includes(wartosc)) return "bed";
  return JEDZENIE.includes(wartosc) ? "food" : "see";
}

// Położenie do ok. 1 km: wystarczy do „najbliżej noclegu”, a dokładnego adresu nie wysyłamy
const okolica = (x: number) => x.toFixed(2);

async function nominatim(q: string, limit: number, near: LatLon | null) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({
    q,
    format: "jsonv2",
    addressdetails: "1",
    "accept-language": "pl",
    limit: String(limit),
    ...(near && { viewbox: [near.lon - 0.5, near.lat + 0.5, near.lon + 0.5, near.lat - 0.5].map(okolica).join(",") }),
  }).toString();
  return pobierz(url, nominatimSchema);
}

// Miejsca po nazwie albo adresie, najpierw te w pobliżu `near`; pusta lista, gdy nic nie ma albo serwer nie odpowiada (r. 27).
// exact: pyta też Nominatim. Jego zasady zabraniają podpowiedzi w trakcie pisania, więc tylko na wyraźne życzenie.
export async function searchPlaces(q: string, near: LatLon | null, exact: boolean): Promise<Place[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({ q, limit: "8", ...(near && { lat: okolica(near.lat), lon: okolica(near.lon) }) }).toString();
  const photon = await pobierz(url, photonSchema);
  const znalezione = (photon?.features ?? []).map(({ geometry: { coordinates: c }, properties: p }): Place => {
    const ulica = [p.street, p.housenumber].filter(Boolean).join(" ");
    return { title: krotko(p.name || ulica || q, 120), address: krotko([ulica, p.city].filter(Boolean).join(", "), 200), lat: c[1], lon: c[0], kind: rodzaj(p.osm_key, p.osm_value) };
  });
  if (znalezione.length || !exact) return znalezione;
  return ((await nominatim(q, 8, near)) ?? []).map((m): Place => {
    const ulica = [m.address?.road, m.address?.house_number].filter(Boolean).join(" ");
    const miasto = m.address?.city ?? m.address?.town ?? m.address?.village;
    return {
      title: krotko(m.name || ulica || m.display_name.split(",")[0], 120),
      address: krotko([ulica, miasto].filter(Boolean).join(", ") || m.display_name, 200),
      lat: m.lat,
      lon: m.lon,
      kind: rodzaj(m.category, m.type),
    };
  });
}

// Strefa czasowa miejsca
export function timezoneAt({ lat, lon }: LatLon): string | null {
  try {
    return tzlookup(lat, lon);
  } catch {
    return null;
  }
}

// Cel wyjazdu z polską nazwą kraju i strefą; null = nie znaleziono, undefined = mapa nie odpowiada
export async function findCity(q: string): Promise<FoundCity | null | undefined> {
  const wynik = await nominatim(q, 1, null);
  const m = wynik?.[0];
  if (!m) return wynik === null ? undefined : null;
  const kod = m.address?.country_code?.toUpperCase() ?? "";
  const kraj = /^[A-Z]{2}$/.test(kod) ? new Intl.DisplayNames("pl", { type: "region" }).of(kod) : undefined;
  return { lat: m.lat, lon: m.lon, country: krotko(kraj ?? m.address?.country ?? "", 60), tz: timezoneAt(m) };
}

// Położenie adresu (z nazwą miasta w zapytaniu); null = nie znaleziono, undefined = mapa nie odpowiada
export async function findAddress(q: string, near: LatLon | null): Promise<LatLon | null | undefined> {
  const wynik = await nominatim(q, 1, near);
  const m = wynik?.[0];
  return m ? { lat: m.lat, lon: m.lon } : wynik === null ? undefined : null;
}

const trasaSchema = z.object({ code: z.literal("Ok"), routes: z.array(z.object({ distance: z.number(), duration: z.number(), geometry: z.string().max(190_000) })).min(1) });
// Dłuższa trasa dostaje uproszczoną linię: na mapie nie widać różnicy, a zajmuje kilkadziesiąt razy mniej
const PELNA_KM = 30;
const PROFIL = { walk: "routed-foot", car: "routed-car" };

// Trasa po drogach (OSRM na danych OpenStreetMap, serwer FOSSGIS); null = nie ma trasy albo serwer nie odpowiada
export async function findRoute(travel: "walk" | "car", from: LatLon, to: LatLon): Promise<Omit<SavedRoute, "key"> | null> {
  const p = (x: LatLon) => `${x.lon.toFixed(5)},${x.lat.toFixed(5)}`;
  const url = new URL(`https://routing.openstreetmap.de/${PROFIL[travel]}/route/v1/driving/${p(from)};${p(to)}`);
  url.search = new URLSearchParams({ overview: distanceKm(from, to) > PELNA_KM ? "simplified" : "full", geometries: "polyline" }).toString();
  const r = (await pobierz(url, trasaSchema))?.routes[0];
  return r ? { km: Math.round(r.distance / 10) / 100, min: Math.round(r.duration / 60), line: r.geometry } : null;
}
