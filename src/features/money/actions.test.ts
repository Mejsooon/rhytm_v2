import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  addTransaction,
  deleteCategory,
  deleteTransactions,
  duplicateTransaction,
  removeAccount,
  restoreTransactions,
  saveAccount,
  saveCategory,
  saveLimit,
  unarchiveAccount,
  undoAccount,
  undoCategory,
  undoLimit,
  updateTransaction,
  type TxInput,
} from "./actions";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `a1000000-0000-4000-8000-00000000000${n}`;
const [TX, KARTA, OSOBISTE, JEDZENIE, TRANSPORT, PODROZE, LIZBONA, TATRY, CASA] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uuid);

const wydatek: TxInput = {
  kind: "expense",
  amount: 1999,
  date: "2026-11-16",
  description: " Lidl ",
  categoryId: JEDZENIE,
  incomeOther: false,
  accountId: KARTA,
  toAccountId: null,
  tripId: null,
};
const wBazie = {
  kind: "expense",
  date: "2026-11-05",
  description: "Netflix",
  amount: 43.99,
  category_id: TRANSPORT,
  income_other: false,
  account_id: KARTA,
  to_account_id: null,
  trip_id: null,
  booking_id: null,
  renewal_date: "2026-11-05",
};
const konto = {
  id: KARTA, user_id: "u1", name: "Karta", kind: "card", bank: "", start_amount: null, start_date: null, start_set_at: null,
  position: 1, archived_at: "2026-11-01T10:00:00.123456+00:00", deleted_at: null, created_at: "2026-10-01T10:00:00+00:00",
};
const cofniecieKonta = { id: KARTA, created: false, before: { ...konto, archived_at: null }, correction_id: null, default_before: KARTA };

let tabele: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: null, error: null });
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    money_accounts: fakeTable({ data: [{ id: KARTA, archived_at: null }] }),
    money_categories: fakeTable({ single: { id: JEDZENIE } }),
    money_transactions: fakeTable({ single: { id: TX, ...wBazie } }),
    money_limits: fakeTable(),
    money_settings: fakeTable({ single: { default_account_id: OSOBISTE } }),
  };
  from.mockImplementation((t: string) => tabele[t]);
});
afterEach(() => vi.useRealTimers());

describe("transakcje", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addTransaction(wydatek)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("zapisuje złotówki z groszy i odświeża oba ekrany", async () => {
    expect(await addTransaction(wydatek)).toEqual({ ok: true, id: TX });
    expect(tabele.money_transactions.insert).toHaveBeenCalledWith({
      user_id: "u1", kind: "expense", date: "2026-11-16", description: "Lidl", amount: 19.99,
      category_id: JEDZENIE, income_other: false, account_id: KARTA, to_account_id: null, trip_id: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze/subskrypcje");
  });

  it("data z przyszłości odrzucona", async () => {
    for (const date of ["2026-11-18", "1999-12-31", "2026-02-30"]) expect((await addTransaction({ ...wydatek, date })).ok).toBe(false);
    expect((await addTransaction({ ...wydatek, date: "2026-11-17" })).ok).toBe(true);
    // 23:30 UTC to w Warszawie już następny dzień
    vi.setSystemTime(new Date("2026-11-17T23:30:00Z"));
    expect((await addTransaction({ ...wydatek, date: "2026-11-18" })).ok).toBe(true);
  });

  it("zła kwota, pusty opis, brak kategorii i przelew na to samo konto nic nie zapisują", async () => {
    const zle: Partial<TxInput>[] = [
      { amount: 0 }, { amount: 10.5 }, { amount: 1_000_000_000 }, { description: " " }, { categoryId: null },
      { kind: "transfer", toAccountId: KARTA }, { kind: "transfer", toAccountId: null },
    ];
    for (const z of zle) expect([z, (await addTransaction({ ...wydatek, ...z })).ok]).toEqual([z, false]);
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("przelew nie wymaga opisu i nie zapisuje kategorii", async () => {
    tabele.money_accounts = fakeTable({ data: [{ id: KARTA, archived_at: null }, { id: OSOBISTE, archived_at: null }] });
    expect((await addTransaction({ ...wydatek, kind: "transfer", description: "", toAccountId: OSOBISTE })).ok).toBe(true);
    expect(tabele.money_transactions.insert).toHaveBeenCalledWith(expect.objectContaining({ category_id: null, to_account_id: OSOBISTE, description: "" }));
  });

  it("konto z archiwum: nowy wpis odrzucony, edycja może je zostawić", async () => {
    tabele.money_accounts = fakeTable({ data: [{ id: KARTA, archived_at: "2026-11-01" }] });
    expect((await addTransaction(wydatek)).ok).toBe(false);
    expect((await updateTransaction(TX, wydatek)).ok).toBe(true);
    tabele.money_accounts = fakeTable({ data: [] });
    expect((await updateTransaction(TX, wydatek)).ok).toBe(false);
  });

  it("edycja oddaje poprzednie wartości i nie rusza daty utworzenia ani powiązań", async () => {
    expect(await updateTransaction(TX, wydatek)).toEqual({
      ok: true,
      before: { kind: "expense", amount: 4399, date: "2026-11-05", description: "Netflix", categoryId: TRANSPORT, incomeOther: false, accountId: KARTA, toAccountId: null, tripId: null },
    });
    expect(Object.keys(tabele.money_transactions.update.mock.calls[0][0]).sort()).toEqual([
      "account_id", "amount", "category_id", "date", "description", "income_other", "kind", "to_account_id", "trip_id",
    ]);
  });

  it("korekty nie da się edytować ani powielić", async () => {
    tabele.money_transactions = fakeTable({ single: { ...wBazie, kind: "correction", amount: -5, category_id: null } });
    expect((await updateTransaction(TX, wydatek)).ok).toBe(false);
    expect((await duplicateTransaction(TX)).ok).toBe(false);
    expect(tabele.money_transactions.update).not.toHaveBeenCalled();
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("duplikat odnowienia nie ma powiązania", async () => {
    expect(await duplicateTransaction(TX)).toEqual({ ok: true, id: TX });
    expect(tabele.money_transactions.insert).toHaveBeenCalledWith({
      user_id: "u1", kind: "expense", date: "2026-11-17", description: "Netflix", amount: 43.99,
      category_id: TRANSPORT, income_other: false, account_id: KARTA, to_account_id: null, trip_id: null,
    });
  });

  it("usunięcie jest miękkie, cofnięcie zdejmuje deleted_at z tych samych", async () => {
    await deleteTransactions([TX]);
    expect(tabele.money_transactions.update).toHaveBeenLastCalledWith({ deleted_at: "2026-11-17T12:00:00.000Z" });
    await restoreTransactions([TX]);
    expect(tabele.money_transactions.update).toHaveBeenLastCalledWith({ deleted_at: null });
    expect(tabele.money_transactions.in).toHaveBeenLastCalledWith("id", [TX]);
    expect(tabele.money_transactions.delete).not.toHaveBeenCalled();
  });
});

describe("transakcje wyjazdów", () => {
  const zaplata: TxInput = { ...wydatek, description: "Karta SIM", categoryId: PODROZE, tripId: LIZBONA };
  const wWyjezdzie = { ...wBazie, id: TX, description: "Casa Alfama", amount: 300, category_id: PODROZE, trip_id: LIZBONA, renewal_date: null };
  const zywa = { booking_id: CASA, trip_bookings: { deleted_at: null } };
  const zRezerwacji: TxInput = { ...zaplata, description: "Casa Alfama", amount: 30000 };
  beforeEach(() => {
    tabele.money_categories = fakeTable({ single: { id: PODROZE, system_key: "trip" } });
    tabele.trips = fakeTable({ single: { in_money: true } });
  });

  it("zapisuje własny wyjazd tylko przy kategorii Podróże", async () => {
    expect((await addTransaction(zaplata)).ok).toBe(true);
    expect(tabele.money_transactions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ category_id: PODROZE, trip_id: LIZBONA }));
    expect(tabele.trips.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabele.trips.is).toHaveBeenCalledWith("deleted_at", null);
    expect(revalidatePath).toHaveBeenCalledWith("/podroze", "layout");
    tabele.money_categories = fakeTable({ single: { id: JEDZENIE, system_key: null } });
    expect((await addTransaction({ ...zaplata, categoryId: JEDZENIE })).ok).toBe(true);
    expect(tabele.money_transactions.insert).toHaveBeenLastCalledWith(expect.objectContaining({ category_id: JEDZENIE, trip_id: null }));
  });

  it("cudzy wyjazd, wyjazd w Koszu i poza Pieniędzmi odrzucone", async () => {
    tabele.trips = fakeTable({ data: null });
    expect(await addTransaction(zaplata)).toEqual({ ok: false, message: "Nie znaleziono wyjazdu." });
    tabele.trips = fakeTable({ single: { in_money: false } });
    expect(await addTransaction(zaplata)).toEqual({ ok: false, message: "Ten wyjazd jest poza Pieniędzmi." });
    expect((await addTransaction({ ...zaplata, tripId: "x" })).ok).toBe(false);
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("wpis z wyjazdu w Koszu da się edytować bez zmiany wyjazdu", async () => {
    tabele.money_transactions = fakeTable({ single: wWyjezdzie });
    tabele.trips = fakeTable({ data: null });
    expect((await updateTransaction(TX, { ...zaplata, amount: 35000 })).ok).toBe(true);
    expect(tabele.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 350, trip_id: LIZBONA }));
    expect((await updateTransaction(TX, { ...zaplata, tripId: TATRY })).ok).toBe(false);
  });

  it("płatność rezerwacji: kwota do zmiany, kategoria, rodzaj i wyjazd nie", async () => {
    tabele.money_transactions = fakeTable({ single: { ...wWyjezdzie, ...zywa } });
    expect((await updateTransaction(TX, { ...zRezerwacji, amount: 25000 })).ok).toBe(true);
    tabele.money_transactions.update.mockClear();
    for (const z of [{ tripId: null }, { tripId: TATRY }, { kind: "income" as const }]) expect([z, (await updateTransaction(TX, { ...zRezerwacji, ...z })).ok]).toEqual([z, false]);
    tabele.money_categories = fakeTable({ single: { id: JEDZENIE, system_key: null } });
    expect((await updateTransaction(TX, { ...zRezerwacji, categoryId: JEDZENIE })).ok).toBe(false);
    expect(tabele.money_transactions.update).not.toHaveBeenCalled();
  });

  it("zwrot zachowuje minus i nie przekracza wpłat; nowego zwrotu tu nie ma", async () => {
    tabele.money_transactions = fakeTable({ single: { ...wWyjezdzie, amount: -100, ...zywa } });
    expect((await updateTransaction(TX, { ...zRezerwacji, amount: -25000 })).ok).toBe(true);
    expect(tabele.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ amount: -250 }));
    expect((await updateTransaction(TX, { ...zRezerwacji, amount: 25000 })).ok).toBe(false);
    expect((await addTransaction({ ...zRezerwacji, amount: -25000 })).ok).toBe(false);
    expect((await duplicateTransaction(TX)).ok).toBe(false);
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("zapłata po usuniętej rezerwacji to zwykły wydatek; przeniesiona traci powiązanie, poprawiona nie", async () => {
    tabele.money_transactions = fakeTable({ single: { ...wWyjezdzie, booking_id: CASA, trip_bookings: { deleted_at: "2026-11-16T10:00:00Z" } } });
    expect((await updateTransaction(TX, { ...zRezerwacji, amount: 25000 })).ok).toBe(true);
    expect(tabele.money_transactions.update.mock.lastCall?.[0]).not.toHaveProperty("booking_id");
    expect((await updateTransaction(TX, { ...zRezerwacji, tripId: TATRY })).ok).toBe(true);
    expect(tabele.money_transactions.update).toHaveBeenLastCalledWith(expect.objectContaining({ trip_id: TATRY, booking_id: null }));
  });

  it("suma płatności rezerwacji poniżej zera: wyjaśnienie zamiast ogólnego błędu", async () => {
    const zaMalo = { ok: false, message: "Zwroty tej rezerwacji byłyby większe niż jej wpłaty. Najpierw usuń albo zmniejsz zwrot." };
    tabele.money_transactions = fakeTable({ error: { message: "refund_too_big" } });
    expect(await deleteTransactions([TX])).toEqual(zaMalo);
    // Odczyt się udaje, zapis odrzuca baza
    const zapis = fakeTable({ error: { message: "refund_too_big" } });
    tabele.money_transactions = fakeTable({ single: { ...wWyjezdzie, ...zywa } });
    tabele.money_transactions.update = zapis.update;
    expect(await updateTransaction(TX, { ...zRezerwacji, amount: 100 })).toEqual(zaMalo);
  });

  it("duplikat zostaje w wyjeździe, ale bez rezerwacji", async () => {
    tabele.money_transactions = fakeTable({ single: { ...wWyjezdzie, ...zywa } });
    expect((await duplicateTransaction(TX)).ok).toBe(true);
    const wpis = tabele.money_transactions.insert.mock.calls[0][0];
    expect(wpis).toMatchObject({ trip_id: LIZBONA, amount: 300, date: "2026-11-17" });
    expect(wpis).not.toHaveProperty("booking_id");
  });

  it("Podróże nie przyjmują limitu", async () => {
    expect((await saveLimit(PODROZE, 10000)).ok).toBe(false);
    expect((await saveCategory({ id: PODROZE, name: "Podróże", color: "#0e7490", limit: 10000 })).ok).toBe(false);
    expect(tabele.money_limits.upsert).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("limity", () => {
  it("zapisuje na bieżący miesiąc, od 10 zł, i oddaje poprzedni wpis", async () => {
    expect((await saveLimit(JEDZENIE, 999)).ok).toBe(false);
    expect(await saveLimit(JEDZENIE, 1000)).toEqual({ ok: true, before: { month: "2026-11", entry: null } });
    expect(tabele.money_limits.upsert).toHaveBeenCalledWith(
      { user_id: "u1", category_id: JEDZENIE, month: "2026-11-01", amount: 10 },
      { onConflict: "category_id,month" },
    );
    tabele.money_limits = fakeTable({ single: { amount: 950.5 } });
    expect(await saveLimit(JEDZENIE, null)).toEqual({ ok: true, before: { month: "2026-11", entry: { amount: 95050 } } });
  });

  it("cofnięcie limitu, którego nie było, kasuje wpis", async () => {
    expect(await undoLimit(JEDZENIE, { month: "2026-11", entry: null })).toEqual({ ok: true });
    expect(tabele.money_limits.delete).toHaveBeenCalled();
    expect(tabele.money_limits.eq).toHaveBeenCalledWith("month", "2026-11-01");
    expect(tabele.money_limits.upsert).not.toHaveBeenCalled();
  });

  it("cofnięcie po przełomie miesiąca zmienia miesiąc zapisu, nie bieżący", async () => {
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    expect(await undoLimit(JEDZENIE, { month: "2026-11", entry: { amount: 95050 } })).toEqual({ ok: true });
    expect(tabele.money_limits.upsert).toHaveBeenCalledWith(
      { user_id: "u1", category_id: JEDZENIE, month: "2026-11-01", amount: 950.5 },
      { onConflict: "category_id,month" },
    );
    await undoLimit(JEDZENIE, { month: "2026-11", entry: { amount: null } });
    expect(tabele.money_limits.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ month: "2026-11-01", amount: null }), expect.anything());
    tabele.money_limits.upsert.mockClear();
    for (const b of [null, {}, { month: "2026-11" }, { month: "2026-13", entry: null }, { month: "2026-11", entry: { amount: 5 } }]) {
      expect(await undoLimit(JEDZENIE, b as never)).toEqual({ ok: false, message: BLAD });
    }
    expect(tabele.money_limits.upsert).not.toHaveBeenCalled();
    expect(tabele.money_limits.delete).not.toHaveBeenCalled();
  });
});

describe("konta", () => {
  const nowe = { name: " Wspólne ", kind: "own" as const, bank: "", isDefault: false, balance: -1050, startDate: "2026-11-10" };

  it("zapis przez save_money_account w złotówkach, undo to cały zwrócony obiekt", async () => {
    rpc.mockResolvedValue({ data: cofniecieKonta, error: null });
    expect(await saveAccount(nowe)).toEqual({ ok: true, id: KARTA, undo: cofniecieKonta });
    expect(rpc).toHaveBeenCalledWith("save_money_account", {
      p_id: null, p_name: "Wspólne", p_kind: "own", p_bank: "", p_default: false, p_balance: -10.5, p_start_date: "2026-11-10", p_today: "2026-11-17",
    });
    expect(await undoAccount(cofniecieKonta)).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("undo_money_account", { p_undo: cofniecieKonta });
  });

  it("stan na dzień z przyszłości odrzucony", async () => {
    expect((await saveAccount({ ...nowe, startDate: "2026-11-18" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("zajęta nazwa i ostatnie konto mają swój komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "x" } });
    expect(await saveAccount(nowe)).toEqual({ ok: false, message: "Masz już konto o tej nazwie." });
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "last_account" } });
    expect(await removeAccount(KARTA)).toEqual({ ok: false, message: "To ostatnie konto, musi zostać." });
  });

  it("removeAccount mówi, czy konto trafiło do archiwum", async () => {
    rpc.mockResolvedValue({ data: cofniecieKonta, error: null });
    tabele.money_accounts = fakeTable({ single: { deleted_at: null } });
    expect(await removeAccount(KARTA)).toEqual({ ok: true, undo: cofniecieKonta, archived: true });
    tabele.money_accounts = fakeTable({ single: { deleted_at: "2026-11-17T12:00:00+00:00" } });
    expect(await removeAccount(KARTA)).toEqual({ ok: true, undo: cofniecieKonta, archived: false });
  });

  it("cofnięcie przywrócenia z archiwum oddaje konto z tą samą datą archiwizacji", async () => {
    tabele.money_accounts = fakeTable({ data: [{ id: KARTA }], single: konto });
    const w = await unarchiveAccount(KARTA);
    expect(tabele.money_accounts.update).toHaveBeenCalledWith({ archived_at: null });
    expect(w).toEqual({ ok: true, undo: { id: KARTA, created: false, before: konto, correction_id: null, default_before: null } });
    expect(await undoAccount(w.undo!)).toEqual({ ok: true });
  });

  it("cofnięcie utworzenia konta z transakcją ma zrozumiały komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "x" } });
    expect(await undoAccount({ ...cofniecieKonta, created: true, before: null })).toEqual({ ok: false, message: "Nie można cofnąć: są już z nim transakcje." });
  });

  it("zepsuty obiekt cofnięcia nie trafia do bazy", async () => {
    for (const u of [null, {}, { ...cofniecieKonta, before: null }, { ...cofniecieKonta, id: "x" }, { ...cofniecieKonta, before: { name: "Karta" } }]) {
      expect(await undoAccount(u as never)).toEqual({ ok: false, message: BLAD });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("kategorie", () => {
  const cofniecie = { id: JEDZENIE, created: true, before: null, month: "2026-11-01", limit_before: null };
  const nowa = { name: "Zwierzęta", color: "#0e7490", limit: 12000 };

  it("zapis razem z limitem od bieżącego miesiąca", async () => {
    rpc.mockResolvedValue({ data: cofniecie, error: null });
    expect(await saveCategory(nowa)).toEqual({ ok: true, id: JEDZENIE, undo: cofniecie });
    expect(rpc).toHaveBeenCalledWith("save_money_category", { p_id: null, p_name: "Zwierzęta", p_color: "#0e7490", p_limit: 120, p_month: "2026-11-01" });
    expect((await saveCategory({ ...nowa, color: "red" })).ok).toBe(false);
    expect((await saveCategory({ ...nowa, limit: 500 })).ok).toBe(false);
  });

  it("zajęta nazwa i cofnięcie kategorii z transakcją mają swój komunikat", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "x" } });
    expect(await saveCategory(nowa)).toEqual({ ok: false, message: "Taka kategoria już jest." });
    rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "x" } });
    expect(await undoCategory(cofniecie)).toEqual({ ok: false, message: "Nie można cofnąć: są już z nią transakcje." });
    expect(rpc).toHaveBeenLastCalledWith("undo_money_category", { p_undo: cofniecie });
  });

  it("cofnięcie kategorii wymaga miesiąca", async () => {
    expect(await undoCategory({ ...cofniecie, month: undefined } as never)).toEqual({ ok: false, message: BLAD });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("usunięcie oddaje przeniesione transakcje", async () => {
    rpc.mockResolvedValue({ data: [TX], error: null });
    expect(await deleteCategory(JEDZENIE, TRANSPORT)).toEqual({ ok: true, moved: [TX] });
  });
});
