// Reads go page by page, because PostgREST cuts a response to 1000 rows
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { startMinutes, type BlockRow, type ExceptionRow } from "@/features/calendar/occurrences";
import { idSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { CURRENCY_SYMBOLS, toCents } from "@/features/money/model";
import { estimateMinutes } from "@/features/sport/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import {
  HOME,
  localClock,
  paymentBooking,
  todayTrip,
  tripCard,
  tripEvents,
  tripSkips,
  tripSummary,
  tzShift,
  type Schedule,
  type SkipItem,
  type TodayTrip,
  type TravelBase,
  type TravelData,
  type Trip,
  type TripBooking,
  type TripCard,
  type TripContext,
  type TripData,
  type TripEvent,
  type TripItem,
  type TripPage,
  type TripPayment,
  type TripPoint,
} from "./model";
import type { Travel } from "./routes";
import { savedRouteSchema } from "./schemas";

type Db = SupabaseClient<Database>;
type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
const PAGE_SIZE = 1000;

async function fetchAll<T>(fetchPage: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let first = 0; ; first += PAGE_SIZE) {
    const { data, error } = await fetchPage(first, first + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return rows;
  }
}


const toLatLon = (lat: number | null, lon: number | null) => (lat === null || lon === null ? null : { lat, lon });

const toTrip = (t: Row<"trips">): Trip => ({
  id: t.id,
  title: t.title,
  country: t.country,
  route: t.route,
  at: toLatLon(t.lat, t.lon),
  tz: t.tz && safeTimezone(t.tz),
  start: t.start_date,
  end: t.end_date,
  people: t.people,
  budget: toCents(t.budget),
  stay: t.stay,
  stayAddress: t.stay_address,
  stayAt: toLatLon(t.stay_lat, t.stay_lon),
  template: t.template as Trip["template"],
  color: t.color,
  inCalendar: t.in_calendar,
  inMoney: t.in_money,
  keep: t.keep,
  restored: t.restored,
  packingSeen: t.packing_seen,
  createdAt: t.created_at,
});
const toPoint = (p: Row<"trip_points">): TripPoint => ({
  id: p.id,
  day: p.day,
  startMin: p.start_min,
  endMin: p.end_min,
  title: p.title,
  cost: toCents(p.cost),
  inCalendar: p.in_calendar,
  place: p.place,
  address: p.address,
  at: toLatLon(p.lat, p.lon),
  kind: p.kind as TripPoint["kind"],
  atStay: p.at_stay,
  createdAt: p.created_at,
  travel: p.travel as Travel | null,
  route: savedRouteSchema.safeParse(p.route).data ?? null,
});
const toBooking = (b: Row<"trip_bookings">): TripBooking => ({
  id: b.id,
  kind: b.kind as TripBooking["kind"],
  title: b.title,
  details: b.details,
  code: b.code,
  price: toCents(b.price),
  per: b.per as TripBooking["per"],
  date: b.date,
  startMin: b.start_min,
  endMin: b.end_min,
  date2: b.date2,
  start2: b.start2,
  end2: b.end2,
  inCalendar: b.in_calendar,
  dueDate: b.due_date,
  createdAt: b.created_at,
});
const toItem = (i: Row<"trip_items">): TripItem => ({ id: i.id, grp: i.grp as TripItem["grp"], title: i.title, done: i.done, fromTemplate: i.from_template, position: i.position });
const toPayment = (m: Row<"money_transactions">, bookingLive: boolean): TripPayment => ({
  id: m.id,
  ...paymentBooking(m.booking_id, bookingLive),
  amount: toCents(m.amount),
  date: m.date,
  accountId: m.account_id,
  description: m.description,
  createdAt: m.created_at,
});

// Route lines are heavy and only the trip page needs them (loadSnapshot)
const withoutRoute = (p: Row<"trip_points">) => ({ ...p, route: null });
// The length and the time stay; the phone's plan of the day shows them without a map
const withoutLine = (p: Row<"trip_points">) => ({ ...p, route: p.route && typeof p.route === "object" ? { ...p.route, line: "" } : null });

type SnapshotRows = { trip: Row<"trips">; points: Row<"trip_points">[]; bookings: Row<"trip_bookings">[]; items: Row<"trip_items">[]; payments: Row<"money_transactions">[] };
const live = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((x) => x.deleted_at === null);
const toData = (rows: SnapshotRows): TripData => ({
  trip: toTrip(rows.trip),
  points: live(rows.points).map(toPoint),
  bookings: live(rows.bookings).map(toBooking),
  items: rows.items.map(toItem),
  payments: live(rows.payments).filter((m) => m.kind === "expense").map((m) => toPayment(m, live(rows.bookings).some((b) => b.id === m.booking_id))),
});

// null = the trip does not exist or is in the trash
export async function loadSnapshot(supabase: Db, tripId: string): Promise<{ snapshot: Json; data: TripData } | null> {
  const { data, error } = await supabase.rpc("trip_snapshot", { p_id: tripId });
  if (error) throw new Error(error.message);
  const rows = data as unknown as SnapshotRows | null;
  return rows && rows.trip.deleted_at === null ? { snapshot: data as Json, data: toData(rows) } : null;
}

// ids null = all trips outside the trash
async function loadTrips(supabase: Db, userId: string, ids: string[] | null, withRoutes = false): Promise<TripData[]> {
  if (ids?.length === 0) return [];
  const [trips, points, bookings, items, payments] = await Promise.all([
    fetchAll((first, last) => {
      const q = supabase.from("trips").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("id", ids) : q).order("start_date").order("id").range(first, last);
    }),
    fetchAll((first, last) => {
      const q = supabase.from("trip_points").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q).order("created_at").order("id").range(first, last);
    }),
    fetchAll((first, last) => {
      const q = supabase.from("trip_bookings").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q).order("created_at").order("id").range(first, last);
    }),
    fetchAll((first, last) => {
      const q = supabase.from("trip_items").select("*").eq("user_id", userId);
      return (ids ? q.in("trip_id", ids) : q).order("position").order("id").range(first, last);
    }),
    fetchAll((first, last) => {
      const q = supabase.from("money_transactions").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q.not("trip_id", "is", null)).order("date").order("created_at").order("id").range(first, last);
    }),
  ]);
  const ofTrip = <T extends { trip_id: string | null }>(rows: T[], id: string) => rows.filter((x) => x.trip_id === id);
  return trips.map((trip) =>
    toData({ trip, points: ofTrip(points, trip.id).map(withRoutes ? withoutLine : withoutRoute), bookings: ofTrip(bookings, trip.id), items: ofTrip(items, trip.id), payments: ofTrip(payments, trip.id) }),
  );
}


export async function loadTripProfile(supabase: Db, userId: string, now: Date = new Date()): Promise<TripContext & { today: IsoDate; nowMin: number; weekStart: "mon" | "sun" }> {
  const { data, error } = await supabase.from("profiles").select("timezone, week_start, clock, currency").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  const timezone = safeTimezone(data?.timezone);
  return {
    timezone,
    ...localClock(timezone, now),
    weekStart: data?.week_start === "sun" ? "sun" : "mon",
    clock: data?.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[data?.currency ?? "PLN"] ?? "zł",
  };
}

async function loadAccounts(supabase: Db, userId: string): Promise<Pick<TravelBase, "accounts" | "defaultAccountId">> {
  const [accounts, settings] = await Promise.all([
    supabase.from("money_accounts").select("id, name, kind").eq("user_id", userId).is("deleted_at", null).is("archived_at", null).order("position").order("created_at"),
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (accounts.error) throw new Error(accounts.error.message);
  if (settings.error) throw new Error(settings.error.message);
  return { accounts: (accounts.data ?? []) as TravelBase["accounts"], defaultAccountId: settings.data?.default_account_id ?? null };
}

const toTemplates = (templates: Row<"workout_templates">[], templateItems: { template_id: string; sets_count: number; rest_s: number }[]): Schedule["templates"] =>
  templates.map((t) => ({
    id: t.id,
    name: t.name,
    weekdays: t.weekdays,
    planSince: t.plan_since,
    startMin: startMinutes(`2000-01-01T${t.start_time}`),
    durationMin: estimateMinutes(templateItems.filter((p) => p.template_id === t.id)),
  }));

async function loadSchedule(supabase: Db, userId: string, from: IsoDate): Promise<Schedule> {
  const [blocks, exceptions, categories, templates, templateItems, skipped, statuses, sessions, tasks] = await Promise.all([
    fetchAll((first, last) => supabase.from("blocks").select("*").eq("user_id", userId).or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`).order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("block_exceptions").select("*").eq("user_id", userId).gte("occurrence_date", from).order("occurrence_date").order("block_id").range(first, last)),
    fetchAll((first, last) => supabase.from("categories").select("id, color").eq("user_id", userId).order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("workout_templates").select("*").eq("user_id", userId).order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("template_skips").select("*").eq("user_id", userId).gte("date", from).order("date").order("template_id").range(first, last)),
    fetchAll((first, last) =>
      supabase.from("block_statuses").select("block_id, occurrence_date").eq("user_id", userId).gte("occurrence_date", from).not("status", "is", null).order("occurrence_date").order("block_id").range(first, last),
    ),
    fetchAll((first, last) => supabase.from("sport_sessions").select("template_id, template_date").eq("user_id", userId).gte("template_date", from).order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("tasks").select("block_id, occurrence_date").eq("user_id", userId).eq("done", false).gte("occurrence_date", from).order("id").range(first, last)),
  ]);
  const todo: Record<string, number> = {};
  for (const task of tasks) todo[`${task.block_id}:${task.occurrence_date}`] = (todo[`${task.block_id}:${task.occurrence_date}`] ?? 0) + 1;
  return {
    blocks: blocks as BlockRow[],
    exceptions: exceptions as ExceptionRow[],
    colors: Object.fromEntries(categories.map((category) => [category.id, category.color])),
    templates: toTemplates(templates, templateItems),
    skips: skipped.map((p) => ({ templateId: p.template_id, date: p.date, tripId: p.trip_id })),
    settled: statuses.map((s) => `${s.block_id}:${s.occurrence_date}`),
    trained: sessions.map((s) => `${s.template_id}:${s.template_date}`),
    todo,
  };
}

async function loadSkips(supabase: Db, userId: string, ids: string[]): Promise<Record<string, SkipItem[]>> {
  if (!ids.length) return {};
  const [exceptions, skipped] = await Promise.all([
    fetchAll((first, last) => supabase.from("block_exceptions").select("*").eq("user_id", userId).in("trip_id", ids).order("occurrence_date").order("block_id").range(first, last)),
    fetchAll((first, last) => supabase.from("template_skips").select("*").eq("user_id", userId).in("trip_id", ids).order("date").order("template_id").range(first, last)),
  ]);
  const blockIds = [...new Set(exceptions.map((exception) => exception.block_id))];
  const templateIds = [...new Set(skipped.map((p) => p.template_id))];
  const noRows = { data: [], error: null };
  const [blocks, categories, templates, templateItems] = await Promise.all([
    blockIds.length ? supabase.from("blocks").select("*").eq("user_id", userId).in("id", blockIds) : noRows,
    blockIds.length ? supabase.from("categories").select("id, color").eq("user_id", userId) : noRows,
    templateIds.length ? supabase.from("workout_templates").select("*").eq("user_id", userId).in("id", templateIds) : noRows,
    templateIds.length ? supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).in("template_id", templateIds) : noRows,
  ]);
  for (const query of [blocks, categories, templates, templateItems]) if (query.error) throw new Error(query.error.message);
  const plan = {
    blocks: (blocks.data ?? []) as BlockRow[],
    exceptions: exceptions as ExceptionRow[],
    colors: Object.fromEntries((categories.data ?? []).map((category) => [category.id, category.color])),
    templates: toTemplates(templates.data ?? [], templateItems.data ?? []),
    skips: skipped.map((p) => ({ templateId: p.template_id, date: p.date, tripId: p.trip_id })),
  };
  return Object.fromEntries(ids.map((id) => [id, tripSkips(plan, id)]));
}


export async function loadTripCount(supabase: Db, userId: string, today: IsoDate): Promise<number> {
  const { count, error } = await supabase.from("trips").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null).gte("end_date", today);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function loadTravel(supabase: Db, userId: string, now: Date = new Date(), withRoutes = false): Promise<TravelData> {
  const profile = await loadTripProfile(supabase, userId, now);
  const [trips, accounts, schedule] = await Promise.all([loadTrips(supabase, userId, null, withRoutes), loadAccounts(supabase, userId), loadSchedule(supabase, userId, profile.today)]);
  const latest = [...trips].sort((a, b) => b.trip.createdAt.localeCompare(a.trip.createdAt))[0];
  return { ...profile, ...accounts, schedule, home: HOME, trips: trips.map((trip) => tripSummary(trip, profile.today)), lastKeep: latest?.trip.keep ?? [] };
}

// null = the trip does not exist or is in the trash
export async function loadTrip(supabase: Db, userId: string, id: string, now: Date = new Date()): Promise<TripPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [profile, snapshot] = await Promise.all([loadTripProfile(supabase, userId, now), loadSnapshot(supabase, id)]);
  if (!snapshot) return null;
  const [accounts, schedule] = await Promise.all([loadAccounts(supabase, userId), loadSchedule(supabase, userId, profile.today)]);
  return { ...profile, ...accounts, schedule, data: snapshot.data };
}

export type TripCalendar = {
  context: TripContext;
  // trips with entries in the range; for colors, terms and texts of the bar
  trips: TripData[];
  events: TripEvent[];
  // activities skipped by the whole trip (not only in the range), by trip id
  skips: Record<string, SkipItem[]>;
};
export async function loadTripEvents(supabase: Db, userId: string, range: { from: IsoDate; to: IsoDate }, context?: TripContext): Promise<TripCalendar> {
  const { from, to } = range;
  // A flight can land the day after the trip, and the payment reminder is the day before the due date
  const dayBefore = addDays(from, -1);
  const [profile, inRange, fromBookings] = await Promise.all([
    context ?? loadTripProfile(supabase, userId),
    fetchAll((first, last) => supabase.from("trips").select("id").eq("user_id", userId).is("deleted_at", null).gte("end_date", from).lte("start_date", to).order("id").range(first, last)),
    fetchAll((first, last) =>
      supabase
        .from("trip_bookings")
        .select("id, trip_id")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .or(`and(date.gte.${dayBefore},date.lte.${to}),and(date2.gte.${dayBefore},date2.lte.${to}),and(due_date.gt.${from},due_date.lte.${addDays(to, 1)})`)
        .order("id")
        .range(first, last),
    ),
  ]);
  const trips = await loadTrips(supabase, userId, [...new Set([...inRange.map((t) => t.id), ...fromBookings.map((b) => b.trip_id)])]);
  const tripContext = { timezone: profile.timezone, currency: profile.currency, clock: profile.clock };
  return {
    context: tripContext,
    trips,
    events: trips.flatMap((t) => tripEvents(t, from, to, tripContext)),
    skips: await loadSkips(supabase, userId, trips.map((t) => t.trip.id)),
  };
}

// trip.today and trip.nowMin are the date and clock of the today screen; during a trip in the destination timezone
export type TodayTripData = Pick<TravelBase, "accounts" | "defaultAccountId"> & {
  trip: TodayTrip;
  card: TripCard;
  events: TripEvent[];
  skipped: SkipItem[];
  // "−1 h" when the clock shows destination time, otherwise empty
  shift: string;
  context: TripContext;
};
export async function loadTodayTrip(supabase: Db, userId: string, now: Date = new Date()): Promise<TodayTripData | null> {
  const { today, timezone, currency, clock } = await loadTripProfile(supabase, userId, now);
  // A spare day: in the destination timezone it can be yesterday or tomorrow
  const { data, error } = await supabase.from("trips").select("id").eq("user_id", userId).is("deleted_at", null).gte("end_date", addDays(today, -1)).lte("start_date", addDays(today, 8));
  if (error) throw new Error(error.message);
  const trip = todayTrip(await loadTrips(supabase, userId, (data ?? []).map((t) => t.id)), now, timezone);
  if (!trip) return null;
  const { id } = trip.data.trip;
  const context = { timezone, currency, clock };
  const [accounts, skips] = await Promise.all([loadAccounts(supabase, userId), loadSkips(supabase, userId, trip.mode === "on" ? [id] : [])]);
  return {
    ...accounts,
    trip,
    card: tripCard(trip, timezone),
    events: tripEvents(trip.data, trip.today, trip.today, context).filter((e) => e.startMin !== null),
    skipped: (skips[id] ?? []).filter((s) => s.date === trip.today),
    shift: trip.away ? tzShift(trip.data.trip, timezone) : "",
    context,
  };
}
