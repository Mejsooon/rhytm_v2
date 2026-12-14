import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, syncRenewals } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), revalidatePath: vi.fn(), syncRenewals: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./renewals-sync", () => ({ syncRenewals }));

import { importStatement, loadKnown, undoImport } from "./import-actions";
import { rowKey } from "./statement";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const uuid = (n: number) => `a1000000-0000-4000-8000-00000000000${n}`;
const [KARTA, OSOBISTE, JEDZENIE, OBCE, IMPORT] = [1, 2, 3, 4, 5].map(uuid);
type Wiersz = Parameters<typeof importStatement>[1][number];
const wiersz = (o: Partial<Wiersz> = {}): Wiersz => {
  const w = { date: "2026-11-16", amount: -1999, description: "Lidl", categoryId: JEDZENIE, transferAccountId: null, ...o };
  return { ...w, key: o.key ?? rowKey(w.date, w.amount, w.description) };
};
const wBazie = (o: Record<string, unknown> = {}) => ({
  kind: "expense", date: "2026-11-10", description: "Lidl", amount: 19.99, category_id: JEDZENIE, account_id: KARTA, to_account_id: null,
  renewal_date: null, import_key: null, deleted_at: null, ...o,
});

let tabele: Record<string, ReturnType<typeof fakeTable>>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  syncRenewals.mockResolvedValue({ ok: true });
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    money_accounts: fakeTable({ data: [{ id: KARTA }, { id: OSOBISTE }] }),
    money_categories: fakeTable({ data: [{ id: JEDZENIE }] }),
    money_transactions: fakeTable(),
  };
  from.mockImplementation((t: string) => tabele[t]);
});
afterEach(() => vi.useRealTimers());

describe("importStatement", () => {
  it("jeden zapis: minus to wydatek, plus to przychód, przelew w stronę zgodną ze znakiem", async () => {
    const w = await importStatement(KARTA, [
      wiersz(),
      wiersz({ amount: 90000, description: "Stypendium" }),
      wiersz({ amount: -30000, description: "Na konto", transferAccountId: OSOBISTE }),
      wiersz({ amount: 30000, description: "Z konta", transferAccountId: OSOBISTE, categoryId: null }),
    ], IMPORT);
    expect(w).toEqual({ ok: true, importId: IMPORT, count: 4 });
    const wspolne = { user_id: "u1", date: "2026-11-16", income_other: false, import_id: IMPORT };
    expect(tabele.money_transactions.insert.mock.calls).toEqual([
      [
        [
          { ...wspolne, kind: "expense", description: "Lidl", amount: 19.99, category_id: JEDZENIE, account_id: KARTA, to_account_id: null, import_key: "2026-11-16|-1999|lidl" },
          { ...wspolne, kind: "income", description: "Stypendium", amount: 900, category_id: null, account_id: KARTA, to_account_id: null, import_key: "2026-11-16|90000|stypendium" },
          { ...wspolne, kind: "transfer", description: "Na konto", amount: 300, category_id: null, account_id: KARTA, to_account_id: OSOBISTE, import_key: "2026-11-16|-30000|na konto" },
          { ...wspolne, kind: "transfer", description: "Z konta", amount: 300, category_id: null, account_id: OSOBISTE, to_account_id: KARTA, import_key: "2026-11-16|30000|z konta" },
        ],
      ],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
    expect(tabele.money_accounts.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabele.money_accounts.is).toHaveBeenCalledWith("archived_at", null);
    expect(tabele.money_categories.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(tabele.money_categories.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("jeden zły wiersz odrzuca cały import", async () => {
    const zle: Wiersz[][] = [
      [],
      Array.from({ length: 2001 }, () => wiersz()),
      [wiersz(), wiersz({ date: "2026-11-18" })],
      [wiersz({ date: "1999-12-31" })],
      [wiersz({ amount: 0 })],
      [wiersz({ amount: 10.5 })],
      [wiersz({ amount: 1_000_000_000 })],
      [wiersz({ description: " " })],
      [wiersz({ key: "inny" })],
      [wiersz({ categoryId: null })],
      [wiersz({ transferAccountId: KARTA })],
      // Konto i kategoria, których baza nie zwróciła: cudze, z archiwum albo usunięte
      [wiersz({ transferAccountId: OBCE })],
      [wiersz({ categoryId: OBCE })],
    ];
    for (const w of zle) expect([w.length, (await importStatement(KARTA, w, IMPORT)).ok]).toEqual([w.length, false]);
    expect((await importStatement(OBCE, [wiersz()], IMPORT)).ok).toBe(false);
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("najpierw zapisuje odnowienia, a bez nich nic", async () => {
    await importStatement(KARTA, [wiersz()], IMPORT);
    expect(syncRenewals).toHaveBeenCalledWith(expect.anything(), "u1", "2026-11-17");
    expect(syncRenewals.mock.invocationCallOrder[0]).toBeLessThan(tabele.money_transactions.insert.mock.invocationCallOrder[0]);
    tabele.money_transactions.insert.mockClear();
    syncRenewals.mockResolvedValue({ ok: false });
    expect(await importStatement(KARTA, [wiersz()], IMPORT)).toEqual({ ok: false, message: BLAD });
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("ponowny zapis tego samego podglądu nic nie dopisuje", async () => {
    tabele.money_transactions = fakeTable({ count: 2 });
    expect(await importStatement(KARTA, [wiersz()], IMPORT)).toEqual({ ok: true, importId: IMPORT, count: 2 });
    expect(tabele.money_transactions.eq.mock.calls).toEqual([["user_id", "u1"], ["import_id", IMPORT]]);
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
    // Ekran mógł się nie odświeżyć po zgubionej odpowiedzi
    expect(revalidatePath).toHaveBeenCalledWith("/pieniadze");
  });

  it("zły identyfikator importu i błąd sprawdzenia nic nie zapisują", async () => {
    expect(await importStatement(KARTA, [wiersz()], "x")).toEqual({ ok: false, message: BLAD });
    tabele.money_transactions = fakeTable({ error: { message: "sieć" } });
    expect(await importStatement(KARTA, [wiersz()], IMPORT)).toEqual({ ok: false, message: BLAD });
    expect(tabele.money_transactions.insert).not.toHaveBeenCalled();
  });

  it("cofnięcie usuwa na stałe cały import", async () => {
    expect(await undoImport("x")).toEqual({ ok: false, message: BLAD });
    expect(tabele.money_transactions.delete).not.toHaveBeenCalled();
    expect(await undoImport(OBCE)).toEqual({ ok: true });
    expect(tabele.money_transactions.delete).toHaveBeenCalled();
    expect(tabele.money_transactions.eq.mock.calls).toEqual([["user_id", "u1"], ["import_id", OBCE]]);
  });
});

describe("loadKnown", () => {
  it("płatności wyjazdów „poza Pieniędzmi” zna tylko, gdy przyszły z wyciągu", async () => {
    tabele.money_transactions = fakeTable({ pages: [[]] });
    await loadKnown("2026-11-01", "2026-11-17");
    expect(tabele.money_transactions.or).toHaveBeenCalledWith("outside.eq.false,import_key.not.is.null");
  });

  it("czyta stronami: zakres z zapasem 3 dni, dane z banku z tego zakresu i ostatnie kategorie", async () => {
    const strona = Array.from({ length: 1000 }, (_, i) => wBazie({ date: "2026-12-01", description: `Późniejsza ${i}`, category_id: null, kind: "income" }));
    tabele.money_transactions = fakeTable({
      pages: [
        strona,
        [
          wBazie({ date: "2026-11-13", description: "Netflix", renewal_date: "2026-11-13" }),
          wBazie({ date: "2026-11-07", description: "Usunięta", deleted_at: "2026-11-08", import_key: "2026-11-07|-1999|usunięta" }),
          // Data zmieniona po imporcie
          wBazie({ date: "2026-10-01", description: "Przesunięta", import_key: "2026-11-10|-1999|bank" }),
          wBazie({ date: "2026-09-09", description: "LIDL" }),
          wBazie({ date: "2026-09-08", description: "Lidl" }),
        ],
      ],
    });
    const w = await loadKnown("2026-11-10", "2026-11-10");
    expect(w.ok && w.known.map((k) => k.description)).toEqual(["Netflix", "Usunięta", "Przesunięta", "LIDL"]);
    expect(w.ok && w.known[0]).toEqual({
      kind: "expense", date: "2026-11-13", amount: 1999, description: "Netflix", accountId: KARTA, toAccountId: null,
      renewal: true, importKey: null, categoryId: JEDZENIE, deleted: false,
    });
    expect(w.ok && w.known[1].deleted).toBe(true);
    expect(tabele.money_transactions.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(tabele.money_transactions.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("zły zakres i błąd odczytu dają komunikat", async () => {
    expect((await loadKnown("2026-11-10", "x")).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
    tabele.money_transactions = fakeTable({ error: { message: "sieć" } });
    expect((await loadKnown("2026-11-10", "2026-11-10")).ok).toBe(false);
  });

  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(loadKnown("2026-11-10", "2026-11-10")).rejects.toThrow("REDIRECT:/logowanie");
  });
});
