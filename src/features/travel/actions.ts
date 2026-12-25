"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { SAVE_ERROR } from "@/features/pages/messages";
import { limitResult, type LimitKind } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";
import { cityCode, isKnownCity, samePlaceName } from "./airports";
import { findAddress, findCity, findRoute, searchPlaces, type FoundCity, type Place } from "./geo";
import { loadSnapshot, loadTripProfile } from "./load-travel";
import { bookingMoney, bookingName, dayRoute, HOME, nextPayments, nights, otherExpenses, samePlace, tripHome, type LatLon, type Trip, type TripData, type TripPayment } from "./model";
import { templateItems, type Template } from "./packing";
import type { SavedRoute, Travel } from "./routes";
import {
  bookingProblem,
  bookingSchema,
  createUndoSchema,
  editTripSchema,
  expenseSchema,
  idSchema,
  itemSchema,
  moveSchema,
  nearSchema,
  newTripSchema,
  packTemplateSchema,
  pointSchema,
  travelSchema,
  querySchema,
  refundSchema,
  skipKeySchema,
  snapshotSchema,
  type BookingInput,
  type EditTripInput,
  type ExpenseInput,
  type MoveInput,
  type NewTripInput,
  type PointInput,
  type RefundInput,
} from "./schemas";

// undo: the trip before the write, for undoTrip (after createTrip for undoCreateTrip)
export type TripResult = ActionResult & { undo?: Json };
type Db = SupabaseClient<Database>;
type Failure = { ok: false; message: string; limit?: LimitKind };

const NO_TRIP = "Nie ma już takiego wyjazdu.";
const NO_POINT = "Nie ma już takiego punktu planu.";
const NO_BOOKING = "Nie ma już takiej rezerwacji.";
const MESSAGES: Record<string, string> = {
  trip_not_found: NO_TRIP,
  booking_not_found: NO_BOOKING,
  payment_not_found: "Zapłata zmieniła się w międzyczasie. Odśwież stronę.",
  points_out_of_range: "Skrócenie wyjazdu usunie punkty planu. Zaznacz zgodę.",
  refund_too_big: "Zwroty nie mogą być większe niż zapłacona kwota.",
};
const fromDbError = (error: { message: string }): Failure => limitResult(error) ?? { ok: false, message: MESSAGES[error.message] ?? SAVE_ERROR };

async function authenticate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function refresh() {
  revalidatePath("/podroze", "layout");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/pieniadze", "layout");
  revalidatePath("/ustawienia/kosz");
}

// `write` returns an error, or null on success. The state read before it becomes the undo.
async function changeTrip<S extends z.ZodType>(
  tripId: string,
  schema: S,
  input: unknown,
  write: (c: { supabase: Db; userId: string; data: z.output<S>; state: TripData; getToday: () => Promise<IsoDate> }) => Promise<Failure | null>,
): Promise<TripResult> {
  const { supabase, userId } = await authenticate();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  if (!idSchema.safeParse(tripId).success) return { ok: false, message: NO_TRIP };
  try {
    const before = await loadSnapshot(supabase, tripId);
    if (!before) return { ok: false, message: NO_TRIP };
    const getToday = async () => (await loadTripProfile(supabase, userId)).today;
    const failure = await write({ supabase, userId, data: parsed.data, state: before.data, getToday });
    if (failure) return failure;
    refresh();
    return { ok: true, undo: before.snapshot };
  } catch {
    return { ok: false, message: SAVE_ERROR };
  }
}

// A missing row is an error too
async function check(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, missing: string): Promise<Failure | null> {
  const { data, error } = await q;
  return error ? fromDbError(error) : data?.length ? null : { ok: false, message: missing };
}

const tripColumns = (t: Omit<NewTripInput, "oneOff" | "route" | "stay" | "stayAddress" | "stayAt">) => ({
  title: t.title,
  country: t.country,
  start_date: t.start,
  end_date: t.end,
  people: t.people,
  budget: t.budget / 100,
  template: t.template,
  color: t.color,
  in_calendar: t.inCalendar,
  in_money: t.inMoney,
  keep: t.keep,
});
// "Tatry, Polska": the country tells places of one name apart; when it does not fit the destination, the name alone
// counts
async function findDestination(userId: string, title: string, country: string) {
  // As when the map does not answer
  if (tooOften(userId)) return undefined;
  const city = country ? await findCity(`${title}, ${country}`) : null;
  return city === null ? findCity(title) : city;
}

// An unknown place leaves the trip without a marker, but does not block the save
export async function createTrip(input: NewTripInput): Promise<TripResult> {
  const { supabase, userId } = await authenticate();
  const parsed = newTripSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? SAVE_ERROR };
  const t = parsed.data;
  try {
    const { today } = await loadTripProfile(supabase, userId);
    // Accounts and the travel category have to exist before the first payment
    const moneySetup = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
    if (moneySetup.error) return fromDbError(moneySetup.error);
    const city = await findDestination(userId, t.title, t.country);
    const stayAt = t.stayAt ?? (t.stayAddress && !tooOften(userId) ? await findAddress(`${t.stayAddress}, ${t.title}`, city ?? null) : null);
    const { data, error } = await supabase.rpc("create_trip", {
      p: {
        ...tripColumns(t),
        country: t.country || (city?.country ?? ""),
        route: t.route || `${HOME.code} → ${cityCode(t.title)}`,
        stay: t.stay ?? "",
        stay_address: t.stayAddress ?? "",
        stay_lat: stayAt?.lat ?? null,
        stay_lon: stayAt?.lon ?? null,
        lat: city?.lat ?? null,
        lon: city?.lon ?? null,
        tz: city?.tz ?? null,
        items: templateItems(t.template),
        one_off: t.oneOff,
      },
    });
    if (error) return fromDbError(error);
    const w = data as { id: string; undo: Json };
    refresh();
    return { ok: true, id: w.id, undo: w.undo };
  } catch {
    return { ok: false, message: SAVE_ERROR };
  }
}

export async function undoCreateTrip(undo: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!createUndoSchema.safeParse(undo).success) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.rpc("undo_create_trip", { p_undo: undo });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true };
}

// A new destination or stay address is looked up again. When the map does not answer, the old position stays; when it
// does not know the place, the old one goes only if the name really differs (not just the country or an added word).
export async function updateTrip(tripId: string, input: EditTripInput): Promise<TripResult> {
  return changeTrip(tripId, editTripSchema, input, async ({ supabase, userId, data: t, state }) => {
    const previous = state.trip;
    const sameDestination = samePlaceName(t.title, previous.title);
    const destinationChanged = t.title !== previous.title || t.country !== previous.country || previous.at === null;
    const city = destinationChanged ? await findDestination(userId, t.title, t.country) : undefined;
    const newDestination = city || (city === null && !sameDestination) ? { at: city, tz: city?.tz ?? null } : null;
    const at: LatLon | null = newDestination ? newDestination.at : previous.at;

    const stayChanged = t.stayAt === undefined && t.stayAddress !== "" && (t.stayAddress !== previous.stayAddress || t.title !== previous.title || previous.stayAt === null);
    const address = stayChanged && !tooOften(userId) ? await findAddress(`${t.stayAddress}, ${t.title}`, at) : undefined;
    // A place chosen on the map can have no address; it goes only with the whole stay
    const isStayRemoved = t.stayAddress === "" && (previous.stayAddress !== "" || t.stay === "");
    const replaceStay = isStayRemoved || address || (address === null && !(sameDestination && samePlaceName(t.stayAddress, previous.stayAddress)));
    const stayAt = t.stayAt !== undefined ? t.stayAt : replaceStay ? (address ?? null) : previous.stayAt;
    // A route we filled in follows the new destination, one changed by hand stays. "Lizbona z Olą" is still LIS, not
    // LIZ.
    const routeFor = (title: string) => `${tripHome(previous).code} → ${cityCode(title)}`;
    const route = t.route === previous.route && t.route === routeFor(previous.title) && (isKnownCity(t.title) || !sameDestination) ? routeFor(t.title) : t.route;
    const { error } = await supabase.rpc("update_trip", {
      p_id: tripId,
      p: {
        ...tripColumns(t),
        route,
        stay: t.stay,
        stay_address: t.stayAddress,
        stay_lat: stayAt?.lat ?? null,
        stay_lon: stayAt?.lon ?? null,
        ...(newDestination && { lat: at?.lat ?? null, lon: at?.lon ?? null, tz: newDestination.tz }),
        drop_points: t.dropPoints,
      },
      p_items: t.template === previous.template ? null : templateItems(t.template),
    });
    return error && fromDbError(error);
  });
}

// One field of a trip, the rest as it is saved now: the caller may hold an older copy
async function changeField(supabase: Db, trip: Trip, change: Partial<Pick<Trip, "inCalendar" | "template">>, items: ReturnType<typeof templateItems> | null) {
  const { stayAt, stay, stayAddress, route } = trip;
  const { error } = await supabase.rpc("update_trip", {
    p_id: trip.id,
    p: { ...tripColumns({ ...trip, color: trip.color as NewTripInput["color"], ...change }), route, stay, stay_address: stayAddress, stay_lat: stayAt?.lat ?? null, stay_lon: stayAt?.lon ?? null, drop_points: false },
    p_items: items,
  });
  return error && fromDbError(error);
}
export async function setTripCalendar(tripId: string, on: boolean): Promise<TripResult> {
  return changeTrip(tripId, z.boolean(), on, ({ supabase, data, state }) => changeField(supabase, state.trip, { inCalendar: data }, null));
}
// Also when the trip already had this template and its list was emptied
export async function fillPackingList(tripId: string, template: Template): Promise<TripResult> {
  return changeTrip(tripId, packTemplateSchema, template, ({ supabase, data, state }) => changeField(supabase, state.trip, { template: data }, templateItems(data)));
}

// payments: what to do with the payments in money, null when nothing was paid
export async function deleteTrip(tripId: string, payments: "keep" | "remove" | null): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!idSchema.safeParse(tripId).success || !["keep", "remove", null].includes(payments)) return { ok: false, message: NO_TRIP };
  const { error } = await supabase.rpc("delete_trip", { p_id: tripId, p_payments: payments });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true };
}

export async function restoreTrip(tripId: string): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!idSchema.safeParse(tripId).success) return { ok: false, message: NO_TRIP };
  const { error } = await supabase.rpc("restore_trip", { p_id: tripId });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true };
}


// An item restored into a deleted trip would be invisible
const tripInTrash = (title: string): Failure => ({ ok: false, message: `Wyjazd „${title}” jest w Koszu. Najpierw przywróć wyjazd.` });

export async function restorePoint(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_POINT };
  const { data, error } = await supabase
    .from("trip_points")
    .select("day, trips!inner(title, start_date, end_date, deleted_at)")
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (error) return fromDbError(error);
  if (!data) return { ok: false, message: NO_POINT };
  const { trips: trip, day } = data;
  if (trip.deleted_at !== null) return tripInTrash(trip.title);
  // A trip shortened after the point was deleted no longer has its day
  const days = nights({ start: trip.start_date, end: trip.end_date }) + 1;
  if (day > days) return { ok: false, message: `Punkt był w dniu ${day}, a wyjazd „${trip.title}” ma teraz ${plPlural(days, "dzień", "dni", "dni")}. Najpierw wydłuż wyjazd.` };
  const failure = await check(supabase.from("trip_points").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id"), NO_POINT);
  if (failure) return failure;
  refresh();
  return { ok: true };
}

// Payments deleted with the booking come back with it (trigger trip_booking_back)
export async function restoreBooking(id: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: NO_BOOKING };
  const { data, error } = await supabase.from("trip_bookings").select("trips!inner(title, deleted_at)").eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).maybeSingle();
  if (error) return fromDbError(error);
  if (!data) return { ok: false, message: NO_BOOKING };
  if (data.trips.deleted_at !== null) return tripInTrash(data.trips.title);
  const failure = await check(supabase.from("trip_bookings").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id"), NO_BOOKING);
  if (failure) return failure;
  refresh();
  return { ok: true };
}

// Only from the trash. The cascade takes the plan, bookings and list of a trip; payments kept in money only lose the
// link.
async function deleteForever(table: "trips" | "trip_points" | "trip_bookings", id: string, missing: string): Promise<ActionResult> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(id).success) return { ok: false, message: missing };
  const failure = await check(supabase.from(table).delete().eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).select("id"), missing);
  if (failure) return failure;
  refresh();
  return { ok: true };
}
export async function deleteTripForever(id: string): Promise<ActionResult> {
  return deleteForever("trips", id, NO_TRIP);
}
export async function deletePointForever(id: string): Promise<ActionResult> {
  return deleteForever("trip_points", id, NO_POINT);
}
export async function deleteBookingForever(id: string): Promise<ActionResult> {
  return deleteForever("trip_bookings", id, NO_BOOKING);
}

export async function undoTrip(snapshot: Json): Promise<ActionResult> {
  const { supabase } = await authenticate();
  if (!snapshotSchema.safeParse(snapshot).success) return { ok: false, message: SAVE_ERROR };
  const { error } = await supabase.rpc("trip_restore", { p_snapshot: snapshot });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true };
}

// Every trip with that day gets the key, because an overlapping one would go on skipping the activity
export async function restoreSkipped(tripId: string, key: string): Promise<TripResult> {
  return changeTrip(tripId, skipKeySchema, key, async ({ supabase, userId, data: skipKey }) => {
    const day = skipKey.slice(-10);
    const { data, error } = await supabase.from("trips").select("id, restored").eq("user_id", userId).is("deleted_at", null).lte("start_date", day).gte("end_date", day);
    if (error) return fromDbError(error);
    for (const row of data) {
      if (row.restored.includes(skipKey)) continue;
      const failure = await check(supabase.from("trips").update({ restored: [...row.restored, skipKey] }).eq("id", row.id).select("id"), NO_TRIP);
      if (failure) return failure;
    }
    return null;
  });
}


const OUTSIDE_TRIP = "Punkt planu musi zostać w dniach wyjazdu.";

export async function savePoint(tripId: string, input: PointInput): Promise<TripResult> {
  return changeTrip(tripId, pointSchema, input, async ({ supabase, data: p, state }) => {
    if (p.day > nights(state.trip) + 1) return { ok: false, message: OUTSIDE_TRIP };
    const columns = {
      day: p.day,
      start_min: p.startMin,
      end_min: p.endMin,
      title: p.title,
      cost: p.cost / 100,
      in_calendar: p.inCalendar,
      place: p.place,
      address: p.address,
      lat: p.at?.lat ?? null,
      lon: p.at?.lon ?? null,
      kind: p.kind,
      at_stay: p.atStay,
    };
    const table = supabase.from("trip_points");
    const previous = state.points.find((x) => x.id === p.id);
    // The chosen travel mode was for the old place
    return previous
      ? check(table.update({ ...columns, ...(!samePlace(previous, p) && { travel: null }) }).eq("id", p.id).eq("trip_id", tripId).select("id"), NO_POINT)
      : check(table.insert({ ...columns, id: p.id, trip_id: tripId }).select("id"), NO_POINT);
  });
}

export async function deletePoint(tripId: string, pointId: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, pointId, ({ supabase, data }) =>
    check(supabase.from("trip_points").update({ deleted_at: new Date().toISOString() }).eq("id", data).eq("trip_id", tripId).is("deleted_at", null).select("id"), NO_POINT),
  );
}

export async function movePoint(tripId: string, pointId: string, to: MoveInput): Promise<TripResult> {
  return changeTrip(tripId, moveSchema, to, async ({ supabase, data, state }) => {
    if (data.day > nights(state.trip) + 1) return { ok: false, message: OUTSIDE_TRIP };
    if (!state.points.some((p) => p.id === pointId)) return { ok: false, message: NO_POINT };
    return check(supabase.from("trip_points").update({ day: data.day, start_min: data.startMin, end_min: data.endMin }).eq("id", pointId).eq("trip_id", tripId).select("id"), NO_POINT);
  });
}

export async function setPointCalendar(tripId: string, pointId: string, on: boolean): Promise<TripResult> {
  return changeTrip(tripId, idSchema, pointId, async ({ supabase, data, state }) => {
    if (on && state.points.some((p) => p.id === data && p.startMin === null)) return { ok: false, message: "Dodaj godzinę startu, żeby punkt trafił do Kalendarza." };
    return check(supabase.from("trip_points").update({ in_calendar: on === true }).eq("id", data).eq("trip_id", tripId).is("deleted_at", null).select("id"), NO_POINT);
  });
}

// null = the default mode. The route is fetched later (loadRoute).
export async function setTravel(tripId: string, pointIds: string[], travel: Travel | null): Promise<TripResult> {
  return changeTrip(tripId, travelSchema, { pointIds, travel }, ({ supabase, data }) =>
    check(supabase.from("trip_points").update({ travel: data.travel }).in("id", data.pointIds).eq("trip_id", tripId).is("deleted_at", null).select("id"), NO_POINT),
  );
}


// For save_trip_booking: an existing payment with its id, a new one without
const toDbPayment = (p: TripPayment, existing: TripPayment[]) => ({
  ...(existing.some((s) => s.id === p.id) && { id: p.id }),
  amount: p.amount / 100,
  date: p.date,
  account_id: p.accountId,
  description: p.description,
});

// Only an active account can pay; an old payment may stay on an archived one
async function isActiveAccount(supabase: Db, userId: string, id: string): Promise<boolean> {
  const { data, error } = await supabase.from("money_accounts").select("id").eq("user_id", userId).eq("id", id).is("deleted_at", null).is("archived_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

async function accountAndCategory(supabase: Db, userId: string, today: IsoDate) {
  const start = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
  const [settings, category] = await Promise.all([
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
    supabase.from("money_categories").select("id").eq("user_id", userId).eq("system_key", "trip").is("deleted_at", null).maybeSingle(),
  ]);
  const error = start.error ?? settings.error ?? category.error;
  if (error) throw new Error(error.message);
  return { account: settings.data?.default_account_id ?? null, category: category.data?.id ?? null };
}

export async function saveBooking(tripId: string, input: BookingInput): Promise<TripResult> {
  return changeTrip(tripId, bookingSchema, input, async ({ supabase, userId, data: b, state, getToday }) => {
    // Unknown id = a new booking; the database refuses one deleted in another tab
    const existing = state.bookings.find((x) => x.id === b.id);
    const payments = state.payments.filter((p) => p.bookingId === b.id);
    const problem = bookingProblem(b, state.trip, await getToday(), existing?.dueDate, existing && bookingMoney(existing, state.trip.people, payments).refunded);
    if (problem) return { ok: false, message: problem.message };

    const gross = b.price * (b.per === "person" ? state.trip.people : 1);
    if (gross > 0 && b.pay.mode !== "due" && !payments.some((p) => p.accountId === b.pay.accountId) && !(await isActiveAccount(supabase, userId, b.pay.accountId)))
      return { ok: false, message: "Wybierz aktywne konto." };
    const now = new Date().toISOString();
    const paymentsAfter = nextPayments(b, payments, gross, b.pay, () => "", now);
    const { error } = await supabase.rpc("save_trip_booking", {
      p: {
        id: b.id,
        trip_id: tripId,
        kind: b.kind,
        title: b.title,
        details: b.details,
        code: b.code,
        price: b.price / 100,
        per: b.per,
        date: b.date,
        start_min: b.startMin,
        end_min: b.endMin,
        date2: b.date2,
        start2: b.start2,
        end2: b.end2,
        in_calendar: b.inCalendar,
        // A paid booking remembers its due date: when its payment is deleted in money, it is due again, with a reminder
        due_date: b.pay.mode === "paid" || gross === 0 ? (existing?.dueDate ?? null) : b.dueDate,
        payments: paymentsAfter.map((p) => toDbPayment(p, payments)),
      },
    });
    return error && fromDbError(error);
  });
}

// keep: the payment stays among other expenses
export async function deleteBooking(tripId: string, bookingId: string, keep: boolean): Promise<TripResult> {
  return changeTrip(tripId, idSchema, bookingId, async ({ supabase, data, state }) => {
    if (!state.bookings.some((b) => b.id === data)) return { ok: false, message: NO_BOOKING };
    const { error } = await supabase.rpc("delete_trip_booking", { p_id: data, p_keep: keep === true });
    return error && fromDbError(error);
  });
}

// It only adds, and the database counts the rest, so a payment from another tab stays and nothing is paid twice
// Without an account: the default one
export async function payBooking(tripId: string, bookingId: string, accountId?: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, bookingId, async ({ supabase, userId, data, state, getToday }) => {
    const b = state.bookings.find((x) => x.id === data);
    if (!b) return { ok: false, message: NO_BOOKING };
    const { gross, left, paidIn } = bookingMoney(b, state.trip.people, state.payments);
    // Another tab has already paid it
    if (left === 0) return null;
    const today = await getToday();
    const { account: defaultAccount } = await accountAndCategory(supabase, userId, today);
    if (accountId !== undefined && !(await isActiveAccount(supabase, userId, accountId))) return { ok: false, message: "Wybierz aktywne konto." };
    const account = accountId ?? defaultAccount;
    if (!account) return { ok: false, message: SAVE_ERROR };
    const rest = { up_to: gross / 100, date: today, account_id: account, description: paidIn ? `${bookingName(b.title)}, reszta` : b.title };
    const { error } = await supabase.rpc("save_trip_booking", { p: { id: data, add: [rest] } });
    return error && fromDbError(error);
  });
}

// The database checks that it does not exceed the payments
export async function refundBooking(tripId: string, bookingId: string, input: RefundInput): Promise<TripResult> {
  return changeTrip(tripId, refundSchema, input, async ({ supabase, userId, data: refund, state, getToday }) => {
    const b = state.bookings.find((x) => x.id === bookingId);
    if (!b) return { ok: false, message: NO_BOOKING };
    if (!(await isActiveAccount(supabase, userId, refund.accountId))) return { ok: false, message: "Wybierz aktywne konto." };
    const entry = { id: refund.id, amount: -refund.amount / 100, date: await getToday(), account_id: refund.accountId, description: `${bookingName(b.title)}, zwrot` };
    const { error } = await supabase.rpc("save_trip_booking", { p: { id: b.id, add: [entry] } });
    return error && fromDbError(error);
  });
}

export async function setBookingCalendar(tripId: string, bookingId: string, on: boolean): Promise<TripResult> {
  return changeTrip(tripId, idSchema, bookingId, ({ supabase, data }) =>
    check(supabase.from("trip_bookings").update({ in_calendar: on === true }).eq("id", data).eq("trip_id", tripId).is("deleted_at", null).select("id"), NO_BOOKING),
  );
}

// Without an account: the default one, without a date: today. A repeated id updates the same entry.
export async function addTripExpense(tripId: string, input: ExpenseInput): Promise<TripResult> {
  return changeTrip(tripId, expenseSchema, input, async ({ supabase, userId, data: expense, state, getToday }) => {
    const today = await getToday();
    if (expense.date !== undefined && expense.date > today) return { ok: false, message: "Data zapłaty: dd.mm.rrrr, najpóźniej dziś." };
    const { account, category } = await accountAndCategory(supabase, userId, today);
    // An edited one may stay on an account that is archived by now
    const isOwnAccount = state.payments.some((p) => p.id === expense.id && p.accountId === expense.accountId);
    if (expense.accountId !== undefined && !isOwnAccount && !(await isActiveAccount(supabase, userId, expense.accountId))) return { ok: false, message: "Wybierz aktywne konto." };
    const account_id = expense.accountId ?? account;
    if (!account_id || !category) return { ok: false, message: SAVE_ERROR };
    const { error } = await supabase.from("money_transactions").upsert({
      id: expense.id, user_id: userId, kind: "expense", date: expense.date ?? today, description: expense.description, amount: expense.amount / 100, category_id: category, account_id, trip_id: tripId, outside: !state.trip.inMoney,
    });
    return error && fromDbError(error);
  });
}

export async function deleteTripExpense(tripId: string, paymentId: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, paymentId, async ({ supabase, data, state }) => {
    const missing = "Nie ma już takiego wydatku.";
    if (!otherExpenses(state.payments).some((p) => p.id === data)) return { ok: false, message: missing };
    return check(supabase.from("money_transactions").update({ deleted_at: new Date().toISOString() }).eq("id", data).eq("trip_id", tripId).is("deleted_at", null).select("id"), missing);
  });
}


export async function toggleItem(tripId: string, itemId: string, done: boolean): Promise<TripResult> {
  return changeTrip(tripId, idSchema, itemId, ({ supabase, data }) =>
    check(supabase.from("trip_items").update({ done: done === true }).eq("id", data).eq("trip_id", tripId).select("id"), "Nie ma już takiej rzeczy na liście."),
  );
}

export async function addItem(tripId: string, input: z.input<typeof itemSchema>): Promise<TripResult> {
  return changeTrip(tripId, itemSchema, input, async ({ supabase, data, state }) => {
    const { error } = await supabase.from("trip_items").insert({ ...data, trip_id: tripId, position: Math.max(0, ...state.items.map((i) => i.position)) + 1 });
    return error && (error.code === "23505" ? { ok: false, message: `„${data.title}” jest już na liście.` } : fromDbError(error));
  });
}

export async function deleteItem(tripId: string, itemId: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, itemId, ({ supabase, data }) =>
    check(supabase.from("trip_items").delete().eq("id", data).eq("trip_id", tripId).select("id"), "Nie ma już takiej rzeczy na liście."),
  );
}

export async function uncheckItems(tripId: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, tripId, async ({ supabase }) => {
    const { error } = await supabase.from("trip_items").update({ done: false }).eq("trip_id", tripId).eq("done", true);
    return error && fromDbError(error);
  });
}

export async function markPackingSeen(tripId: string): Promise<TripResult> {
  return changeTrip(tripId, idSchema, tripId, ({ supabase }) => check(supabase.from("trips").update({ packing_seen: true }).eq("id", tripId).select("id"), NO_TRIP));
}


// Public map servers cut off our whole server for asking too often, so each account has a limit. shortcut: the counter
// lives in the memory of one process, so each Vercel instance counts on its own; move it to a table or Redis when the
// map servers start to object
const PER_MINUTE = 30;
const ROUTES_PER_MINUTE = 60;
const requests = new Map<string, number[]>();
function tooOften(userId: string, limit = PER_MINUTE): boolean {
  const minuteAgo = Date.now() - 60_000;
  // Accounts without recent requests go, so the map does not grow
  for (const [id, times] of requests) if (times[times.length - 1] <= minuteAgo) requests.delete(id);
  const own = (requests.get(userId) ?? []).filter((t) => t > minuteAgo);
  if (own.length >= limit) return true;
  requests.set(userId, [...own, Date.now()]);
  return false;
}

// An empty list when nothing is found, the map does not answer or there are too many requests. exact: Enter in the
// search box, asks the more precise server too
export async function findPlaces(q: string, near: LatLon | null, exact = false): Promise<Place[]> {
  const { userId } = await authenticate();
  const [parsedQuery, parsedNear] = [querySchema.safeParse(q), nearSchema.safeParse(near)];
  return parsedQuery.success && parsedNear.success && !tooOften(userId) ? searchPlaces(parsedQuery.data, parsedNear.data, exact === true) : [];
}

// Call it when the field loses focus, not while typing
export async function lookupCity(q: string): Promise<FoundCity | null> {
  const { userId } = await authenticate();
  const parsedQuery = querySchema.safeParse(q);
  return parsedQuery.success && !tooOften(userId) ? ((await findCity(parsedQuery.data)) ?? null) : null;
}

// Positions come from the database, not from the client. null = no road, the route server does not answer or there are
// too many requests.
export async function loadRoute(tripId: string, pointId: string): Promise<SavedRoute | null> {
  const { supabase, userId } = await authenticate();
  if (!idSchema.safeParse(tripId).success || !idSchema.safeParse(pointId).success) return null;
  const data = (await loadSnapshot(supabase, tripId))?.data;
  const p = data?.points.find((x) => x.id === pointId);
  const leg = data && p && dayRoute(data, p.day).legs.find((l) => l.pointId === pointId);
  if (!leg || leg.travel === "straight") return null;
  if (leg.line) return p.route ?? null;
  // A separate counter, so routes do not use up the place search
  if (tooOften(`routes:${userId}`, ROUTES_PER_MINUTE)) return null;
  const route = await findRoute(leg.travel, leg.from, leg.to);
  if (!route) return null;
  const result = { key: leg.key, ...route };
  // A failed write does no harm: the route is on screen anyway and is fetched again next time
  await supabase.from("trip_points").update({ route: result }).eq("id", pointId).eq("trip_id", tripId);
  return result;
}
