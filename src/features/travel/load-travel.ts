// Dane Podróży z bazy: lista, strona wyjazdu, wpisy Kalendarza i karta na Dziś. Odczyty idą stronami (PostgREST obcina odpowiedź do 1000 wierszy).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import { minutyZStartu, type BlockRow, type ExceptionRow } from "@/features/calendar/occurrences";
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
import { savedRouteSchema, type Travel } from "./routes";

type Baza = SupabaseClient<Database>;
type Wiersz<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
const STRONA = 1000;

async function wszystkie<T>(strona: (od: number, doo: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const wynik: T[] = [];
  for (let od = 0; ; od += STRONA) {
    const { data, error } = await strona(od, od + STRONA - 1);
    if (error) throw new Error(error.message);
    wynik.push(...(data ?? []));
    if ((data ?? []).length < STRONA) return wynik;
  }
}

// ---------- Wiersze bazy → model ----------

const miejsce = (lat: number | null, lon: number | null) => (lat === null || lon === null ? null : { lat, lon });

const toTrip = (t: Wiersz<"trips">): Trip => ({
  id: t.id,
  title: t.title,
  country: t.country,
  route: t.route,
  at: miejsce(t.lat, t.lon),
  tz: t.tz && safeTimezone(t.tz),
  start: t.start_date,
  end: t.end_date,
  people: t.people,
  budget: toCents(t.budget),
  stay: t.stay,
  stayAddress: t.stay_address,
  stayAt: miejsce(t.stay_lat, t.stay_lon),
  template: t.template as Trip["template"],
  color: t.color,
  inCalendar: t.in_calendar,
  inMoney: t.in_money,
  keep: t.keep,
  restored: t.restored,
  packingSeen: t.packing_seen,
  createdAt: t.created_at,
});
const toPoint = (p: Wiersz<"trip_points">): TripPoint => ({
  id: p.id,
  day: p.day,
  startMin: p.start_min,
  endMin: p.end_min,
  title: p.title,
  cost: toCents(p.cost),
  inCalendar: p.in_calendar,
  place: p.place,
  address: p.address,
  at: miejsce(p.lat, p.lon),
  kind: p.kind as TripPoint["kind"],
  atStay: p.at_stay,
  createdAt: p.created_at,
  travel: p.travel as Travel | null,
  route: savedRouteSchema.safeParse(p.route).data ?? null,
});
const toBooking = (b: Wiersz<"trip_bookings">): TripBooking => ({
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
const toItem = (i: Wiersz<"trip_items">): TripItem => ({ id: i.id, grp: i.grp as TripItem["grp"], title: i.title, done: i.done, fromTemplate: i.from_template, position: i.position });
const toPayment = (m: Wiersz<"money_transactions">, zywaRezerwacja: boolean): TripPayment => ({
  id: m.id,
  ...paymentBooking(m.booking_id, zywaRezerwacja),
  amount: toCents(m.amount),
  date: m.date,
  accountId: m.account_id,
  description: m.description,
  createdAt: m.created_at,
});

// Linie tras są ciężkie i potrzebuje ich tylko strona wyjazdu (loadSnapshot)
const bezTrasy = (p: Wiersz<"trip_points">) => ({ ...p, route: null });

type Wiersze = { trip: Wiersz<"trips">; points: Wiersz<"trip_points">[]; bookings: Wiersz<"trip_bookings">[]; items: Wiersz<"trip_items">[]; payments: Wiersz<"money_transactions">[] };
const zywe = <T extends { deleted_at: string | null }>(w: T[]) => w.filter((x) => x.deleted_at === null);
const toData = (w: Wiersze): TripData => ({
  trip: toTrip(w.trip),
  points: zywe(w.points).map(toPoint),
  bookings: zywe(w.bookings).map(toBooking),
  items: w.items.map(toItem),
  payments: zywe(w.payments).filter((m) => m.kind === "expense").map((m) => toPayment(m, zywe(w.bookings).some((b) => b.id === m.booking_id))),
});

// Wyjazd ze wszystkim i migawka do „Cofnij”; null = nie ma go albo jest w Koszu
export async function loadSnapshot(supabase: Baza, tripId: string): Promise<{ snapshot: Json; data: TripData } | null> {
  const { data, error } = await supabase.rpc("trip_snapshot", { p_id: tripId });
  if (error) throw new Error(error.message);
  const w = data as unknown as Wiersze | null;
  return w && w.trip.deleted_at === null ? { snapshot: data as Json, data: toData(w) } : null;
}

// Wyjazdy spoza Kosza; ids null = wszystkie
async function loadTrips(supabase: Baza, userId: string, ids: string[] | null): Promise<TripData[]> {
  if (ids?.length === 0) return [];
  const [wyjazdy, punkty, rezerwacje, rzeczy, platnosci] = await Promise.all([
    wszystkie((od, doo) => {
      const q = supabase.from("trips").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("id", ids) : q).order("start_date").order("id").range(od, doo);
    }),
    wszystkie((od, doo) => {
      const q = supabase.from("trip_points").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q).order("created_at").order("id").range(od, doo);
    }),
    wszystkie((od, doo) => {
      const q = supabase.from("trip_bookings").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q).order("created_at").order("id").range(od, doo);
    }),
    wszystkie((od, doo) => {
      const q = supabase.from("trip_items").select("*").eq("user_id", userId);
      return (ids ? q.in("trip_id", ids) : q).order("position").order("id").range(od, doo);
    }),
    wszystkie((od, doo) => {
      const q = supabase.from("money_transactions").select("*").eq("user_id", userId).is("deleted_at", null);
      return (ids ? q.in("trip_id", ids) : q.not("trip_id", "is", null)).order("date").order("created_at").order("id").range(od, doo);
    }),
  ]);
  const jego = <T extends { trip_id: string | null }>(w: T[], id: string) => w.filter((x) => x.trip_id === id);
  return wyjazdy.map((trip) =>
    toData({ trip, points: jego(punkty, trip.id).map(bezTrasy), bookings: jego(rezerwacje, trip.id), items: jego(rzeczy, trip.id), payments: jego(platnosci, trip.id) }),
  );
}

// ---------- Profil, konta i plan tygodnia ----------

export async function loadTripProfile(supabase: Baza, userId: string, now: Date = new Date()): Promise<TripContext & { today: IsoDate; nowMin: number; weekStart: "mon" | "sun" }> {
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

async function loadAccounts(supabase: Baza, userId: string): Promise<Pick<TravelBase, "accounts" | "defaultAccountId">> {
  const [konta, ustawienia] = await Promise.all([
    supabase.from("money_accounts").select("id, name, kind").eq("user_id", userId).is("deleted_at", null).is("archived_at", null).order("position").order("created_at"),
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (konta.error) throw new Error(konta.error.message);
  if (ustawienia.error) throw new Error(ustawienia.error.message);
  return { accounts: (konta.data ?? []) as TravelBase["accounts"], defaultAccountId: ustawienia.data?.default_account_id ?? null };
}

const toTemplates = (szablony: Wiersz<"workout_templates">[], pozycje: { template_id: string; sets_count: number; rest_s: number }[]): Schedule["templates"] =>
  szablony.map((t) => ({
    id: t.id,
    name: t.name,
    weekdays: t.weekdays,
    planSince: t.plan_since,
    startMin: minutyZStartu(`2000-01-01T${t.start_time}`),
    durationMin: estimateMinutes(pozycje.filter((p) => p.template_id === t.id)),
  }));

// Serie, treningi i wyjątki od podanego dnia: z tego skipPreview liczy „Zabierz na wyjazd”
async function loadSchedule(supabase: Baza, userId: string, from: IsoDate): Promise<Schedule> {
  const [bloki, wyjatki, kategorie, szablony, pozycje, pominiete, statusy, sesje, zadania] = await Promise.all([
    wszystkie((od, doo) => supabase.from("blocks").select("*").eq("user_id", userId).or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("block_exceptions").select("*").eq("user_id", userId).gte("occurrence_date", from).order("occurrence_date").order("block_id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("categories").select("id, color").eq("user_id", userId).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("workout_templates").select("*").eq("user_id", userId).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("template_skips").select("*").eq("user_id", userId).gte("date", from).order("date").order("template_id").range(od, doo)),
    wszystkie((od, doo) =>
      supabase.from("block_statuses").select("block_id, occurrence_date").eq("user_id", userId).gte("occurrence_date", from).not("status", "is", null).order("occurrence_date").order("block_id").range(od, doo),
    ),
    wszystkie((od, doo) => supabase.from("sport_sessions").select("template_id, template_date").eq("user_id", userId).gte("template_date", from).order("id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("tasks").select("block_id, occurrence_date").eq("user_id", userId).eq("done", false).gte("occurrence_date", from).order("id").range(od, doo)),
  ]);
  const todo: Record<string, number> = {};
  for (const z of zadania) todo[`${z.block_id}:${z.occurrence_date}`] = (todo[`${z.block_id}:${z.occurrence_date}`] ?? 0) + 1;
  return {
    blocks: bloki as BlockRow[],
    exceptions: wyjatki as ExceptionRow[],
    colors: Object.fromEntries(kategorie.map((k) => [k.id, k.color])),
    templates: toTemplates(szablony, pozycje),
    skips: pominiete.map((p) => ({ templateId: p.template_id, date: p.date, tripId: p.trip_id })),
    settled: statusy.map((s) => `${s.block_id}:${s.occurrence_date}`),
    trained: sesje.map((s) => `${s.template_id}:${s.template_date}`),
    todo,
  };
}

// Zajęcia pominięte przez podane wyjazdy, po id wyjazdu
async function loadSkips(supabase: Baza, userId: string, ids: string[]): Promise<Record<string, SkipItem[]>> {
  if (!ids.length) return {};
  const [wyjatki, pominiete] = await Promise.all([
    wszystkie((od, doo) => supabase.from("block_exceptions").select("*").eq("user_id", userId).in("trip_id", ids).order("occurrence_date").order("block_id").range(od, doo)),
    wszystkie((od, doo) => supabase.from("template_skips").select("*").eq("user_id", userId).in("trip_id", ids).order("date").order("template_id").range(od, doo)),
  ]);
  const idBlokow = [...new Set(wyjatki.map((w) => w.block_id))];
  const idSzablonow = [...new Set(pominiete.map((p) => p.template_id))];
  const puste = { data: [], error: null };
  const [bloki, kategorie, szablony, pozycje] = await Promise.all([
    idBlokow.length ? supabase.from("blocks").select("*").eq("user_id", userId).in("id", idBlokow) : puste,
    idBlokow.length ? supabase.from("categories").select("id, color").eq("user_id", userId) : puste,
    idSzablonow.length ? supabase.from("workout_templates").select("*").eq("user_id", userId).in("id", idSzablonow) : puste,
    idSzablonow.length ? supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).in("template_id", idSzablonow) : puste,
  ]);
  for (const w of [bloki, kategorie, szablony, pozycje]) if (w.error) throw new Error(w.error.message);
  const plan = {
    blocks: (bloki.data ?? []) as BlockRow[],
    exceptions: wyjatki as ExceptionRow[],
    colors: Object.fromEntries((kategorie.data ?? []).map((k) => [k.id, k.color])),
    templates: toTemplates(szablony.data ?? [], pozycje.data ?? []),
    skips: pominiete.map((p) => ({ templateId: p.template_id, date: p.date, tripId: p.trip_id })),
  };
  return Object.fromEntries(ids.map((id) => [id, tripSkips(plan, id)]));
}

// ---------- Ekrany ----------

// Nadchodzące i trwające wyjazdy, licznik w pasku (r. 2)
export async function loadTripCount(supabase: Baza, userId: string, today: IsoDate): Promise<number> {
  const { count, error } = await supabase.from("trips").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null).gte("end_date", today);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Lista wyjazdów
export async function loadTravel(supabase: Baza, userId: string, now: Date = new Date()): Promise<TravelData> {
  const profil = await loadTripProfile(supabase, userId, now);
  const [wyjazdy, konta, schedule] = await Promise.all([loadTrips(supabase, userId, null), loadAccounts(supabase, userId), loadSchedule(supabase, userId, profil.today)]);
  const ostatni = [...wyjazdy].sort((a, b) => b.trip.createdAt.localeCompare(a.trip.createdAt))[0];
  return { ...profil, ...konta, schedule, home: HOME, trips: wyjazdy.map((w) => tripSummary(w, profil.today)), lastKeep: ostatni?.trip.keep ?? [] };
}

// Strona wyjazdu; null = nie ma go albo jest w Koszu
export async function loadTrip(supabase: Baza, userId: string, id: string, now: Date = new Date()): Promise<TripPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [profil, stan] = await Promise.all([loadTripProfile(supabase, userId, now), loadSnapshot(supabase, id)]);
  if (!stan) return null;
  const [konta, schedule] = await Promise.all([loadAccounts(supabase, userId), loadSchedule(supabase, userId, profil.today)]);
  return { ...profil, ...konta, schedule, data: stan.data };
}

export type TripCalendar = {
  context: TripContext;
  // wyjazdy z wpisami w zakresie; do kolorów, terminów i tekstów paska
  trips: TripData[];
  events: TripEvent[];
  // pominięte zajęcia całego wyjazdu (nie tylko z zakresu) po id wyjazdu
  skips: Record<string, SkipItem[]>;
};
// Wpisy wyjazdów do Kalendarza w zakresie dat, razem z pominiętymi zajęciami
export async function loadTripEvents(supabase: Baza, userId: string, range: { from: IsoDate; to: IsoDate }, context?: TripContext): Promise<TripCalendar> {
  const { from, to } = range;
  // Lot może wylądować dzień po wyjeździe, a „Zapłać” stoi dzień przed terminem
  const wczoraj = addDays(from, -1);
  const [profil, wTerminie, zRezerwacji] = await Promise.all([
    context ?? loadTripProfile(supabase, userId),
    wszystkie((od, doo) => supabase.from("trips").select("id").eq("user_id", userId).is("deleted_at", null).gte("end_date", from).lte("start_date", to).order("id").range(od, doo)),
    wszystkie((od, doo) =>
      supabase
        .from("trip_bookings")
        .select("id, trip_id")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .or(`and(date.gte.${wczoraj},date.lte.${to}),and(date2.gte.${wczoraj},date2.lte.${to}),and(due_date.gt.${from},due_date.lte.${addDays(to, 1)})`)
        .order("id")
        .range(od, doo),
    ),
  ]);
  const trips = await loadTrips(supabase, userId, [...new Set([...wTerminie.map((t) => t.id), ...zRezerwacji.map((b) => b.trip_id)])]);
  const kontekst = { timezone: profil.timezone, currency: profil.currency, clock: profil.clock };
  return {
    context: kontekst,
    trips,
    events: trips.flatMap((t) => tripEvents(t, from, to, kontekst)),
    skips: await loadSkips(supabase, userId, trips.map((t) => t.trip.id)),
  };
}

// trip.today i trip.nowMin to data i zegar ekranu Dziś; w trakcie wyjazdu w strefie celu (r. 30)
export type TodayTripData = Pick<TravelBase, "accounts" | "defaultAccountId"> & {
  trip: TodayTrip;
  card: TripCard;
  // dzisiejsze bloki wyjazdu do „Przebiegu dnia”
  events: TripEvent[];
  // dzisiejsze zajęcia pominięte przez wyjazd
  skipped: SkipItem[];
  // „−1 h”, gdy zegar pokazuje czas celu, inaczej pusty
  shift: string;
  context: TripContext;
};
// Karta wyjazdu na Dziś; null = bez karty
export async function loadTodayTrip(supabase: Baza, userId: string, now: Date = new Date()): Promise<TodayTripData | null> {
  const { today, timezone, currency, clock } = await loadTripProfile(supabase, userId, now);
  // Dzień zapasu: w strefie celu może być wczoraj albo jutro
  const { data, error } = await supabase.from("trips").select("id").eq("user_id", userId).is("deleted_at", null).gte("end_date", addDays(today, -1)).lte("start_date", addDays(today, 8));
  if (error) throw new Error(error.message);
  const trip = todayTrip(await loadTrips(supabase, userId, (data ?? []).map((t) => t.id)), now, timezone);
  if (!trip) return null;
  const { id } = trip.data.trip;
  const context = { timezone, currency, clock };
  const [konta, skips] = await Promise.all([loadAccounts(supabase, userId), loadSkips(supabase, userId, trip.mode === "on" ? [id] : [])]);
  return {
    ...konta,
    trip,
    card: tripCard(trip, timezone),
    events: tripEvents(trip.data, trip.today, trip.today, context).filter((e) => e.startMin !== null),
    skipped: (skips[id] ?? []).filter((s) => s.date === trip.today),
    shift: trip.away ? tzShift(trip.data.trip, timezone) : "",
    context,
  };
}
