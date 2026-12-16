"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { limitResult, type LimitKind } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";
import { cityCode, isKnownCity, nameKey } from "./airports";
import { findAddress, findCity, findRoute, searchPlaces, type FoundCity, type Place } from "./geo";
import { loadSnapshot, loadTripProfile } from "./load-travel";
import { bookingMoney, bookingName, dayRoute, HOME, nextPayments, nights, otherExpenses, samePlace, tripHome, type LatLon, type TripData, type TripPayment } from "./model";
import { templateItems } from "./packing";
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

// undo: stan wyjazdu sprzed zapisu, do undoTrip (po createTrip do undoCreateTrip)
export type TripResult = ActionResult & { undo?: Json };
type Baza = SupabaseClient<Database>;
type Blad = { ok: false; message: string; limit?: LimitKind };

const BRAK_WYJAZDU = "Nie ma już takiego wyjazdu.";
const BRAK_PUNKTU = "Nie ma już takiego punktu planu.";
const BRAK_REZERWACJI = "Nie ma już takiej rezerwacji.";
const KOMUNIKATY: Record<string, string> = {
  trip_not_found: BRAK_WYJAZDU,
  booking_not_found: BRAK_REZERWACJI,
  payment_not_found: "Zapłata zmieniła się w międzyczasie. Odśwież stronę.",
  points_out_of_range: "Skrócenie wyjazdu usunie punkty planu. Zaznacz zgodę.",
  refund_too_big: "Zwroty nie mogą być większe niż zapłacona kwota.",
};
const zBazy = (error: { message: string }): Blad => limitResult(error) ?? { ok: false, message: KOMUNIKATY[error.message] ?? BLAD_ZAPISU };

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Wyjazd zmienia Kalendarz, Dziś i Pieniądze; usunięte wiersze trafiają do Kosza
function odswiez() {
  revalidatePath("/podroze", "layout");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/pieniadze", "layout");
  revalidatePath("/ustawienia/kosz");
}

// Wspólny przebieg zmian na stronie wyjazdu: walidacja, stan sprzed zmiany (to jest „Cofnij”), zapis.
// `zapis` zwraca błąd albo null, gdy się udało.
async function zmien<S extends z.ZodType>(
  tripId: string,
  schema: S,
  input: unknown,
  zapis: (c: { supabase: Baza; userId: string; dane: z.output<S>; stan: TripData; dzis: () => Promise<IsoDate> }) => Promise<Blad | null>,
): Promise<TripResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (!idSchema.safeParse(tripId).success) return { ok: false, message: BRAK_WYJAZDU };
  try {
    const przed = await loadSnapshot(supabase, tripId);
    if (!przed) return { ok: false, message: BRAK_WYJAZDU };
    const dzis = async () => (await loadTripProfile(supabase, userId)).today;
    const blad = await zapis({ supabase, userId, dane: parsed.data, stan: przed.data, dzis });
    if (blad) return blad;
    odswiez();
    return { ok: true, undo: przed.snapshot };
  } catch {
    return { ok: false, message: BLAD_ZAPISU };
  }
}

// Zmiana jednego wiersza; brak wiersza to też błąd
async function sprawdz(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, brak: string): Promise<Blad | null> {
  const { data, error } = await q;
  return error ? zBazy(error) : data?.length ? null : { ok: false, message: brak };
}

const kolumnyWyjazdu = (t: Omit<NewTripInput, "oneOff">) => ({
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
// „Tatry, Polska”: kraj odróżnia miejsca o tej samej nazwie; gdy nie pasuje do celu, liczy się sama nazwa
async function znajdzCel(title: string, country: string) {
  const miasto = country ? await findCity(`${title}, ${country}`) : null;
  return miasto === null ? findCity(title) : miasto;
}
// „Lizbona” i „Lizbona 2027” to dalej to samo miejsce
const toSamo = (a: string, b: string) => nameKey(a).includes(nameKey(b)) || nameKey(b).includes(nameKey(a));

// ---------- Wyjazd ----------

// Nowy wyjazd; nieznane miejsce zostawia go bez znacznika na mapie, ale nie blokuje zapisu
export async function createTrip(input: NewTripInput): Promise<TripResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = newTripSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const t = parsed.data;
  try {
    const { today } = await loadTripProfile(supabase, userId);
    // Konta i kategoria „Podróże”, zanim pojawi się pierwsza zapłata
    const pieniadze = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
    if (pieniadze.error) return zBazy(pieniadze.error);
    const miasto = await znajdzCel(t.title, t.country);
    const { data, error } = await supabase.rpc("create_trip", {
      p: {
        ...kolumnyWyjazdu(t),
        country: t.country || (miasto?.country ?? ""),
        route: `${HOME.code} → ${cityCode(t.title)}`,
        lat: miasto?.lat ?? null,
        lon: miasto?.lon ?? null,
        tz: miasto?.tz ?? null,
        items: templateItems(t.template),
        one_off: t.oneOff,
      },
    });
    if (error) return zBazy(error);
    const w = data as { id: string; undo: Json };
    odswiez();
    return { ok: true, id: w.id, undo: w.undo };
  } catch {
    return { ok: false, message: BLAD_ZAPISU };
  }
}

export async function undoCreateTrip(undo: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!createUndoSchema.safeParse(undo).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_create_trip", { p_undo: undo });
  if (error) return zBazy(error);
  odswiez();
  return { ok: true };
}

// Nowy cel albo adres noclegu szuka położenia od nowa. Gdy mapa nie odpowiada, zostaje stare; gdy nie zna miejsca, stare
// znika tylko wtedy, gdy nazwa naprawdę jest inna (nie sam kraj ani dopisek).
export async function updateTrip(tripId: string, input: EditTripInput): Promise<TripResult> {
  return zmien(tripId, editTripSchema, input, async ({ supabase, dane: t, stan }) => {
    const stary = stan.trip;
    const tenSamCel = toSamo(t.title, stary.title);
    const szukajCelu = t.title !== stary.title || t.country !== stary.country || stary.at === null;
    const miasto = szukajCelu ? await znajdzCel(t.title, t.country) : undefined;
    const nowyCel = miasto || (miasto === null && !tenSamCel) ? { at: miasto, tz: miasto?.tz ?? null } : null;
    const at: LatLon | null = nowyCel ? nowyCel.at : stary.at;

    const szukajNoclegu = t.stayAddress !== "" && (t.stayAddress !== stary.stayAddress || t.title !== stary.title || stary.stayAt === null);
    const adres = szukajNoclegu ? await findAddress(`${t.stayAddress}, ${t.title}`, at) : undefined;
    const zmienNocleg = t.stayAddress === "" || adres || (adres === null && !(tenSamCel && toSamo(t.stayAddress, stary.stayAddress)));
    const stayAt = zmienNocleg ? (adres ?? null) : stary.stayAt;
    // Trasa wpisana przez nas idzie za nowym celem, zmieniona ręcznie zostaje. „Lizbona z Olą” to dalej LIS, nie LIZ.
    const zNazwy = (title: string) => `${tripHome(stary).code} → ${cityCode(title)}`;
    const route = t.route === stary.route && t.route === zNazwy(stary.title) && (isKnownCity(t.title) || !tenSamCel) ? zNazwy(t.title) : t.route;
    const { error } = await supabase.rpc("update_trip", {
      p_id: tripId,
      p: {
        ...kolumnyWyjazdu(t),
        route,
        stay: t.stay,
        stay_address: t.stayAddress,
        stay_lat: stayAt?.lat ?? null,
        stay_lon: stayAt?.lon ?? null,
        ...(nowyCel && { lat: at?.lat ?? null, lon: at?.lon ?? null, tz: nowyCel.tz }),
        drop_points: t.dropPoints,
      },
      p_items: t.template === stary.template ? null : templateItems(t.template),
    });
    return error && zBazy(error);
  });
}

// Wyjazd do Kosza; payments: co z zapłatami w Pieniądzach, null gdy nic nie zapłacono. „Cofnij” = restoreTrip.
export async function deleteTrip(tripId: string, payments: "keep" | "remove" | null): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(tripId).success || !["keep", "remove", null].includes(payments)) return { ok: false, message: BRAK_WYJAZDU };
  const { error } = await supabase.rpc("delete_trip", { p_id: tripId, p_payments: payments });
  if (error) return zBazy(error);
  odswiez();
  return { ok: true };
}

export async function restoreTrip(tripId: string): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!idSchema.safeParse(tripId).success) return { ok: false, message: BRAK_WYJAZDU };
  const { error } = await supabase.rpc("restore_trip", { p_id: tripId });
  if (error) return zBazy(error);
  odswiez();
  return { ok: true };
}

// ---------- Kosz ----------

// W usuniętym wyjeździe przywrócony element byłby niewidoczny
const wKoszu = (title: string): Blad => ({ ok: false, message: `Wyjazd „${title}” jest w Koszu. Najpierw przywróć wyjazd.` });

export async function restorePoint(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_PUNKTU };
  const { data, error } = await supabase
    .from("trip_points")
    .select("day, trips!inner(title, start_date, end_date, deleted_at)")
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (error) return zBazy(error);
  if (!data) return { ok: false, message: BRAK_PUNKTU };
  const { trips: wyjazd, day } = data;
  if (wyjazd.deleted_at !== null) return wKoszu(wyjazd.title);
  // Wyjazd skrócony po usunięciu punktu nie ma już jego dnia (r. 1)
  const dni = nights({ start: wyjazd.start_date, end: wyjazd.end_date }) + 1;
  if (day > dni) return { ok: false, message: `Punkt był w dniu ${day}, a wyjazd „${wyjazd.title}” ma teraz ${plPlural(dni, "dzień", "dni", "dni")}. Najpierw wydłuż wyjazd.` };
  const blad = await sprawdz(supabase.from("trip_points").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id"), BRAK_PUNKTU);
  if (blad) return blad;
  odswiez();
  return { ok: true };
}

// Zapłaty usunięte razem z rezerwacją wracają z nią (wyzwalacz trip_booking_back)
export async function restoreBooking(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_REZERWACJI };
  const { data, error } = await supabase.from("trip_bookings").select("trips!inner(title, deleted_at)").eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).maybeSingle();
  if (error) return zBazy(error);
  if (!data) return { ok: false, message: BRAK_REZERWACJI };
  if (data.trips.deleted_at !== null) return wKoszu(data.trips.title);
  const blad = await sprawdz(supabase.from("trip_bookings").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id"), BRAK_REZERWACJI);
  if (blad) return blad;
  odswiez();
  return { ok: true };
}

// Tylko z Kosza. Plan, rezerwacje i listę wyjazdu zabiera kaskada; zapłaty zostawione w Pieniądzach tracą tylko powiązanie.
async function usunNaZawsze(tabela: "trips" | "trip_points" | "trip_bookings", id: string, brak: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: brak };
  const blad = await sprawdz(supabase.from(tabela).delete().eq("id", id).eq("user_id", userId).not("deleted_at", "is", null).select("id"), brak);
  if (blad) return blad;
  odswiez();
  return { ok: true };
}
export async function deleteTripForever(id: string): Promise<ActionResult> {
  return usunNaZawsze("trips", id, BRAK_WYJAZDU);
}
export async function deletePointForever(id: string): Promise<ActionResult> {
  return usunNaZawsze("trip_points", id, BRAK_PUNKTU);
}
export async function deleteBookingForever(id: string): Promise<ActionResult> {
  return usunNaZawsze("trip_bookings", id, BRAK_REZERWACJI);
}

// „Cofnij” każdej zmiany na stronie wyjazdu: przywraca stan zwrócony w undo
export async function undoTrip(snapshot: Json): Promise<ActionResult> {
  const { supabase } = await zaloguj();
  if (!snapshotSchema.safeParse(snapshot).success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("trip_restore", { p_snapshot: snapshot });
  if (error) return zBazy(error);
  odswiez();
  return { ok: true };
}

// Przywraca jedno pominięte zajęcie; key ze SkipItem. Klucz dostaje każdy wyjazd z tym dniem, bo nakładający się pominąłby
// zajęcie dalej.
export async function restoreSkipped(tripId: string, key: string): Promise<TripResult> {
  return zmien(tripId, skipKeySchema, key, async ({ supabase, userId, dane }) => {
    const dzien = dane.slice(-10);
    const { data, error } = await supabase.from("trips").select("id, restored").eq("user_id", userId).is("deleted_at", null).lte("start_date", dzien).gte("end_date", dzien);
    if (error) return zBazy(error);
    for (const w of data) {
      if (w.restored.includes(dane)) continue;
      const blad = await sprawdz(supabase.from("trips").update({ restored: [...w.restored, dane] }).eq("id", w.id).select("id"), BRAK_WYJAZDU);
      if (blad) return blad;
    }
    return null;
  });
}

// ---------- Plan dni ----------

const POZA_WYJAZDEM = "Punkt planu musi zostać w dniach wyjazdu.";

// Nowy punkt (id z przeglądarki) albo zmiana istniejącego
export async function savePoint(tripId: string, input: PointInput): Promise<TripResult> {
  return zmien(tripId, pointSchema, input, async ({ supabase, dane: p, stan }) => {
    if (p.day > nights(stan.trip) + 1) return { ok: false, message: POZA_WYJAZDEM };
    const kolumny = {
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
    const tabela = supabase.from("trip_points");
    const stary = stan.points.find((x) => x.id === p.id);
    // Wybrany dojazd dotyczył starego miejsca
    return stary
      ? sprawdz(tabela.update({ ...kolumny, ...(!samePlace(stary, p) && { travel: null }) }).eq("id", p.id).eq("trip_id", tripId).select("id"), BRAK_PUNKTU)
      : sprawdz(tabela.insert({ ...kolumny, id: p.id, trip_id: tripId }).select("id"), BRAK_PUNKTU);
  });
}

// Punkt do Kosza
export async function deletePoint(tripId: string, pointId: string): Promise<TripResult> {
  return zmien(tripId, idSchema, pointId, ({ supabase, dane }) =>
    sprawdz(supabase.from("trip_points").update({ deleted_at: new Date().toISOString() }).eq("id", dane).eq("trip_id", tripId).is("deleted_at", null).select("id"), BRAK_PUNKTU),
  );
}

// Przeciągnięcie albo zmiana długości w Kalendarzu
export async function movePoint(tripId: string, pointId: string, to: MoveInput): Promise<TripResult> {
  return zmien(tripId, moveSchema, to, async ({ supabase, dane, stan }) => {
    if (dane.day > nights(stan.trip) + 1) return { ok: false, message: POZA_WYJAZDEM };
    if (!stan.points.some((p) => p.id === pointId)) return { ok: false, message: BRAK_PUNKTU };
    return sprawdz(supabase.from("trip_points").update({ day: dane.day, start_min: dane.startMin, end_min: dane.endMin }).eq("id", pointId).eq("trip_id", tripId).select("id"), BRAK_PUNKTU);
  });
}

// Wstawia punkt do Kalendarza albo go stamtąd usuwa; punkt zostaje w planie
export async function setPointCalendar(tripId: string, pointId: string, on: boolean): Promise<TripResult> {
  return zmien(tripId, idSchema, pointId, async ({ supabase, dane, stan }) => {
    if (on && stan.points.some((p) => p.id === dane && p.startMin === null)) return { ok: false, message: "Dodaj godzinę startu, żeby punkt trafił do Kalendarza." };
    return sprawdz(supabase.from("trip_points").update({ in_calendar: on === true }).eq("id", dane).eq("trip_id", tripId).is("deleted_at", null).select("id"), BRAK_PUNKTU);
  });
}

// Jak dojechać do punktów; null = domyślnie. Trasa pobierze się potem (loadRoute).
export async function setTravel(tripId: string, pointIds: string[], travel: Travel | null): Promise<TripResult> {
  return zmien(tripId, travelSchema, { pointIds, travel }, ({ supabase, dane }) =>
    sprawdz(supabase.from("trip_points").update({ travel: dane.travel }).in("id", dane.pointIds).eq("trip_id", tripId).is("deleted_at", null).select("id"), BRAK_PUNKTU),
  );
}

// ---------- Rezerwacje i pieniądze ----------

// Wpłata do save_trip_booking: istniejąca po id, nowa bez id
const doBazy = (p: TripPayment, stare: TripPayment[]) => ({
  ...(stare.some((s) => s.id === p.id) && { id: p.id }),
  amount: p.amount / 100,
  date: p.date,
  account_id: p.accountId,
  description: p.description,
});

// Zapłacić można tylko z aktywnego konta; stara wpłata może zostać na zarchiwizowanym
async function kontoAktywne(supabase: Baza, userId: string, id: string): Promise<boolean> {
  const { data, error } = await supabase.from("money_accounts").select("id").eq("user_id", userId).eq("id", id).is("deleted_at", null).is("archived_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

// Konto do zapłaty jednym kliknięciem i kategoria „Podróże”; zakłada Pieniądze, jeśli ich jeszcze nie ma
async function kontoIKategoria(supabase: Baza, userId: string, today: IsoDate) {
  const start = await supabase.rpc("ensure_money", { p_month: `${today.slice(0, 7)}-01` });
  const [ustawienia, kategoria] = await Promise.all([
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
    supabase.from("money_categories").select("id").eq("user_id", userId).eq("system_key", "trip").is("deleted_at", null).maybeSingle(),
  ]);
  const blad = start.error ?? ustawienia.error ?? kategoria.error;
  if (blad) throw new Error(blad.message);
  return { konto: ustawienia.data?.default_account_id ?? null, kategoria: kategoria.data?.id ?? null };
}

// Rezerwacja z okna razem z płatnością; wcześniejsze wpłaty zostają (r. 13)
export async function saveBooking(tripId: string, input: BookingInput): Promise<TripResult> {
  return zmien(tripId, bookingSchema, input, async ({ supabase, userId, dane: b, stan, dzis }) => {
    // Nieznane id = nowa; usuniętej w innej karcie baza nie zapisze
    const stara = stan.bookings.find((x) => x.id === b.id);
    const wplaty = stan.payments.filter((p) => p.bookingId === b.id);
    const problem = bookingProblem(b, stan.trip, await dzis(), stara?.dueDate, stara && bookingMoney(stara, stan.trip.people, wplaty).refunded);
    if (problem) return { ok: false, message: problem.message };

    const cena = b.price * (b.per === "person" ? stan.trip.people : 1);
    if (cena > 0 && b.pay.mode !== "due" && !wplaty.some((p) => p.accountId === b.pay.accountId) && !(await kontoAktywne(supabase, userId, b.pay.accountId)))
      return { ok: false, message: "Wybierz aktywne konto." };
    const teraz = new Date().toISOString();
    const nowe = nextPayments(b, wplaty, cena, b.pay, () => "", teraz);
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
        // Opłacona pamięta termin: po usunięciu zapłaty w Pieniądzach wraca do opłacenia z przypomnieniem (r. 18–19)
        due_date: b.pay.mode === "paid" || cena === 0 ? (stara?.dueDate ?? null) : b.dueDate,
        payments: nowe.map((p) => doBazy(p, wplaty)),
      },
    });
    return error && zBazy(error);
  });
}

// Rezerwacja do Kosza; keep: zapłata zostaje w „Innych wydatkach” (r. 15)
export async function deleteBooking(tripId: string, bookingId: string, keep: boolean): Promise<TripResult> {
  return zmien(tripId, idSchema, bookingId, async ({ supabase, dane, stan }) => {
    if (!stan.bookings.some((b) => b.id === dane)) return { ok: false, message: BRAK_REZERWACJI };
    const { error } = await supabase.rpc("delete_trip_booking", { p_id: dane, p_keep: keep === true });
    return error && zBazy(error);
  });
}

// „Oznacz jako opłacone”: brakująca reszta dziś z konta domyślnego (r. 12). Tylko dopisuje, a resztę liczy baza, więc
// wpłata z drugiej karty zostaje i nic nie opłaci się dwa razy.
export async function payBooking(tripId: string, bookingId: string): Promise<TripResult> {
  return zmien(tripId, idSchema, bookingId, async ({ supabase, userId, dane, stan, dzis }) => {
    const b = stan.bookings.find((x) => x.id === dane);
    if (!b) return { ok: false, message: BRAK_REZERWACJI };
    const { gross, left, paidIn } = bookingMoney(b, stan.trip.people, stan.payments);
    // Druga karta już to opłaciła
    if (left === 0) return null;
    const today = await dzis();
    const { konto } = await kontoIKategoria(supabase, userId, today);
    if (!konto) return { ok: false, message: BLAD_ZAPISU };
    const reszta = { up_to: gross / 100, date: today, account_id: konto, description: paidIn ? `${bookingName(b.title)}, reszta` : b.title };
    const { error } = await supabase.rpc("save_trip_booking", { p: { id: dane, add: [reszta] } });
    return error && zBazy(error);
  });
}

// Zwrot dziś na wybrane konto; że nie przekracza wpłat, pilnuje baza (r. 14)
export async function refundBooking(tripId: string, bookingId: string, input: RefundInput): Promise<TripResult> {
  return zmien(tripId, refundSchema, input, async ({ supabase, userId, dane: z, stan, dzis }) => {
    const b = stan.bookings.find((x) => x.id === bookingId);
    if (!b) return { ok: false, message: BRAK_REZERWACJI };
    if (!(await kontoAktywne(supabase, userId, z.accountId))) return { ok: false, message: "Wybierz aktywne konto." };
    const zwrot = { id: z.id, amount: -z.amount / 100, date: await dzis(), account_id: z.accountId, description: `${bookingName(b.title)}, zwrot` };
    const { error } = await supabase.rpc("save_trip_booking", { p: { id: b.id, add: [zwrot] } });
    return error && zBazy(error);
  });
}

// Pokazuje rezerwację w Kalendarzu albo ją stamtąd usuwa; rezerwacja zostaje
export async function setBookingCalendar(tripId: string, bookingId: string, on: boolean): Promise<TripResult> {
  return zmien(tripId, idSchema, bookingId, ({ supabase, dane }) =>
    sprawdz(supabase.from("trip_bookings").update({ in_calendar: on === true }).eq("id", dane).eq("trip_id", tripId).is("deleted_at", null).select("id"), BRAK_REZERWACJI),
  );
}

// „Inny wydatek”: bez konta z domyślnego, bez daty dziś (r. 16). Powtórzone id poprawia ten sam wpis.
export async function addTripExpense(tripId: string, input: ExpenseInput): Promise<TripResult> {
  return zmien(tripId, expenseSchema, input, async ({ supabase, userId, dane: w, stan, dzis }) => {
    const today = await dzis();
    if (w.date !== undefined && w.date > today) return { ok: false, message: "Data zapłaty: dd.mm.rrrr, najpóźniej dziś." };
    const { konto, kategoria } = await kontoIKategoria(supabase, userId, today);
    if (w.accountId !== undefined && !(await kontoAktywne(supabase, userId, w.accountId))) return { ok: false, message: "Wybierz aktywne konto." };
    const account_id = w.accountId ?? konto;
    if (!account_id || !kategoria) return { ok: false, message: BLAD_ZAPISU };
    const { error } = await supabase.from("money_transactions").upsert({
      id: w.id, user_id: userId, kind: "expense", date: w.date ?? today, description: w.description, amount: w.amount / 100, category_id: kategoria, account_id, trip_id: tripId, outside: !stan.trip.inMoney,
    });
    return error && zBazy(error);
  });
}

// Usuwa „inny wydatek”, także w Pieniądzach
export async function deleteTripExpense(tripId: string, paymentId: string): Promise<TripResult> {
  return zmien(tripId, idSchema, paymentId, async ({ supabase, dane, stan }) => {
    const brak = "Nie ma już takiego wydatku.";
    if (!otherExpenses(stan.payments).some((p) => p.id === dane)) return { ok: false, message: brak };
    return sprawdz(supabase.from("money_transactions").update({ deleted_at: new Date().toISOString() }).eq("id", dane).eq("trip_id", tripId).is("deleted_at", null).select("id"), brak);
  });
}

// ---------- Do spakowania ----------

export async function toggleItem(tripId: string, itemId: string, done: boolean): Promise<TripResult> {
  return zmien(tripId, idSchema, itemId, ({ supabase, dane }) =>
    sprawdz(supabase.from("trip_items").update({ done: done === true }).eq("id", dane).eq("trip_id", tripId).select("id"), "Nie ma już takiej rzeczy na liście."),
  );
}

// Własna rzecz na końcu listy; id z przeglądarki
export async function addItem(tripId: string, input: z.input<typeof itemSchema>): Promise<TripResult> {
  return zmien(tripId, itemSchema, input, async ({ supabase, dane, stan }) => {
    const { error } = await supabase.from("trip_items").insert({ ...dane, trip_id: tripId, position: Math.max(0, ...stan.items.map((i) => i.position)) + 1 });
    return error && (error.code === "23505" ? { ok: false, message: `„${dane.title}” jest już na liście.` } : zBazy(error));
  });
}

// Odznacza całą listę
export async function uncheckItems(tripId: string): Promise<TripResult> {
  return zmien(tripId, idSchema, tripId, async ({ supabase }) => {
    const { error } = await supabase.from("trip_items").update({ done: false }).eq("trip_id", tripId).eq("done", true);
    return error && zBazy(error);
  });
}

// Krok „Sprawdź listę do spakowania” na nowym wyjeździe
export async function markPackingSeen(tripId: string): Promise<TripResult> {
  return zmien(tripId, idSchema, tripId, ({ supabase }) => sprawdz(supabase.from("trips").update({ packing_seen: true }).eq("id", tripId).select("id"), BRAK_WYJAZDU));
}

// ---------- Miejsca ----------

// Publiczne serwery map odcinają za zbyt częste pytania cały nasz serwer, więc jedno konto ma limit.
// shortcut: licznik w pamięci jednego procesu, na Vercel każda instancja liczy osobno; wspólny (tabela albo Redis), gdy limit zacznie przeszkadzać mapom
const NA_MINUTE = 30;
const TRAS_NA_MINUTE = 60;
const pytania = new Map<string, number[]>();
function zaCzesto(userId: string, limit = NA_MINUTE): boolean {
  const minuteTemu = Date.now() - 60_000;
  // Konta bez pytań z ostatniej minuty znikają, żeby lista nie rosła
  for (const [id, czasy] of pytania) if (czasy[czasy.length - 1] <= minuteTemu) pytania.delete(id);
  const moje = (pytania.get(userId) ?? []).filter((t) => t > minuteTemu);
  if (moje.length >= limit) return true;
  pytania.set(userId, [...moje, Date.now()]);
  return false;
}

// Miejsca do wyboru, najbliższe `near` pierwsze; pusta lista, gdy nic nie ma, mapa nie odpowiada albo pytań jest za dużo.
// exact: Enter w wyszukiwarce, pyta też dokładniejszy serwer
export async function findPlaces(q: string, near: LatLon | null, exact = false): Promise<Place[]> {
  const { userId } = await zaloguj();
  const [pytanie, blisko] = [querySchema.safeParse(q), nearSchema.safeParse(near)];
  return pytanie.success && blisko.success && !zaCzesto(userId) ? searchPlaces(pytanie.data, blisko.data, exact === true) : [];
}

// Cel wyjazdu do podglądu w oknie „Nowy wyjazd”; wołać po wyjściu z pola
export async function lookupCity(q: string): Promise<FoundCity | null> {
  const { userId } = await zaloguj();
  const pytanie = querySchema.safeParse(q);
  return pytanie.success && !zaCzesto(userId) ? ((await findCity(pytanie.data)) ?? null) : null;
}

// Trasa do punktu od poprzedniego miejsca dnia. Położenia bierze z bazy, nie od klienta, i zapisuje wynik przy punkcie.
// null = nie ma po czym jechać, serwer tras nie odpowiada albo pytań jest za dużo.
export async function loadRoute(tripId: string, pointId: string): Promise<SavedRoute | null> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(tripId).success || !idSchema.safeParse(pointId).success) return null;
  const dane = (await loadSnapshot(supabase, tripId))?.data;
  const p = dane?.points.find((x) => x.id === pointId);
  const odcinek = dane && p && dayRoute(dane, p.day).legs.find((l) => l.pointId === pointId);
  if (!odcinek || odcinek.travel === "straight") return null;
  if (odcinek.line) return p.route ?? null;
  // Osobny licznik, żeby trasy nie zabierały miejsca wyszukiwarce
  if (zaCzesto(`trasy:${userId}`, TRAS_NA_MINUTE)) return null;
  const trasa = await findRoute(odcinek.travel, odcinek.from, odcinek.to);
  if (!trasa) return null;
  const wynik = { key: odcinek.key, ...trasa };
  // Nieudany zapis nie szkodzi: trasa i tak jest na ekranie, a następnym razem pobierze się znowu
  await supabase.from("trip_points").update({ route: wynik }).eq("id", pointId).eq("trip_id", tripId);
  return wynik;
}
