import { describe, expect, it } from "vitest";

import type { Kpi } from "@/components/kpi-row";
import { categoryColor, formatMoney, limitOn, monthKpis, monthStats, parseAmount, subsKpis, upcomingPayments, type MoneyData, type Tx } from "./model";
import { readSubscriptions } from "./subscriptions";
import { moneyData, FIELDS, TIME_ZONE, SUB_ROWS, sumByMonth, tripMoneyData, row } from "./test-data";

const t = (s: string) => s.replace(/ /g, " ");
const cards = (r: Kpi[]) => r.map((x) => t(`${x.name}: ${x.value} | ${x.text}`));
const tipRows = (r: Kpi) => (r.tip?.rows ?? []).map(([k, v]) => t(`${k}: ${v}`));
const tx = (o: Partial<Tx>): Tx => ({
  id: "x",
  kind: "expense",
  date: "2026-11-17",
  description: "Test",
  amount: 1000,
  categoryId: "food",
  incomeOther: false,
  accountId: "card",
  toAccountId: null,
  tripId: null,
  bookingId: null,
  renewal: false,
  imported: false,
  createdAt: "2026-11-17T13:00:00+00:00",
  ...o,
});
const withStats = (d: MoneyData) => ({ d, s: monthStats(d) });
const emptyMonth = (o: Partial<MoneyData> = {}) => moneyData("2026-11", { txs: [], totals: [], limits: [], subs: { ...moneyData().subs, subs: [] }, ...o });

describe("amounts", () => {
  it("formatMoney: minus, thousands and a non-breaking space", () => {
    expect(formatMoney(-123456, "zł")).toBe("−1 234,56 zł");
    expect(formatMoney(123450, "€", 0)).toBe("1 235 €");
    expect(formatMoney(-40, "zł", 0)).toBe("0 zł");
  });

  it("parseAmount", () => {
    expect(["1 234,5", "1 234,56", "-12.50", "−3", "0", "19,99"].map(parseAmount)).toEqual([123450, 123456, -1250, -300, 0, 1999]);
    expect(["1e3", "", "1,234", "abc", "-", "1.234,56"].map(parseAmount)).toEqual([null, null, null, null, null, null]);
  });
});

describe("monthStats", () => {
  it("November: 97213 left, 112787 spent, fixed 34397 of 41696, daily limit 5733, 83 PLN under the plan, 5 of 6 within the limit", () => {
    const { s } = withStats(moneyData());
    expect(s).toMatchObject({ past: false, day: 17, days: 30, daysLeft: 13, income: 210000, spent: 112787, left: 97213, fixedPaid: 34397, fixedLeft: 7299, limitSum: 213696, paced: 112787, dayLimit: 5733 });
    expect(s.byCategory.find((c) => c.category.id === "fixed")).toMatchObject({ spent: 34397, n: 6, limit: 41696, auto: true });
    expect(Math.round((s.pace ?? 0) / 100)).toBe(83);
    expect(s.byCategory.filter((c) => c.limit !== null)).toHaveLength(6);
    expect(s.over.map((o) => [o.category.name, o.by])).toEqual([["Rozrywka", 1600]]);
    expect(s.perDay[4]).toMatchObject({ day: 5, free: 2450, fixed: 9900, noLimit: 0 });
    expect(s.perDay[4].txs.map((x) => x.description)).toEqual(["Claude Pro", "Żabka"]);
  });

  it("October closed: 17714 left, fun over by 2700", () => {
    const { s } = withStats(moneyData("2026-10"));
    expect(s).toMatchObject({ past: true, day: 31, days: 31, daysLeft: 0, income: 187500, spent: 169786, left: 17714, fixedPaid: 41696, fixedLeft: 0 });
    expect(s.expected).toBe(s.limitSum);
    expect(Math.round((s.pace ?? 0) / 100)).toBe(439);
    expect(s.over.map((o) => [o.category.name, o.by])).toEqual([["Rozrywka", 2700]]);
  });

  it("changing a limit in November leaves October alone", () => {
    const { limits } = moneyData();
    expect([limitOn(limits, "food", "2026-10"), limitOn(limits, "food", "2026-11"), limitOn(limits, "food", "2027-03")]).toEqual([95000, 100000, 100000]);
    expect(limitOn(limits, "food", "2026-08")).toBeNull();
    const without = [...limits.filter((l) => l.categoryId !== "food" || l.month !== "2026-11"), { categoryId: "food", month: "2026-11", amount: null }];
    expect([limitOn(without, "food", "2026-10"), limitOn(without, "food", "2026-11")]).toEqual([95000, null]);
  });

  it("a transfer and a correction do not count as expenses", () => {
    const d = moneyData();
    const { s } = withStats({
      ...d,
      txs: [tx({ kind: "transfer", categoryId: null, toAccountId: "personal" }), tx({ kind: "correction", categoryId: null, amount: -5000 }), ...d.txs],
    });
    expect(s).toMatchObject({ income: 210000, spent: 112787 });
    expect(s.perDay[16].txs).toHaveLength(1);
  });

  it("a manual limit of fixed payments beats the automatic one", () => {
    const d = moneyData();
    const { s } = withStats({ ...d, limits: [...d.limits, { categoryId: "fixed", month: "2026-11", amount: 30000 }] });
    expect(s.byCategory.find((c) => c.category.id === "fixed")).toMatchObject({ limit: 30000, auto: false });
    expect(s.over.map((o) => o.by)).toEqual([4397, 1600]);
    expect(s.dayLimit).toBe(5733);
  });

  it("a category without a limit: in expenses and the bar, outside the pace and the daily limit", () => {
    const d = moneyData();
    const { s } = withStats({ ...d, txs: [tx({ categoryId: "misc", amount: 9000 }), ...d.txs] });
    expect(s).toMatchObject({ spent: 121787, paced: 112787, dayLimit: 5733 });
    expect(s.perDay[16]).toMatchObject({ free: 17640, noLimit: 9000 });
  });

  it("the last day of the month: no daily amount, today's renewal among the paid ones", () => {
    const today = "2026-11-30";
    const subs = readSubscriptions(FIELDS, [row("z", { n: "Hosting", p: { amount: 20, cycle: "month" }, r: today, a: true })], today, TIME_ZONE);
    const d = moneyData("2026-11", { today, subs: { ...moneyData().subs, subs } });
    const { s } = withStats({ ...d, txs: [tx({ date: today, description: "Hosting", amount: 2000, categoryId: "fixed", renewal: true }), ...d.txs] });
    expect(s).toMatchObject({ day: 30, daysLeft: 0, left: 95213, fixedPaid: 36397, fixedLeft: 0 });
    expect(s.expected).toBe(s.limitSum);
    expect(s.byCategory.find((c) => c.category.id === "fixed")?.limit).toBe(36397);
    expect(cards(monthKpis(d, s))[0]).toBe("Zostało do wydania: 952,13 zł | ostatni dzień miesiąca");
  });

  it("an empty month: zeros and dashes, no NaN", () => {
    for (const d of [emptyMonth(), emptyMonth({ month: "2026-10" })]) {
      const { s } = withStats(d);
      expect(s).toMatchObject({ income: 0, spent: 0, left: 0, limitSum: 0, expected: null, pace: null, dayLimit: null, over: [] });
      const texts = JSON.stringify([monthKpis(d, s), subsKpis(d, s)]);
      expect(texts).not.toMatch(/NaN|Infinity|undefined|tempo|limit|Zostaje z przychodów/i);
      expect(monthKpis(d, s).some((r) => r.tri)).toBe(false);
    }
  });
});

describe("month tiles", () => {
  it("current: four tiles from the mockup, the dropped ones in the tooltips", () => {
    const { d, s } = withStats(moneyData());
    const r = monthKpis(d, s);
    expect(cards(r)).toEqual([
      "Zostało do wydania: 972,13 zł | ok. 75 zł dziennie przez 13 dni",
      "Przychody w listopadzie: 2 100 zł | 2 wpływy",
      "Wydatki w listopadzie: 1 128 zł | zgodnie z planem",
      "Następna płatność: 43,00 zł | Netflix, jutro",
    ]);
    expect(tipRows(r[0])).toEqual([
      "Przychody: 2 100,00 zł",
      "Minus wydane: 1 127,87 zł",
      "Zostaje z przychodów: 46%",
      "Odnowienia do 30.11: 72,99 zł",
      "Po odnowieniach zostaje: 899,14 zł",
    ]);
    expect(tipRows(r[1])).toEqual(["Stypendium (15.11): 900 zł", "Zlecenie Framer (10.11): 1 200 zł"]);
    expect(tipRows(r[2])).toEqual([
      "Dokładnie: 1 127,87 zł",
      "Dziennie bez podróży: 66 zł",
      "Wydatków: 16",
      "W tym stałe płatności: 343,97 zł",
      "Plan na 17 dni: 1 211 zł",
      "Zapas do planu: 83 zł",
    ]);
    expect(tipRows(r[3])).toEqual(["Płatność: Netflix", "Termin: 18.11", "Z konta: Karta"]);
    expect(r[1].tri).toMatchObject({ dir: "up", h: "+12% więcej niż w październiku" });
    expect(t(r[1].tri?.d ?? "")).toBe("W listopadzie 2 100 zł, w październiku 1 875 zł.");
    expect(r[2].tri).toBeUndefined();
    expect(r.map((x) => x.tone)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("a pace faster than the plan: a badge instead of \"zgodnie z planem\"", () => {
    const b = moneyData();
    const { d, s } = withStats({ ...b, txs: [tx({ amount: 20000 }), ...b.txs] });
    const spent = monthKpis(d, s)[2];
    expect(spent.text).toBe("szybciej niż w planie");
    expect(spent.tri?.dir).toBe("dn");
    expect(t(`${spent.tri?.h} ${spent.tri?.d}`)).toBe("Tempo o 117 zł szybsze niż plan W kategoriach z limitem wydane 1 328 zł, plan na 17 dni to 1 211 zł.");
    expect(tipRows(spent).at(-1)).toBe("Ponad plan: 117 zł");
  });

  it("without limits the spending tile says the daily amount", () => {
    const { d, s } = withStats(moneyData("2026-11", { limits: [] }));
    expect(cards(monthKpis(d, s))[2]).toBe("Wydatki w listopadzie: 1 128 zł | 66 zł dziennie bez podróży");
  });

  it("a balance below zero is red", () => {
    const b = moneyData();
    const { d, s } = withStats({ ...b, txs: [tx({ amount: 200000 }), ...b.txs] });
    expect(monthKpis(d, s)[0].tone).toBe("down");
  });

  it("closed: the second set from the mockup", () => {
    const { d, s } = withStats(moneyData("2026-10"));
    const r = monthKpis(d, s);
    expect(cards(r)).toEqual([
      "Zostało na koniec miesiąca: 177,14 zł | z 1 875 zł przychodów",
      "Przychody w październiku: 1 875 zł | 2 wpływy",
      "Wydatki w październiku: 1 698 zł | w limitach",
      "Największy wydatek: 156,20 zł | Lidl, 09.10",
    ]);
    expect(tipRows(r[2])).toContain("W tym stałe płatności: 416,96 zł");
    expect(tipRows(r[3])).toEqual(["Kategoria: Jedzenie i zakupy"]);
    expect([r[1].tri?.h, r[1].tri?.dir]).toEqual(["−6% mniej niż we wrześniu", "dn"]);
    expect([r[2].tri?.h, r[2].tri?.dir]).toEqual(["+27% więcej niż we wrześniu", "dn"]);
  });

  it("no badge without data from the previous month", () => {
    const b = moneyData("2026-10");
    const { d, s } = withStats({ ...b, totals: sumByMonth(b.txs) });
    expect(monthKpis(d, s).some((r) => r.tri)).toBe(false);
  });

  it("a payment from an archived account shows the default one", () => {
    const b = moneyData();
    const subs = b.subs.subs.map((x) => (x.name === "Netflix" ? { ...x, accountId: "personal" } : x));
    const personalAccount = { ...b, subs: { ...b.subs, subs } };
    expect(tipRows(monthKpis(personalAccount, monthStats(personalAccount))[3]).at(-1)).toBe("Z konta: Konto osobiste");
    const archivedAccount = { ...personalAccount, accounts: b.accounts.map((a) => (a.id === "personal" ? { ...a, archived: true } : a)) };
    expect(tipRows(monthKpis(archivedAccount, monthStats(archivedAccount))[3]).at(-1)).toBe("Z konta: Karta");
  });
});

describe("category colors", () => {
  it("a stored color shows as its pastel, an unknown one as it is", () => {
    expect(categoryColor("#2643a8")).toBe("#b2aad3");
    expect(categoryColor("#6366f1")).toBe("#9fb1cb");
    expect(categoryColor("#15803d")).toBe("#15803d");
  });
});

describe("trips", () => {
  it("November from the mockup: trips in \"Wydane\" and separately in the bars, outside the daily limit and the pace; savings return to \"Zostało\"", () => {
    const { d, s } = withStats(tripMoneyData());
    expect(s).toMatchObject({ spent: 289687, trips: 176900, fromSavings: 168000, left: 88313, paced: 112787, dayLimit: 5733, limitSum: 213696 });
    expect(Math.round((s.pace ?? 0) / 100)).toBe(83);
    expect(s.trip).toMatchObject({ title: "Lizbona", paid: 176900, budget: 300000 });
    expect(s.perDay[13]).toMatchObject({ free: 14270, fixed: 0, trips: 173000, noLimit: 0 });
    expect(s.perDay[13].txs).toHaveLength(4);
    const r = monthKpis(d, s);
    expect(cards(r)).toEqual([
      "Zostało do wydania: 883,13 zł | ok. 68 zł dziennie przez 13 dni",
      "Przychody w listopadzie: 2 100 zł | 2 wpływy",
      "Wydatki w listopadzie: 2 897 zł | zgodnie z planem",
      "Następna płatność: 43,00 zł | Netflix, jutro",
    ]);
    expect(tipRows(r[0])).toContain("Opłacone z oszczędności: +1 680,00 zł");
    expect(tipRows(r[2])).toContain("W tym podróże: 1 769,00 zł");
    expect(tipRows(r[2])).toContain("Dziennie bez podróży: 66 zł");
    expect(tipRows(subsKpis(d, s)[2]).at(-1)).toBe("Udział w wydatkach bez podróży: 30,5%");
  });

  it("October: comparison, share of fixed payments and the largest expense without trips", () => {
    const { d, s } = withStats(tripMoneyData("2026-10"));
    expect(s).toMatchObject({ spent: 255786, trips: 86000, fromSavings: 86000, left: 17714 });
    expect(s.trip?.title).toBe("Gdańsk");
    const r = monthKpis(d, s);
    expect(cards(r).slice(2)).toEqual(["Wydatki w październiku: 2 558 zł | w limitach", "Największy wydatek: 156,20 zł | Lidl, 09.10"]);
    expect(tipRows(r[2])).toContain("Dziennie bez podróży: 55 zł");
    expect(r[2].tri?.h).toBe("+27% więcej niż we wrześniu");
  });

  it("the previous month is compared without trips too", () => {
    const b = moneyData("2026-10");
    const trend = monthKpis(b, monthStats(b))[2].tri;
    const d = { ...b, totals: [...b.totals, { month: "2026-09", kind: "expense" as const, categoryId: "trip", total: 500000, n: 1 }] };
    expect(monthKpis(d, monthStats(d))[2].tri).toEqual(trend);
  });

  it("a difference below half a percent is \"=\"", () => {
    const b = moneyData();
    const d = { ...b, txs: b.txs.map((x) => (x.description === "Stypendium" ? { ...x, amount: 67900 } : x)) };
    expect(monthKpis(d, monthStats(d))[1].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w październiku" });
  });

  it("a refund lowers \"Wydane\", and a refund to savings does not change \"Zostało\"", () => {
    const b = moneyData();
    const refund = { kind: "expense" as const, categoryId: "trip", amount: -30000, tripId: "lis", bookingId: "casa" };
    expect(withStats({ ...b, txs: [tx(refund), ...b.txs] }).s).toMatchObject({ spent: 82787, trips: -30000, left: 127213 });
    expect(withStats({ ...b, txs: [tx({ ...refund, accountId: "savings" }), ...b.txs] }).s).toMatchObject({ spent: 82787, fromSavings: -30000, left: 97213 });
  });

  it("an expense from savings in a regular category also returns to \"Zostało\" but counts towards the limit", () => {
    const b = moneyData();
    const { s } = withStats({ ...b, txs: [tx({ amount: 10000, accountId: "savings" }), ...b.txs] });
    expect(s).toMatchObject({ spent: 122787, fromSavings: 10000, left: 97213, paced: 122787 });
  });

  it("an old limit of the \"Podróże\" category has no effect", () => {
    const b = tripMoneyData();
    const { s } = withStats({ ...b, limits: [...b.limits, { categoryId: "trip", month: "2026-09", amount: 10000 }] });
    expect(s).toMatchObject({ limitSum: 213696, dayLimit: 5733 });
    expect(s.over.map((o) => o.category.name)).toEqual(["Rozrywka"]);
  });

  it("upcoming payments: renewals and bookings together, by date; a booking can be next", () => {
    const d = tripMoneyData();
    expect(upcomingPayments(d).map((p) => [p.name, p.days])).toEqual([
      ["Netflix", 1], ["YouTube Premium", 7], ["Siłownia — karnet", 14], ["Spotify", 15], ["Claude Pro", 18], ["GitHub Copilot", 21],
      ["Lisboa Card", 23], ["Google One 2 TB", 25], ["iCloud+", 28],
    ]);
    const b = { ...d, subs: { ...d.subs, subs: [] } };
    const next = monthKpis(b, monthStats(b))[3];
    expect(cards([next])).toEqual(["Następna płatność: 200,00 zł | Lisboa Card, za 23 dni"]);
    expect(tipRows(next).at(-1)).toBe("Wyjazd: Lizbona");
  });
});

describe("subscription tiles", () => {
  it("four tiles from the mockup, the dropped ones in the tooltips", () => {
    const { d, s } = withStats(moneyData());
    const r = subsKpis(d, s);
    expect(cards(r)).toEqual([
      "Koszt miesięczny: 517,79 zł | 12 aktywnych subskrypcji",
      "Koszt roczny: 6 214 zł | przy obecnych cenach",
      "Do zapłaty w listopadzie: 72,99 zł | 2 odnowienia do 30.11",
      "Następne odnowienie: Netflix | jutro, 43,00 zł",
    ]);
    expect(tipRows(r[0])).toEqual([
      "Aktywne miesięczne: 416,96 zł",
      "Roczne rozłożone na 12: 100,83 zł",
      "Od października: +40 zł · GitHub Copilot",
      "Wstrzymane: Disney+",
    ]);
    expect(tipRows(r[1])).toEqual(["W tym płatne raz w roku: 1 209,98 zł"]);
    expect(tipRows(r[2])).toEqual([
      "Netflix: 18.11",
      "YouTube Premium: 24.11",
      "Już zapłacone: 343,97 zł",
      "Razem w listopadzie: 416,96 zł",
      "Udział w wydatkach bez podróży: 30,5%",
    ]);
    expect(tipRows(r[3])).toEqual(["Subskrypcja: Netflix", "Termin: 18.11", "Kalendarz: przypomnienie dziś"]);
  });

  it("the tooltip of the next renewal promises only what is switched on", () => {
    const tooltip = (o: Partial<MoneyData>) => {
      const d = moneyData("2026-11", o);
      return subsKpis(d, monthStats(d))[3].tip?.note;
    };
    expect(tooltip({})).toBe(
      "W Kalendarzu widać je w dniu płatności. Przypomnienie pojawia się dzień wcześniej. Na ekranie Dziś są w przycisku „Odnowienia” dzień przed płatnością i w jej dniu.",
    );
    expect(tooltip({ showRenewals: false, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu. Przypomnienie pojawia się dzień wcześniej.");
    // A field switched off in the old menu switches off notifications too
    const fields = FIELDS.map((f) => (f.type === "renewal" ? { ...f, config: { ...f.config, show_in_calendar: false } } : f));
    const hidden = { showRenewals: false, subs: { ...moneyData().subs, fields } };
    expect(tooltip(hidden)).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień. Na ekranie Dziś są w przycisku „Odnowienia” dzień przed płatnością i w jej dniu.");
    expect(tooltip({ ...hidden, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.");
    const d = moneyData("2026-11", hidden);
    expect(tipRows(subsKpis(d, monthStats(d))[3]).at(-1)).toBe("Kalendarz: bez przypomnienia");
    const subs = moneyData().subs.subs.map((x) => ({ ...x, remind: x.name !== "Netflix" }));
    expect(tooltip({ subs: { ...moneyData().subs, subs } })).toMatch(/nie ma też przypomnienia ani miejsca w „Odnowieniach” na Dziś/);
  });

  it("nothing new this month: no \"od października\"; nearest in over 30 days: none", () => {
    const strava = SUB_ROWS.filter((r) => r.values.n === "Strava");
    const d = moneyData("2026-11", { subs: { ...moneyData().subs, subs: readSubscriptions(FIELDS, strava, "2026-11-17", TIME_ZONE) } });
    const r = subsKpis(d, monthStats(d));
    expect(tipRows(r[0]).join()).not.toMatch(/Od października|Wstrzymane/);
    expect(cards([r[0], r[2], r[3]])).toEqual([
      "Koszt miesięczny: 20,83 zł | 1 aktywna subskrypcja",
      "Do zapłaty w listopadzie: 0,00 zł | nic więcej do 30.11",
      "Następne odnowienie: — | brak w 30 dniach",
    ]);
    expect(r[2].tip?.note).toBe("Razem tyle, ile ma plan kategorii Stałe płatności w budżecie.");
  });
});
