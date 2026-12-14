import { describe, expect, it } from "vitest";

import {
  formatZl,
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
import { moneyData, POLA, STREFA, SUBS0, sumy, tripMoneyData, wiersz } from "./test-data";

// Twarde spacje z kwot jako zwykłe
const t = (s: string) => s.replace(/ /g, " ");
// Karta jako jeden tekst: wynik | dopisek | podpis
const karty = (r: MoneyReadout[]) => r.map((x) => t([`${x.k}: ${x.v}${x.u && ` ${x.u}`}`, x.note, x.sub].filter(Boolean).join(" | ")));
const wiersze = (r: MoneyReadout) => r.tip.rows.map((x) => t(`${x.k}: ${x.v}`));
const tx = (o: Partial<Tx>): Tx => ({
  id: "x",
  kind: "expense",
  date: "2026-11-17",
  description: "Test",
  amount: 1000,
  categoryId: "food",
  incomeOther: false,
  accountId: "karta",
  toAccountId: null,
  tripId: null,
  bookingId: null,
  renewal: false,
  imported: false,
  createdAt: "2026-11-17T13:00:00+00:00",
  ...o,
});
const z = (d: MoneyData) => ({ d, s: monthStats(d) });
const pusty = (o: Partial<MoneyData> = {}) => moneyData("2026-11", { txs: [], totals: [], limits: [], subs: { ...moneyData().subs, subs: [] }, ...o });

describe("kwoty", () => {
  it("formatZl: minus, tysiące i twarda spacja", () => {
    expect(formatZl(-123456, "zł")).toBe("−1 234,56 zł");
    expect(formatZl(123450, "€", 0)).toBe("1 235 €");
    expect(formatZl(-40, "zł", 0)).toBe("0 zł");
  });

  it("parseAmount", () => {
    expect(["1 234,5", "1 234,56", "-12.50", "−3", "0", "19,99"].map(parseAmount)).toEqual([123450, 123456, -1250, -300, 0, 1999]);
    expect(["1e3", "", "1,234", "abc", "-", "1.234,56"].map(parseAmount)).toEqual([null, null, null, null, null, null]);
  });
});

describe("monthStats", () => {
  it("listopad: zostało 97213, wydane 112787, stałe 34397 z 41696, limit dzienny 5733, zapas tempa 83 zł, 5 z 6 w limicie", () => {
    const { s } = z(moneyData());
    expect(s).toMatchObject({ past: false, day: 17, days: 30, daysLeft: 13, income: 210000, spent: 112787, left: 97213, fixedPaid: 34397, fixedLeft: 7299, limitSum: 213696, paced: 112787, dayLimit: 5733 });
    expect(s.byCategory.find((c) => c.category.id === "fixed")).toMatchObject({ spent: 34397, n: 6, limit: 41696, auto: true });
    expect(Math.round((s.pace ?? 0) / 100)).toBe(83);
    expect(s.byCategory.filter((c) => c.limit !== null)).toHaveLength(6);
    expect(s.over.map((o) => [o.category.name, o.by])).toEqual([["Rozrywka", 1600]]);
    expect(s.perDay[4]).toMatchObject({ day: 5, free: 2450, fixed: 9900, noLimit: 0 });
    expect(s.perDay[4].txs.map((x) => x.description)).toEqual(["Claude Pro", "Żabka"]);
  });

  it("październik zamknięty: zostało 17714, rozrywka ponad o 2700", () => {
    const { s } = z(moneyData("2026-10"));
    expect(s).toMatchObject({ past: true, day: 31, days: 31, daysLeft: 0, income: 187500, spent: 169786, left: 17714, fixedPaid: 41696, fixedLeft: 0 });
    expect(s.expected).toBe(s.limitSum);
    expect(Math.round((s.pace ?? 0) / 100)).toBe(439);
    expect(s.over.map((o) => [o.category.name, o.by])).toEqual([["Rozrywka", 2700]]);
  });

  it("zmiana limitu w listopadzie nie rusza października", () => {
    const { limits } = moneyData();
    expect([limitOn(limits, "food", "2026-10"), limitOn(limits, "food", "2026-11"), limitOn(limits, "food", "2027-03")]).toEqual([95000, 100000, 100000]);
    expect(limitOn(limits, "food", "2026-08")).toBeNull();
    const bez = [...limits.filter((l) => l.categoryId !== "food" || l.month !== "2026-11"), { categoryId: "food", month: "2026-11", amount: null }];
    expect([limitOn(bez, "food", "2026-10"), limitOn(bez, "food", "2026-11")]).toEqual([95000, null]);
  });

  it("przelew i korekta nie liczą się do wydatków", () => {
    const d = moneyData();
    const { s } = z({
      ...d,
      txs: [tx({ kind: "transfer", categoryId: null, toAccountId: "osobiste" }), tx({ kind: "correction", categoryId: null, amount: -5000 }), ...d.txs],
    });
    expect(s).toMatchObject({ income: 210000, spent: 112787 });
    expect(s.perDay[16].txs).toHaveLength(1);
  });

  it("ręczny limit „Stałych” wygrywa z automatycznym", () => {
    const d = moneyData();
    const { s } = z({ ...d, limits: [...d.limits, { categoryId: "fixed", month: "2026-11", amount: 30000 }] });
    expect(s.byCategory.find((c) => c.category.id === "fixed")).toMatchObject({ limit: 30000, auto: false });
    expect(s.over.map((o) => o.by)).toEqual([4397, 1600]);
    expect(s.dayLimit).toBe(5733);
  });

  it("kategoria bez limitu: w wydatkach i słupku, poza tempem i limitem dziennym", () => {
    const d = moneyData();
    const { s } = z({ ...d, txs: [tx({ categoryId: "misc", amount: 9000 }), ...d.txs] });
    expect(s).toMatchObject({ spent: 121787, paced: 112787, dayLimit: 5733 });
    expect(s.perDay[16]).toMatchObject({ free: 17640, noLimit: 9000 });
  });

  it("ostatni dzień miesiąca: bez kwoty dziennej, dzisiejsze odnowienie w zapłaconych", () => {
    const today = "2026-11-30";
    const subs = readSubscriptions(POLA, [wiersz("z", { n: "Hosting", p: { amount: 20, cycle: "month" }, r: today, a: true })], today, STREFA);
    const d = moneyData("2026-11", { today, subs: { ...moneyData().subs, subs } });
    const { s } = z({ ...d, txs: [tx({ date: today, description: "Hosting", amount: 2000, categoryId: "fixed", renewal: true }), ...d.txs] });
    expect(s).toMatchObject({ day: 30, daysLeft: 0, left: 95213, fixedPaid: 36397, fixedLeft: 0 });
    expect(s.expected).toBe(s.limitSum);
    expect(s.byCategory.find((c) => c.category.id === "fixed")?.limit).toBe(36397);
    expect(karty(monthReadout(d, s))[0]).toBe("Zostało do wydania: 952,13 zł | ostatni dzień miesiąca");
  });

  it("pusty miesiąc: zera i kreski, bez NaN", () => {
    for (const d of [pusty(), pusty({ month: "2026-10" })]) {
      const { s } = z(d);
      expect(s).toMatchObject({ income: 0, spent: 0, left: 0, limitSum: 0, expected: null, pace: null, dayLimit: null, over: [] });
      const teksty = JSON.stringify([monthReadout(d, s), subsReadout(d, s), monthLead(d, s), subsLead(d)]);
      expect(teksty).not.toMatch(/NaN|Infinity|undefined|tempo|limit/i);
      const udzial = monthReadout(d, s)[5];
      expect([udzial.v, udzial.u, udzial.bar]).toEqual(["—", "", undefined]);
      expect(monthReadout(d, s).some((r) => r.tri)).toBe(false);
    }
  });
});

describe("odczyt miesiąca", () => {
  it("bieżący: sześć liczb z makiety", () => {
    const { d, s } = z(moneyData());
    const r = monthReadout(d, s);
    expect(karty(r)).toEqual([
      "Zostało do wydania: 972,13 zł | ok. 75 zł dziennie | do końca 13 dni",
      "Przychody: 2 100 zł | 2 wpływy w listopadzie",
      "Wydane: 1 128 zł | w planie | 66 zł/dz. bez podróży",
      "Stałe płatności: 517,79 zł | 12 aktywnych | 72,99 zł do 30.11",
      "Następna płatność: 43,00 zł | Netflix · jutro | 18.11 · karta",
      "Zostaje z przychodów: 46 % | 972 zł z 2 100 zł",
    ]);
    expect(wiersze(r[0])).toEqual(["Przychody: 2 100,00 zł", "Minus wydane: 1 127,87 zł", "Odnowienia do 30.11: 72,99 zł", "Po odnowieniach zostaje: 899,14 zł"]);
    expect(wiersze(r[1])).toEqual(["Stypendium (15.11): 900 zł", "Zlecenie Framer (10.11): 1 200 zł"]);
    expect(wiersze(r[2])).toEqual(["Dokładnie: 1 127,87 zł", "Wydatków: 16", "W tym stałe płatności: 343,97 zł", "Plan na 17 dni: 1 211 zł"]);
    expect(wiersze(r[3]).at(-1)).toBe("Do 30.11: Netflix i YouTube Premium");
    expect(wiersze(r[5]).at(-1)).toBe("Po odnowieniach do 30.11: 43%");
    expect(r[5].bar).toBe(46);
    expect(r[1].tri).toMatchObject({ dir: "up", h: "+12% więcej niż w październiku" });
    expect(t(r[1].tri?.d ?? "")).toBe("W listopadzie 2 100 zł, w październiku 1 875 zł.");
    expect(r[2].tri).toBeUndefined();
  });

  it("tempo szybsze niż plan: znaczek zamiast „w planie”", () => {
    const b = moneyData();
    const { d, s } = z({ ...b, txs: [tx({ amount: 20000 }), ...b.txs] });
    const wydane = monthReadout(d, s)[2];
    expect(wydane.note).toBeUndefined();
    expect(wydane.tri?.dir).toBe("dn");
    expect(t(`${wydane.tri?.h} ${wydane.tri?.d}`)).toBe("Tempo o 117 zł szybsze niż plan W kategoriach z limitem wydane 1 328 zł, plan na 17 dni to 1 211 zł.");
    expect(t(monthLead(d, s))).toContain("tempo o 117 zł szybsze niż plan");
  });

  it("zamknięty: drugi zestaw z makiety", () => {
    const { d, s } = z(moneyData("2026-10"));
    const r = monthReadout(d, s);
    expect(karty(r)).toEqual([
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

  it("bez danych z poprzedniego miesiąca nie ma znaczka", () => {
    const b = moneyData("2026-10");
    const { d, s } = z({ ...b, totals: sumy(b.txs) });
    expect(monthReadout(d, s).some((r) => r.tri)).toBe(false);
  });

  it("płatność z konta w archiwum pokazuje konto domyślne", () => {
    const b = moneyData();
    const subs = b.subs.subs.map((x) => (x.name === "Netflix" ? { ...x, accountId: "osobiste" } : x));
    const z1 = { ...b, subs: { ...b.subs, subs } };
    expect(monthReadout(z1, monthStats(z1))[4].sub).toBe("18.11 · konto osobiste");
    const z2 = { ...z1, accounts: b.accounts.map((a) => (a.id === "osobiste" ? { ...a, archived: true } : a)) };
    expect(monthReadout(z2, monthStats(z2))[4].sub).toBe("18.11 · karta");
  });

  it("nagłówek bieżącego, zamkniętego i bez limitów", () => {
    const { d, s } = z(moneyData());
    expect(t(monthLead(d, s))).toBe("Zostało 972,13 zł do wydania · tempo w planie, 83 zł zapasu · następna płatność: Netflix jutro");
    const p = z(moneyData("2026-10"));
    expect(t(monthLead(p.d, p.s))).toBe("Zostało 177,14 zł z 1 875 zł przychodów · wydane 1 698 zł · ponad limit: Rozrywka");
    const b = z(moneyData("2026-11", { limits: [] }));
    expect(t(monthLead(b.d, b.s))).toBe("Zostało 972,13 zł do wydania · następna płatność: Netflix jutro");
  });
});

describe("podróże", () => {
  it("listopad z makiety: podróże w „Wydane” i osobno w słupkach, poza limitem dziennym i tempem; oszczędności wracają do „Zostało”", () => {
    const { d, s } = z(tripMoneyData());
    expect(s).toMatchObject({ spent: 289687, trips: 176900, fromSavings: 168000, left: 88313, paced: 112787, dayLimit: 5733, limitSum: 213696 });
    expect(Math.round((s.pace ?? 0) / 100)).toBe(83);
    expect(s.trip).toMatchObject({ title: "Lizbona", paid: 176900, budget: 300000 });
    expect(s.perDay[13]).toMatchObject({ free: 14270, fixed: 0, trips: 173000, noLimit: 0 });
    expect(s.perDay[13].txs).toHaveLength(4);
    const r = monthReadout(d, s);
    expect(karty(r)).toEqual([
      "Zostało do wydania: 883,13 zł | ok. 68 zł dziennie | do końca 13 dni",
      "Przychody: 2 100 zł | 2 wpływy w listopadzie",
      "Wydane: 2 897 zł | w planie | 66 zł/dz. bez podróży",
      "Stałe płatności: 517,79 zł | 12 aktywnych | 72,99 zł do 30.11",
      "Następna płatność: 43,00 zł | Netflix · jutro | 18.11 · karta",
      "Zostaje z przychodów: 42 % | 883 zł z 2 100 zł",
    ]);
    expect(wiersze(r[0])).toContain("Opłacone z oszczędności: +1 680,00 zł");
    expect(wiersze(r[2])).toContain("W tym podróże: 1 769,00 zł");
    expect(karty(subsReadout(d, s))[5]).toBe("Udział w wydatkach: 30,5 % | 343,97 z 1 127,87 zł | wydatków bez podróży");
  });

  it("październik: porównanie, udział stałych i największy wydatek bez podróży", () => {
    const { d, s } = z(tripMoneyData("2026-10"));
    expect(s).toMatchObject({ spent: 255786, trips: 86000, fromSavings: 86000, left: 17714 });
    expect(s.trip?.title).toBe("Gdańsk");
    const r = monthReadout(d, s);
    expect(karty(r).slice(2, 5)).toEqual([
      "Wydane: 2 558 zł | w limitach | 55 zł/dz. bez podróży",
      "Stałe płatności: 416,96 zł | 8 odnowień | 25% wydatków bez podróży",
      "Największy wydatek: 156,20 zł | Lidl | 09.10 · jedzenie i zakupy",
    ]);
    expect(r[2].tri?.h).toBe("+27% więcej niż we wrześniu");
  });

  it("poprzedni miesiąc też jest porównywany bez podróży", () => {
    const b = moneyData("2026-10");
    const bez = monthReadout(b, monthStats(b))[2].tri;
    const d = { ...b, totals: [...b.totals, { month: "2026-09", kind: "expense" as const, categoryId: "trip", total: 500000, n: 1 }] };
    expect(monthReadout(d, monthStats(d))[2].tri).toEqual(bez);
  });

  it("różnica poniżej pół procenta to „=”", () => {
    const b = moneyData();
    const d = { ...b, txs: b.txs.map((x) => (x.description === "Stypendium" ? { ...x, amount: 67900 } : x)) };
    expect(monthReadout(d, monthStats(d))[1].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w październiku" });
  });

  it("zwrot obniża „Wydane”, a zwrot na oszczędności nie zmienia „Zostało”", () => {
    const b = moneyData();
    const zwrot = { kind: "expense" as const, categoryId: "trip", amount: -30000, tripId: "lis", bookingId: "casa" };
    expect(z({ ...b, txs: [tx(zwrot), ...b.txs] }).s).toMatchObject({ spent: 82787, trips: -30000, left: 127213 });
    expect(z({ ...b, txs: [tx({ ...zwrot, accountId: "oszczednosci" }), ...b.txs] }).s).toMatchObject({ spent: 82787, fromSavings: -30000, left: 97213 });
  });

  it("wydatek z oszczędności w zwykłej kategorii też wraca do „Zostało”, ale liczy się do limitu", () => {
    const b = moneyData();
    const { s } = z({ ...b, txs: [tx({ amount: 10000, accountId: "oszczednosci" }), ...b.txs] });
    expect(s).toMatchObject({ spent: 122787, fromSavings: 10000, left: 97213, paced: 122787 });
  });

  it("stary limit kategorii „Podróże” nie działa", () => {
    const b = tripMoneyData();
    const { s } = z({ ...b, limits: [...b.limits, { categoryId: "trip", month: "2026-09", amount: 10000 }] });
    expect(s).toMatchObject({ limitSum: 213696, dayLimit: 5733 });
    expect(s.over.map((o) => o.category.name)).toEqual(["Rozrywka"]);
  });

  it("najbliższe płatności: odnowienia i rezerwacje razem, po dacie; rezerwacja może być następna", () => {
    const d = tripMoneyData();
    expect(upcomingPayments(d).map((p) => [p.name, p.days])).toEqual([
      ["Netflix", 1], ["YouTube Premium", 7], ["Siłownia — karnet", 14], ["Spotify", 15], ["Claude Pro", 18], ["GitHub Copilot", 21],
      ["Lisboa Card", 23], ["Google One 2 TB", 25], ["iCloud+", 28],
    ]);
    const b = { ...d, subs: { ...d.subs, subs: [] } };
    expect(karty(monthReadout(b, monthStats(b)))[4]).toBe("Następna płatność: 200,00 zł | Lisboa Card · za 23 dni | 10.12 · Lizbona");
    expect(t(monthLead(b, monthStats(b)))).toContain("następna płatność: Lisboa Card za 23 dni");
  });
});

describe("odczyt subskrypcji", () => {
  it("sześć liczb i nagłówek z makiety", () => {
    const { d, s } = z(moneyData());
    const r = subsReadout(d, s);
    expect(karty(r)).toEqual([
      "Miesięcznie: 517,79 zł | +40 zł od października | GitHub Copilot",
      "Rocznie: 6 214 zł | szacunkowo | roczne 1 209,98 zł",
      "Jeszcze w listopadzie: 72,99 zł | 2 odnowienia do 30.11 | zapłacone 343,97 zł",
      "Następne odnowienie: Netflix | jutro · 43,00 zł | 18.11 · przypomnienie dziś",
      "Aktywne: 12 z 13 | 1 wstrzymana | Disney+",
      "Udział w wydatkach: 30,5 % | 343,97 z 1 127,87 zł | wydatków bez podróży",
    ]);
    expect(wiersze(r[0])).toEqual(["Aktywne miesięczne: 416,96 zł", "Roczne rozłożone na 12: 100,83 zł"]);
    expect(wiersze(r[2])).toEqual(["Netflix: 18.11", "YouTube Premium: 24.11", "Razem w listopadzie: 416,96 zł"]);
    expect(t(subsLead(d))).toBe("517,79 zł miesięcznie · 12 aktywnych · przypomnienie dzień wcześniej");
  });

  it("dymek następnego odnowienia obiecuje tylko to, co jest włączone", () => {
    const dymek = (o: Partial<MoneyData>) => {
      const d = moneyData("2026-11", o);
      return subsReadout(d, monthStats(d))[3].tip.note;
    };
    expect(dymek({})).toBe("W Kalendarzu widać je w dniu płatności. Przypomnienie i kartka na Dziś pojawiają się dzień wcześniej.");
    expect(dymek({ showRenewals: false, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu. Przypomnienie pojawia się dzień wcześniej.");
    // Pole wyłączone dawnym menu wyłącza też powiadomienia
    const fields = POLA.map((f) => (f.type === "renewal" ? { ...f, config: { ...f.config, show_in_calendar: false } } : f));
    const ukryte = { showRenewals: false, subs: { ...moneyData().subs, fields } };
    expect(dymek(ukryte)).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień. Kartka na Dziś pojawia się dzień wcześniej.");
    expect(dymek({ ...ukryte, todayRenewals: false })).toBe("Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.");
    const d = moneyData("2026-11", ukryte);
    expect(subsReadout(d, monthStats(d))[3].sub).toBe("18.11 · bez przypomnienia");
    const subs = moneyData().subs.subs.map((x) => ({ ...x, remind: x.name !== "Netflix" }));
    expect(dymek({ subs: { ...moneyData().subs, subs } })).toMatch(/nie ma też przypomnienia ani kartki na Dziś/);
  });

  it("nic nowego w tym miesiącu: bez „od października”; najbliższe za ponad 30 dni: brak", () => {
    const strava = SUBS0.filter((r) => r.values.n === "Strava");
    const d = moneyData("2026-11", { subs: { ...moneyData().subs, subs: readSubscriptions(POLA, strava, "2026-11-17", STREFA) } });
    const r = subsReadout(d, monthStats(d));
    expect([r[0].note, r[0].sub]).toEqual([undefined, undefined]);
    expect(karty([r[2], r[3], r[4]])).toEqual([
      "Jeszcze w listopadzie: 0,00 zł | nic więcej do 30.11 | zapłacone 343,97 zł",
      "Następne odnowienie: — | brak w 30 dniach",
      "Aktywne: 1 z 1 | wszystkie aktywne",
    ]);
    expect(r[2].tip.note).toBe("Bez odnowień do 30.11. Razem tyle, ile ma plan kategorii Stałe płatności w budżecie.");
  });
});
