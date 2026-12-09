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
  monthTotals,
  ownSport,
  phoneSubline,
  nextTraining,
  recentRecords,
  sportStatus,
  weekGoalProgress,
  calendarWeekSummary,
  kpiMonth,
  ownSportItems,
  ownTiles,
  runningInfo,
  upcoming,
  webSubline,
  weekAxis,
  weekGoal,
  type SportViewFilter,
} from "./sport-table-model";

const DZIS = "2026-12-02"; // środa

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

describe("sportStatus", () => {
  it("zrobiony trening to done", () => {
    expect(sportStatus(poz({ planned: false }), DZIS)).toBe("done");
  });
  it("plan z started_at to in_progress", () => {
    expect(sportStatus(poz({ planned: true, startedAt: "2026-12-02T07:00:00Z" }), DZIS)).toBe("in_progress");
  });
  it("plan w przyszłości to planned", () => {
    expect(sportStatus(poz({ planned: true, date: "2026-12-05" }), DZIS)).toBe("planned");
  });
  it("plan na dziś to jeszcze planned", () => {
    expect(sportStatus(poz({ planned: true, date: DZIS }), DZIS)).toBe("planned");
  });
  it("plan z minionym dniem to skipped", () => {
    expect(sportStatus(poz({ planned: true, date: "2026-12-01" }), DZIS)).toBe("skipped");
  });
  it("skipped_at wygrywa z planned i in_progress", () => {
    expect(sportStatus(poz({ planned: true, date: "2026-12-05", skippedAt: "2026-12-02T08:00:00Z" }), DZIS)).toBe("skipped");
  });
  it("rozpoczęty trening starszy niż doba to skipped, wczorajszy dalej in_progress", () => {
    expect(sportStatus(poz({ planned: true, date: "2026-11-29", startedAt: "2026-11-29T07:00:00Z" }), DZIS)).toBe("skipped");
    expect(sportStatus(poz({ planned: true, date: "2026-12-01", startedAt: "2026-12-01T07:00:00Z" }), DZIS)).toBe("in_progress");
  });
  it("wystąpienie szablonu w przyszłości to planned", () => {
    expect(sportStatus(poz({ key: "t:a:2026-12-04", sessionId: null, templateId: "a", planned: true, date: "2026-12-04", kind: "gym" }), DZIS)).toBe("planned");
  });
});

describe("nextTraining i „W toku”", () => {
  it("trening w toku nie jest „Następnym” (nie da się go pominąć ani przenieść)", () => {
    const wToku = poz({ key: "a", planned: true, date: DZIS, startedAt: "2026-12-02T07:00:00Z" });
    const dalej = poz({ key: "b", planned: true, date: "2026-12-04" });
    expect(nextTraining([wToku, dalej], DZIS)?.key).toBe("b");
  });
});

describe("applyView", () => {
  const lista = [
    poz({ key: "a", title: "Bieg łatwy", date: "2026-11-28", distanceKm: 5, durationS: 1500 }),
    poz({ key: "b", title: "Push", kind: "gym", date: "2026-11-30" }),
    poz({ key: "c", title: "Żółw", kind: "other", date: "2026-12-04", planned: true }),
    poz({ key: "d", title: "Bieg długi", date: "2026-11-28", distanceKm: 15, durationS: 5400 }),
  ];
  const ctx = { today: DZIS, weekStart: "mon" as const };

  it("filtr rodzaju", () => {
    expect(applyView(lista, { ...domyslny, kind: "gym" }, ctx).map((i) => i.key)).toEqual(["b"]);
  });
  it("kind planned zostawia tylko zaplanowane", () => {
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
    const s = headlineStats([poz({ kind: "gym", date: "2026-12-01" })], dane, DZIS);
    expect(s.monthRunKm).toBe(0);
    expect(s.paceS).toBeNull();
    expect(Number.isNaN(s.gymVolumeKg)).toBe(false);
  });
  it("liczy tydzień, km, tempo i pominięte", () => {
    const s = headlineStats(
      [
        poz({ key: "1", date: "2026-12-01", distanceKm: 10, durationS: 3000 }),
        poz({ key: "2", date: "2026-11-20", distanceKm: 5, durationS: 1500 }),
        poz({ key: "3", date: "2026-12-01", planned: true }),
      ],
      dane,
      DZIS,
    );
    expect(s.weekDone).toBe(1);
    expect(s.weekGoal).toBe(4);
    expect(s.monthRunKm).toBe(10);
    expect(s.paceS).toBe(300);
    expect(s.skipped).toBe(1);
  });
  it("cel 0 daje weekGoal null", () => {
    expect(headlineStats([], { ...dane, profile: { ...profil, weeklyWorkoutsGoal: 0 } }, DZIS).weekGoal).toBeNull();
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
    expect(nextTraining([a, b, stary], DZIS)?.key).toBe("b");
  });
  it("brak planu daje null", () => {
    expect(nextTraining([poz({})], DZIS)).toBeNull();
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
    expect(activeFilterCount({ ...domyslny, statuses: ["done", "skipped"], minEffort: 7, onlyNotes: true })).toBe(3);
  });
});

describe("tableCells", () => {
  it("bieg: dystans, tempo, czas, wysiłek", () => {
    const c = tableCells(poz({ distanceKm: 12, durationS: 4212, difficulty: 7, note: "dobrze" }), dane, DZIS);
    expect(c).toMatchObject({ status: "done", dist: "12,0 km", pace: "5:51 /km", time: "1:10:12", effort: 7, note: "dobrze" });
  });
  it("plan bez danych daje kreski", () => {
    const c = tableCells(poz({ planned: true, date: "2026-12-10", kind: "gym" }), dane, DZIS);
    expect(c).toMatchObject({ status: "planned", dist: "—", pace: "—", time: "—", effort: null, note: "—" });
  });
  it("inny sport z kcal", () => {
    expect(tableCells(poz({ kind: "other", kcal: 655, durationS: 4500 }), dane, DZIS).dist).toBe("≈ 655 kcal");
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

describe("telefon: Twój sport i liczby nagłówka", () => {
  it("ownSport: tylko jeden włączony inny sport", () => {
    expect(ownSport({ run: { on: true, goal: null }, gym: { on: true, goal: null } })).toBeNull();
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } })).toBe("pole dance");
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, tenis: { on: true, goal: null }, joga: { on: true, goal: null } })).toBeNull();
    expect(ownSport({ run: { on: true, goal: null }, gym: { on: false, goal: null }, tenis: { on: true, goal: null } })).toBeNull();
    expect(ownSport(undefined)).toBeNull();
  });

  it("phoneSubline: km, siłownie i inne z bieżącego miesiąca", () => {
    const items = [
      poz({ date: "2026-12-01", distanceKm: 10.4, durationS: 3600 }),
      poz({ key: "g1", kind: "gym", title: "Push", date: "2026-12-01" }),
      poz({ key: "o1", kind: "other", title: "Tenis", date: "2026-12-01" }),
      poz({ key: "p1", kind: "gym", title: "Pull", date: "2026-12-05", planned: true }),
      poz({ key: "x", date: "2026-11-20", distanceKm: 5, durationS: 1800 }),
    ];
    expect(phoneSubline(items, DZIS)).toBe("Grudzień: 10,4 km · 1 siłownia · 1 inny");
    expect(phoneSubline([], DZIS)).toBe("Grudzień: 0,0 km");
  });

  it("monthTotals: tylko wykonane z bieżącego miesiąca", () => {
    const items = [
      poz({ date: "2026-12-01", distanceKm: 6, durationS: 1800 }),
      poz({ key: "g1", kind: "gym", date: "2026-12-01", durationS: 3600 }),
      poz({ key: "p1", date: "2026-12-05", planned: true, distanceKm: 10 }),
      poz({ key: "x", date: "2026-11-20", distanceKm: 5, durationS: 1800 }),
    ];
    expect(monthTotals(items, DZIS)).toEqual({ km: 6, done: 2, durationS: 5400 });
  });
});

// ───────────────────────── Modele ekranu webowego (makieta CMSport) ─────────────────────────

const WT = "2026-11-17"; // wtorek, tydzień 16–22 lis
const TERAZ = 16 * 60 + 20; // 16:20

const trwajacy = poz({ key: "s:run-now", title: "Bieg 10 km", planned: true, date: WT, startMin: 960, durationMin: 60, distanceKm: 10, runKind: "easy" });
const dlugi = poz({ key: "s:run-long", title: "Długi bieg", planned: true, date: "2026-11-21", startMin: 480, durationMin: 80, distanceKm: 14, runKind: "long" });
const push = poz({ key: "t:push:2026-11-19", sessionId: null, templateId: "tp", kind: "gym", title: "Push", planned: true, date: "2026-11-19", startMin: 1020, durationMin: 60 });
const rower = poz({ key: "s:rower", kind: "other", title: "Rower", color: "#2563eb", planned: true, date: "2026-11-20", startMin: 1080, durationMin: 60, distanceKm: 25 });
const joga = poz({ key: "s:joga", kind: "other", title: "Joga", planned: true, date: "2026-11-22", startMin: 1140, durationMin: 60 });
const profilWt: SportProfile = { ...profil, weeklyKmGoal: 25, weeklyWorkoutsGoal: 4 };
const daneWt = {
  exercises: [],
  setsHistory: [],
  templates: [{ id: "tp", name: "Push", items: [{ sets_count: 7 }, { sets_count: 6 }] }] as never,
  profile: profilWt,
};
const tydzien = [trwajacy, dlugi, push, rower];

describe("status „trwa” z bieżącą godziną", () => {
  it("plan dziś z teraz w bloku trwa, przed blokiem i po bloku nie", () => {
    expect(sportStatus(trwajacy, WT, TERAZ)).toBe("in_progress");
    expect(sportStatus(trwajacy, WT, 959)).toBe("planned");
    expect(sportStatus(trwajacy, WT, 1020)).toBe("planned");
    expect(sportStatus(trwajacy, WT)).toBe("planned");
  });
  it("pominięty i inny dzień nie trwają", () => {
    expect(sportStatus({ ...trwajacy, skippedAt: "2026-11-17T10:00:00Z" }, WT, TERAZ)).toBe("skipped");
    expect(sportStatus({ ...trwajacy, date: "2026-11-18" }, WT, TERAZ)).toBe("planned");
  });
  it("runningInfo: do 17:00, ile minut za Tobą i zostało", () => {
    expect(runningInfo(trwajacy, TERAZ)).toMatchObject({ until: "do 17:00", range: "16:00–17:00", elapsedLabel: "20 min za Tobą", remainingLabel: "40 min zostało", percent: 33 });
  });
});

describe("weekAxis", () => {
  const os = weekAxis([...tydzien, joga], daneWt, WT, TERAZ, false);
  it("7 dni od poniedziałku, dziś oznaczony", () => {
    expect(os.map((d) => d.weekday)).toEqual(["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."]);
    expect(os[1]).toMatchObject({ dayNum: 17, isToday: true, plannedValue: 10, doneValue: 0, label: "10 km" });
  });
  it("trening bez km to kropka, a przycisk ma podpis (serie z szablonu, km, nazwa sportu)", () => {
    expect(os[3].dots).toMatchObject([{ title: "Push", planned: true }]);
    expect(os[3].trainings[0]).toMatchObject({ title: "Push", subtitle: "13 serii", status: "planned" });
    expect(os[5].trainings[0].subtitle).toBe("14 km");
    expect(os[4].trainings[0].subtitle).toBe("25 km");
    expect(os[6].trainings[0].subtitle).toBe("Joga");
    expect(os[1].trainings[0].status).toBe("in_progress");
  });
  it("wysokość słupka: suma / maks. · 1,1 · 92 px", () => {
    expect(os[5].heightPx).toBeCloseTo((14 / (14 * 1.1)) * 92, 5);
  });
  it("Twój sport: sesje zamiast km, bez kropek", () => {
    const o = weekAxis([joga], daneWt, WT, TERAZ, true);
    expect(o[6]).toMatchObject({ plannedValue: 1, label: "1 sesja", dots: [] });
  });
});

describe("weekGoal", () => {
  it("trwa trening: pasek z planem, brakuje 1 km, treningi a / b · c w planie", () => {
    const g = weekGoal(tydzien, daneWt, WT, TERAZ, null);
    expect(g.bar).toMatchObject({ counterText: "0 / 25 km", withPlanText: "z planem 24 km", missingBadge: "brakuje 1 km", missing: 1, donePct: 0 });
    expect(g.bar!.planPct).toBeCloseTo(96, 5);
    expect(g.bar!.missingPct).toBeCloseTo(4, 5);
    expect(g.bar!.aria).toBe("Bieg: 0 z 25 km, w planie 24 km");
    expect(g.workouts?.text).toBe("Treningi: 0 / 4 · 4 w planie");
    expect(g.title).toBe("Teraz biegniesz 10 km");
    expect(g.description).toBe("Do końca tygodnia zostało 5 dni. Plan nie pokrywa celu: jeszcze 24 km biegu i 4 treningi.");
    expect(g.headBadge).toBe("Brakuje 1 km do celu");
    expect(g.range).toBe("16–22 lis");
  });
  it("plan pokrywa cel", () => {
    const g = weekGoal([trwajacy, { ...dlugi, distanceKm: 15 }], daneWt, WT, TERAZ, null);
    expect(g.headBadge).toBe("Plan tygodnia pokrywa cel");
    expect(g.bar!.missingBadge).toBeNull();
    expect(g.description).toContain("Plan pokrywa cel: jeszcze 25 km biegu i 2 treningi.");
  });
  it("nic nie trwa: tytuł o zapisanym biegu i ile zostało", () => {
    const zrobiony = poz({ key: "d", date: "2026-11-16", distanceKm: 8, durationS: 2700 });
    const g = weekGoal([zrobiony, dlugi], daneWt, WT, 600, null);
    expect(g.title).toBe("Bieg zapisany, cel coraz bliżej");
    expect(g.description).toBe("Zostało 17 km do celu.");
    expect(g.bar).toMatchObject({ counterText: "8 / 25 km", missing: 3 });
  });
  it("Twój sport: cel w sesjach", () => {
    const g = weekGoal([joga], daneWt, WT, TERAZ, { name: "joga", goal: 2 });
    expect(g.bar).toMatchObject({ counterText: "Joga 0 / 2 sesje", withPlanText: "z planem 1 z 2", missingBadge: "brakuje 1 sesji" });
    expect(g.title).toBe("2 sesje do celu tygodnia");
    expect(g.workouts).toBeNull();
  });
  it("bez celu km pasek znika", () => {
    expect(weekGoal(tydzien, { ...daneWt, profile: { ...profilWt, kmGoalOn: false } }, WT, TERAZ, null).bar).toBeNull();
  });
});

describe("upcoming", () => {
  it("planowane od dziś rosnąco, bez trwającego; meta jak w makiecie", () => {
    const u = upcoming([joga, rower, dlugi, push, trwajacy], daneWt, WT, TERAZ);
    expect(u.map((x) => x.key)).toEqual(["t:push:2026-11-19", "s:rower", "s:run-long", "s:joga"]);
    expect(u.map((x) => x.meta)).toEqual(["Siłownia · szablon Push · 13 serii", "Rower · 25 km", "Bieg · plan 14 km", "Joga · 19:00–20:00"]);
    expect(u[0]).toMatchObject({ first: true, dayNum: 19, weekday: "czw.", dateLabel: "czw. 19.11" });
  });
  it("zakres do dnia", () => {
    expect(upcoming([push, joga], daneWt, WT, TERAZ, "2026-11-20")).toHaveLength(1);
  });
});

describe("calendarWeekSummary", () => {
  const zrobiony = poz({ key: "d", date: "2026-11-10", distanceKm: 12.34, durationS: 3600 });
  it("tydzień minionym: km, liczba treningów i pasek względem celu", () => {
    const s = calendarWeekSummary([zrobiony], "2026-11-09", WT, TERAZ, { goal: 25, own: false });
    expect(s).toMatchObject({ label: "tydz. 46", state: "past", value: "12,3 km", caption: "1 trening" });
    expect(s.bar!.donePct).toBeCloseTo(49.36, 2);
  });
  it("bieżący: zrobione i w planie; przyszły pusty: „—” i „nic w planie”", () => {
    expect(calendarWeekSummary([zrobiony, trwajacy], "2026-11-16", WT, TERAZ, { goal: 25, own: false }).caption).toBe("1 w planie");
    const przyszly = calendarWeekSummary([], "2026-11-23", WT, TERAZ, { goal: 25, own: false });
    expect(przyszly).toMatchObject({ state: "future", value: "—", caption: "nic w planie", bar: null });
  });
  it("bez treningów i Twój sport", () => {
    expect(calendarWeekSummary([], "2026-11-09", WT, TERAZ, { goal: 25, own: false }).caption).toBe("bez treningów");
    expect(calendarWeekSummary([poz({ kind: "other", title: "Joga", date: "2026-11-10" })], "2026-11-09", WT, TERAZ, { goal: 2, own: true }).value).toBe("1 ses.");
  });
});

describe("kpiMonth", () => {
  const ctx = [
    poz({ key: "o1", date: "2026-10-05", distanceKm: 36.3, durationS: 11000 }),
    poz({ key: "n1", date: "2026-11-03", distanceKm: 42.4, durationS: 13000 }),
    poz({ key: "n2", date: "2026-11-05", kind: "gym", title: "Push", sessionId: "g1", distanceKm: null }),
    poz({ key: "o2", date: "2026-10-06", kind: "gym", title: "Push", sessionId: "g0", distanceKm: null }),
    poz({ key: "n3", date: "2026-11-06", planned: true }),
  ];
  const dane2 = { ...daneWt, setsHistory: [
    { sessionId: "g1", startLocal: "2026-11-05T10:00", title: "Push", completed: true, sets: [{ exercise_id: "e", done: true, weight_kg: 100, reps: 10, set_type: "N" }, { exercise_id: "e", done: true, weight_kg: 100, reps: 10, set_type: "N" }] },
    { sessionId: "g0", startLocal: "2026-10-06T10:00", title: "Push", completed: true, sets: [{ exercise_id: "e", done: true, weight_kg: 100, reps: 10, set_type: "N" }] },
  ] as never };
  const k = kpiMonth(ctx, dane2, WT, null);
  it("bieg: wartość, różnica do poprzedniego miesiąca i podpis", () => {
    expect(k[0]).toMatchObject({ label: "Bieg w listopadzie", valueText: "42,4", unit: "km", delta: { text: "6,1 km", dir: "up" }, caption: "październik: 36,3 km" });
  });
  it("siłownia: objętość, zmiana w procentach, treningi i serie", () => {
    expect(k[1]).toMatchObject({ label: "Objętość siłowni", value: 2000, valueText: "2 000", delta: { text: "100%", dir: "up" }, caption: "1 trening · 2 serie" });
  });
  it("zrobione, pominięte i rekordy", () => {
    expect(k[2]).toMatchObject({ value: 2, delta: { text: "0", dir: "flat" } });
    expect(k[2].caption).toBe("pominięte: 1");
    expect(k[3].label).toBe("Rekordy");
  });
  it("bez poprzedniego miesiąca brak różnicy", () => {
    expect(kpiMonth([ctx[1]], dane2, WT, null)[0].delta).toBeNull();
  });
  it("Twój sport: sesje, czas, trudność, pominięte", () => {
    const joga1 = poz({ kind: "other", title: "Joga", date: "2026-11-03", durationS: 3600, difficulty: 6 });
    const ko = kpiMonth([joga1, poz({ kind: "other", title: "Joga", key: "j0", date: "2026-10-03", durationS: 1800, difficulty: 4 })], dane2, WT, "joga");
    expect(ko.map((c) => c.label)).toEqual(["Sesje", "Czas", "Śr. trudność", "Pominięte"]);
    expect(ko[1]).toMatchObject({ valueText: "1 h 00 min", delta: { text: "30 min", dir: "up" } });
    expect(ko[2].valueText).toBe("6/10");
  });
});

describe("ownTiles, ownSportItems, webSubline", () => {
  const j1 = poz({ key: "j1", kind: "other", title: "Pole dance", date: "2026-11-12", durationS: 3600, difficulty: 7, note: "ayesha bez pomocy" });
  const j2 = poz({ key: "j2", kind: "other", title: "Pole dance", date: "2026-11-05", durationS: 3600, difficulty: 5 });
  it("kafelki", () => {
    expect(ownTiles([j1, j2], WT)).toMatchObject({
      last: { value: "ayesha bez pomocy", caption: "czw. 12.11" },
      avgSession: { value: "1 h 00 min", caption: "2 sesje w listopadzie" },
      avgEffort: { value: "6/10", caption: "ostatnio 7/10" },
    });
  });
  it("zawężenie do sportu i podtytuły", () => {
    expect(ownSportItems([j1, push], "pole dance")).toEqual([j1]);
    expect(ownSportItems([j1, push], null)).toHaveLength(2);
    expect(webSubline([j1, j2], WT, 0, "pole dance")).toBe("Twój sport: Pole dance · listopad · 2 sesje");
    expect(webSubline([], WT, 0, null)).toBe("Jeszcze bez treningów");
    expect(webSubline([push], WT, 0, null)).toBe(sportSubline([push], WT, 0));
  });
});
