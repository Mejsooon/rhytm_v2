// Travel for the agent: trips with the plan of their days, bookings, packing list and expenses
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain, sameWord, words } from "@/features/food/library";
import { hhmm, plPlural } from "@/features/sport/model";
import {
  addItem,
  addTripExpense,
  createTrip,
  deleteBooking,
  deletePoint,
  deleteTrip,
  deleteTripExpense,
  findPlaces,
  lookupCity,
  refundBooking,
  restoreSkipped,
  saveBooking,
  savePoint,
  setTravel,
  toggleItem,
  undoCreateTrip,
  updateTrip,
} from "@/features/travel/actions";
import { loadSnapshot, loadTravel } from "@/features/travel/load-travel";
import {
  bookingMoney,
  bookingName,
  distanceKm,
  lostPoints,
  nights,
  otherExpenses,
  rangeText,
  skipPreview,
  tripDays,
  tripMoney,
  TRIP_COLORS,
  type PayForm,
  type TravelData,
  type Trip,
  type TripBooking,
  type TripPoint,
  type TripSummary,
} from "@/features/travel/model";
import { PACK_GROUPS } from "@/features/travel/packing";
import { TRAVELS, type Travel } from "@/features/travel/routes";
import { stayEnd } from "@/features/travel/booking-check";
import { bookingProblem, itemSchema, newTripSchema, pointSchema, type BookingInput, type ExpenseInput, type NewTripInput, type PointInput } from "@/features/travel/schemas";
import { dayText, Refusal } from "../changes/planned-change";
import { clean, listed } from "../context/facts";
import { label } from "./pick";
import { action, hasRef, onCard, refOf, refSchema, yesNo, type AppModule, type Env, type Part } from "./core";

const date = isoDateSchema;
const start = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const end = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "Godzina ma postać GG:MM.");
const amount = z.number().min(0).max(9_999_999);
const account = z.string().trim().min(1).max(60).nullish();
const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const cents = (major: number) => Math.round(major * 100);
const linkTo = (trip: Pick<Trip, "id">) => ({ href: `/podroze/${trip.id}`, label: "Pokaż wyjazd" });
const listLink = { href: "/podroze", label: "Pokaż podróże" };

const load = ({ supabase, userId }: Env) => loadTravel(supabase, userId);
// The rules and messages of the app's own forms
function check<S extends z.ZodType>(schema: S, value: z.input<S>): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Refusal(parsed.error.issues[0].message);
  return parsed.data;
}

function findTrip(data: TravelData, ref: string): TripSummary {
  const found = data.trips.find((t) => hasRef(t.trip.id, ref));
  if (!found) throw new Refusal(`Nie ma takiego wyjazdu: ${ref}. Numery są w wyniku read.`);
  return found;
}
// A part of any trip, together with that trip
function findIn<T extends { id: string }>(data: TravelData, ref: string, partsOf: (t: TripSummary) => T[], what: string): { trip: TripSummary; found: T } {
  for (const trip of data.trips) {
    const found = partsOf(trip).find((x) => hasRef(x.id, ref));
    if (found) return { trip, found };
  }
  throw new Refusal(`Nie ma takiej rzeczy: ${what} ${ref}. Numery są w wyniku read.`);
}

// A failed step ends the rest
type Result = { ok: boolean; message?: string };
async function inOrder(steps: (() => Promise<Result>)[]): Promise<Result> {
  for (const step of steps) {
    const result = await step();
    if (!result.ok) return { ok: false, message: result.message };
  }
  return { ok: true };
}

// Points of the plan ---------------------------------------------------------------------------------------------------

const pointFields = {
  title: z.string().trim().min(1).max(120),
  date,
  start: start.nullish(),
  end: end.nullish(),
  cost: amount.nullish(),
  kind: z.enum(["see", "food", "transit", "air", "bed"]).nullish(),
  place: z.string().trim().min(2).max(120).nullish(),
  in_calendar: z.boolean().nullish(),
};
const newPoint = z.object(pointFields);
const POINT = '{ title, date: "RRRR-MM-DD" dzień wyjazdu, start?: "GG:MM", end?: "GG:MM", cost?: zł, kind?: see|food|transit|air|bed, place?: nazwa miejsca do znalezienia na mapie, in_calendar?: true|false (wymaga start) }';
const MAX_POINTS = 25;
const NEEDS_START = "Punkt w kalendarzu potrzebuje godziny start.";

function dayOf(trip: Pick<Trip, "start" | "end">, on: string): number {
  const found = tripDays(trip).find((d) => d.date === on);
  if (!found) throw new Refusal(`${on} jest poza wyjazdem (${trip.start} – ${trip.end}).`);
  return found.day;
}

const FAR_KM = 200;
type Located = Pick<PointInput, "place" | "address" | "at"> & { kind: PointInput["kind"] | null };
// The map always answers something, so only a place of this whole name near the trip counts. Without one, or without
// the position of the trip, there is no marker: a wrong one is worse than none. The name stays as it was asked for, because
// anybody can write the names on the map, and the model reads this one.
async function locate(place: string, trip: Pick<Trip, "title" | "at">): Promise<Located> {
  const { at } = trip;
  const own = words(place).filter((w) => !words(trip.title).some((t) => sameWord(w, t)));
  const isIt = (name: string) => own.length > 0 && own.every((w) => words(name).some((n) => sameWord(w, n)));
  const found = at && (await findPlaces(`${place}, ${trip.title}`.slice(0, 120), at)).find((p) => isIt(p.title) && distanceKm(p, at) < FAR_KM);
  return found ? { place, address: found.address, at: { lat: found.lat, lon: found.lon }, kind: found.kind } : { place, address: "", at: null, kind: null };
}

async function toPoint(p: z.infer<typeof newPoint>, trip: Pick<Trip, "title" | "start" | "end" | "at">): Promise<PointInput> {
  if (p.in_calendar && !p.start) throw new Refusal(`${NEEDS_START} Brakuje jej w „${clean(p.title)}”.`);
  const day = dayOf(trip, p.date);
  const { kind, ...where } = p.place ? await locate(p.place, trip) : { place: "", address: "", at: null, kind: null };
  return check(pointSchema, {
    id: crypto.randomUUID(),
    day,
    startMin: p.start ? minutesOf(p.start) : null,
    endMin: p.end ? minutesOf(p.end) : null,
    title: p.title,
    cost: cents(p.cost ?? 0),
    inCalendar: p.in_calendar ?? false,
    ...where,
    kind: p.kind ?? kind ?? "see",
    atStay: false,
  });
}
const TEMPLATE = { city: "miasto", mountain: "góry", beach: "plaża", none: "żadna" };
const POINT_KIND: Record<TripPoint["kind"], string> = { see: "zwiedzanie", food: "jedzenie", transit: "dojazd", air: "lot", bed: "nocleg" };
const TRAVEL: Record<Travel | "auto", string> = { walk: "pieszo", car: "autem", straight: "w linii prostej", auto: "dobierany sam" };
const hoursOf = (p: Pick<TripPoint, "startMin" | "endMin">) => (p.startMin === null ? "" : `${hhmm(p.startMin)}${p.endMin === null ? "" : `–${hhmm(p.endMin)}`}`);
const pointText = (p: Pick<TripPoint, "day" | "startMin" | "endMin" | "cost" | "place">, trip: Pick<Trip, "start">, { today, currency }: TravelData) =>
  [dayText(addDays(trip.start, p.day - 1), today), hoursOf(p), p.place && clean(p.place), p.cost > 0 && tripMoney(p.cost, currency)].filter(Boolean).join(", ");

const newPointText = (p: PointInput, trip: Pick<Trip, "start">, data: TravelData) => `${clean(p.title)} (${[pointText(p, trip, data), p.kind !== "see" && POINT_KIND[p.kind], p.inCalendar && "w kalendarzu"].filter(Boolean).join(", ")})`;

const addPoints = action({
  signature: `add_trip_points { trip: "#…", points: [${POINT}] } dodaje punkty planu do istniejącego wyjazdu`,
  schema: z.object({ trip: refSchema, points: z.array(newPoint).min(1).max(MAX_POINTS) }),
  async plan({ trip: ref, points }, env) {
    const data = await load(env);
    const { trip } = findTrip(data, ref);
    const made = await Promise.all(points.map((p) => toPoint(p, trip)));
    return {
      input: { tripId: trip.id, points: made },
      name: clean(trip.title),
      after: made.map((p) => newPointText(p, trip, data)).join("; "),
      title: "Plan wyjazdu uzupełniony",
      openTitle: "Dodać do planu wyjazdu?",
      link: linkTo(trip),
    };
  },
  scope: ({ points }) => [{ table: "trip_points", column: "id", values: points.map((p) => p.id) }],
  run: ({ tripId, points }) => inOrder(points.map((p) => () => savePoint(tripId, p))),
});

const NONE = "brak";
const editPoint = action({
  signature:
    'edit_trip_point { id: "#…", title?, date?: "RRRR-MM-DD" przenosi na inny dzień, start?: "GG:MM" albo "brak", end?: "GG:MM" albo "brak", cost?: zł, kind?: see|food|transit|air|bed, place?: nazwa miejsca, at_stay?: true|false (punkt w noclegu), in_calendar?: true|false, travel?: walk|car|straight|auto (dojazd do punktu) } zmienia punkt planu',
  schema: z.object({
    ...pointFields,
    id: refSchema,
    title: pointFields.title.nullish(),
    date: date.nullish(),
    start: start.or(z.literal(NONE)).nullish(),
    end: end.or(z.literal(NONE)).nullish(),
    at_stay: z.boolean().nullish(),
    travel: z.enum([...TRAVELS, "auto"]).nullish(),
  }),
  async plan(input, env) {
    const data = await load(env);
    const { trip: t, found: p } = findIn(data, input.id, (x) => x.points, "punkt planu");
    const { trip } = t;
    const timeOf = (text: string) => (text === NONE ? null : minutesOf(text));
    const startMin = input.start ? timeOf(input.start) : p.startMin;
    if (input.in_calendar && startMin === null) throw new Refusal(NEEDS_START);
    // A new start alone moves the whole point
    const length = p.startMin !== null && p.endMin !== null ? p.endMin - p.startMin : null;
    const moved = startMin !== null && length !== null ? Math.min(1440, startMin + length) : null;
    const endMin = input.end ? timeOf(input.end) : input.start ? moved : p.endMin;
    const located = input.place ? await locate(input.place, trip) : null;
    const atStay = input.at_stay ?? (located ? false : p.atStay);
    const { place, address, at } = atStay ? { place: "", address: "", at: null } : (located ?? p);
    const next = check(pointSchema, {
      id: p.id,
      day: input.date ? dayOf(trip, input.date) : p.day,
      startMin,
      endMin,
      title: input.title ?? p.title,
      cost: input.cost == null ? p.cost : cents(input.cost),
      inCalendar: input.in_calendar ?? p.inCalendar,
      place,
      address,
      at,
      kind: input.kind ?? located?.kind ?? p.kind,
      atStay,
    });
    const travel = input.travel ? { to: (input.travel === "auto" ? null : input.travel) as Travel | null } : null;
    return {
      input: { tripId: trip.id, point: next, travel },
      name: clean(p.title),
      before: pointText(p, trip, data),
      after: [next.title !== p.title && clean(next.title), pointText(next, trip, data), next.kind !== p.kind && POINT_KIND[next.kind], next.atStay !== p.atStay && yesNo("w noclegu", next.atStay), next.inCalendar !== p.inCalendar && yesNo("w kalendarzu", next.inCalendar), input.travel && `dojazd ${TRAVEL[input.travel]}`]
        .filter(Boolean)
        .join(" · "),
      title: "Punkt planu zmieniony",
      openTitle: "Zmienić punkt planu?",
      link: linkTo(trip),
    };
  },
  scope: ({ point }) => [{ table: "trip_points", column: "id", values: [point.id] }],
  run: ({ tripId, point, travel }) => inOrder([() => savePoint(tripId, point), ...(travel ? [() => setTravel(tripId, [point.id], travel.to)] : [])]),
});

const deletePoints = action({
  signature: 'delete_trip_points { ids: ["#…"] } usuwa punkty planu jednego wyjazdu',
  schema: z.object({ ids: z.array(refSchema).min(1).max(50) }),
  isRemoval: true,
  async plan({ ids }, env) {
    const data = await load(env);
    const found = ids.map((ref) => findIn(data, ref, (x) => x.points, "punkt planu"));
    const { trip } = found[0].trip;
    if (found.some((f) => f.trip.trip.id !== trip.id)) throw new Refusal("To punkty z różnych wyjazdów. Usuń je osobnymi akcjami.");
    return {
      input: { tripId: trip.id, ids: [...new Set(found.map((f) => f.found.id))] },
      name: clean(trip.title),
      before: listed(found.map((f) => clean(f.found.title)), 12),
      title: found.length > 1 ? "Punkty planu usunięte" : "Punkt planu usunięty",
      openTitle: found.length > 1 ? "Usunąć punkty planu?" : "Usunąć punkt planu?",
      link: linkTo(trip),
    };
  },
  scope: ({ ids }) => [{ table: "trip_points", column: "id", values: ids }],
  run: ({ tripId, ids }) => inOrder(ids.map((id) => () => deletePoint(tripId, id))),
});

// Packing --------------------------------------------------------------------------------------------------------------

const newItem = z.object({ title: z.string().trim().min(1).max(80), group: z.enum(PACK_GROUPS) });
const ITEM = `{ title, group: ${PACK_GROUPS.join("|")} }`;
const itemKey = (title: string) => title.trim().toLowerCase();
const toItems = (items: z.infer<typeof newItem>[], known: string[]) => {
  const taken = new Set(known.map(itemKey));
  return items.map(({ title, group }) => {
    if (taken.has(itemKey(title))) throw new Refusal(`„${clean(title)}” jest już na liście.`);
    taken.add(itemKey(title));
    return check(itemSchema, { id: crypto.randomUUID(), grp: group, title });
  });
};
// Names on one list do not repeat, so a name points at one thing
const findItems = (t: TripSummary, names: string[]) =>
  names.map((name) => {
    const found = t.items.find((i) => plain(i.title).trim() === plain(name).trim());
    if (!found) throw new Refusal(`Nie ma na liście: „${clean(name)}”. Są: ${t.items.map((i) => clean(i.title)).join(", ") || "żadne rzeczy"}.`);
    return found;
  });
const itemNames = z.array(z.string().trim().min(1).max(80)).min(1).max(100);

const savePacking = action({
  signature: `save_packing { trip: "#…", add?: [${ITEM}], packed?: [nazwy], not_packed?: [nazwy] } dodaje rzeczy do listy pakowania, odhacza spakowane i cofa odhaczenie. Gotową listę daje template w save_trip`,
  schema: z.object({ trip: refSchema, add: z.array(newItem).max(50).nullish(), packed: itemNames.nullish(), not_packed: itemNames.nullish() }),
  async plan(input, env) {
    const t = findTrip(await load(env), input.trip);
    const add = toItems(input.add ?? [], t.items.map((i) => i.title));
    const packed = findItems(t, input.packed ?? []);
    const unpacked = findItems(t, input.not_packed ?? []);
    if (add.length + packed.length + unpacked.length === 0) throw new Refusal("Podaj add, packed albo not_packed.");
    const part = (label: string, items: { title: string }[]) => items.length > 0 && `${label}: ${listed(items.map((i) => clean(i.title)), 15)}`;
    return {
      input: { tripId: t.trip.id, add, ticks: [...packed.map(({ id }) => ({ id, done: true })), ...unpacked.map(({ id }) => ({ id, done: false }))] },
      name: `${clean(t.trip.title)}, pakowanie`,
      after: [part("dodane", add), part("spakowane", packed), part("do spakowania", unpacked)].filter(Boolean).join(" · "),
      title: "Lista pakowania zmieniona",
      openTitle: "Zmienić listę pakowania?",
      link: linkTo(t.trip),
    };
  },
  scope: ({ tripId }) => [{ table: "trip_items", column: "trip_id", values: [tripId] }],
  run: ({ tripId, add, ticks }) => inOrder([...add.map((i) => () => addItem(tripId, i)), ...ticks.map((i) => () => toggleItem(tripId, i.id, i.done))]),
});

const deletePacking = action({
  signature: 'delete_packing { trip: "#…", items: [nazwy] } usuwa rzeczy z listy pakowania',
  schema: z.object({ trip: refSchema, items: itemNames }),
  isRemoval: true,
  async plan(input, env) {
    const t = findTrip(await load(env), input.trip);
    const items = findItems(t, input.items);
    return { input: { tripId: t.trip.id, ids: items.map((i) => i.id) }, name: `${clean(t.trip.title)}, pakowanie`, before: listed(items.map((i) => clean(i.title)), 15), title: "Rzeczy usunięte z listy", openTitle: "Usunąć z listy pakowania?", link: linkTo(t.trip) };
  },
  scope: ({ tripId }) => [{ table: "trip_items", column: "trip_id", values: [tripId] }],
  // The screen cannot remove a thing yet, so the app has no action for it
  async run({ tripId, ids }, { supabase, userId }) {
    const { error } = await supabase.from("trip_items").delete().in("id", ids).eq("trip_id", tripId).eq("user_id", userId);
    if (!error) for (const path of ["/podroze", "/dzis"]) revalidatePath(path, "layout");
    return { ok: !error };
  },
});

// The trip -------------------------------------------------------------------------------------------------------------

// Names as they are in the calendar, because the database compares whole names
function keptActivities({ schedule }: TravelData, wanted: string[]): string[] {
  const known = [...new Set([...schedule.blocks.filter((b) => b.recurrence).map((b) => b.title.trim()), ...schedule.templates.map((t) => t.name.trim())])];
  return wanted.map((name) => {
    const found = known.find((k) => plain(k) === plain(name).trim());
    if (!found) throw new Refusal(`Nie ma stałego zajęcia „${clean(name)}”. Są: ${known.map((k) => clean(k)).join(", ") || "żadne"}.`);
    return found;
  });
}

const saveTrip = action({
  signature: `save_trip { id?: "#…", title?: dokąd, country?: kraj (podaj przy zmianie miejsca), start?: "RRRR-MM-DD", end?: "RRRR-MM-DD", budget?: zł (gdy go nie podano, oszacuj i powiedz o tym), people?: liczba osób (domyślnie 1), template?: city|mountain|beach|none gotowa lista pakowania, stay?: nazwa noclegu, stay_address?: adres noclegu (ulica i numer; z obu nocleg pokazuje się w planie dnia i na mapie, więc podaj je zawsze, gdy nocleg jest znany, a gdy nie znasz adresu, powiedz o tym), keep?: [nazwy stałych zajęć, które zostają w planie na czas wyjazdu; domyślnie jak w ostatnim wyjeździe], in_calendar?: true|false, in_money?: true|false, points?: [${POINT}], packing?: [${ITEM}], drop_points?: true } bez id tworzy wyjazd razem z planem dni i listą pakowania (wymaga title, start, end i budget), z id zmienia wyjazd, a points i packing dopisuje. Inne stałe bloki i treningi znikają z planu na czas wyjazdu. Strefę czasową aplikacja ustala z miejsca. Zmiana dat przesuwa cały plan dni; drop_points to zgoda na usunięcie punktów ze skróconych dni`,
  schema: z.object({
    id: refSchema.nullish(),
    title: z.string().trim().min(1).max(60).nullish(),
    country: z.string().trim().max(60).nullish(),
    start: date.nullish(),
    end: date.nullish(),
    budget: z.number().min(1).max(100_000).nullish(),
    people: z.number().int().min(1).max(20).nullish(),
    template: z.enum(["city", "mountain", "beach", "none"]).nullish(),
    stay: z.string().trim().max(120).nullish(),
    stay_address: z.string().trim().max(200).nullish(),
    keep: z.array(z.string().trim().min(1).max(200)).max(50).nullish(),
    in_calendar: z.boolean().nullish(),
    in_money: z.boolean().nullish(),
    points: z.array(newPoint).max(MAX_POINTS).nullish(),
    packing: z.array(newItem).max(50).nullish(),
    drop_points: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const data = await load(env);
    const found = input.id ? findTrip(data, input.id) : null;
    const old = found?.trip;
    const [title, first, last] = [input.title ?? old?.title, input.start ?? old?.start, input.end ?? old?.end];
    const budget = input.budget ? cents(input.budget) : old?.budget;
    if (!title || !first || !last || !budget) throw new Refusal("Nowy wyjazd potrzebuje title, start, end i budget. Budżet, którego nie znasz, oszacuj i powiedz o tym w odpowiedzi.");
    const uses = TRIP_COLORS.map((c) => data.trips.filter((t) => t.trip.color === c.value).length);
    // One-off blocks of these days stay where they are: moving them is a change of the calendar
    const shape = check(newTripSchema, {
      title,
      country: input.country ?? old?.country ?? "",
      start: first,
      end: last,
      people: input.people ?? old?.people ?? 1,
      budget,
      template: input.template ? (input.template === "none" ? null : input.template) : (old?.template ?? null),
      color: (old?.color ?? TRIP_COLORS[uses.indexOf(Math.min(...uses))].value) as NewTripInput["color"],
      inCalendar: input.in_calendar ?? old?.inCalendar ?? true,
      inMoney: input.in_money ?? old?.inMoney ?? true,
      keep: input.keep ? keptActivities(data, input.keep) : (old?.keep ?? data.lastKeep),
      oneOff: [],
    });
    const stay = { stay: input.stay ?? old?.stay ?? "", stayAddress: input.stay_address ?? old?.stayAddress ?? "" };
    const dropped = found ? lostPoints(found.points, nights(shape)) : [];
    if (dropped.length > 0 && !input.drop_points) throw new Refusal(`Krótszy wyjazd usunie punkty planu: ${listed(dropped.map((p) => `„${clean(p.title)}”`), 10)}. Zapytaj o zgodę i podaj drop_points: true albo najpierw je przenieś.`);

    const isPlaced = old !== undefined && old.title === title && old.country === shape.country;
    const at = isPlaced ? old.at : input.points?.some((p) => p.place) ? await lookupCity([title, shape.country].filter(Boolean).join(", ")) : null;
    const points = await Promise.all((input.points ?? []).map((p) => toPoint(p, { ...shape, at })));
    // A new template replaces a part of the list, so what is on it then is checked in run()
    const items = toItems(input.packing ?? [], !found || input.template ? [] : found.items.map((i) => i.title));
    const skipped = skipPreview(data.schedule, { from: shape.start, to: shape.end, today: data.today, keep: shape.keep, ...(found && { bookings: found.bookings, tripId: found.trip.id, restored: found.trip.restored }) }).items.length;
    const text = (t: Pick<Trip, "start" | "end" | "people" | "budget">) => `${rangeText(t.start, t.end, true)} · ${t.people} os. · ${tripMoney(t.budget, data.currency)}`;
    return {
      input: { id: old?.id ?? null, shape, route: old?.route ?? "", stay, dropped: dropped.map((p) => p.id), points, items, isMoneyChanged: old !== undefined && old.inMoney !== shape.inMoney },
      name: clean(old?.title ?? title),
      before: old ? text(old) : "",
      after: [
        old && old.title !== title && clean(title),
        text(shape),
        shape.country !== (old?.country ?? "") && onCard("kraj", shape.country),
        stay.stay !== (old?.stay ?? "") && onCard("nocleg", stay.stay),
        stay.stayAddress !== (old?.stayAddress ?? "") && onCard("adres noclegu", stay.stayAddress),
        input.stay && !stay.stayAddress && "bez adresu noclegu (nie będzie go na mapie)",
        input.keep && `zostają zajęcia: ${shape.keep.map((k) => clean(k)).join(", ") || "żadne"}`,
        input.template && `lista pakowania: ${TEMPLATE[input.template]}`,
        shape.inCalendar !== (old?.inCalendar ?? true) && yesNo("w kalendarzu", shape.inCalendar),
        shape.inMoney !== (old?.inMoney ?? true) && yesNo("w Pieniądzach", shape.inMoney),
        points.length > 0 && `plan: ${points.map((p) => newPointText(p, shape, data)).join("; ")}`,
        items.length > 0 && `do spakowania: ${items.map((i) => clean(i.title)).join(", ")}`,
        dropped.length > 0 && `usunięte z planu: ${listed(dropped.map((p) => clean(p.title)), 10)}`,
        skipped > 0 && `pominięte w kalendarzu: ${plPlural(skipped, "zajęcie", "zajęcia", "zajęć")}`,
      ].filter(Boolean).join(" · "),
      needsClick: dropped.length > 0 || Boolean(found && input.template && found.items.length > 0),
      title: old ? "Wyjazd zmieniony" : "Wyjazd dodany",
      openTitle: old ? "Zmienić wyjazd?" : "Dodać wyjazd?",
      link: old ? linkTo(old) : listLink,
    };
  },
  // The activities skipped from today (block_exceptions and template_skips with trip_id) are left out: the database sets
  // them again from the row of the trip. Written back as rows they would stop belonging to it (block_exception_taken_over).
  scope: (t, id) =>
    t.id === null
      ? [{ table: "trips", column: "id", values: [id] }, ...(["trip_bookings", "trip_points", "trip_items", "money_transactions"] as const).map((table): Part => ({ table, column: "trip_id", values: [id] }))]
      : [
          { table: "trips", column: "id", values: [t.id] },
          { table: "trip_points", column: "id", values: [...t.dropped, ...t.points.map((p) => p.id)] },
          { table: "trip_items", column: "trip_id", values: [t.id] },
          { table: "money_transactions", column: "trip_id", values: t.isMoneyChanged ? [t.id] : [] },
        ],
  async run({ id, shape, route, stay, dropped, points, items }, { supabase }) {
    const addParts = async (tripId: string): Promise<Result> => {
      const known = items.length > 0 ? ((await loadSnapshot(supabase, tripId))?.data.items ?? []).map((i) => itemKey(i.title)) : [];
      return inOrder([...points.map((p) => () => savePoint(tripId, p)), ...items.filter((i) => !known.includes(itemKey(i.title))).map((i) => () => addItem(tripId, i))]);
    };
    if (id !== null) {
      const saved = await updateTrip(id, { ...shape, route, ...stay, dropPoints: dropped.length > 0 });
      return saved.ok ? { ...(await addParts(id)), id } : { ok: false, message: saved.message };
    }
    const made = await createTrip(shape);
    if (!made.ok) return made;
    const tripId = made.id!;
    // The form of a new trip has no stay, so this is an edit, with the country and route that the map has just set
    const addStay = async (): Promise<Result> => {
      const trip = (await loadSnapshot(supabase, tripId))?.data.trip;
      return trip ? updateTrip(tripId, { ...shape, country: trip.country, route: trip.route, ...stay, dropPoints: false }) : { ok: false };
    };
    const rest = await inOrder([...(stay.stay || stay.stayAddress ? [addStay] : []), () => addParts(tripId)]);
    if (!rest.ok) await undoCreateTrip(made.undo!);
    return { ...rest, id: tripId };
  },
});

const deleteTripAction = action({
  signature: 'delete_trip { id: "#…", payments?: keep|remove (domyślnie keep: zapłaty zostają w Pieniądzach) } usuwa wyjazd do Kosza, a pominięte stałe zajęcia wracają do planu',
  schema: z.object({ id: refSchema, payments: z.enum(["keep", "remove"]).nullish() }),
  isRemoval: true,
  async plan({ id, payments }, env) {
    const data = await load(env);
    const { trip, money } = findTrip(data, id);
    // Deleting cuts the skipped activities of past days off from the trip; those from today the database works out itself
    const [blocks, templates] = await Promise.all([
      env.supabase.from("block_exceptions").select("occurrence_date").eq("user_id", env.userId).eq("trip_id", trip.id).lt("occurrence_date", env.clock.today),
      env.supabase.from("template_skips").select("date").eq("user_id", env.userId).eq("trip_id", trip.id).lt("date", env.clock.today),
    ]);
    if (blocks.error || templates.error) throw new Error("Assistant action: skips");
    const skipped = { blocks: [...new Set(blocks.data.map((x) => x.occurrence_date))], templates: [...new Set(templates.data.map((x) => x.date))] };
    const withPayments = payments === "remove" || !trip.inMoney;
    const paid = tripMoney(money.paid, data.currency);
    return {
      input: { id: trip.id, payments: payments ?? "keep", withPayments, skipped },
      name: clean(trip.title),
      before: [rangeText(trip.start, trip.end, true), money.paid > 0 && (withPayments ? `razem z zapłatami ${paid}` : `zapłaty ${paid} zostają w Pieniądzach`)].filter(Boolean).join(" · "),
      title: "Wyjazd usunięty",
      openTitle: "Usunąć wyjazd?",
      link: listLink,
    };
  },
  scope: ({ id, withPayments, skipped }) => [
    { table: "trips", column: "id", values: [id] },
    { table: "money_transactions", column: "trip_id", values: withPayments ? [id] : [] },
    { table: "block_exceptions", column: "occurrence_date", values: skipped.blocks, key: ["block_id", "occurrence_date"] },
    { table: "template_skips", column: "date", values: skipped.templates, key: ["template_id", "date"] },
  ],
  run: ({ id, payments }) => deleteTrip(id, payments),
});

const restoreActivity = action({
  signature: 'restore_on_trip { trip: "#…", date: "RRRR-MM-DD", name: nazwa bloku albo treningu } przywraca jedno stałe zajęcie pominięte w dniu wyjazdu',
  schema: z.object({ trip: refSchema, date, name: z.string().trim().min(1).max(200) }),
  async plan({ trip: ref, date: on, name }, env) {
    const data = await load(env);
    if (on < data.today) throw new Refusal("Minionego dnia nie da się już zmienić.");
    const { trip } = findTrip(data, ref);
    const { blocks, exceptions, templates, skips } = data.schedule;
    const skipped = [
      ...exceptions.filter((x) => x.trip_id === trip.id && x.occurrence_date === on).map((x) => ({ key: `b:${x.block_id}:${on}`, name: blocks.find((b) => b.id === x.block_id)?.title ?? "" })),
      ...skips.filter((x) => x.tripId === trip.id && x.date === on).map((x) => ({ key: `t:${x.templateId}:${on}`, name: templates.find((t) => t.id === x.templateId)?.name ?? "" })),
    ];
    const found = skipped.filter((s) => plain(s.name).trim() === plain(name).trim());
    if (found.length > 1) throw new Refusal("Dwa pominięte zajęcia mają tę nazwę. Trzeba je przywrócić ręcznie w Kalendarzu.");
    if (found.length === 0) throw new Refusal(`Tego dnia wyjazd pomija: ${skipped.map((s) => clean(s.name)).join(", ") || "nic"}.`);
    // An overlapping trip would go on skipping it, so the app changes every trip of that day
    const others = data.trips.filter((t) => t.trip.start <= on && t.trip.end >= on && t.trip.id !== trip.id).map((t) => t.trip.id);
    return { input: { trips: [trip.id, ...others], key: found[0].key }, name: clean(found[0].name), before: "pominięte", after: dayText(on, data.today), title: "Zajęcie przywrócone", openTitle: "Przywrócić zajęcie?", link: linkTo(trip) };
  },
  scope: ({ trips }) => [{ table: "trips", column: "id", values: trips }],
  run: ({ trips, key }) => restoreSkipped(trips[0], key),
});

// Bookings and expenses ------------------------------------------------------------------------------------------------

const KIND_LABEL: Record<TripBooking["kind"], string> = { flight: "lot", stay: "nocleg", ticket: "bilet", other: "inne" };
const whenOf = (b: Pick<TripBooking, "kind" | "date" | "startMin" | "date2" | "start2" | "end2">) => {
  const part = (on: IsoDate | null, min: number | null) => on && `${on}${min === null ? "" : ` ${hhmm(min)}`}`;
  return [part(b.date, b.startMin), part(b.date2, b.kind === "stay" ? b.end2 : b.start2)].filter(Boolean).join(b.kind === "stay" ? ", wymeldowanie " : ", powrót ");
};

function accountOf(data: TravelData, name: string | null | undefined): string {
  const found = name ? data.accounts.find((a) => plain(a.name) === plain(name)) : (data.accounts.find((a) => a.id === data.defaultAccountId) ?? data.accounts[0]);
  if (found) return found.id;
  throw new Refusal(name && data.accounts.length > 0 ? `Nie ma konta „${clean(name)}”. Są: ${data.accounts.map((a) => label(a.name)).join(", ")}.` : "Nie ma jeszcze żadnego konta. Najpierw trzeba otworzyć Pieniądze.");
}

const saveBookingAction = action({
  signature:
    'save_booking { id?: "#…", trip?: "#…" (dla nowej), kind?: flight|stay|ticket|other, title?: nazwa, details?: tekst, code?: kod rezerwacji, date?: "RRRR-MM-DD", start?: "GG:MM", end?: "GG:MM", return_date?, return_start?, return_end? (powrót przy flight; przy stay return_date to dzień wymeldowania, a return_end jego godzina), price?: zł, per?: person|group (cena za osobę albo za wszystkich), payment?: paid|deposit|due (opłacone, zaliczka, do zapłaty), deposit?: zł, paid_on?: "RRRR-MM-DD", account?: nazwa konta, due_date?: "RRRR-MM-DD" termin zapłaty, in_calendar?: true|false } dodaje rezerwację albo zmienia istniejącą. Nazwę i adres noclegu zapisz też w wyjeździe przez save_trip (stay, stay_address). Z ceną podaj payment, a przy deposit i due także due_date. payment: paid przy istniejącej dopłaca brakującą resztę, a due usuwa zapisane wpłaty',
  schema: z.object({
    id: refSchema.nullish(),
    trip: refSchema.nullish(),
    kind: z.enum(["flight", "stay", "ticket", "other"]).nullish(),
    title: z.string().trim().min(1).max(120).nullish(),
    details: z.string().trim().max(200).nullish(),
    code: z.string().trim().max(60).nullish(),
    date: date.nullish(),
    start: start.nullish(),
    end: end.nullish(),
    return_date: date.nullish(),
    return_start: start.nullish(),
    return_end: end.nullish(),
    price: amount.nullish(),
    per: z.enum(["person", "group"]).nullish(),
    payment: z.enum(["paid", "deposit", "due"]).nullish(),
    deposit: amount.nullish(),
    paid_on: date.nullish(),
    account,
    due_date: date.nullish(),
    in_calendar: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const data = await load(env);
    const own = input.id ? findIn(data, input.id, (t) => t.bookings, "rezerwacja") : null;
    const old = own?.found;
    const title = input.title ?? old?.title;
    const kind = input.kind ?? old?.kind;
    if (!title || !kind || (!own && !input.trip)) throw new Refusal("Nowa rezerwacja potrzebuje trip, kind i title.");
    const t = own?.trip ?? findTrip(data, input.trip!);
    const { people } = t.trip;
    const price = input.price == null ? (old?.price ?? 0) : cents(input.price);
    const per = input.per ?? old?.per ?? "group";
    const gross = price * (per === "person" ? people : 1);
    const soFar = old && bookingMoney(old, people, t.payments);
    const modeSoFar = soFar && soFar.gross > 0 ? (soFar.left === 0 ? "paid" : soFar.paidIn > 0 ? "deposit" : "due") : null;
    const chosen = input.payment ?? modeSoFar;
    if (gross > 0 && !chosen) throw new Refusal("Podaj payment: paid, deposit albo due. Gdy nie wiesz, zapytaj.");
    const mode: PayForm["mode"] = gross > 0 ? chosen! : "paid";
    const deposit = mode !== "deposit" ? 0 : input.deposit == null ? (soFar?.paidIn ?? 0) : cents(input.deposit);
    // A correction keeps the date and account of the last payment, as the form suggests
    const isNewPayment = mode !== "due" && (mode === "paid" ? gross : deposit) > (soFar?.paidIn ?? 0);
    const last = isNewPayment ? null : soFar?.last;
    const minute = (value: string | null | undefined, was: number | null | undefined) => (value ? minutesOf(value) : (was ?? null));
    const stayDay = kind === "stay" ? (input.return_date ?? stayEnd(input.date ?? old?.date ?? null, old?.date2 ?? null, t.trip)) : null;
    if (kind === "stay" && input.return_end && !stayDay) throw new Refusal("Godzina wymeldowania potrzebuje dnia: podaj return_date.");
    const back = kind === "flight" ? { date2: input.return_date ?? old?.date2 ?? null, start2: minute(input.return_start, old?.start2), end2: minute(input.return_end, old?.end2) } : { date2: stayDay, start2: null, end2: stayDay ? minute(input.return_end, old?.end2) : null };
    const booking = {
      id: old?.id ?? crypto.randomUUID(),
      kind,
      title,
      price,
      per,
      date: input.date ?? old?.date ?? null,
      startMin: minute(input.start, old?.startMin),
      endMin: minute(input.end, old?.endMin),
      ...back,
      inCalendar: input.in_calendar ?? old?.inCalendar ?? true,
      dueDate: input.due_date ?? old?.dueDate ?? null,
      pay: { mode, date: input.paid_on ?? last?.date ?? data.today, accountId: input.account || !last ? accountOf(data, input.account) : last.accountId, deposit },
    };
    const problem = bookingProblem({ ...booking, details: "", code: "" }, t.trip, data.today, old?.dueDate, soFar?.refunded);
    if (problem) throw new Refusal(problem.message);
    const payText = (how: PayForm["mode"], all: number, paid: number, due: IsoDate | null) => {
      const state = how === "paid" ? "opłacone" : `${how === "due" ? "do zapłaty" : `zaliczka ${tripMoney(paid, data.currency)}, reszta`}${due ? ` do ${due}` : ""}`;
      return all > 0 && `${tripMoney(all, data.currency)}, ${state}`;
    };
    return {
      // The code and details of an old booking stay out of the stored change: run() takes them from the database
      input: { tripId: t.trip.id, booking, details: input.details ?? null, code: input.code?.toUpperCase() ?? null },
      name: clean(old?.title ?? title),
      before: old && soFar ? [whenOf(old), modeSoFar && payText(modeSoFar, soFar.gross, soFar.paidIn, old.dueDate)].filter(Boolean).join(" · ") : "",
      after: [
        old && old.title !== title && clean(title),
        kind !== old?.kind && KIND_LABEL[kind],
        whenOf(booking),
        input.end && `do ${input.end}`,
        input.return_end && `powrót do ${input.return_end}`,
        payText(mode, gross, deposit, booking.dueDate),
        gross > 0 && (input.account || input.paid_on) && mode !== "due" && `zapłata ${booking.pay.date}, konto ${label(data.accounts.find((a) => a.id === booking.pay.accountId)?.name ?? "")}`,
        input.code != null && onCard("kod", input.code.toUpperCase()),
        input.details != null && onCard("szczegóły", input.details),
        booking.inCalendar !== (old?.inCalendar ?? true) && yesNo("w kalendarzu", booking.inCalendar),
      ]
        .filter(Boolean)
        .join(" · "),
      // The payments written down before disappear from Money
      needsClick: Boolean(soFar && soFar.paidIn > 0 && mode !== "paid" && deposit < soFar.paidIn),
      title: old ? "Rezerwacja zmieniona" : "Rezerwacja dodana",
      openTitle: old ? "Zmienić rezerwację?" : "Dodać rezerwację?",
      link: linkTo(t.trip),
    };
  },
  scope: ({ booking }) => [
    { table: "trip_bookings", column: "id", values: [booking.id] },
    { table: "money_transactions", column: "booking_id", values: [booking.id] },
  ],
  async run({ tripId, booking, details, code }, { supabase }) {
    const old = (await loadSnapshot(supabase, tripId))?.data.bookings.find((b) => b.id === booking.id);
    return saveBooking(tripId, { ...booking, details: details ?? old?.details ?? "", code: code ?? old?.code ?? "" } satisfies BookingInput);
  },
});

const deleteBookingAction = action({
  signature: 'delete_booking { id: "#…", payments?: keep|remove (domyślnie keep: zapłaty zostają jako inne wydatki wyjazdu) } usuwa rezerwację do Kosza',
  schema: z.object({ id: refSchema, payments: z.enum(["keep", "remove"]).nullish() }),
  isRemoval: true,
  async plan({ id, payments }, env) {
    const data = await load(env);
    const { trip: t, found: b } = findIn(data, id, (x) => x.bookings, "rezerwacja");
    const { net } = bookingMoney(b, t.trip.people, t.payments);
    const keep = payments !== "remove";
    return {
      input: { tripId: t.trip.id, id: b.id, keep },
      name: clean(b.title),
      before: [whenOf(b), net > 0 && `${keep ? "zapłaty zostają" : "razem z zapłatami"}: ${tripMoney(net, data.currency)}`].filter(Boolean).join(" · "),
      title: "Rezerwacja usunięta",
      openTitle: "Usunąć rezerwację?",
      link: linkTo(t.trip),
    };
  },
  scope: ({ id, keep }) => [
    { table: "trip_bookings", column: "id", values: [id] },
    { table: "money_transactions", column: "booking_id", values: keep ? [] : [id] },
  ],
  run: ({ tripId, id, keep }) => deleteBooking(tripId, id, keep),
});

const refund = action({
  signature: 'refund_booking { id: "#…", amount: zł, account?: nazwa konta } wpisuje zwrot pieniędzy za rezerwację, z dzisiejszą datą',
  schema: z.object({ id: refSchema, amount: amount.min(0.01), account }),
  async plan(input, env) {
    const data = await load(env);
    const { trip: t, found: b } = findIn(data, input.id, (x) => x.bookings, "rezerwacja");
    const { net } = bookingMoney(b, t.trip.people, t.payments);
    const value = cents(input.amount);
    if (value > net) throw new Refusal(`Zwrot nie może być większy niż zapłacona kwota: ${tripMoney(net, data.currency)}.`);
    return {
      input: { tripId: t.trip.id, bookingId: b.id, refund: { id: crypto.randomUUID(), amount: value, accountId: accountOf(data, input.account) } },
      name: `${clean(bookingName(b.title))}, zwrot`,
      after: tripMoney(value, data.currency),
      title: "Zwrot zapisany",
      openTitle: "Zapisać zwrot?",
      link: linkTo(t.trip),
    };
  },
  scope: (r) => [{ table: "money_transactions", column: "id", values: [r.refund.id] }],
  run: (r) => refundBooking(r.tripId, r.bookingId, r.refund),
});

const addExpense = action({
  signature: 'add_trip_expense { trip: "#…", name: tekst, amount: zł, date?: "RRRR-MM-DD" najpóźniej dziś, account?: nazwa konta } dodaje wydatek na wyjeździe',
  schema: z.object({ trip: refSchema, name: z.string().trim().min(1).max(200), amount: amount.min(0.01), date: date.nullish(), account }),
  async plan(input, env) {
    const data = await load(env);
    const { trip } = findTrip(data, input.trip);
    const on = input.date ?? data.today;
    if (on > data.today) throw new Refusal("Wydatek może mieć datę najpóźniej dziś. Planowany koszt to cost punktu planu albo rezerwacja z payment: due.");
    const value = cents(input.amount);
    return {
      input: { tripId: trip.id, expense: { id: crypto.randomUUID(), description: input.name, amount: value, date: on, accountId: accountOf(data, input.account) } satisfies ExpenseInput },
      name: clean(input.name),
      after: `${tripMoney(value, data.currency)} · ${dayText(on, data.today)} · ${clean(trip.title)}`,
      title: "Wydatek dodany",
      openTitle: "Dodać wydatek?",
      link: linkTo(trip),
    };
  },
  scope: ({ expense }) => [{ table: "money_transactions", column: "id", values: [expense.id] }],
  run: ({ tripId, expense }) => addTripExpense(tripId, expense),
});

const deleteExpense = action({
  signature: 'delete_trip_expense { id: "#…" } usuwa wydatek wyjazdu, także z Pieniędzy',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const data = await load(env);
    const { trip: t, found: p } = findIn(data, id, (x) => otherExpenses(x.payments), "wydatek");
    return { input: { tripId: t.trip.id, id: p.id }, name: label(p.description), before: `${tripMoney(p.amount, data.currency)} · ${dayText(p.date, data.today)}`, title: "Wydatek usunięty", openTitle: "Usunąć wydatek?", link: linkTo(t.trip) };
  },
  scope: ({ id }) => [{ table: "money_transactions", column: "id", values: [id] }],
  run: ({ tripId, id }) => deleteTripExpense(tripId, id),
});

// Everything of one trip; the details and code of a booking are never shown
function rowsOf(t: TripSummary, currency: string): string[] {
  const { trip, points, bookings, items, payments } = t;
  const money = (value: number) => tripMoney(value, currency);
  const facts = [trip.country && clean(trip.country), `${trip.people} os.`, `budżet ${money(trip.budget)}`, trip.stay && `nocleg: ${clean(trip.stay)}${trip.stayAt ? "" : trip.stayAddress ? " (adresu nie ma na mapie)" : " (bez adresu)"}`, trip.keep.length > 0 && `zostają zajęcia: ${trip.keep.map((k) => clean(k)).join(", ")}`, !trip.inCalendar && "poza kalendarzem", !trip.inMoney && "poza Pieniędzmi"];
  const things = (done: boolean) => items.filter((i) => i.done === done).map((i) => clean(i.title)).join(", ") || "nic";
  return [
    `${refOf(trip.id)} wyjazd „${clean(trip.title)}” ${trip.start} – ${trip.end}, ${facts.filter(Boolean).join(", ")}`,
    ...[...points]
      .sort((a, b) => a.day - b.day || (a.startMin ?? -1) - (b.startMin ?? -1))
      .map((p) => `${refOf(p.id)} punkt planu ${[addDays(trip.start, p.day - 1), hoursOf(p), `„${clean(p.title)}”`].filter(Boolean).join(" ")}${p.place ? `, miejsce: ${clean(p.place)}` : ""}${p.cost > 0 ? `, ${money(p.cost)}` : ""}${p.inCalendar ? ", w kalendarzu" : ""}`),
    ...bookings.map((b) => {
      const { left } = bookingMoney(b, trip.people, payments);
      return `${refOf(b.id)} rezerwacja (${KIND_LABEL[b.kind]}) ${[`„${clean(b.title)}”`, whenOf(b)].filter(Boolean).join(" ")}${left > 0 ? `, do zapłaty ${money(left)}${b.dueDate ? ` do ${b.dueDate}` : ""}` : ""}`;
    }),
    ...otherExpenses(payments).map((p) => `${refOf(p.id)} wydatek ${p.date} „${label(p.description)}” ${money(p.amount)}`),
    ...(items.length > 0 ? [`Pakowanie „${clean(trip.title)}”: spakowane: ${things(true)}; niespakowane: ${things(false)}`] : []),
  ];
}

const MAX_LINES = 60;

export const travel: AppModule = {
  actions: {
    save_trip: saveTrip,
    delete_trip: deleteTripAction,
    restore_on_trip: restoreActivity,
    add_trip_points: addPoints,
    edit_trip_point: editPoint,
    delete_trip_points: deletePoints,
    save_packing: savePacking,
    delete_packing: deletePacking,
    save_booking: saveBookingAction,
    delete_booking: deleteBookingAction,
    refund_booking: refund,
    add_trip_expense: addExpense,
    delete_trip_expense: deleteExpense,
  },
  async list(env, { from, to, name }) {
    const data = await load(env);
    const wanted = plain(name ?? "");
    const lines = data.trips
      .filter((t) => (from || to || name ? t.trip.end >= (from ?? "") && t.trip.start <= (to ?? "9999") : t.state !== "past"))
      .flatMap((t) => rowsOf(t, data.currency).filter((line) => plain(t.trip.title).includes(wanted) || plain(line).includes(wanted)));
    return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `(Pokazane ${MAX_LINES} z ${lines.length}. Resztę pokaże nazwa albo daty wyjazdu.)`] : lines;
  },
};
