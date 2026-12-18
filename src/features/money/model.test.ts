import { describe, expect, it } from "vitest";

import {
  formatMoney,
  limitOn,
  monthLead,
  monthReadout,
  monthStats,
  parseAmount,
  subsLead,
  subsReadout,
  upcomingPayments,
  type MoneyData,
  type MoneyReadout,
  type Tx,
} from "./model";
import { readSubscriptions } from "./subscriptions";
import { moneyData, FIELDS, TIME_ZONE, SUB_ROWS, sumByMonth, tripMoneyData, row } from "./test-data";

const t = (s: string) => s.replace(/ /g, " ");
const cards = (r: MoneyReadout[]) => r.map((x) => t([`${x.k}: ${x.v}${x.u && ` ${x.u}`}`, x.note, x.sub].filter(Boolean).join(" | ")));
const tipRows = (r: MoneyReadout) => r.tip.rows.map((x) => t(`${x.k}: ${x.v}`));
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
    expect(cards(monthReadout(d, s))[0]).toBe("Zostało do wydania: 952,13 zł | ostatni dzień miesiąca");
  });

  it("an empty month: zeros and dashes, no NaN", () => {
    for (const d of [emptyMonth(), emptyMonth({ month: "2026-10" })]) {
      const { s } = withStats(d);
      expect(s).toMatchObject({ income: 0, spent: 0, left: 0, limitSum: 0, expected: null, pace: null, dayLimit: null, over: [] });
      const texts = JSON.stringify([monthReadout(d, s), subsReadout(d, s), monthLead(d, s), subsLead(d)]);
      expect(texts).not.toMatch(/NaN|Infinity|undefined|tempo|limit/i);
      const share = monthReadout(d, s)[5];
      expect([share.v, share.u, share.bar]).toEqual(["—", "", undefined]);
      expect(monthReadout(d, s).some((r) => r.tri)).toBe(false);
    }
  });
});

describe("month readout", () => {
  it("current: six numbers from the mockup", () => {
    const { d, s } = withStats(moneyData());
    const r = monthReadout(d, s);
    expect(cards(r)).toEqual([
      "Zostało do wydania: 972,13 zł | ok. 75 zł dziennie | do końca 13 dni",
      "Przychody: 2 100 zł | 2 wpływy w listopadzie",
      "Wydane: 1 128 zł | w planie | 66 zł/dz. bez podróży",
      "Stałe płatności: 517,79 zł | 12 aktywnych | 72,99 zł do 30.11",
      "Następna płatność: 43,00 zł | Netflix · jutro | 18.11 · karta",
      "Zostaje z przychodów: 46 % | 972 zł z 2 100 zł",
    ]);
    expect(tipRows(r[0])).toEqual(["Przychody: 2 100,00 zł", "Minus wydane: 1 127,87 zł", "Odnowienia do 30.11: 72,99 zł", "Po odnowieniach zostaje: 899,14 zł"]);
    expect(tipRows(r[1])).toEqual(["Stypendium (15.11): 900 zł", "Zlecenie Framer (10.11): 1 200 zł"]);
    expect(tipRows(r[2])).toEqual(["Dokładnie: 1 127,87 zł", "Wydatków: 16", "W tym stałe płatności: 343,97 zł", "Plan na 17 dni: 1 211 zł"]);
    expect(tipRows(r[3]).at(-1)).toBe("Do 30.11: Netflix i YouTube Premium");
    expect(tipRows(r[5]).at(-1)).toBe("Po odnowieniach do 30.11: 43%");
    expect(r[5].bar).toBe(46);
    expect(r[1].tri).toMatchObject({ dir: "up", h: "+12% więcej niż w październiku" });
    expect(t(r[1].tri?.d ?? "")).toBe("W listopadzie 2 100 zł, w październiku 1 875 zł.");
    expect(r[2].tri).toBeUndefined();
  });

  it("a pace faster than the plan: a badge instead of \"w planie\"", () => {
    const b = moneyData();
    const { d, s } = withStats({ ...b, txs: [tx({ amount: 20000 }), ...b.txs] });
    const spent = monthReadout(d, s)[2];
    expect(spent.note).toBeUndefined();
    expect(spent.tri?.dir).toBe("dn");
    expect(t(`${spent.tri?.h} ${spent.tri?.d}`)).toBe("Tempo o 117 zł szybsze niż plan W kategoriach z limitem wydane 1 328 zł, plan na 17 dni to 1 211 zł.");
    expect(t(monthLead(d, s))).toContain("tempo o 117 zł szybsze niż plan");
  });

  it("closed: the second set from the mockup", () => {
    const { d, s } = withStats(moneyData("2026-10"));
    const r = monthReadout(d, s);
    expect(cards(r)).toEqual([
      "Zostało: 177,14 zł | na koniec miesiąca",
      "Przychody: 1 875 zł | 2 wpływy",
      "Wydane: 1 698 zł | w limitach | 55 zł/dz. bez podróży",
      "Stałe płatności: 416,96 zł | 8 odnowień | 25% wydatków bez podróży",
      "Największy wydatek: 156,20 zł | Lidl | 09.10 · jedzenie i zakupy",
      "Zostaje z przychodów: 9 % | 177 zł z 1 875 zł",
    ]);
    expect([r[1].tri?.h, r[1].tri?.dir]).toEqual(["−6% mniej niż we wrześniu", "dn"]);
    expect([r[2].tri?.h, r[2].tri?.dir]).toEqual(["+27% więcej niż we wrześniu", "dn"]);
  });

  it("no badge without data from the previous month", () => {
    const b = moneyData("2026-10");
    const { d, s } = withStats({ ...b, totals: sumByMonth(b.txs) });
    expect(monthReadout(d, s).some((r) => r.tri)).toBe(false);
  });

  it("a payment from an archived account shows the default one", () => {
    const b = moneyData();
    const subs = b.subs.subs.map((x) => (x.name === "Netflix" ? { ...x, accountId: "personal" } : x));
    const personalAccount = { ...b, subs: { ...b.subs, subs } };
    expect(monthReadout(personalAccount, monthStats(personalAccount))[4].sub).toBe("18.11 · konto osobiste");
    const archivedAccount = { ...personalAccount, accounts: b.accounts.map((a) => (a.id === "personal" ? { ...a, archived: true } : a)) };
    expect(monthReadout(archivedAccount, monthStats(archivedAccount))[4].sub).toBe("18.11 · karta");
  });

  it("lead of the current month, a closed one and one without limits", () => {
    const { d, s } = withStats(moneyData());
    expect(t(monthLead(d, s))).toBe("Zostało 972,13 zł do wydania · tempo w planie, 83 zł zapasu · następna płatność: Netflix jutro");
    const p = withStats(moneyData("2026-10"));
    expect(t(monthLead(p.d, p.s))).toBe("Zostało 177,14 zł z 1 875 zł przychodów · wydane 1 698 zł · ponad limit: Rozrywka");
    const b = withStats(moneyData("2026-11", { limits: [] }));
    expect(t(monthLead(b.d, b.s))).toBe("Zostało 972,13 zł do wydania · następna płatność: Netflix jutro");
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
    const r = monthReadout(d, s);
    expect(cards(r)).toEqual([
      "Zostało do wydania: 883,13 zł | ok. 68 zł dziennie | do końca 13 dni",
      "Przychody: 2 100 zł | 2 wpływy w listopadzie",
      "Wydane: 2 897 zł | w planie | 66 zł/dz. bez podróży",
      "Stałe płatności: 517,79 zł | 12 aktywnych | 72,99 zł do 30.11",
      "Następna płatność: 43,00 zł | Netflix · jutro | 18.11 · karta",
      "Zostaje z przychodów: 42 % | 883 zł z 2 100 zł",
    ]);
    expect(tipRows(r[0])).toContain("Opłacone z oszczędności: +1 680,00 zł");
    expect(tipRows(r[2])).toContain("W tym podróże: 1 769,00 zł");
    expect(cards(subsReadout(d, s))[5]).toBe("Udział w wydatkach: 30,5 % | 343,97 z 1 127,87 zł | wydatków bez podróży");
  });

  it("October: comparison, share of fixed payments and the largest expense without trips", () => {
    const { d, s } = withStats(tripMoneyData("2026-10"));
    expect(s).toMatchObject({ spent: 255786, trips: 86000, fromSavings: 86000, left: 17714 });
    expect(s.trip?.title).toBe("Gdańsk");
    const r = monthReadout(d, s);
    expect(cards(r).slice(2, 5)).toEqual([
      "Wydane: 2 558 zł | w limitach | 55 zł/dz. bez podróży",
      "Stałe płatności: 416,96 zł | 8 odnowień | 25% wydatków bez podróży",
      "Największy wydatek: 156,20 zł | Lidl | 09.10 · jedzenie i zakupy",
    ]);
    expect(r[2].tri?.h).toBe("+27% więcej niż we wrześniu");
  });

  it("the previous month is compared without trips too", () => {
    const b = moneyData("2026-10");
    const trend = monthReadout(b, monthStats(b))[2].tri;
    const d = { ...b, totals: [...b.totals, { month: "2026-09", kind: "expense" as const, categoryId: "trip", total: 500000, n: 1 }] };
    expect(monthReadout(d, monthStats(d))[2].tri).toEqual(trend);
  });

  it("a difference below half a percent is \"=\"", () => {
    const b = moneyData();
    const d = { ...b, txs: b.txs.map((x) => (x.description === "Stypendium" ? { ...x, amount: 67900 } : x)) };
    expect(monthReadout(d, monthStats(d))[1].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w październiku" });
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
    expect(cards(monthReadout(b, monthStats(b)))[4]).toBe("Następna płatność: 200,00 zł | Lisboa Card · za 23 dni | 10.12 · Lizbona");
    expect(t(monthLead(b, monthStats(b)))).toContain("następna płatność: Lisboa Card za 23 dni");
  });
});

describe("subscriptions readout", () => {
  it("six numbers and the lead from the mockup", () => {
    const { d, s } = withStats(moneyData());
    const r = subsReadout(d, s);
    expect(cards(r)).toEqual([
      "Miesięcznie: 517,79 zł | +40 zł od października | GitHub Copilot",
      "Rocznie: 6 214 zł | szacunkowo | roczne 1 209,98 zł",
      "Jeszcze w listopadzie: 72,99 zł | 2 odnowienia do 30.11 | zapłacone 343,97 zł",
      "Następne odnowienie: Netflix | jutro · 43,00 zł | 18.11 · przypomnienie dziś",
      "Aktywne: 12 z 13 | 1 wstrzymana | Disney+",
      "Udział w wydatkach: 30,5 % | 343,97 z 1 127,87 zł | wydatków bez podróży",
    ]);
    expect(tipRows(r[0])).toEqual(["Aktywne miesięczne: 416,96 zł", "Roczne rozłożone na 12: 100,83 zł"]);
    expect(tipRows(r[2])).toEqual(["Netflix: 18.11", "YouTube Premium: 24.11", "Razem w listopadzie: 416,96 zł"]);
    expect(t(subsLead(d))).toBe("517,79 zł miesięcznie · 12 aktywnych · przypomnienie dzień wcześniej");
  });

  it("the tooltip of the next renewal promises only what is switched on", () => {
    const tooltip = (o: Partial<MoneyData>) => {
      const d = moneyData("2026-11", o);
      return subsReadout(d, monthStats(d))[3].tip.note;
    };
    expect(tooltip({})).toBe("W Kalendarzu widać je w dniu płatności. Przypomnienie i kartka na Dziś pojawiają się dzień wcześniej.");
    expect(tooltip({ showRenewals: false, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu. Przypomnienie pojawia się dzień wcześniej.");
    // A field switched off in the old menu switches off notifications too
    const fields = FIELDS.map((f) => (f.type === "renewal" ? { ...f, config: { ...f.config, show_in_calendar: false } } : f));
    const hidden = { showRenewals: false, subs: { ...moneyData().subs, fields } };
    expect(tooltip(hidden)).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień. Kartka na Dziś pojawia się dzień wcześniej.");
    expect(tooltip({ ...hidden, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.");
    const d = moneyData("2026-11", hidden);
    expect(subsReadout(d, monthStats(d))[3].sub).toBe("18.11 · bez przypomnienia");
    const subs = moneyData().subs.subs.map((x) => ({ ...x, remind: x.name !== "Netflix" }));
    expect(tooltip({ subs: { ...moneyData().subs, subs } })).toMatch(/nie ma też przypomnienia ani kartki na Dziś/);
  });

  it("nothing new this month: no \"od października\"; nearest in over 30 days: none", () => {
    const strava = SUB_ROWS.filter((r) => r.values.n === "Strava");
    const d = moneyData("2026-11", { subs: { ...moneyData().subs, subs: readSubscriptions(FIELDS, strava, "2026-11-17", TIME_ZONE) } });
    const r = subsReadout(d, monthStats(d));
    expect([r[0].note, r[0].sub]).toEqual([undefined, undefined]);
    expect(cards([r[2], r[3], r[4]])).toEqual([
      "Jeszcze w listopadzie: 0,00 zł | nic więcej do 30.11 | zapłacone 343,97 zł",
      "Następne odnowienie: — | brak w 30 dniach",
      "Aktywne: 1 z 1 | wszystkie aktywne",
    ]);
    expect(r[2].tip.note).toBe("Bez odnowień do 30.11. Razem tyle, ile ma plan kategorii Stałe płatności w budżecie.");
  });
});
