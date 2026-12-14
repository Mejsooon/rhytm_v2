// Dane obu ekranów Pieniędzy. Przy wejściu zakłada moduł, jeśli go nie ma, i zapisuje brakujące odnowienia.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { monthBounds } from "@/features/today/model";
import { bookingMoney, bookingName, paymentBooking, type TripBooking, type TripPayment } from "@/features/travel/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { SYMBOLE, toGrosze, type Account, type Category, type MoneyData, type Tx } from "./model";
import { syncRenewals } from "./renewals-sync";
import { ensureSubscriptionsPage, loadSubscriptions, subscriptionFields } from "./subscriptions";

// Zły, przyszły albo zbyt wczesny monthParam daje bieżący miesiąc; błąd odczytu rzuca
export async function loadMoney(supabase: SupabaseClient<Database>, userId: string, monthParam?: string): Promise<MoneyData> {
  const { data: profil, error: bladProfilu } = await supabase
    .from("profiles")
    .select("timezone, week_start, currency, calendar_show_renewals, today_show_renewals")
    .eq("user_id", userId)
    .maybeSingle();
  if (bladProfilu) throw new Error(bladProfilu.message);
  const timezone = safeTimezone(profil?.timezone);
  const today = todayIso(timezone);
  const biezacy = today.slice(0, 7);
  const month = monthParam && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(monthParam) && monthParam < biezacy ? monthParam : biezacy;
  const { from, to } = monthBounds(month);

  // Najpierw moduł (przejmuje starszą stronę użytkownika), potem odnowienia: odwrotnie zginęłyby te z pierwszego miesiąca
  let subs = await loadSubscriptions(supabase, userId, today, timezone);
  if (subs === null) {
    const { data: pageId, error } = await ensureSubscriptionsPage(supabase);
    if (error) throw new Error(error.message);
    subs = await loadSubscriptions(supabase, userId, today, timezone, pageId);
    if (subs === null) throw new Error("Brak strony systemowej Subskrypcje");
  }
  // Nieudany zapis nie blokuje ekranu: data zostaje, więc następne wejście spróbuje ponownie
  const zapis = await syncRenewals(supabase, userId, today, subs).catch(() => ({ ok: false }));
  if (!zapis.ok) console.error("Nie udało się zapisać odnowień subskrypcji");

  // PostgREST obcina odpowiedź do 1000 wierszy: dłuższe listy czytamy stronami, zawsze w ustalonej kolejności
  const stronami = async <T>(strona: (pierwszy: number, ostatni: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
    const wiersze: T[] = [];
    for (let od = 0; ; od += 1000) {
      const { data, error } = await strona(od, od + 999);
      if (error) throw new Error(error.message);
      wiersze.push(...(data ?? []));
      if ((data ?? []).length < 1000) return wiersze;
    }
  };

  // Wyjazdy liczone w Pieniądzach z sumą zapłat i ich nieopłacone rezerwacje z terminem w 30 dni
  const wczytajWyjazdy = async (): Promise<Pick<MoneyData, "trips" | "due">> => {
    const wyjazdy = await stronami((pierwszy, ostatni) =>
      supabase
        .from("trips")
        .select("id, title, start_date, end_date, budget, people")
        .eq("user_id", userId)
        .eq("in_money", true)
        .is("deleted_at", null)
        .order("start_date", { ascending: true })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni),
    );
    if (wyjazdy.length === 0) return { trips: [], due: [] };
    const [rezerwacje, zaplacone] = await Promise.all([
      stronami((pierwszy, ostatni) =>
        supabase
          .from("trip_bookings")
          .select("id, trip_id, title, price, per, due_date")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .gte("due_date", today)
          .lte("due_date", addDays(today, 30))
          .order("due_date", { ascending: true })
          .order("id", { ascending: true })
          .range(pierwszy, ostatni),
      ),
      stronami((pierwszy, ostatni) =>
        supabase
          .from("money_transactions")
          .select("id, trip_id, booking_id, amount, date, account_id, description, created_at")
          .eq("user_id", userId)
          .eq("kind", "expense")
          .eq("outside", false)
          .is("deleted_at", null)
          .not("trip_id", "is", null)
          .order("id", { ascending: true })
          .range(pierwszy, ostatni),
      ),
    ]);
    const wplaty = zaplacone.map((p): TripPayment & { tripId: string | null } => ({
      id: p.id,
      tripId: p.trip_id,
      bookingId: p.booking_id,
      amount: toGrosze(p.amount),
      date: p.date,
      accountId: p.account_id,
      description: p.description,
      createdAt: p.created_at,
    }));
    return {
      trips: wyjazdy.map((w) => ({
        id: w.id,
        title: w.title,
        start: w.start_date,
        end: w.end_date,
        budget: toGrosze(w.budget),
        paid: wplaty.filter((p) => p.tripId === w.id).reduce((a, p) => a + p.amount, 0),
      })),
      due: rezerwacje.flatMap((r) => {
        const wyjazd = wyjazdy.find((w) => w.id === r.trip_id);
        if (!wyjazd || r.due_date === null) return [];
        // bookingMoney czyta z rezerwacji tylko te pola
        const { left, paidIn } = bookingMoney({ id: r.id, price: toGrosze(r.price), per: r.per } as TripBooking, wyjazd.people, wplaty);
        if (left === 0) return [];
        return [{ id: r.id, tripId: wyjazd.id, tripTitle: wyjazd.title, name: `${bookingName(r.title)}${paidIn > 0 ? ", reszta" : ""}`, date: r.due_date, amount: left }];
      }),
    };
  };

  const [ustawienia, konta, saldaDzis, saldaKoniec, kategorie, limity, miesiace, uzycie, transakcje, wyjazdy] = await Promise.all([
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
    supabase
      .from("money_accounts")
      .select("id, name, kind, bank, start_date, start_set_at, archived_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.rpc("money_balances", { p_at: today }),
    month === biezacy ? null : supabase.rpc("money_balances", { p_at: to }),
    supabase
      .from("money_categories")
      .select("id, name, color, system_key")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
    stronami((pierwszy, ostatni) =>
      supabase
        .from("money_limits")
        .select("category_id, month, amount")
        .eq("user_id", userId)
        .order("month", { ascending: true })
        .order("category_id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    stronami((pierwszy, ostatni) =>
      supabase
        .rpc("money_months")
        .order("month", { ascending: false })
        .order("kind", { ascending: true })
        .order("category_id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    supabase.rpc("money_account_use"),
    stronami((pierwszy, ostatni) =>
      supabase
        .from("money_transactions")
        .select("id, kind, date, description, amount, category_id, income_other, account_id, to_account_id, trip_id, booking_id, trip_bookings(deleted_at), renewal_date, import_id, created_at")
        .eq("user_id", userId)
        .eq("outside", false)
        .is("deleted_at", null)
        .gte("date", from)
        .lte("date", to)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    wczytajWyjazdy(),
  ]);
  for (const wynik of [ustawienia, konta, saldaDzis, saldaKoniec, kategorie, uzycie]) {
    if (wynik?.error) throw new Error(wynik.error.message);
  }

  const totals = miesiace.map((m) => ({
    month: m.month.slice(0, 7),
    kind: m.kind as Tx["kind"],
    categoryId: m.category_id,
    total: toGrosze(m.total),
    n: m.n,
  }));
  const firstMonth = totals.reduce((a, t) => (t.month < a ? t.month : a), biezacy);
  if (month < firstMonth) return loadMoney(supabase, userId);

  const saldo = (wiersze: { account_id: string; balance: number }[] | null, id: string) => {
    const w = wiersze?.find((s) => s.account_id === id);
    return w ? toGrosze(w.balance) : null;
  };
  const accounts: Account[] = (konta.data ?? []).map((k) => ({
    id: k.id,
    name: k.name,
    kind: k.kind as Account["kind"],
    bank: k.bank,
    startDate: k.start_date,
    startSetAt: k.start_set_at,
    balance: saldo((saldaKoniec ?? saldaDzis).data, k.id),
    balanceToday: saldo(saldaDzis.data, k.id),
    archived: k.archived_at !== null,
    hasTx: (uzycie.data ?? []).some((u) => u.account_id === k.id),
  }));
  const defaultAccountId = ustawienia.data?.default_account_id;
  // Nieudane ensure_money przy pierwszym wejściu: bez kont ekran nie ma czego pokazać
  if (!defaultAccountId) throw new Error("Brak konta domyślnego Pieniędzy");

  return {
    today,
    month,
    firstMonth,
    weekStart: profil?.week_start === "sun" ? "sun" : "mon",
    currency: SYMBOLE[profil?.currency ?? "PLN"] ?? "zł",
    // Pole mogło zostać ukryte dawnym menu kolumny; wtedy nie ma też powiadomień
    showRenewals: (profil?.calendar_show_renewals ?? true) && subscriptionFields(subs.fields).odnowienie?.config.show_in_calendar !== false,
    todayRenewals: profil?.today_show_renewals ?? true,
    accounts,
    defaultAccountId,
    categories: (kategorie.data ?? []).map((k) => ({ id: k.id, name: k.name, color: k.color, system: k.system_key as Category["system"] })),
    limits: limity.map((l) => ({ categoryId: l.category_id, month: l.month.slice(0, 7), amount: l.amount === null ? null : toGrosze(l.amount) })),
    totals,
    txs: transakcje.map((t) => ({
      id: t.id,
      kind: t.kind as Tx["kind"],
      date: t.date,
      description: t.description,
      amount: toGrosze(t.amount),
      categoryId: t.category_id,
      incomeOther: t.income_other,
      accountId: t.account_id,
      toAccountId: t.to_account_id,
      tripId: t.trip_id,
      ...paymentBooking(t.booking_id, t.trip_bookings?.deleted_at === null),
      renewal: t.renewal_date !== null,
      imported: t.import_id !== null,
      createdAt: t.created_at,
    })),
    ...wyjazdy,
    subs,
  };
}
