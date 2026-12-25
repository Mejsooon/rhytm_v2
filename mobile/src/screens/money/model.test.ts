import { monthStats } from "@/features/money/model";

import { newDraft, draftOf, readDraft, type TxDraft, typeAmount } from "./form-model";
import { budgetsOf, chartOf, compareText, groupByDay, headline, historyOf, monthNumbers, paceText, paymentsOf, txRow } from "./model";
import { money, tx } from "./sample-money";

// Amounts have non-breaking spaces
const plain = (text: string | undefined) => text?.replace(/\u00a0/g, " ");
const draft = (over: Partial<TxDraft>) => ({ ...newDraft(money, "2026-11"), ...over });
const effect = (over: Partial<TxDraft>) => plain(readDraft(draft(over), money).effect?.text);
const find = (id: string) => money.txs.find((one) => one.id === id)!;
const stats = monthStats(money);

describe("typing an amount", () => {
  const type = (keys: string) => [...keys].reduce((text, key) => typeAmount(text, key as "1"), "");
  it("keeps it a proper amount", () => {
    expect(type("64,905")).toBe("64,90");
    expect(type(",5")).toBe("0,5");
    expect(type("007")).toBe("7");
    expect(type("1,2,3")).toBe("1,23");
    expect(type("12345678")).toBe("123456");
    expect(type("64<<")).toBe("");
  });
  it("reads one that ends with a comma", () => {
    expect(readDraft(draft({ amount: "64," }), money).cents).toBe(6400);
  });
});

describe("what a new entry changes", () => {
  it("counts what is left of the limit", () => {
    expect(effect({ amount: "64,90" })).toBe("Jedzenie i zakupy: zostanie 706,00 zł z 1 000 zł");
    expect(effect({ amount: "10", categoryId: "fun" })).toBe("Rozrywka: 26,00 zł ponad limit");
    expect(effect({ amount: "10", categoryId: "misc" })).toBe("Inne: bez limitu");
  });
  it("counts a trip against its own budget", () => {
    expect(effect({ amount: "20", categoryId: "trip" })).toBe("Lizbona: zostanie 1 600 zł z 3 000 zł");
    expect(effect({ amount: "20", categoryId: "trip", tripId: null })).toBe("Bez wyjazdu i bez limitu miesiąca.");
  });
  it("does not count an edited entry twice", () => {
    expect(plain(readDraft(draftOf(find("t3"), money), money).effect?.text)).toBe("Jedzenie i zakupy: zostanie 770,90 zł z 1 000 zł");
  });
  it("moves money between accounts and warns below zero", () => {
    const transfer = readDraft(draft({ kind: "transfer", amount: "400" }), money);
    expect(transfer.toId).toBe("savings");
    expect(transfer.sides.map(({ after }) => after)).toEqual([-7635, 492_000]);
    expect(transfer.effect).toEqual({ text: "Na koncie „Karta” zejdziesz poniżej zera.", isBad: true });
  });
});

describe("what is sent", () => {
  it("calls an entry without a description like its category", () => {
    expect(readDraft(draft({ amount: "5", description: "  " }), money).input).toMatchObject({ description: "Jedzenie i zakupy", amount: 500, tripId: null });
    expect(readDraft(draft({ kind: "income", amount: "5" }), money).input).toMatchObject({ description: "Przychód", categoryId: null });
  });
  it("keeps a refund negative", () => {
    const refund = tx({ id: "r", date: "2026-11-02", amount: -5000, categoryId: "trip", tripId: "lis" });
    expect(readDraft(draftOf(refund, money), money).input).toMatchObject({ amount: -5000, tripId: "lis" });
  });
  it("gives an entry added in a closed month its last day", () => {
    expect(newDraft(money, "2026-10").day).toBe("2026-10-31");
  });
});

it("says when an account does not count an entry yet", () => {
  expect(readDraft(draft({ amount: "5", day: "2026-08-20" }), money).hints).toEqual(["Sprzed salda startowego konta „Karta”, więc nie zmieni jego stanu."]);
  expect(readDraft(draft({ amount: "5" }), money).hints).toEqual([]);
});

it("keeps trips outside the limit of a day", () => {
  const { days } = chartOf(stats);
  expect(days[13]).toMatchObject({ fixed: 0, isOver: true });
  expect(plain(headline(money, stats, 13).value)).toBe("142,70 zł");
  expect(plain(headline(money, stats, 13).note)).toBe("Lidl 142,70 zł. Podróże poza limitem: 1 380,00 zł");
  expect(headline(money, stats, 17)).toMatchObject({ label: "Jutro", value: "przed Tobą" });
  expect(plain(paceText(money, stats).text)).toBe("281 zł mniej, niż zakłada plan");
});

it("draws a trip over the day and cuts one that is too high", () => {
  const { days, hasTrips } = chartOf(stats);
  expect(hasTrips).toBe(true);
  expect(days[13].isCut).toBe(true);
  expect(days[13].free + days[13].trips).toBeCloseTo(0.97);
  expect(chartOf(monthStats({ ...money, txs: money.txs.filter(({ categoryId }) => categoryId !== "trip") })).hasTrips).toBe(false);
});

it("compares a closed month with the one before", () => {
  const total = (month: string, kind: "income" | "expense", categoryId: string | null, sum: number) => ({ month, kind, categoryId, total: sum, n: 1 });
  const october = { ...money, month: "2026-10", totals: [total("2026-09", "income", null, 100_000), total("2026-09", "expense", "food", 20_000), total("2026-09", "expense", "trip", 90_000)], txs: [tx({ id: "a", date: "2026-10-05", kind: "income", amount: 110_000, categoryId: null }), tx({ id: "b", date: "2026-10-04", description: "Lidl", amount: 15_000 }), tx({ id: "c", date: "2026-10-03", amount: 50_000, categoryId: "fixed" })] };
  expect(compareText({ ...october, txs: october.txs.slice(0, 2) }, monthStats({ ...october, txs: october.txs.slice(0, 2) }))).toBe("Przychody o 10% wyższe, wydatki bez podróży o 25% niższe niż we wrześniu.");
  expect(compareText({ ...october, totals: [] }, monthStats(october))).toBeNull();
  expect(compareText(money, stats)).toBeNull();
  const biggest = monthNumbers(october, monthStats(october))[3];
  expect([plain(biggest.value), biggest.note]).toEqual(["150,00 zł", "Lidl, 04.10, bez stałych i podróży"]);
});

it("describes budgets by how much is left", () => {
  const { rows, note } = budgetsOf(money, stats);
  expect(note).toBe("2 z 3 w limicie");
  expect(rows.map((row) => plain(row.note))).toEqual(["zostało 771 zł", "43,00 zł do odnowień", "16 zł ponad limit", "Lizbona, 1 380 z 3 000 zł", "bez limitu"]);
});

it("groups entries by day without counting corrections", () => {
  const groups = groupByDay([...money.txs, tx({ id: "t7", date: "2026-11-10", amount: 100 })], money);
  expect(groups.map(({ title, sum }) => [title, plain(sum)])).toEqual([["Dziś", ""], ["Nd. 15.11", ""], ["Sob. 14.11", "−1 522,70 zł"], ["Czw. 12.11", ""], ["Wt. 10.11", "−1,00 zł"]]);
  expect(plain(txRow(find("t2"), money).detail)).toBe("Przychód, Konto osobiste");
});

it("lists renewals and unpaid bookings by date", () => {
  expect(paymentsOf(money, stats).map(({ name, detail, isSoon }) => [name, detail, isSoon])).toEqual([["Netflix", "jutro, co miesiąc", true], ["Lisboa Card", "za 23 dni, podróż", false]]);
});

it("compares a category with its limit of each month", () => {
  const bars = historyOf(money, money.categories[2]);
  expect(bars.map(({ name, isOver, isShown }) => [name, isOver, isShown])).toEqual([["wrzesień", false, false], ["październik", false, false], ["listopad", true, true]]);
});
