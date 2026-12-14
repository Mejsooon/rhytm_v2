import { describe, expect, it } from "vitest";
import { addDays } from "@/features/calendar/view-range";
import type { Checks, Habit, ScheduleVersion } from "./model";
import { dayAxis, dayLead, dueToday, habitHistory, habitReadouts } from "./overview-model";
import type { SleepLog } from "./sleep";

// 2026-11-17 to wtorek
const DZIS = "2026-11-17";

const codziennie: ScheduleVersion = { validFrom: "2026-01-01", type: "daily", weekdays: [], timesPerWeek: null };

const nawyk = (id: string, remindAt: string | null = null, schedules: ScheduleVersion[] = [codziennie]): Habit => ({
  id,
  name: id,
  remindAt,
  showOnToday: true,
  createdAt: "2026-01-01T00:00:00Z",
  countsReading: false,
  icon: "act",
  color: "szalwia",
  links: [],
  schedules,
});

const sen = (date: string, sleptAt: string, wokeAt: string): SleepLog => ({ date, sleptAt, wokeAt, feeling: null, tags: [], note: null, wakeups: null });

const dni = (od: string, ile: number) => Array.from({ length: ile }, (_, i) => addDays(od, i));

const baza = { today: DZIS, nowMin: 600, weekStart: "mon" as const, clock: "24" as const, range: 7 as const, goalMin: 480 };

describe("habitReadouts na danych makiety", () => {
  const woda = nawyk("Woda", "08:00");
  const czytanie = nawyk("Czytanie", "21:00");
  const suplementy = nawyk("Suplementy");
  const checks: Checks = new Map([
    ["Woda", new Set([DZIS])],
    ["Czytanie", new Set<string>()],
    ["Suplementy", new Set(dni("2026-10-28", 21))],
  ]);
  const sleepLogs = [sen("2026-11-17", "23:30", "07:00"), sen("2026-11-16", "23:30", "07:00"), sen("2026-11-10", "23:30", "06:51"), sen("2026-11-09", "23:30", "06:51")];
  const r = habitReadouts({ ...baza, habits: [woda, czytanie, suplementy], checks, sleepLogs });

  it("zwraca sześć liczb w kolejności z makiety", () => {
    expect(r.map((x) => x.k)).toEqual(["Dziś", "Najsłabszy nawyk", "Ten tydzień", "Najdłuższa seria", "Sen, średnio", "Ostatnia noc"]);
  });

  it("Dziś: x/y, pasek i następny nawyk z godziną", () => {
    expect(r[0]).toMatchObject({ v: "2/3", u: "nawyków", bar: 67, note: "następny o 21:00" });
    expect(r[0].tip.rows).toEqual([
      { k: "Odhaczone dziś", v: "2 z 3" },
      { k: "Następny", v: "Czytanie" },
      { k: "Godzina", v: "21:00 · za 11 h" },
    ]);
  });

  it("Najsłabszy nawyk: najniższa skuteczność z 30 dni", () => {
    expect(r[1]).toMatchObject({ v: "0", u: "%", sub: "Czytanie", subEnd: " · 30 dni" });
  });

  it("Ten tydzień: porównanie z tymi samymi dniami poprzedniego", () => {
    expect(r[2]).toMatchObject({ v: "50", u: "%", sub: "od pn do dziś", tri: { dir: "up", h: "+17 pkt więcej niż w poprzednim tygodniu" } });
    expect(r[2].tip.rows).toEqual([
      { k: "Od pn do dziś", v: "50%" },
      { k: "Poprzedni tydzień", v: "33%" },
    ]);
  });

  it("Najdłuższa seria: nazwa, długość i pierwszy dzień", () => {
    expect(r[3]).toMatchObject({ v: "21", u: "dni", sub: "Suplementy", subEnd: " · od 28.10" });
    expect(r[3].tip.rows).toEqual([
      { k: "Nawyk", v: "Suplementy" },
      { k: "Dni z rzędu", v: "21" },
      { k: "Od", v: "28.10" },
    ]);
  });

  it("Sen, średnio: średnia z zakresu i różnica względem poprzedniego okresu", () => {
    expect(r[4]).toMatchObject({ v: "7:30", u: "h", sub: "ostatnie 7 nocy", subEnd: " · cel 8 h", tri: { dir: "up", h: "+9 min więcej niż w poprzednim okresie" } });
  });

  it("Ostatnia noc: długość, godziny i brak do celu", () => {
    expect(r[5]).toMatchObject({ v: "7:30", u: "h", note: "−30 min do celu", sub: "23:30–07:00" });
    expect(r[5].tip.rows[0]).toEqual({ k: "Noc", v: "16/17.11" });
  });
});

describe("habitReadouts: Dziś z X/tydz., zegar, zakres, seria tygodniowa, archiwum", () => {
  const tydz: ScheduleVersion = { validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 };

  it("Dziś liczy X/tydz. z niespełnionym celem tak samo jak oś, razem z „następny”", () => {
    const d = nawyk("D");
    const x = nawyk("X", "15:00", [tydz]);
    const r = habitReadouts({ ...baza, habits: [d, x], checks: new Map(), sleepLogs: [] });
    expect(r[0]).toMatchObject({ v: "0/2", bar: 0, note: "następny o 15:00" });
    const o = dayAxis({ habits: [d, x], checks: new Map(), sleep: null, bedtime: "23:30", today: DZIS, nowMin: 600, weekStart: "mon" });
    expect(o.allDay.length + o.timed.length).toBe(2);
    // cel spełniony wcześniej w tygodniu: X znika z Dziś
    const spelniony: Checks = new Map([["X", new Set(["2026-11-16"])]]);
    expect(habitReadouts({ ...baza, habits: [d, nawyk("X", "15:00", [{ ...tydz, timesPerWeek: 1 }])], checks: spelniony, sleepLogs: [] })[0].v).toBe("0/1");
  });

  it("Ostatnia noc używa zegara z profilu", () => {
    const r = habitReadouts({ ...baza, clock: "12", habits: [], checks: new Map(), sleepLogs: [sen(DZIS, "23:30", "07:00")] });
    expect(r[5].sub).toBe("11:30 PM–7:00 AM");
    expect(r[5].tip.rows.slice(1, 3)).toEqual([{ k: "Zaśnięcie", v: "11:30 PM" }, { k: "Pobudka", v: "7:00 AM" }]);
  });

  it("Sen, średnio: w podpisie zakres, nie liczba wpisów", () => {
    const logs = [sen(DZIS, "23:00", "07:00")];
    expect(habitReadouts({ ...baza, range: 30, habits: [], checks: new Map(), sleepLogs: logs })[4].sub).toBe("ostatnie 30 nocy");
  });

  it("seria tygodniowa: „Od” to pierwszy dzień jej pierwszego tygodnia", () => {
    const x = nawyk("X", null, [{ ...tydz, timesPerWeek: 1 }]);
    const ch: Checks = new Map([["X", new Set(["2026-11-04", "2026-11-10", DZIS])]]);
    const r = habitReadouts({ ...baza, habits: [x], checks: ch, sleepLogs: [] });
    expect(r[3]).toMatchObject({ v: "3", u: "tyg.", sub: "X", subEnd: " · od 02.11" });
  });

  it("nawyk z archiwum nie liczy się w Dziś, Najsłabszym, Najdłuższej serii ani na osi", () => {
    const archiwum: ScheduleVersion[] = [codziennie, { ...codziennie, type: "paused", validFrom: "2026-11-10" }];
    const stary = nawyk("Stary", null, archiwum);
    const stary2 = nawyk("Stary2", null, archiwum);
    const woda = nawyk("Woda");
    const checks: Checks = new Map([
      ["Stary", new Set(dni("2026-10-01", 40))],
      ["Woda", new Set([DZIS, "2026-11-16"])],
    ]);
    const r = habitReadouts({ ...baza, habits: [stary, stary2, woda], checks, sleepLogs: [] });
    expect(r[0].v).toBe("1/1");
    expect(r[1].sub).toBe("Woda");
    expect(r[3]).toMatchObject({ sub: "Woda", subEnd: " · od 16.11" });
    const o = dayAxis({ habits: [stary, stary2, woda], checks, sleep: null, bedtime: "23:30", today: DZIS, nowMin: 600, weekStart: "mon" });
    expect(o.allDay.map((x) => x.habit.id)).toEqual(["Woda"]);
  });
});

describe("habitReadouts bez danych", () => {
  it("konto z nawykiem dodanym dziś: bez NaN i bez znaczka porównania", () => {
    const nowy = nawyk("Nowy", null, [{ ...codziennie, validFrom: DZIS }]);
    const r = habitReadouts({ ...baza, habits: [nowy], checks: new Map(), sleepLogs: [] });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
    expect(r[2].tri).toBeUndefined();
    expect(r[2].v).toBe("0");
    expect(r[1].v).toBe("—"); // mniej niż 7 dni z planu
    expect(r[3].v).toBe("—");
    expect(r[4].v).toBe("—");
    expect(r[5].v).toBe("—");
  });

  it("jeden wpis snu: średnia jest, znaczka nie ma", () => {
    const r = habitReadouts({ ...baza, habits: [], checks: new Map(), sleepLogs: [sen(DZIS, "23:00", "07:00")] });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity|undefined/);
    expect(r[4]).toMatchObject({ v: "8:00" });
    expect(r[4].tri).toBeUndefined();
    expect(r[0].v).toBe("—");
  });

  it("brak wpisu z dziś daje —, nie starszą noc", () => {
    const r = habitReadouts({ ...baza, habits: [], checks: new Map(), sleepLogs: [sen("2026-11-16", "23:00", "07:00")] });
    expect(r[5].v).toBe("—");
  });
});

describe("Ten tydzień: spadek", () => {
  const a = nawyk("A");
  const b = nawyk("B");
  const wczesniej = ["2026-11-09", "2026-11-10"];
  const checks = (dzis: boolean): Checks =>
    new Map([
      ["A", new Set([...wczesniej, "2026-11-16", ...(dzis ? [DZIS] : [])])],
      ["B", new Set([...wczesniej, ...(dzis ? [DZIS] : [])])],
    ]);

  it("spadek tygodnia dopiero po odhaczeniu dzisiejszego planu", () => {
    const przed = habitReadouts({ ...baza, habits: [a, b], checks: checks(false), sleepLogs: [] });
    expect(przed[2].v).toBe("25");
    expect(przed[2].tri).toBeUndefined();
    const po = habitReadouts({ ...baza, habits: [a, b], checks: checks(true), sleepLogs: [] });
    expect(po[2]).toMatchObject({ v: "75", tri: { dir: "dn", h: "−25 pkt mniej niż w poprzednim tygodniu" } });
  });

  it("równy wynik ma „=”", () => {
    const rowne: Checks = new Map([["A", new Set([...wczesniej, "2026-11-16", DZIS])]]);
    const r = habitReadouts({ ...baza, habits: [a], checks: rowne, sleepLogs: [] });
    expect(r[2].tri).toMatchObject({ dir: "eq", h: "Tyle samo co w poprzednim tygodniu" });
  });

  it("średni sen różny o mniej niż 5 minut to „=”", () => {
    const noc = (date: string, wstal: string) => sen(date, "23:00", wstal);
    const znaczek = (wstal: string) =>
      habitReadouts({ ...baza, habits: [], checks: new Map(), sleepLogs: [noc("2026-11-08", "07:00"), noc("2026-11-16", wstal)] })[4].tri;
    expect([znaczek("07:04")?.dir, znaczek("07:05")?.dir, znaczek("06:55")?.dir]).toEqual(["eq", "up", "dn"]);
  });

  it("tydzień od niedzieli: podpis i liczby z niedzieli, nie z poniedziałku", () => {
    // niedziela 15.11 (tydzień od nd): 3/3 dni; poprzednio 8.11–10.11: tylko 8.11 (1/3)
    const ch: Checks = new Map([["A", new Set(["2026-11-15", "2026-11-16", DZIS, "2026-11-08"])]]);
    const r = habitReadouts({ ...baza, weekStart: "sun", habits: [a], checks: ch, sleepLogs: [] });
    expect(r[2]).toMatchObject({ v: "100", sub: "od nd do dziś", tri: { dir: "up", h: "+67 pkt więcej niż w poprzednim tygodniu" } });
    expect(r[2].tip.rows).toEqual([{ k: "Od nd do dziś", v: "100%" }, { k: "Poprzedni tydzień", v: "33%" }]);
  });
});

describe("dayAxis", () => {
  const osie = (sleep: SleepLog | null, habits: Habit[] = [], checks: Checks = new Map()) =>
    dayAxis({ habits, checks, sleep, bedtime: "23:30", today: DZIS, nowMin: 600, weekStart: "mon" });

  it("sen 00:40–08:10 leży od 40 do 490", () => {
    const o = osie(sen(DZIS, "00:40", "08:10"));
    expect([o.sleepFrom, o.sleepTo]).toEqual([40, 490]);
  });

  it("sen 23:40–07:20 leży od −20 do 440", () => {
    const o = osie(sen(DZIS, "23:40", "07:20"));
    expect([o.sleepFrom, o.sleepTo]).toEqual([-20, 440]);
  });

  it("bez snu i plan od pory snu", () => {
    const o = osie(null);
    expect([o.sleepFrom, o.sleepTo, o.planFrom]).toEqual([null, null, 1410]);
  });

  it("nawyki bliżej niż 150 min dostają kolejne poziomy, godzina po 62% szerokości jest na końcu, spóźnione są oznaczone", () => {
    const hs = [nawyk("Woda", "08:00"), nawyk("Ruch", "09:00"), nawyk("Czytanie", "21:00"), nawyk("Suplementy")];
    const o = osie(null, hs, new Map([["Ruch", new Set([DZIS])]]));
    expect(o.timed.map((t) => [t.habit.id, t.min, t.lane, t.end, t.done, t.late])).toEqual([
      ["Woda", 480, 0, false, false, true],
      ["Ruch", 540, 1, false, true, false],
      ["Czytanie", 1260, 0, true, false, false],
    ]);
    expect(o.allDay.map((t) => t.habit.id)).toEqual(["Suplementy"]);
  });
});

describe("dueToday", () => {
  const tydz: ScheduleVersion = { validFrom: "2026-01-01", type: "times_per_week", weekdays: [], timesPerWeek: 2 };
  const x = nawyk("X", null, [tydz]);

  it("zaplanowany dziś tak, niezaplanowany nie", () => {
    const wt = nawyk("W", null, [{ ...codziennie, type: "weekdays", weekdays: [1] }]);
    expect(dueToday(nawyk("D"), new Map(), DZIS, "mon")).toBe(true);
    expect(dueToday(wt, new Map(), DZIS, "mon")).toBe(false);
  });

  it("X/tydz.: do spełnienia celu albo gdy dziś odhaczony", () => {
    expect(dueToday(x, new Map(), DZIS, "mon")).toBe(true);
    const cel: Checks = new Map([["X", new Set(["2026-11-16", "2026-11-17"])]]);
    expect(dueToday(x, cel, DZIS, "mon")).toBe(true); // dziś odhaczony
    const jeden = nawyk("J", null, [{ ...tydz, timesPerWeek: 1 }]);
    expect(dueToday(jeden, new Map([["J", new Set(["2026-11-16"])]]), DZIS, "mon")).toBe(false); // cel spełniony wczoraj
  });
});

describe("dayLead", () => {
  const lead = (habits: Habit[], checks: Checks = new Map(), nowMin = 980) => {
    const os = dayAxis({ habits, checks, sleep: null, bedtime: "23:30", today: DZIS, nowMin, weekStart: "mon" });
    return dayLead({ due: [...os.allDay, ...os.timed], nowMin, clock: "24", bedtime: "23:30" });
  };

  it("odmienia liczbę i podaje następny nawyk z godziną", () => {
    expect(lead([nawyk("Czytanie", "21:30"), nawyk("Woda")])).toEqual({
      left: "Zostały 2 nawyki na dziś",
      next: "następny: Czytanie o 21:30 · za 5 h 10 min",
    });
    expect(lead([nawyk("A")])).toEqual({ left: "Został 1 nawyk na dziś", next: "pozostałe nawyki nie mają godziny" });
    expect(lead(["A", "B", "C", "D", "E"].map((n) => nawyk(n))).left).toBe("Zostało 5 nawyków na dziś");
  });

  it("minięta godzina to nie brak godziny", () => {
    expect(lead([nawyk("Rano", "08:00")]).next).toBe("na dziś nie ma już kolejnej godziny");
    const [dzis] = habitReadouts({ ...baza, nowMin: 980, habits: [nawyk("Rano", "08:00")], checks: new Map(), sleepLogs: [] });
    expect(dzis.note).toBe("pora minęła");
  });

  it("komplet i dzień bez planu", () => {
    expect(lead([nawyk("A")], new Map([["A", new Set([DZIS])]]))).toEqual({
      left: "Komplet na dziś",
      next: "wszystko odhaczone — zostaje tylko sen o 23:30",
    });
    expect(lead([])).toEqual({ left: "Dziś nic nie jest zaplanowane", next: "" });
  });
});

describe("habitHistory", () => {
  const historia = (habits: Habit[], habit: Habit | null, checks: Checks) =>
    habitHistory({ habits, habit, checks, today: DZIS, weekStart: "mon" });
  const dzien = (h: ReturnType<typeof historia>, date: string) => h.weeks.flat().find((d) => d.date === date);

  it("wszystkie: średni dzienny udział, także z nawykiem z archiwum", () => {
    const a = nawyk("A", null, [{ ...codziennie, validFrom: "2026-11-16" }]);
    const b = nawyk("B", null, [{ ...codziennie, validFrom: "2026-11-16" }, { ...codziennie, validFrom: DZIS, type: "paused" }]);
    // 16.11: 1 z 2, 17.11: 1 z 1 (B już w archiwum)
    const h = historia([a, b], null, new Map([["A", new Set(["2026-11-16", DZIS])]]));
    expect(h.percent).toBe(75);
    expect(h.weeks).toHaveLength(26);
    expect(dzien(h, "2026-11-16")).toMatchObject({ level: 2, text: "16.11: 1 z 2 nawyków" });
    expect(dzien(h, DZIS)).toMatchObject({ level: 4, text: "17.11: 1 z 1 nawyku" });
    expect(dzien(h, "2026-11-15")).toMatchObject({ level: null, text: "15.11: nie w planie" });
    expect(dzien(h, "2026-11-18")).toMatchObject({ level: null, text: "18.11: jeszcze przed nami" });
  });

  it("jeden nawyk: dni z planu, a „X razy w tygodniu” wobec oczekiwanych", () => {
    const pnSr = nawyk("R", null, [{ validFrom: "2026-11-09", type: "weekdays", weekdays: [1, 3], timesPerWeek: null }]);
    const h = historia([], pnSr, new Map([["R", new Set(["2026-11-09", "2026-11-16"])]]));
    expect(h.percent).toBe(67);
    expect(dzien(h, "2026-11-11")?.text).toBe("11.11: niezrobione");
    expect(dzien(h, "2026-11-12")?.text).toBe("12.11: nie w planie");

    // 14 dni × 3/7 = 6 oczekiwanych, 3 zrobione
    const x = nawyk("X", null, [{ validFrom: "2026-11-04", type: "times_per_week", weekdays: [], timesPerWeek: 3 }]);
    expect(historia([], x, new Map([["X", new Set(["2026-11-05", "2026-11-06", "2026-11-12"])]])).percent).toBe(50);
  });

  it("bez nawyków nie ma procentu", () => {
    expect(historia([], null, new Map()).percent).toBeNull();
  });
});
