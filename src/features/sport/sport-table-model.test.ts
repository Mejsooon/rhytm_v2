import { describe, expect, it } from "vitest";
import type { SportItem } from "./model";
import type { SportProfile } from "./load-sport";
import {
  BUILTIN_VIEWS,
  activeFilterCount,
  sportSubline,
  tableCells,
  applyView,
  headlineStats,
  nextTraining,
  recentRecords,
  weekGoalProgress,
  type SportViewFilter,
} from "./sport-table-model";

const DZIS = "2026-12-02"; // środa
const TERAZ = { today: DZIS, nowMin: 360 }; // 6:00, przed planami z godziną 7:00

function poz(p: Partial<SportItem>): SportItem {
  return {
    key: p.key ?? `s:${p.title ?? "x"}-${p.date ?? DZIS}`,
    kind: "run",
    sessionId: "id",
    templateId: null,
    date: DZIS,
    startMin: 420,
    durationMin: 60,
    title: "Bieg",
    planned: false,
    showInCalendar: true,
    distanceKm: null,
    durationS: null,
    kcal: null,
    difficulty: null,
    runKind: null,
    note: null,
    startLocal: null,
    endLocal: null,
    skipReason: null,
    feeling: null,
    ...p,
  };
}

const profil: SportProfile = {
  timezone: "Europe/Warsaw",
  weekStart: "mon",
  clock: "24",
  weightKg: 80,
  workoutsGoalOn: true,
  weeklyWorkoutsGoal: 4,
  kmGoalOn: true,
  weeklyKmGoal: 30,
};

const dane = { exercises: [], setsHistory: [], templates: [], profile: profil };

const domyslny: SportViewFilter = {
  kind: "all",
  statuses: [],
  minEffort: 0,
  range: "all",
  onlyRecords: false,
  onlyNotes: false,
  query: "",
  sort: { by: "date", dir: "asc" },
};

describe("nextTraining i „W toku”", () => {
  it("trening w toku nie jest „Następnym” (nie da się go pominąć ani przenieść)", () => {
    const wToku = poz({ key: "a", planned: true, date: DZIS, startedAt: "2026-12-02T07:00:00Z" });
    const dalej = poz({ key: "b", planned: true, date: "2026-12-04" });
    expect(nextTraining([wToku, dalej], TERAZ)?.key).toBe("b");
  });
  it("dzisiejszy plan po swojej godzinie dalej jest „Następnym”", () => {
    const dzis = poz({ key: "a", planned: true, date: DZIS });
    expect(nextTraining([dzis], { today: DZIS, nowMin: 1200 })?.key).toBe("a");
  });
});

describe("applyView", () => {
  const lista = [
    poz({ key: "a", title: "Bieg łatwy", date: "2026-11-28", distanceKm: 5, durationS: 1500 }),
    poz({ key: "b", title: "Push", kind: "gym", date: "2026-11-30" }),
    poz({ key: "c", title: "Żółw", kind: "other", date: "2026-12-04", planned: true }),
    poz({ key: "d", title: "Bieg długi", date: "2026-11-28", distanceKm: 15, durationS: 5400 }),
  ];
  const ctx = { ...TERAZ, weekStart: "mon" as const };

  it("filtr rodzaju", () => {
    expect(applyView(lista, { ...domyslny, kind: "gym" }, ctx).map((i) => i.key)).toEqual(["b"]);
  });
  it("kind planned zostawia to, co w planie, bez niezrobionych", () => {
    const miniony = poz({ key: "e", planned: true, date: "2026-12-01" });
    expect(applyView([...lista, miniony], { ...domyslny, kind: "planned" }, ctx).map((i) => i.key)).toEqual(["c"]);
    expect(applyView(lista, { ...domyslny, kind: "planned" }, ctx).map((i) => i.key)).toEqual(["c"]);
  });
  it("szukanie bez wielkości liter i polskich znaków", () => {
    expect(applyView(lista, { ...domyslny, query: "ZOLW" }, ctx).map((i) => i.key)).toEqual(["c"]);
    expect(applyView(lista, { ...domyslny, query: "łatwy" }, ctx).map((i) => i.key)).toEqual(["a"]);
  });
  it("sortowanie po dacie jest stabilne (remis po kluczu)", () => {
    expect(applyView(lista, domyslny, ctx).map((i) => i.key)).toEqual(["a", "d", "b", "c"]);
  });
  it("sortowanie po dystansie malejąco, bez dystansu na końcu", () => {
    const wynik = applyView(lista, { ...domyslny, sort: { by: "distance", dir: "desc" } }, ctx).map((i) => i.key);
    expect(wynik.slice(0, 2)).toEqual(["d", "a"]);
  });
  it("widok Ten tydzień zostawia dni bieżącego tygodnia", () => {
    const tydzien = BUILTIN_VIEWS.find((v) => v.name === "Ten tydzień")!;
    // tydzień 30.11–6.12: poniedziałkowy Push (b) i zaplanowany Żółw (c)
    expect(applyView(lista, tydzien.filter, ctx).map((i) => i.key)).toEqual(["b", "c"]);
  });
  it("widok Rekordy zostawia pozycje z recordKeys", () => {
    const rekordy = BUILTIN_VIEWS.find((v) => v.name === "Rekordy")!;
    expect(applyView(lista, rekordy.filter, { ...ctx, recordKeys: new Set(["d"]) }).map((i) => i.key)).toEqual(["d"]);
  });
  it("minimalny wysiłek, tylko z notatką, tylko z rekordem i zakres 30 dni", () => {
    const l = [
      poz({ key: "x", difficulty: 8, note: "mocno", date: "2026-11-30" }),
      poz({ key: "y", difficulty: 4, note: "  ", date: "2026-11-29" }),
      poz({ key: "z", difficulty: null, date: "2026-09-01" }),
    ];
    expect(applyView(l, { ...domyslny, minEffort: 7 }, ctx).map((i) => i.key)).toEqual(["x"]);
    expect(applyView(l, { ...domyslny, onlyNotes: true }, ctx).map((i) => i.key)).toEqual(["x"]);
    expect(applyView(l, { ...domyslny, onlyRecords: true }, { ...ctx, recordKeys: new Set(["y"]) }).map((i) => i.key)).toEqual(["y"]);
    expect(applyView(l, { ...domyslny, range: "30" }, ctx).map((i) => i.key)).toEqual(["y", "x"]);
  });
  it("filtr statusu", () => {
    expect(applyView(lista, { ...domyslny, statuses: ["planned"] }, ctx).map((i) => i.key)).toEqual(["c"]);
  });
});

describe("headlineStats", () => {
  it("bez biegów nie daje NaN", () => {
    const s = headlineStats([poz({ kind: "gym", date: "2026-12-01" })], dane, TERAZ);
    expect(s.monthRunKm).toBe(0);
    expect(s.paceS).toBeNull();
    expect(Number.isNaN(s.gymVolumeKg)).toBe(false);
  });
  it("liczy tydzień, km, tempo i niezrobione", () => {
    const s = headlineStats(
      [
        poz({ key: "1", date: "2026-12-01", distanceKm: 10, durationS: 3000 }),
        poz({ key: "2", date: "2026-11-20", distanceKm: 5, durationS: 1500 }),
        poz({ key: "3", date: "2026-12-01", planned: true }),
      ],
      dane,
      TERAZ,
    );
    expect(s.weekDone).toBe(1);
    expect(s.weekGoal).toBe(4);
    expect(s.monthRunKm).toBe(10);
    expect(s.paceS).toBe(300);
    expect(s.missed).toBe(1);
  });
  it("cel 0 daje weekGoal null", () => {
    expect(headlineStats([], { ...dane, profile: { ...profil, weeklyWorkoutsGoal: 0 } }, TERAZ).weekGoal).toBeNull();
  });
});

describe("weekGoalProgress", () => {
  it("paski km i treningów z tekstem do końca niedzieli", () => {
    const wynik = weekGoalProgress(
      [poz({ date: "2026-11-30", distanceKm: 11.1, durationS: 3600 })],
      profil,
      "2026-11-30",
    );
    expect(wynik).toHaveLength(2);
    expect(wynik[0]).toMatchObject({ label: "Kilometry", done: 11.1, goal: 30 });
    expect(wynik[0].remainingText).toBe("jeszcze 18,9 km do końca niedzieli");
    expect(wynik[1]).toMatchObject({ label: "Treningi", done: 1, goal: 4 });
  });
  it("cel 0 albo wyłączony pomija pasek", () => {
    expect(weekGoalProgress([], { ...profil, weeklyKmGoal: 0, workoutsGoalOn: false }, "2026-11-30")).toEqual([]);
  });
  it("przekroczony cel mówi, że osiągnięty", () => {
    const wynik = weekGoalProgress([poz({ date: "2026-12-01", distanceKm: 40, durationS: 9000 })], profil, "2026-11-30");
    expect(wynik[0].remainingText).toBe("cel osiągnięty");
  });
});

describe("nextTraining", () => {
  it("zwraca najbliższy zaplanowany od dziś", () => {
    const a = poz({ key: "a", planned: true, date: "2026-12-06" });
    const b = poz({ key: "b", planned: true, date: "2026-12-04" });
    const stary = poz({ key: "c", planned: true, date: "2026-12-01" });
    expect(nextTraining([a, b, stary], TERAZ)?.key).toBe("b");
  });
  it("brak planu daje null", () => {
    expect(nextTraining([poz({})], TERAZ)).toBeNull();
  });
});

describe("recentRecords", () => {
  it("bez rekordów zwraca pustą listę", () => {
    expect(recentRecords([], dane, 3)).toEqual([]);
  });
  it("sortuje malejąco po dacie i obcina do n", () => {
    const lista = [
      poz({ key: "a", date: "2026-11-01", distanceKm: 5, durationS: 1500 }),
      poz({ key: "b", date: "2026-11-20", distanceKm: 10, durationS: 3000 }),
    ];
    const wynik = recentRecords(lista, dane, 2);
    expect(wynik).toHaveLength(2);
    expect(wynik[0].date >= wynik[1].date).toBe(true);
  });
});

describe("activeFilterCount", () => {
  it("liczy tylko włączone grupy filtrów", () => {
    expect(activeFilterCount(domyslny)).toBe(0);
    expect(activeFilterCount({ ...domyslny, statuses: ["done", "missed"], minEffort: 7, onlyNotes: true })).toBe(3);
  });
});

describe("tableCells", () => {
  it("bieg: dystans, tempo, czas, wysiłek", () => {
    const c = tableCells(poz({ distanceKm: 12, durationS: 4212, difficulty: 7, note: "dobrze" }), dane, TERAZ);
    expect(c).toMatchObject({ status: "done", dist: "12,0 km", pace: "5:51 /km", time: "1:10:12", effort: 7, note: "dobrze" });
  });
  it("plan bez danych daje kreski", () => {
    const c = tableCells(poz({ planned: true, date: "2026-12-10", kind: "gym" }), dane, TERAZ);
    expect(c).toMatchObject({ status: "planned", dist: "—", pace: "—", time: "—", effort: null, note: "—" });
  });
  it("inny sport z kcal", () => {
    expect(tableCells(poz({ kind: "other", kcal: 655, durationS: 4500 }), dane, TERAZ).dist).toBe("≈ 655 kcal");
  });
});

describe("sportSubline", () => {
  it("składa podtytuł z miesiąca", () => {
    const l = [poz({ key: "1", date: "2026-12-01", distanceKm: 10, durationS: 3000 }), poz({ key: "2", kind: "gym", date: "2026-12-01" })];
    expect(sportSubline(l, DZIS, 3)).toBe("Grudzień: 10,0 km biegu · 1 trening na siłowni · 3 rekordy");
  });
  it("bez rekordów i bez innych sportów pomija te części", () => {
    expect(sportSubline([], DZIS, 0)).toBe("Grudzień: 0,0 km biegu · 0 treningów na siłowni");
  });
});
