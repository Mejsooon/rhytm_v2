import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { FRI, NOW, TODAY, uid } from "../changes/test-plan";
import { refOf } from "./core";
import { money } from "./money";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";
import { account, byId, CARD, category, entry, FIXED, FOOD, FUN, last, MONEY, OLD, OTHER, SAVINGS, seedMoneyAccount, subscription, TRAVEL } from "./test-money";

let db: Account;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  seedMoneyAccount(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

// Carries it out, looks at the result, and everything goes back
async function roundTrip(name: string, input: object, look: () => void) {
  const before = tables(db, ...MONEY);
  const { planned, undo } = await carryOut(db, name, input);
  look();
  expect(tables(db, ...MONEY)).not.toEqual(before);
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...MONEY)).toEqual(before);
  return planned;
}

describe("money for the agent", () => {
  it("no account number leaves the app, whatever stands between its digits", async () => {
    byId("money_transactions", uid("Kino")).description = "Zwrot 12\u00a03456  7890\t1234–5678 9012";
    const list = async () => (await money.list(envOf(db), {})).join("\n");
    expect(await list()).toContain("„Zwrot …”");
    byId("money_transactions", uid("Kino")).description = "Kino 2026-11-14 18:30";
    expect(await list()).toContain("„Kino 2026-11-14 18:30”");
  });

  it("tells when it lists the title of a transfer that came in from the bank", async () => {
    const onOutsideText = vi.fn();
    await money.list({ ...envOf(db), onOutsideText }, {});
    expect(onOutsideText).not.toHaveBeenCalled();
    Object.assign(byId("money_transactions", uid("Kino")), { kind: "income", import_id: uid("import") });
    await money.list({ ...envOf(db), onOutsideText }, {});
    expect(onOutsideText).toHaveBeenCalled();
  });

  it("adds an expense, an income and a transfer", async () => {
    const planned = await roundTrip("save_transaction", { amount: 24.5, name: "Lidl", category: "jedzenie" }, () => expect(last("money_transactions")).toMatchObject({ kind: "expense", amount: 24.5, date: TODAY, category_id: FOOD, account_id: CARD }));
    expect(planned.card.rows[0]).toEqual(["Lidl", "", "wydatek · 24,50 zł · Jedzenie · dziś · Karta"]);
    await roundTrip("save_transaction", { kind: "income", amount: 900, name: "Stypendium", date: "2026-11-15" }, () => expect(last("money_transactions")).toMatchObject({ kind: "income", amount: 900, category_id: null }));
    await roundTrip("save_transaction", { kind: "transfer", amount: 300, to_account: refOf(SAVINGS) }, () => expect(last("money_transactions")).toMatchObject({ kind: "transfer", account_id: CARD, to_account_id: SAVINGS }));
    await roundTrip("save_transaction", { amount: 50, name: "Karta SIM", trip: "Lizbona" }, () => expect(last("money_transactions")).toMatchObject({ category_id: TRAVEL, trip_id: uid("Lizbona") }));
  });

  it("changes only the given fields of an entry", async () => {
    await roundTrip("save_transaction", { id: refOf(uid("Biedronka")), amount: 90, category: "Rozrywka" }, () => expect(byId("money_transactions", uid("Biedronka"))).toMatchObject({ amount: 90, category_id: FUN, date: "2026-11-16", description: "Biedronka" }));
  });

  it("deletes entries after a click", async () => {
    const ids = [refOf(uid("Biedronka")), refOf(uid("Kino"))];
    expect(await plan(db, "delete_transaction", { ids })).toMatchObject({ needsClick: true, card: { rows: [["2 wpisy", expect.stringContaining("Kino 38 zł"), ""]] } });
    await roundTrip("delete_transaction", { ids }, () => expect(db.all("money_transactions").every((t) => t.deleted_at)).toBe(true));
  });

  it("adds a category with a limit, changes one and deletes one with its entries moved", async () => {
    await roundTrip("save_category", { name: "Zwierzęta", limit: 200 }, () => {
      expect(last("money_categories")).toMatchObject({ name: "Zwierzęta", position: 4 });
      expect(last("money_limits")).toMatchObject({ amount: 200, month: "2026-11-01" });
    });
    await roundTrip("save_category", { id: refOf(FOOD), color: "szary" }, () => expect(byId("money_categories", FOOD)).toMatchObject({ name: "Jedzenie", color: "#71717a" }));
    await roundTrip("save_category", { id: refOf(FOOD), limit: 0 }, () => expect(last("money_limits")).toMatchObject({ category_id: FOOD, month: "2026-11-01", amount: null }));
    await roundTrip("delete_category", { id: refOf(FUN), to: "Inne" }, () => expect(db.all("money_transactions").filter((t) => t.category_id === OTHER)).toHaveLength(2));
  });

  it("adds an account, corrects a balance, changes the default one, archives and restores", async () => {
    await roundTrip("save_account", { name: "Portfel", kind: "cash", balance: 120, default: true }, () => expect(db.all("money_settings")[0].default_account_id).toBe(last("money_accounts").id));
    await roundTrip("save_account", { id: refOf(CARD), balance: 410 }, () => expect(last("money_transactions")).toMatchObject({ kind: "correction", amount: -90 }));
    await roundTrip("save_account", { id: refOf(SAVINGS), balance: 1000, balance_date: "2026-11-02" }, () => expect(byId("money_accounts", SAVINGS)).toMatchObject({ name: "Skarbonka", start_amount: 1000, start_date: "2026-11-02" }));
    await roundTrip("delete_account", { id: refOf(CARD) }, () => {
      expect(byId("money_accounts", CARD).archived_at).not.toBeNull();
      expect(db.all("money_settings")[0].default_account_id).toBe(SAVINGS);
    });
    await roundTrip("restore_account", { id: refOf(OLD) }, () => expect(byId("money_accounts", OLD).archived_at).toBeNull());
  });

  it("adds, changes, pauses and deletes a subscription", async () => {
    const netflix = refOf(uid("Netflix"));
    await roundTrip("save_subscription", { name: "Spotify", price: 23.99, next: FRI, kind: "rozrywka", account: "Skarbonka", active: false }, () => {
      expect(last("page_rows")).toMatchObject({ values: { n: "Spotify", p: { amount: 23.99, cycle: "month" }, r: FRI, k: "Rozrywka", a: false } });
      expect(last("money_subscriptions")).toMatchObject({ account_id: SAVINGS });
    });
    await roundTrip("save_subscription", { id: netflix, price: 49 }, () => expect(byId("page_rows", uid("Netflix")).values).toMatchObject({ n: "Netflix", p: { amount: 49, cycle: "month" }, r: "2026-11-30", a: true }));
    await roundTrip("save_subscription", { id: netflix, active: false }, () => expect(byId("page_rows", uid("Netflix")).values).toMatchObject({ a: false }));
    await roundTrip("delete_subscription", { id: netflix }, () => expect(byId("page_rows", uid("Netflix")).deleted_at).not.toBeNull());
  });

  it("says what is wrong", async () => {
    const refused = (name: string, input: object, reason: RegExp) => expect(plan(db, name, input)).rejects.toThrow(reason);
    await refused("save_transaction", { amount: 10, name: "Coś" }, /Kategorie: „Jedzenie”/);
    await refused("save_transaction", { amount: 10, name: "Coś", category: "Paliwo" }, /Nie wiadomo, o co chodzi: „Paliwo”/);
    await refused("save_transaction", { amount: 10, name: "Coś", category: "Jedzenie", date: FRI }, /przyszłości/);
    await refused("save_transaction", { amount: 10, name: "Coś", category: "Jedzenie", account: "Dawne" }, /Konta: „Karta”, „Skarbonka”/);
    await refused("save_transaction", { kind: "transfer", amount: 10 }, /dwóch różnych kont/);
    await refused("save_transaction", { id: refOf(uid("Koncert")), amount: 10 }, /Nie ma takiej rzeczy/);
    await refused("save_category", { name: "jedzenie" }, /już jest/);
    await refused("save_category", { id: refOf(TRAVEL), limit: 100 }, /budżet wyjazdu/);
    await refused("delete_category", { id: refOf(FIXED), to: "Inne" }, /nie można usunąć/);
    await refused("delete_category", { id: refOf(FUN), to: "Stale" }, /Wpisy mogą przejść/);
    await refused("save_subscription", { name: "X", price: 10, next: TODAY }, /od jutra/);
    byId("money_accounts", SAVINGS).archived_at = "2026-11-01";
    await refused("delete_account", { id: refOf(CARD) }, /ostatnie konto/);
  });

  it("lists things with references, older entries by name, and never an account number", async () => {
    const lines = await money.list(envOf(db), {});
    expect(lines).toEqual(
      expect.arrayContaining([
        `${refOf(uid("Biedronka"))} 2026-11-16 wydatek „Biedronka” 86,40 zł, Jedzenie, Karta`,
        `${refOf(CARD)} konto „Karta” (karta, domyślne), saldo 375,60 zł`,
        `${refOf(FOOD)} kategoria wydatków „Jedzenie”, limit 900 zł`,
        `${refOf(uid("Netflix"))} subskrypcja „Netflix”: 43 zł co miesiąc, odnowienie 2026-11-30, Rozrywka`,
      ]),
    );
    const transfer = entry("Dawny", "2026-01-05", 10, { description: "Przelew 00 1111 2222 3333 4444 5555 6666" });
    db.all("money_transactions").push(transfer);
    const [found] = await money.list(envOf(db), { name: "przelew" });
    expect(found).toContain("„Przelew …”");
    expect(await money.list(envOf(db), { from: "2026-11-10", to: "2026-11-10" })).toEqual([expect.stringContaining("Kino")]);
  });
});
