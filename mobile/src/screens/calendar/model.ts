// The calendar counted on the phone from one answer of the server, so that check-offs without the internet and the
// passing time change every view at once. The rules are the web's.
import type { IsoDate } from "@/components/controls/calendar-math";
import { layoutDay } from "@/features/calendar/day-layout";
import { withoutSecondPart } from "@/features/calendar/trip-model";
import { addDays, clampDay } from "@/features/calendar/view-range";
import { habitItemsByOccurrence } from "@/features/habits/block-items";
import type { Checks } from "@/features/habits/model";
import type { PhoneCalendar } from "@/features/phone/contract";
import { formatMoney } from "@/features/money/model";
import { SPORT_COLOR, type SportItem, type SportStatus, sportStatus } from "@/features/sport/model";
import { startInsight } from "@/features/today/insight-model";
import { weekStart } from "@/features/today/model";
import { buildTodayBlocks, type OccStatus, type TodayBlock } from "@/features/today/status-model";
import { PASTEL } from "@/features/today/today-stats";
import { localClock, tripEvents, type TripEvent } from "@/features/travel/model";

import { colorOf } from "~/screens/today/day";
import { blocksText, categoryName, clockText, decimal } from "~/screens/today/words";

export type LoadedCalendar = Omit<PhoneCalendar, "checks"> & { checks: Checks };
export type Skip = NonNullable<PhoneCalendar["trips"]>["skips"][number];

export type ItemStatus = OccStatus | "trip" | "skipped";
type Source = { kind: "block"; block: TodayBlock } | { kind: "sport"; sport: SportItem } | { kind: "trip"; event: TripEvent } | { kind: "skipped"; skip: Skip };
// What stands on the axis. `durationMin` ends at midnight.
export type Item = { key: string; day: IsoDate; startMin: number; durationMin: number; title: string; category: string; color: string; status: ItemStatus; source: Source };

type InfoSource =
  | { kind: "trip"; event: TripEvent }
  | { kind: "due"; event: TripEvent }
  | { kind: "term"; term: PhoneCalendar["terms"][number] }
  | { kind: "page"; pageDate: PhoneCalendar["pageDates"][number] }
  | { kind: "renewal"; renewal: PhoneCalendar["renewals"][number] };
// What a day has without taking its time. `short`: for a narrow column.
export type Info = { key: string; day: IsoDate; title: string; short: string; source: InfoSource };

export type Placed = Item & { col: number; cols: number };
export type CalendarDay = { date: IsoDate; items: Placed[]; infos: Info[]; done: number; total: number; plannedMin: number };

const TRIP_COLOR = "#8fbcc4";
export const NO_CATEGORY = "#c4c4ca";
const TRIP_CATEGORY = "Podróże";
const SPORT_CATEGORY = "Sport";
const DAY_MIN = 1440;
const MARGIN_DAYS = 28;
// The insight about the best time of a day looks this far back
const INSIGHT_DAYS = 28;
const SPORT_STATUS: Record<SportStatus, OccStatus> = { planned: "planned", live: "running", toConfirm: "pending", done: "done", missed: "missed" };

const firstOfMonth = (date: IsoDate): IsoDate => `${date.slice(0, 7)}-01`;
const lastOfMonth = (date: IsoDate): IsoDate => addDays(firstOfMonth(addDays(firstOfMonth(date), 31)), -1);
export function addMonths(date: IsoDate, n: number): IsoDate {
  const [year, month] = date.split("-").map(Number);
  const index = year * 12 + month - 1 + n;
  return clampDay(`${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-01`);
}

// A month with four weeks on both sides, which covers its grid, the neighboring days and the list. `more`: so many
// further steps of four weeks, for the list.
export const rangeOf = (date: IsoDate, more = 0): PhoneCalendar["range"] => ({
  from: clampDay(addDays(firstOfMonth(date), -MARGIN_DAYS)),
  to: clampDay(addDays(lastOfMonth(date), MARGIN_DAYS * (more + 1))),
});

export const dayIndex = (date: IsoDate, origin: IsoDate) => Math.round((Date.parse(date) - Date.parse(origin)) / 86_400_000);

export function readCalendar(data: LoadedCalendar, now: Date, unfolded: ReadonlySet<string> = new Set()) {
  const { profile, layers, hasHealth, range, trips } = data;
  // Like on the web: also during a trip the calendar keeps the time of the account
  const { today, nowMin } = localClock(profile.timezone, now);
  const blockHabits = habitItemsByOccurrence({ occurrences: data.occurrences, habits: data.habits, checks: data.checks, today, weekStart: profile.weekStart });
  const blocks = buildTodayBlocks({ occurrences: data.occurrences, tasks: data.tasks, statuses: data.statuses, today, nowMin, since: data.statusSince, habitItems: blockHabits });
  const hasSport = hasHealth && layers.showSport;

  const items = new Map<IsoDate, Item[]>();
  const infos = new Map<IsoDate, Info[]>();
  const push = <Value,>(map: Map<IsoDate, Value[]>, day: IsoDate, value: Value) => void map.set(day, [...(map.get(day) ?? []), value]);
  const addItem = (item: Item) => push(items, item.day, { ...item, durationMin: Math.min(item.durationMin, DAY_MIN - item.startMin) });

  for (const block of blocks) {
    addItem({ ...block, category: categoryName(data, block.categoryId), color: colorIn(data, block.categoryId), source: { kind: "block", block } });
  }
  if (hasSport) {
    for (const sport of data.sport) {
      const status = SPORT_STATUS[sportStatus(sport, { today, nowMin })];
      addItem({ key: sport.key, day: sport.date, startMin: sport.startMin, durationMin: sport.durationMin, title: sport.title, category: SPORT_CATEGORY, color: pastel(sport.color ?? SPORT_COLOR), status, source: { kind: "sport", sport } });
    }
  }
  const events = trips ? trips.trips.flatMap((trip) => tripEvents(trip, range.from, range.to, trips.context)) : [];
  for (const event of events) {
    if (event.startMin !== null && event.endMin !== null) {
      addItem({ key: event.key, day: event.date, startMin: event.startMin, durationMin: event.endMin - event.startMin, title: event.title, category: TRIP_CATEGORY, color: TRIP_COLOR, status: "trip", source: { kind: "trip", event } });
    } else if (event.kind === "due") {
      const amount = event.rows[0].v;
      push(infos, event.date, { key: event.key, day: event.date, title: event.title, short: `Zapłać ${amount}`, source: { kind: "due", event } });
    } else {
      const last = event.endDate < range.to ? event.endDate : range.to;
      for (let day = event.date > range.from ? event.date : range.from; day <= last; day = addDays(day, 1)) {
        push(infos, day, { key: event.key, day, title: event.title, short: event.title, source: { kind: "trip", event } });
      }
    }
  }
  for (const skip of trips?.skips ?? []) {
    const isSport = skip.key.startsWith("t:");
    if (!unfolded.has(skip.tripId) || (isSport && !hasSport)) continue;
    addItem({ key: skip.key, day: skip.date, startMin: skip.startMin, durationMin: skip.endMin - skip.startMin, title: skip.title, category: isSport ? SPORT_CATEGORY : categoryName(data, skip.categoryId), color: isSport ? pastel(SPORT_COLOR) : colorIn(data, skip.categoryId), status: "skipped", source: { kind: "skipped", skip } });
  }
  for (const term of data.terms) {
    const time = term.startMin === null ? "" : `, ${clockText(term.startMin, profile.clock)}`;
    push(infos, term.date, { key: term.key, day: term.date, title: `${term.name}${time}`, short: term.name, source: { kind: "term", term } });
  }
  if (layers.showPages) {
    for (const pageDate of data.pageDates) push(infos, pageDate.date, { key: pageDate.key, day: pageDate.date, title: pageDate.title, short: pageDate.title, source: { kind: "page", pageDate } });
  }
  if (layers.showRenewals) {
    for (const renewal of data.renewals) {
      const amount = renewalAmount(renewal.amount, profile.currency);
      push(infos, renewal.date, { key: renewal.key, day: renewal.date, title: amount ? `${renewal.title}, ${amount}` : renewal.title, short: renewal.title, source: { kind: "renewal", renewal } });
    }
  }

  const days = new Map<IsoDate, CalendarDay>();
  const dayOf = (date: IsoDate): CalendarDay => {
    const known = days.get(date);
    if (known) return known;
    const list = (items.get(date) ?? []).sort((a, b) => a.startMin - b.startMin || b.durationMin - a.durationMin);
    const places = new Map(layoutDay(list).map(({ key, col, cols }) => [key, { col, cols }]));
    const own = list.filter(isOwn);
    const day = {
      date,
      items: list.map((item) => ({ ...item, ...(places.get(item.key) ?? { col: 0, cols: 1 }) })),
      infos: infos.get(date) ?? [],
      done: own.filter(isDone).length,
      total: own.length,
      plannedMin: own.reduce((sum, item) => sum + item.durationMin, 0),
    };
    days.set(date, day);
    return day;
  };

  // Only with all days it counts, so that it says the same as on Today
  const insight = range.from <= addDays(today, -INSIGHT_DAYS) && range.to >= today ? startInsight(blocks, today) : null;
  return { today, nowMin, range, blocks, blockHabits, busy: data.busy, insight, best: insight?.ready ? insight.best : null, dayOf, has: (date: IsoDate) => date >= range.from && date <= range.to };
}
export type Calendar = ReturnType<typeof readCalendar>;

const colorIn = (data: LoadedCalendar, categoryId: string | null) => (categoryId ? colorOf(data, categoryId) : NO_CATEGORY);
const pastel = (color: string) => PASTEL[color.toLowerCase()] ?? color;
export const renewalAmount = (amount: number | null, currency: string) => (amount === null ? "" : formatMoney(Math.round(amount * 100), currency, 2));
export const isDone = (item: Pick<Item, "status">) => item.status === "done" || item.status === "partial";
// Neither a trip nor what a trip skips counts as planned by the user
const isOwn = (item: Item) => item.status !== "trip" && item.status !== "skipped";

const ofBlocks = (n: number) => `${n} ${n === 1 ? "bloku" : "bloków"}`;
// "2,5 h", rounded to a quarter
export const shortHours = (min: number) => `${decimal(Math.round(min / 15) / 4)} h`;

// "2 z 6 bloków" for a day that has begun, "5 bloków, 7,5 h" for one ahead
export function daySummary({ date, done, total, plannedMin }: CalendarDay, today: IsoDate): string {
  if (!total) return "";
  return date <= today ? `${done} z ${ofBlocks(total)}` : `${blocksText(total)}, ${shortHours(plannedMin)}`;
}
export const doneText = ({ date, done, total }: CalendarDay, today: IsoDate) => (date > today || !total ? "" : `Zrobione ${done} z ${ofBlocks(total)}`);

// Hours of each category on a day, for the bars under its number
export function dayBars(day: CalendarDay): { color: string; width: number }[] {
  const sums = new Map<string, { color: string; min: number }>();
  for (const { category, color, durationMin, status } of day.items) {
    if (status === "skipped") continue;
    sums.set(category, { color, min: (sums.get(category)?.min ?? 0) + durationMin });
  }
  return [...sums.values()].map(({ color, min }) => ({ color, width: Math.max(3, (min / 60 / 11) * 28) }));
}

export const weekOf = (date: IsoDate, first: "mon" | "sun") => {
  const start = weekStart(date, first);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

// Only the weeks that have a day of the month
export function monthDays(date: IsoDate, first: "mon" | "sun"): { date: IsoDate; isOutside: boolean }[] {
  const start = weekStart(firstOfMonth(date), first);
  const weeks = Math.ceil((dayIndex(lastOfMonth(date), start) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)).map((day) => ({ date: day, isOutside: day.slice(0, 7) !== date.slice(0, 7) }));
}

// In rows an overnight flight is one entry
const inRows = (day: CalendarDay, firstDay: IsoDate): CalendarDay => ({
  ...day,
  items: day.items.filter(({ source }) => source.kind !== "trip" || withoutSecondPart([source.event], firstDay).length > 0),
});
export const listDays = (calendar: Calendar, from: IsoDate, count: number): CalendarDay[] => Array.from({ length: count }, (_, i) => inRows(calendar.dayOf(addDays(from, i)), from));

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l");

// Days ahead first, then the past ones from the newest
export function search(calendar: Calendar, query: string): CalendarDay[] {
  const wanted = plain(query.trim());
  if (!wanted) return [];
  const { from, to } = calendar.range;
  const found = Array.from({ length: dayIndex(to, from) + 1 }, (_, i) => inRows(calendar.dayOf(addDays(from, i)), from)).flatMap((day) => {
    const items = day.items.filter((item) => plain(`${item.title} ${item.category}`).includes(wanted));
    const infos = day.infos.filter((info) => plain(info.title).includes(wanted));
    return items.length + infos.length ? { ...day, items, infos } : [];
  });
  return [...found.filter((day) => day.date >= calendar.today), ...found.filter((day) => day.date < calendar.today).reverse()];
}

