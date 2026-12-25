import type { MapScene, SceneMark } from "@/features/phone/map-scene";
import { flightArc } from "@/features/travel/map-math";
import { dayColor, dayRoute, distanceKm, hasMap, hoursText, kmText, type LatLon, mapMarks, placeKey, routeLines, sameSpot, timeText, tripDays, type TripPoint, type TripSummary } from "@/features/travel/model";
import type { Travel } from "@/features/travel/routes";

import type { PlaceRow } from "./form-model";
import { joined } from "./model";

const BED = "#18181b";
const HOME_COLOR = "#18181b";
// Room for the number circles, the buttons on the right and the names of the sources at the bottom
const ROUTE = { x: 34, top: 34, bottom: 50 };
const WITH_BUTTONS = { x: 64, top: 34, bottom: 50 };

// Trips with the way from home. `top`: what is written over the map
export function tripsScene(trips: TripSummary[], top = 40): MapScene | null {
  const known = trips.flatMap((summary) => (summary.trip.at ? [{ ...summary, at: summary.trip.at }] : []));
  if (!known.length) return null;
  const homes = [...new Map(known.map(({ home }) => [home.code, home])).values()];
  return {
    type: "map",
    look: "trips",
    label: "Mapa wyjazdów",
    fit: [...homes, ...known.map(({ at }) => at)],
    padding: { x: 40, top, bottom: 36 },
    lines: known.map(({ trip, home, at, mode, state }) => ({ id: trip.id, coords: mode === "lot" ? flightArc(home, at) : [[home.lon, home.lat], [at.lon, at.lat]], color: trip.color, dashed: false, dim: state === "past" })),
    marks: [
      ...homes.map((home): SceneMark => ({ id: `home:${home.code}`, at: home, color: HOME_COLOR, kind: "home", text: "", label: home.city })),
      ...known.map(({ trip, at, state }): SceneMark => ({ id: trip.id, at, color: trip.color, kind: "trip", text: trip.title, label: trip.title, isFaded: state === "past" })),
    ],
    use: "still",
  };
}

const bedMark = (at: LatLon, name: string): SceneMark => ({ id: "bed", at, color: BED, kind: "place", text: "", label: name || "Nocleg" });
const marksOf = (trip: TripSummary, days: number[], colorOf: (day: number) => string): SceneMark[] => {
  const { stay, stayAt } = trip.trip;
  return [
    ...mapMarks(trip, days)
      .filter(({ at }) => !stayAt || !sameSpot(at, stayAt))
      .map(({ pointId, day, number, at, title }): SceneMark => ({ id: placeKey(trip.trip, trip.points.find(({ id }) => id === pointId)!), at, color: colorOf(day), kind: "place", text: String(number), label: title })),
    ...(stayAt ? [bedMark(stayAt, stay)] : []),
  ];
};
const fitOf = (marks: SceneMark[], lines: MapScene["lines"]): LatLon[] => [...marks.map(({ at }) => at), ...lines.flatMap(({ coords }) => coords.map(([lon, lat]) => ({ lat, lon })))];

// A picture over the plan of a day; without a place in the plan there is none
export function dayScene(trip: TripSummary, day: number): MapScene | null {
  const lines = routeLines(trip, [day]).map((line) => ({ ...line, color: trip.trip.color }));
  const marks = marksOf(trip, [day], () => trip.trip.color);
  if (!marks.some(({ id }) => id !== "bed")) return null;
  return { type: "map", look: "route", label: `Mapa dnia ${day}`, fit: fitOf(marks, lines), padding: ROUTE, lines, marks, use: "still" };
}

// `day`: null for the whole trip
export function routeScene(trip: TripSummary, day: number | null, selected: string | null): MapScene | null {
  if (!hasMap(trip)) return null;
  const all = tripDays(trip.trip).map((one) => one.day);
  const days = day === null ? all : [day];
  const lines = routeLines(trip, days);
  const marks = marksOf(trip, days, dayColor).map((mark) => ({ ...mark, isOn: mark.id === selected }));
  // A day without places and without a stay shows the whole trip
  const fit = marks.length ? fitOf(marks, lines) : mapMarks(trip, all).map(({ at }) => at);
  return { type: "map", look: "route", label: day === null ? "Mapa trasy, cały wyjazd" : `Mapa trasy, dzień ${day}`, fit, padding: WITH_BUTTONS, lines, marks, use: "route" };
}

export type SelectedPlace = { title: string; detail: string; point: TripPoint | null; day: number };
export function selectedPlace(trip: TripSummary, key: string | null, clock: "12" | "24"): SelectedPlace | null {
  if (!key) return null;
  const { stay, stayAddress, stayAt } = trip.trip;
  const visits = trip.points.filter((point) => placeKey(trip.trip, point) === key).sort((a, b) => a.day - b.day || (a.startMin ?? 0) - (b.startMin ?? 0));
  if (key === "bed" ? !stayAt : !visits.length) return null;
  const [first] = visits;
  const when = visits.map(({ day, startMin }) => `dzień ${day}${startMin === null ? "" : ` o ${timeText(startMin, clock)}`}`);
  return key === "bed"
    ? { title: stay || "Nocleg", detail: joined(stayAddress, ...when) || "nocleg na cały wyjazd", point: null, day: 1 }
    : { title: first.place || first.title, detail: joined(first.address, ...when), point: first, day: first.day };
}

// How one gets around on a day; null in `travel`: every leg its own way
export function dayWays(trip: TripSummary, day: number) {
  const { legs, km } = dayRoute(trip, day);
  const own = legs.map(({ pointId }) => trip.points.find(({ id }) => id === pointId)?.travel ?? "");
  const minutes = legs.every(({ min }) => min !== null) ? legs.reduce((sum, { min }) => sum + min!, 0) : 0;
  return {
    pointIds: legs.map(({ pointId }) => pointId),
    travel: own.length && own.every((one) => one === own[0]) ? own[0] : null,
    note: joined(`ok. ${kmText(km)}`, minutes >= 1 && hoursText(Math.round(minutes))),
  };
}
export const waysText = (day: number, travel: Travel | null) => `Trasa, dzień ${day}: ${travel === "walk" ? "pieszo" : travel === "car" ? "samochodem" : "blisko pieszo, dalej samochodem"}`;

const PICKED = "#c2410c";
// Where to look for a place: the stay, what was found, and the chosen one
export function pickScene(near: LatLon | null, stayAt: LatLon | null, rows: PlaceRow[], picked: LatLon | null): MapScene | null {
  const center = stayAt ?? near;
  if (!center && !picked) return null;
  const shown = picked ? [] : rows.filter(({ choice }) => !stayAt || distanceKm(choice, stayAt) > 0.01).slice(0, 3);
  const marks = [
    ...(stayAt ? [bedMark(stayAt, "Nocleg")] : []),
    ...shown.map(({ key, title, choice }, i): SceneMark => ({ id: key, at: choice, color: PICKED, kind: "place", text: String(i + 1), label: title })),
    ...(picked && !(stayAt && sameSpot(picked, stayAt)) ? [{ id: "picked", at: picked, color: PICKED, kind: "place", text: "•", label: "Wybrane miejsce" } satisfies SceneMark] : []),
  ];
  const fit = marks.length ? marks.map(({ at }) => at) : [center!];
  return { type: "map", look: "route", label: "Mapa okolicy", fit, padding: WITH_BUTTONS, lines: [], marks, use: "pick" };
}
