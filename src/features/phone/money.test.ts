import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { loadMoney, readTransactions } from "@/features/money/load-money";
import { tripMoneyData } from "@/features/money/test-data";
import { loadSubscriptions, type SubscriptionsData } from "@/features/money/subscriptions";
import { updateField } from "@/features/pages/actions";
import type { Database } from "@/types/database";
import { loadMonthTransactions, loadPhoneMoney, MOST_FOUND, searchPhoneMoney, showRenewals } from "./money";

vi.mock("server-only", () => ({}));
vi.mock("@/features/money/load-money", () => ({ loadMoney: vi.fn(), readTransactions: vi.fn() }));
vi.mock("@/features/calendar/settings-actions", () => ({ saveCalendarSettings: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/features/pages/actions", () => ({ updateField: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/features/money/subscriptions", async (original) => ({ ...(await original<object>()), loadSubscriptions: vi.fn() }));

const data = tripMoneyData();
const rows: Record<string, object[]> = { money_categories: data.categories, trips: data.trips };
const answering = (error: object | null = null) => ({ from: (table: string) => ({ select: () => ({ eq: () => ({ is: async () => ({ data: error ? null : rows[table], error }), maybeSingle: async () => ({ data: { timezone: "Europe/Lisbon" }, error }) }) }) }) }) as unknown as SupabaseClient<Database>;
const found = async (query: string) => (await searchPhoneMoney(answering(), "u", query)).txs.map(({ description }) => description);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadMoney).mockResolvedValue(data);
  vi.mocked(readTransactions).mockResolvedValue(data.txs);
});

it("sends subscriptions once, without the rows of their page", async () => {
  const month = await loadPhoneMoney(answering(), "u", "2026-10");
  expect(vi.mocked(loadMoney).mock.lastCall?.[2]).toBe("2026-10");
  expect(month.subs.rows).toEqual([]);
  expect(month.subs.subs).toEqual(data.subs.subs);
  expect(month.timezone).toBe("Europe/Lisbon");
});

it("reads the transactions of one month", async () => {
  await loadMonthTransactions(answering(), "u", "2026-02");
  expect(vi.mocked(readTransactions).mock.lastCall?.slice(1)).toEqual(["u", { from: "2026-02-01", to: "2026-02-28" }]);
});

it("finds by the description, the category and the trip, also without Polish letters", async () => {
  expect(await found("zabka")).toEqual(["Żabka"]);
  expect(await found("Rozrywka")).toEqual(["Kino, Diuna", "Pizza ze znajomymi", "Escape room"]);
  expect(await found("lizbona")).toContain("Karta SIM");
  expect(await found("rower")).toEqual([]);
});

it("says when there are more than it sends", async () => {
  vi.mocked(readTransactions).mockResolvedValue(Array.from({ length: MOST_FOUND + 1 }, () => data.txs[0]));
  expect(await searchPhoneMoney(answering(), "u", "biedronka")).toMatchObject({ isCut: true, txs: { length: MOST_FOUND } });
});

it("fails when the categories cannot be read", async () => {
  await expect(searchPhoneMoney(answering({ message: "off" }), "u", "lidl")).rejects.toThrow("off");
});

it("shows renewals again also when their column was hidden", async () => {
  const field = { id: "f", name: "Odnowienie", type: "renewal", config: { system: true, show_in_calendar: false }, position: 0, isTitle: false };
  vi.mocked(loadSubscriptions).mockResolvedValue({ fields: [field] } as unknown as SubscriptionsData);
  expect(await showRenewals(answering(), "u", true)).toEqual({ ok: true });
  expect(updateField).toHaveBeenCalledWith("f", { config: { system: true, show_in_calendar: true } });
  expect(saveCalendarSettings).toHaveBeenCalledWith({ showRenewals: true });

  vi.mocked(updateField).mockResolvedValue({ ok: false, message: "off" });
  expect(await showRenewals(answering(), "u", true)).toEqual({ ok: false, message: "off" });
  expect(saveCalendarSettings).toHaveBeenCalledTimes(1);

  await showRenewals(answering(), "u", false);
  expect(saveCalendarSettings).toHaveBeenLastCalledWith({ showRenewals: false });
});
