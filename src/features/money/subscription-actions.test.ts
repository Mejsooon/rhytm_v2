import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { POLA, STREFA, wiersz } from "./test-data";
import type { SubscriptionRow } from "./subscriptions";

const { getUser, from, rpc, revalidatePath, loadSubscriptions, syncRenewals } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadSubscriptions: vi.fn(),
  syncRenewals: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import {
  addSubscription,
  deleteSubscription,
  setSubscriptionActive,
  setSubscriptionRemind,
  setTodayRenewals,
  undoAddSubscription,
  undoSubscription,
  updateSubscription,
  type SubInput,
} from "./subscription-actions";
import { readSubscriptions } from "./subscriptions";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const SUB = "a1000000-0000-4000-8000-000000000001";
const KARTA = "a1000000-0000-4000-8000-000000000002";
const ZMIANA = "2026-11-17T12:00:00.123456+00:00";

// Płatność z 31. dnia: w listopadzie wypada 30., a baza zostaje 31.
const NETFLIX = { n: "Netflix", p: { amount: 43.99, cycle: "month" }, r: "2026-10-31", k: "Rozrywka", a: true };
const wejscie: SubInput = { name: "Netflix", price: 4900, cycle: "month", next: "2026-11-30", kindId: "Rozrywka", remind: true, accountId: KARTA };

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const ustaw = (o: Record<string, unknown> = {}, w: Partial<SubscriptionRow> = {}) => {
  const rows = [wiersz(SUB, { ...NETFLIX, ...o }, w)];
  loadSubscriptions.mockResolvedValue({ pageId: "s", blockId: "blok", hidden: false, fields: POLA, rows, subs: readSubscriptions(POLA, rows, "2026-11-17", STREFA) });
};
const wyslane = () => rpc.mock.calls[0][1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: SUB, error: null });
  syncRenewals.mockResolvedValue({ ok: true });
  ustaw();
  tabele = {
    profiles: fakeTable({ single: { timezone: STREFA } }),
    money_accounts: fakeTable({ single: { archived_at: null } }),
    money_transactions: fakeTable(),
    page_rows: fakeTable({ data: [{ id: SUB }], single: { updated_at: ZMIANA } }),
  };
  from.mockImplementation((t: string) => tabele[t]);
});
afterEach(() => vi.useRealTimers());

describe("edycja subskrypcji", () => {
  it("edycja bez zmiany daty i cyklu nie wysyła daty", async () => {
    expect(await updateSubscription(SUB, wejscie)).toEqual({
      ok: true,
      undo: { rowId: SUB, at: ZMIANA, values: { n: "Netflix", p: { amount: 43.99, cycle: "month" }, k: "Rozrywka" }, remind: true, accountId: null },
    });
    expect(rpc).toHaveBeenCalledWith("save_money_subscription", {
      p_row: SUB, p_block: null, p_values: { n: "Netflix", p: { amount: 49, cycle: "month" }, k: "Rozrywka" }, p_remind: true, p_account: KARTA,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(tabele.page_rows.select).toHaveBeenCalledWith("updated_at");
    expect(tabele.page_rows.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("zmiana cyklu zapisuje datę z okna jako bazę", async () => {
    const w = await updateSubscription(SUB, { ...wejscie, cycle: "year" });
    expect(wyslane().p_values).toMatchObject({ p: { amount: 49, cycle: "year" }, r: "2026-11-30" });
    expect(w).toMatchObject({ undo: { values: { r: "2026-10-31" } } });
  });

  it("zmieniona data najwcześniej jutro, dzisiejsza bez zmian przechodzi", async () => {
    expect(await updateSubscription(SUB, { ...wejscie, next: "2026-11-17" })).toEqual({ ok: false, message: "Data od jutra, np. 18.11.2026." });
    expect((await updateSubscription(SUB, { ...wejscie, next: "2026-11-18" })).ok).toBe(true);
    ustaw({ r: "2026-10-17" });
    expect((await updateSubscription(SUB, { ...wejscie, next: "2026-11-17" })).ok).toBe(true);
    // Sam cykl z dzisiejszą datą też nie: baza zmieniłaby się na dziś
    expect(await updateSubscription(SUB, { ...wejscie, cycle: "year", next: "2026-11-17" })).toEqual({ ok: false, message: "Data od jutra, np. 18.11.2026." });
  });

  it("bez przypisanego konta zostaje bez konta i bez sprawdzania", async () => {
    expect((await updateSubscription(SUB, { ...wejscie, accountId: null })).ok).toBe(true);
    expect(wyslane().p_account).toBeNull();
    expect(from).not.toHaveBeenCalledWith("money_accounts");
  });

  it("nieudany zapis odnowień przerywa edycję", async () => {
    syncRenewals.mockResolvedValue({ ok: false });
    expect(await updateSubscription(SUB, wejscie)).toEqual({ ok: false, message: BLAD });
    loadSubscriptions.mockRejectedValue(new Error("sieć"));
    expect(await updateSubscription(SUB, wejscie)).toEqual({ ok: false, message: BLAD });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("konto z archiwum zostaje tylko tam, gdzie już było", async () => {
    tabele.money_accounts = fakeTable({ single: { archived_at: "2026-11-01" } });
    expect((await updateSubscription(SUB, wejscie)).ok).toBe(false);
    ustaw({}, { accountId: KARTA });
    expect((await updateSubscription(SUB, wejscie)).ok).toBe(true);
  });
});

describe("przełączniki i usuwanie", () => {
  it("wstrzymanie najpierw zapisuje zaległe odnowienia", async () => {
    const w = await setSubscriptionActive(SUB, false);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17", expect.objectContaining({ blockId: "blok" }));
    expect(syncRenewals.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]);
    expect(wyslane()).toMatchObject({ p_values: { a: false }, p_remind: true, p_account: null });
    expect(w).toMatchObject({ ok: true, undo: { values: { a: true }, at: ZMIANA } });
  });

  it("przypomnienie zmienia tylko przypomnienie", async () => {
    expect(await setSubscriptionRemind(SUB, false)).toMatchObject({ undo: { values: {}, remind: true } });
    expect(wyslane()).toMatchObject({ p_values: {}, p_remind: false });
  });

  it("cofnięcie wznowienia kasuje odnowienie zapisane po nim", async () => {
    expect(await undoSubscription({ rowId: SUB, at: ZMIANA, values: { a: false, obce: 1 }, remind: true, accountId: null })).toEqual({ ok: true });
    expect(syncRenewals).not.toHaveBeenCalled();
    // Pola i odnowienia w jednym zapisie
    expect(rpc.mock.calls).toEqual([["undo_money_subscription", { p_row: SUB, p_values: { a: false }, p_remind: true, p_account: null, p_at: ZMIANA }]]);
    expect(from).not.toHaveBeenCalledWith("money_transactions");
  });

  it("usunięcie zapisuje zaległe odnowienia i przenosi do Kosza", async () => {
    expect(await deleteSubscription(SUB)).toEqual({ ok: true });
    expect(syncRenewals).toHaveBeenCalled();
    expect(tabele.page_rows.update).toHaveBeenCalledWith({ deleted_at: "2026-11-17T12:00:00.000Z" });
    syncRenewals.mockResolvedValue({ ok: false });
    tabele.page_rows.update.mockClear();
    expect(await deleteSubscription(SUB)).toEqual({ ok: false, message: BLAD });
    expect(tabele.page_rows.update).not.toHaveBeenCalled();
  });
});

describe("dodawanie", () => {
  it("zapisuje aktywną subskrypcję na końcu tabeli modułu", async () => {
    expect(await addSubscription({ ...wejscie, name: " Dysk ", kindId: null, next: "2026-11-18" })).toEqual({ ok: true, id: SUB });
    expect(rpc).toHaveBeenCalledWith("save_money_subscription", {
      p_row: null, p_block: "blok", p_values: { n: "Dysk", p: { amount: 49, cycle: "month" }, k: null, r: "2026-11-18", a: true }, p_remind: true, p_account: KARTA,
    });
  });

  it("dzisiejsza data, zerowa cena i pusta nazwa odrzucone", async () => {
    for (const z of [{ next: "2026-11-17" }, { price: 0 }, { name: " " }]) expect([z, (await addSubscription({ ...wejscie, ...z })).ok]).toEqual([z, false]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rodzaj spoza opcji pola jest błędem, a nie pustym rodzajem", async () => {
    expect(await addSubscription({ ...wejscie, kindId: "nie ma" })).toEqual({ ok: false, message: BLAD });
    expect(await updateSubscription(SUB, { ...wejscie, kindId: "nie ma" })).toEqual({ ok: false, message: BLAD });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cofnięcie kasuje na stałe tylko wiersz modułu", async () => {
    expect((await undoAddSubscription(KARTA)).ok).toBe(false);
    expect(tabele.money_transactions.delete).not.toHaveBeenCalled();
    expect(tabele.page_rows.delete).not.toHaveBeenCalled();
    expect(await undoAddSubscription(SUB)).toEqual({ ok: true });
    expect(tabele.page_rows.delete).toHaveBeenCalled();
    expect(tabele.page_rows.eq).toHaveBeenCalledWith("block_id", "blok");
  });

  it("przełącznik na Dziś zapisuje się w profilu", async () => {
    expect(await setTodayRenewals(false)).toEqual({ ok: true });
    expect(tabele.profiles.update).toHaveBeenCalledWith({ today_show_renewals: false });
  });
});
