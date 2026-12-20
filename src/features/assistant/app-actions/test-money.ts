// The account in memory with some money, and what the database functions of that module do, for tests and the trial
import { FIELDS } from "@/features/money/test-data";
import { TODAY, uid, USER } from "../changes/test-plan";

import { type Account } from "./test-actions";

// One account at a time
let db: Account;
export type Row = Record<string, unknown>;
export const MONEY = ["money_transactions", "money_categories", "money_limits", "money_accounts", "money_settings", "money_subscriptions", "page_rows"];
export const [CARD, SAVINGS, OLD, FOOD, FUN, FIXED, OTHER, TRAVEL] = ["Karta", "Skarbonka", "Dawne", "Jedzenie", "Rozrywka", "Stale", "Inne", "Podroze"].map(uid);
export const account = (name: string, position: number, o: Row = {}): Row => ({ id: uid(name), user_id: USER, name, kind: "card", bank: "", start_amount: null, start_date: null, start_set_at: null, position, archived_at: null, deleted_at: null, created_at: "2026-11-01", ...o });
export const category = (name: string, color: string, position: number, system_key: string | null = null): Row => ({ id: uid(name), user_id: USER, name, color, system_key, position, deleted_at: null });
export const entry = (name: string, date: string, amount: number, o: Row = {}): Row => ({
  id: uid(name), user_id: USER, kind: "expense", date, description: name, amount, category_id: FOOD, income_other: false, account_id: CARD, to_account_id: null, trip_id: null, booking_id: null, outside: false,
  subscription_row_id: null, renewal_date: null, import_id: null, import_key: null, created_at: `${date}T10:00:00Z`, deleted_at: null, ...o,
});
export const byId = (table: string, id: string) => db.all(table).find((x) => x.id === id)!;
export const last = (table: string) => db.all(table).at(-1)!;

// Short ports of the functions in the migrations of Money
export function functions(): Record<string, (a: Row) => unknown> {
  const all = db.all;
  return {
    ensure_money: () => null,
    money_balances: () => all("money_accounts").filter((a) => a.start_amount !== null).map((a) => ({ account_id: a.id, balance: Number(a.start_amount) + all("money_transactions").filter((t) => t.account_id === a.id && !t.deleted_at).reduce((sum, t) => sum + (t.kind === "expense" ? -1 : 1) * Number(t.amount), 0) })),
    save_money_account: (a) => {
      const old = a.p_id ? byId("money_accounts", a.p_id as string) : null;
      const id = old?.id ?? crypto.randomUUID();
      const opening = { start_amount: a.p_balance, start_date: a.p_balance === null ? null : a.p_start_date, start_set_at: a.p_balance === null ? null : "2026-11-17T15:00:00Z" };
      const fields = { name: a.p_name, kind: a.p_kind, bank: a.p_bank };
      if (!old) all("money_accounts").push(account("x", 9, { id, ...fields, ...opening }));
      else {
        Object.assign(old, fields);
        if (a.p_balance !== null && old.start_amount === null) Object.assign(old, opening);
        else if (a.p_balance !== null) all("money_transactions").push(entry("x", a.p_today as string, Number(a.p_balance) - Number(old.start_amount), { id: crypto.randomUUID(), kind: "correction", description: "Korekta salda", category_id: null, account_id: id }));
      }
      if (a.p_default) all("money_settings")[0].default_account_id = id;
      return { id };
    },
    remove_money_account: ({ p_id }) => {
      const isUsed = all("money_transactions").some((t) => [t.account_id, t.to_account_id].includes(p_id));
      byId("money_accounts", p_id as string)[isUsed ? "archived_at" : "deleted_at"] = "2026-11-17T15:00:00Z";
      const settings = all("money_settings")[0];
      if (settings.default_account_id === p_id) settings.default_account_id = all("money_accounts").find((a) => !a.archived_at && !a.deleted_at)!.id;
      return { id: p_id };
    },
    save_money_category: (a) => {
      const id = a.p_id ?? crypto.randomUUID();
      if (!a.p_id) {
        const other = byId("money_categories", OTHER);
        other.position = Number(other.position) + 1;
        all("money_categories").push({ ...category("x", "", Number(other.position) - 1), id });
      }
      const row = byId("money_categories", id as string);
      Object.assign(row, { color: a.p_color }, row.system_key === null && { name: a.p_name });
      // The last entry counts; the same limit is not written again
      if (a.p_limit !== (all("money_limits").find((l) => l.category_id === id)?.amount ?? null)) all("money_limits").push({ category_id: id, user_id: USER, month: a.p_month, amount: a.p_limit });
      return { id };
    },
    delete_money_category: ({ p_id, p_to }) => {
      byId("money_categories", p_id as string).deleted_at = "2026-11-17T15:00:00Z";
      const moved = all("money_transactions").filter((t) => t.category_id === p_id);
      for (const t of moved) t.category_id = p_to;
      return moved.map((t) => t.id);
    },
    save_money_subscription: (a) => {
      const id = a.p_row ?? crypto.randomUUID();
      // As embedded in the read of the loader
      const link = { money_subscriptions: { account_id: a.p_account } };
      if (!a.p_row) all("page_rows").push(subscription("x", {}, { id }));
      const row = byId("page_rows", id as string);
      Object.assign(row, { values: { ...(row.values as object), ...(a.p_values as object) }, remind: a.p_remind, updated_at: new Date().toISOString() }, link);
      const known = all("money_subscriptions").find((s) => s.row_id === id);
      if (known) known.account_id = a.p_account;
      else all("money_subscriptions").push({ row_id: id, user_id: USER, account_id: a.p_account });
      return id;
    },
  };
}
export const subscription = (name: string, values: object, o: Row = {}): Row => ({ id: uid(name), block_id: uid("subs"), user_id: USER, values, position: 0, parent_id: null, body: [], body_version: 0, icon: "", remind: true, created_at: "2026-10-05", updated_at: "2026-10-05", deleted_at: null, money_subscriptions: { account_id: null }, ...o });

export function seedMoneyAccount(target: Account): void {
  db = target;
  const { rpc } = db.client;
  db.client.rpc = async (name, args) => {
    const own = functions()[name];
    return own ? { data: structuredClone(own(args as Row)) as object, error: null } : rpc(name, args);
  };
  Object.assign(db.tables, {
    money_accounts: [account("Karta", 0, { start_amount: 500, start_date: "2026-11-01", start_set_at: "2026-11-01T10:00:00Z" }), account("Skarbonka", 1, { kind: "savings" }), account("Dawne", 2, { archived_at: "2026-10-01" })],
    money_categories: [category("Jedzenie", "#3f7350", 0), category("Rozrywka", "#b45309", 1), category("Stale", "#a16207", 2, "fixed"), category("Inne", "#71717a", 4, "other"), category("Podroze", "#0e7490", 3, "trip")],
    money_limits: [{ category_id: FOOD, user_id: USER, month: "2026-10-01", amount: 900 }],
    money_settings: [{ user_id: USER, default_account_id: CARD, renewals_from: TODAY }],
    money_subscriptions: [],
    money_transactions: [entry("Biedronka", "2026-11-16", 86.4), entry("Kino", "2026-11-10", 38, { category_id: FUN }), entry("Koncert", "2026-09-10", 120, { category_id: FUN, deleted_at: "2026-11-01" })],
    trips: [{ id: uid("Lizbona"), user_id: USER, title: "Lizbona", in_money: true, start_date: "2027-02-12", deleted_at: null }],
    pages: [{ id: uid("page"), user_id: USER, template_key: "subscriptions", is_system: true, hidden: false, deleted_at: null, "page_blocks.type": "table", page_blocks: [{ id: uid("subs"), page_fields: FIELDS.map((f) => ({ ...f, is_title: f.isTitle })) }] }],
    page_rows: [subscription("Netflix", { n: "Netflix", p: { amount: 43, cycle: "month" }, r: "2026-11-30", k: "Rozrywka", a: true })],
  });
}
