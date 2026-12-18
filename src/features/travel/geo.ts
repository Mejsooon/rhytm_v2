// Server only and without user data. An error or no response is undefined; null = the server answered that it does not
// know the place.
import "server-only";

import tzlookup from "@photostructure/tz-lookup";
import { z } from "zod";

import { distanceKm, type LatLon, type PointKind } from "./model";
import type { SavedRoute } from "./routes";

export type Place = LatLon & { title: string; address: string; kind: PointKind };
export type FoundCity = LatLon & { country: string; tz: string | null };

const LIMIT_MS = 4000;
const WEEK_S = 7 * 24 * 3600;
const short = (s: string, n: number) => s.slice(0, n).trim();

// A repeated request comes from the cache: public servers have strict limits
async function fetchJson<T>(url: URL, schema: z.ZodType<T>): Promise<T | null> {
  // E2e tests do not ask other people's servers
  if (process.env.GEO_DISABLED === "1") return null;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": process.env.GEO_USER_AGENT || "trip-planner/1.0" },
      signal: AbortSignal.timeout(LIMIT_MS),
      next: { revalidate: WEEK_S },
    });
    if (!response.ok) return null;
    const result = schema.safeParse(await response.json());
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const optionalText = z.string().optional();
const photonSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([longitude, latitude]) }),
      properties: z.object({ name: optionalText, street: optionalText, housenumber: optionalText, city: optionalText, osm_key: optionalText, osm_value: optionalText }),
    }),
  ),
});
const nominatimSchema = z.array(
  z.object({
    lat: z.coerce.number().pipe(latitude),
    lon: z.coerce.number().pipe(longitude),
    name: optionalText,
    display_name: z.string(),
    category: optionalText,
    type: optionalText,
    address: z.object({ road: optionalText, house_number: optionalText, city: optionalText, town: optionalText, village: optionalText, country: optionalText, country_code: optionalText }).optional(),
  }),
);

const FOOD = ["restaurant", "cafe", "bar", "pub", "fast_food", "food_court", "ice_cream", "biergarten", "bakery", "pastry", "confectionery", "marketplace"];
const LODGING = ["hotel", "hostel", "guest_house", "apartment", "motel", "chalet", "camp_site", "alpine_hut"];
function kindOf(key = "", value = ""): PointKind {
  if (key === "aeroway") return "air";
  if (key === "railway" || key === "public_transport" || ["bus_station", "bus_stop", "ferry_terminal"].includes(value)) return "transit";
  if (key === "tourism" && LODGING.includes(value)) return "bed";
  return FOOD.includes(value) ? "food" : "see";
}

// About 1 km: enough for "nearest to the stay", and the exact address is not sent
const roughly = (x: number) => x.toFixed(2);

async function nominatim(q: string, limit: number, near: LatLon | null) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({
    q,
    format: "jsonv2",
    addressdetails: "1",
    "accept-language": "pl",
    limit: String(limit),
    ...(near && { viewbox: [near.lon - 0.5, near.lat + 0.5, near.lon + 0.5, near.lat - 0.5].map(roughly).join(",") }),
  }).toString();
  return fetchJson(url, nominatimSchema);
}

// exact: asks Nominatim too. Its policy forbids suggestions while typing, so only on an explicit request.
export async function searchPlaces(q: string, near: LatLon | null, exact: boolean): Promise<Place[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({ q, limit: "8", ...(near && { lat: roughly(near.lat), lon: roughly(near.lon) }) }).toString();
  const photon = await fetchJson(url, photonSchema);
  const found = (photon?.features ?? []).map(({ geometry: { coordinates: c }, properties: p }): Place => {
    const street = [p.street, p.housenumber].filter(Boolean).join(" ");
    return { title: short(p.name || street || q, 120), address: short([street, p.city].filter(Boolean).join(", "), 200), lat: c[1], lon: c[0], kind: kindOf(p.osm_key, p.osm_value) };
  });
  if (found.length || !exact) return found;
  return ((await nominatim(q, 8, near)) ?? []).map((m): Place => {
    const street = [m.address?.road, m.address?.house_number].filter(Boolean).join(" ");
    const city = m.address?.city ?? m.address?.town ?? m.address?.village;
    return {
      title: short(m.name || street || m.display_name.split(",")[0], 120),
      address: short([street, city].filter(Boolean).join(", ") || m.display_name, 200),
      lat: m.lat,
      lon: m.lon,
      kind: kindOf(m.category, m.type),
    };
  });
}

export function timezoneAt({ lat, lon }: LatLon): string | null {
  try {
    return tzlookup(lat, lon);
  } catch {
    return null;
  }
}

// null = not found, undefined = the map does not answer
export async function findCity(q: string): Promise<FoundCity | null | undefined> {
  const result = await nominatim(q, 1, null);
  const m = result?.[0];
  if (!m) return result === null ? undefined : null;
  const countryCode = m.address?.country_code?.toUpperCase() ?? "";
  const country = /^[A-Z]{2}$/.test(countryCode) ? new Intl.DisplayNames("pl", { type: "region" }).of(countryCode) : undefined;
  return { lat: m.lat, lon: m.lon, country: short(country ?? m.address?.country ?? "", 60), tz: timezoneAt(m) };
}

// null = not found, undefined = the map does not answer
export async function findAddress(q: string, near: LatLon | null): Promise<LatLon | null | undefined> {
  const result = await nominatim(q, 1, near);
  const m = result?.[0];
  return m ? { lat: m.lat, lon: m.lon } : result === null ? undefined : null;
}

const routeSchema = z.object({ code: z.literal("Ok"), routes: z.array(z.object({ distance: z.number(), duration: z.number(), geometry: z.string().max(190_000) })).min(1) });
// A longer route gets a simplified line: no visible difference on the map, and it takes tens of times less space
const FULL_LINE_KM = 30;
const PROFILE = { walk: "routed-foot", car: "routed-car" };

// OSRM on OpenStreetMap data, the FOSSGIS server; null = no route or no answer
export async function findRoute(travel: "walk" | "car", from: LatLon, to: LatLon): Promise<Omit<SavedRoute, "key"> | null> {
  const p = (x: LatLon) => `${x.lon.toFixed(5)},${x.lat.toFixed(5)}`;
  const url = new URL(`https://routing.openstreetmap.de/${PROFILE[travel]}/route/v1/driving/${p(from)};${p(to)}`);
  url.search = new URLSearchParams({ overview: distanceKm(from, to) > FULL_LINE_KM ? "simplified" : "full", geometries: "polyline" }).toString();
  const r = (await fetchJson(url, routeSchema))?.routes[0];
  return r ? { km: Math.round(r.distance / 10) / 100, min: Math.round(r.duration / 60), line: r.geometry } : null;
}
