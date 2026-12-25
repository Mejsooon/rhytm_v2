import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { monthBounds } from "@/features/today/model";
import { bookingMoney, bookingName, paymentBooking, type TripBooking, type TripPayment } from "@/features/travel/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { CURRENCY_SYMBOLS, toCents, type Account, type Category, type MoneyData, type Tx } from "./model";
import { syncRenewals } from "./renewals-sync";
import { ensureSubscriptionsPage, loadSubscriptions, subscriptionFields } from "./subscriptions";

// PostgREST cuts a response at 1000 rows: longer lists are read in pages, always in a fixed order
async function readAllPages<T>(fetchPage: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await fetchPage(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
  }
}

// Newest first
export async function readTransactions(supabase: SupabaseClient<Database>, userId: string, range?: { from: string; to: string }): Promise<Tx[]> {
  const rows = await readAllPages((first, last) => {
    const query = supabase
      .from("money_transactions")
      .select("id, kind, date, description, amount, category_id, income_other, account_id, to_account_id, trip_id, booking_id, trip_bookings(deleted_at), renewal_date, import_id, created_at")
      .eq("user_id", userId)
      .eq("outside", false)
      .is("deleted_at", null);
    return (range ? query.gte("date", range.from).lte("date", range.to) : query)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(first, last);
  });
  return rows.map((t) => ({
    id: t.id,
    kind: t.kind as Tx["kind"],
    date: t.date,
    description: t.description,
    amount: toCents(t.amount),
    categoryId: t.category_id,
    incomeOther: t.income_other,
    accountId: t.account_id,
    toAccountId: t.to_account_id,
    tripId: t.trip_id,
    ...paymentBooking(t.booking_id, t.trip_bookings?.deleted_at === null),
    renewal: t.renewal_date !== null,
    imported: t.import_id !== null,
    createdAt: t.created_at,
  }));
}

// A bad, future or too early monthParam gives the current month; a read error throws
export async function loadMoney(supabase: SupabaseClient<Database>, userId: string, monthParam?: string): Promise<MoneyData> {
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("timezone, week_start, currency, calendar_show_renewals, today_show_renewals")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  const timezone = safeTimezone(profile?.timezone);
  const today = todayIso(timezone);
  const currentMonth = today.slice(0, 7);
  const month = monthParam && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(monthParam) && monthParam < currentMonth ? monthParam : currentMonth;
  const { from, to } = monthBounds(month);

  // The module first (it takes over the user's older page), then renewals: the other way round those from the first
  // month would be lost
  let subs = await loadSubscriptions(supabase, userId, today, timezone);
  if (subs === null) {
    const { data: pageId, error } = await ensureSubscriptionsPage(supabase);
    if (error) throw new Error(error.message);
    subs = await loadSubscriptions(supabase, userId, today, timezone, pageId);
    if (subs === null) throw new Error("Brak strony systemowej Subskrypcje");
  }
  // A failed save does not block the screen: the date stays, so the next visit tries again
  const synced = await syncRenewals(supabase, userId, today, subs).catch(() => ({ ok: false }));
  if (!synced.ok) console.error("Nie udało się zapisać odnowień subskrypcji");

  const loadTrips = async (): Promise<Pick<MoneyData, "trips" | "due">> => {
    const trips = await readAllPages((first, last) =>
      supabase
        .from("trips")
        .select("id, title, start_date, end_date, budget, people")
        .eq("user_id", userId)
        .eq("in_money", true)
        .is("deleted_at", null)
        .order("start_date", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    );
    if (trips.length === 0) return { trips: [], due: [] };
    const [bookings, paidRows] = await Promise.all([
      readAllPages((first, last) =>
        supabase
          .from("trip_bookings")
          .select("id, trip_id, title, price, per, due_date")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .gte("due_date", today)
          .lte("due_date", addDays(today, 30))
          .order("due_date", { ascending: true })
          .order("id", { ascending: true })
          .range(first, last),
      ),
      readAllPages((first, last) =>
        supabase
          .from("money_transactions")
          .select("id, trip_id, booking_id, amount, date, account_id, description, created_at")
          .eq("user_id", userId)
          .eq("kind", "expense")
          .eq("outside", false)
          .is("deleted_at", null)
          .not("trip_id", "is", null)
          .order("id", { ascending: true })
          .range(first, last),
      ),
    ]);
    const payments = paidRows.map((p): TripPayment & { tripId: string | null } => ({
      id: p.id,
      tripId: p.trip_id,
      bookingId: p.booking_id,
      amount: toCents(p.amount),
      date: p.date,
      accountId: p.account_id,
      description: p.description,
      createdAt: p.created_at,
    }));
    return {
      trips: trips.map((t) => ({
        id: t.id,
        title: t.title,
        start: t.start_date,
        end: t.end_date,
        budget: toCents(t.budget),
        paid: payments.filter((p) => p.tripId === t.id).reduce((a, p) => a + p.amount, 0),
      })),
      due: bookings.flatMap((r) => {
        const trip = trips.find((t) => t.id === r.trip_id);
        if (!trip || r.due_date === null) return [];
        // bookingMoney reads only these fields of a booking
        const { left, paidIn } = bookingMoney({ id: r.id, price: toCents(r.price), per: r.per } as TripBooking, trip.people, payments);
        if (left === 0) return [];
        return [{ id: r.id, tripId: trip.id, tripTitle: trip.title, name: `${bookingName(r.title)}${paidIn > 0 ? ", reszta" : ""}`, date: r.due_date, amount: left }];
      }),
    };
  };

  const [settings, accountRows, balancesToday, balancesAtEnd, categoryRows, limitRows, months, usage, transactions, tripData] = await Promise.all([
    supabase.from("money_settings").select("default_account_id").eq("user_id", userId).maybeSingle(),
    supabase
      .from("money_accounts")
      .select("id, name, kind, bank, start_date, start_set_at, archived_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.rpc("money_balances", { p_at: today }),
    month === currentMonth ? null : supabase.rpc("money_balances", { p_at: to }),
    supabase
      .from("money_categories")
      .select("id, name, color, system_key")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
    readAllPages((first, last) =>
      supabase
        .from("money_limits")
        .select("category_id, month, amount")
        .eq("user_id", userId)
        .order("month", { ascending: true })
        .order("category_id", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .rpc("money_months")
        .order("month", { ascending: false })
        .order("kind", { ascending: true })
        .order("category_id", { ascending: true })
        .range(first, last),
    ),
    supabase.rpc("money_account_use"),
    readTransactions(supabase, userId, { from, to }),
    loadTrips(),
  ]);
  for (const result of [settings, accountRows, balancesToday, balancesAtEnd, categoryRows, usage]) {
    if (result?.error) throw new Error(result.error.message);
  }

  const totals = months.map((m) => ({
    month: m.month.slice(0, 7),
    kind: m.kind as Tx["kind"],
    categoryId: m.category_id,
    total: toCents(m.total),
    n: m.n,
  }));
  const firstMonth = totals.reduce((a, t) => (t.month < a ? t.month : a), currentMonth);
  if (month < firstMonth) return loadMoney(supabase, userId);

  const balanceOf = (rows: { account_id: string; balance: number }[] | null, id: string) => {
    const row = rows?.find((s) => s.account_id === id);
    return row ? toCents(row.balance) : null;
  };
  const accounts: Account[] = (accountRows.data ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    kind: a.kind as Account["kind"],
    bank: a.bank,
    startDate: a.start_date,
    startSetAt: a.start_set_at,
    balance: balanceOf((balancesAtEnd ?? balancesToday).data, a.id),
    balanceToday: balanceOf(balancesToday.data, a.id),
    archived: a.archived_at !== null,
    hasTx: (usage.data ?? []).some((u) => u.account_id === a.id),
  }));
  const defaultAccountId = settings.data?.default_account_id;
  // ensure_money failed on the first visit: without accounts the screen has nothing to show
  if (!defaultAccountId) throw new Error("Brak konta domyślnego Pieniędzy");

  return {
    today,
    month,
    firstMonth,
    weekStart: profile?.week_start === "sun" ? "sun" : "mon",
    currency: CURRENCY_SYMBOLS[profile?.currency ?? "PLN"] ?? "zł",
    // The field could have been hidden by the old column menu; then there are no notifications either
    showRenewals: (profile?.calendar_show_renewals ?? true) && subscriptionFields(subs.fields).renewalField?.config.show_in_calendar !== false,
    todayRenewals: profile?.today_show_renewals ?? true,
    accounts,
    defaultAccountId,
    categories: (categoryRows.data ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color, system: c.system_key as Category["system"] })),
    limits: limitRows.map((l) => ({ categoryId: l.category_id, month: l.month.slice(0, 7), amount: l.amount === null ? null : toCents(l.amount) })),
    totals,
    txs: transactions,
    ...tripData,
    subs,
  };
}
