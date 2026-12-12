import { describe, expect, it } from "vitest";

import type { SportProfile } from "./load-sport";
import type { SportItem } from "./model";
import { moveDays, ownSport, weekModel } from "./week-model";

// Dziś wtorek 17.11.2026, 10:00; tydzień pon 16 – nd 22
const ZEGAR = { today: "2026-11-17", nowMin: 600 };

function wpis(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-17", startMin: 1080, durationMin: 60,
    title: "Spokojny", planned: true, showInCalendar: true, distanceKm: null, durationS: null, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
  };
}

const PROFIL: SportProfile = {
  timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", weightKg: null,
  workoutsGoalOn: true, weeklyWorkoutsGoal: 4, kmGoalOn: true, weeklyKmGoal: 25,
};

// Makieta: bieg 10 km trwa, Push w czw, Rower w pt, Długi bieg 14 km w sob
const TYDZIEN = [
  wpis({ key: "s:a", date: "2026-11-17", startMin: 540, durationMin: 120, title: "Bieg 10 km", distanceKm: 10 }),
  wpis({ key: "s:b", kind: "gym", date: "2026-11-19", startMin: 1140, durationMin: 90, title: "Push" }),
  wpis({ key: "s:c", kind: "other", date: "2026-11-20", title: "Rower", distanceKm: 25 }),
  wpis({ key: "s:d", date: "2026-11-21", title: "Długi bieg", distanceKm: 14, sessionId: "d" }),
];

describe("weekModel", () => {
  it("wartości z makiety: plan 10 + 14 przy celu 25 km", () => {
    const m = weekModel(TYDZIEN, PROFIL, ZEGAR);
    expect([m.from, m.to]).toEqual(["2026-11-16", "2026-11-22"]);
    expect(m.goals[0]).toMatchObject({ key: "km", done: 0, planned: 24, goal: 25, missing: 1 });
    expect(m.goals[1]).toMatchObject({ key: "workouts", done: 0, planned: 4, goal: 4, missing: 0 });
    expect(m.title).toBe("Zostało 25 km i 4 treningi");
    expect(m.gap?.text).toBe("Do celu brakuje 1 km. Wydłuż „Długi bieg” w sob do 15 km.");
    expect(m.gap?.action).toMatchObject({ kind: "extend", toKm: 15 });
    expect(m.covered).toBe(false);
    expect(m.days).toHaveLength(7);
    expect(m.days[1].items[0].status).toBe("live");
    expect(m.next).toBe("Następny: Push · czw. 19.11 · za 2 dni · teraz trwa Bieg 10 km");
  });

  it("bieg bez sessionId nie jest wydłużany: akcja planowania biegu", () => {
    const m = weekModel(TYDZIEN.map((i) => (i.key === "s:d" ? { ...i, sessionId: null } : i)), PROFIL, ZEGAR);
    expect(m.gap).toMatchObject({ text: "Do celu brakuje 1 km.", action: { kind: "plan", what: "run", label: "Zaplanuj bieg" } });
  });

  it("niezrobiony nie liczy się do planu", () => {
    const m = weekModel([...TYDZIEN, wpis({ key: "s:x", date: "2026-11-16", distanceKm: 8, skippedAt: "2026-11-16T10:00:00Z" })], PROFIL, ZEGAR);
    expect(m.goals[0].planned).toBe(24);
    expect(m.goals[0].missing).toBe(1);
  });

  it("cel km wyłączony: luka liczy treningi", () => {
    const m = weekModel(TYDZIEN.slice(0, 2), { ...PROFIL, kmGoalOn: false }, ZEGAR);
    expect(m.goals.map((g) => g.key)).toEqual(["workouts"]);
    expect(m.goals[0].missing).toBe(2);
    expect(m.gap?.text).toBe("Do celu brakuje 2 treningów.");
    expect(m.gap?.action).toMatchObject({ kind: "plan" });
  });

  it("oba cele wyłączone: bez luki i bez tytułu o celu", () => {
    const m = weekModel(TYDZIEN, { ...PROFIL, kmGoalOn: false, workoutsGoalOn: false }, ZEGAR);
    expect(m.goals).toEqual([]);
    expect(m.gap).toBeNull();
    expect(m.title).toBe("");
    expect(m.covered).toBe(false);
  });

  it("cel osiągnięty: tytuł, brak luki, plan pokrywa cel", () => {
    const zrobione = [wpis({ key: "s:z", date: "2026-11-16", planned: false, distanceKm: 25, durationS: 7000 })];
    const m = weekModel(zrobione, { ...PROFIL, workoutsGoalOn: false }, ZEGAR);
    expect(m.title).toBe("Cel tygodnia osiągnięty");
    expect(m.gap).toBeNull();
    expect(m.covered).toBe(true);
    expect(m.next).toBe("Do końca tygodnia nic więcej w planie.");
  });

  it("własny sport: sesje tego sportu i luka bez terminu", () => {
    const profil = { ...PROFIL, tracked: { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } } };
    const pole = (key: string, date: string, over: Partial<SportItem> = {}) => wpis({ key, kind: "other", title: "Pole dance", date, ...over });
    const m = weekModel([pole("s:p1", "2026-11-19"), pole("s:p2", "2026-11-16", { planned: false, durationS: 3600 }), wpis({ key: "s:r", distanceKm: 5 })], profil, ZEGAR);
    expect(m.goals).toEqual([{ key: "own", label: "Pole dance", done: 1, planned: 1, goal: 2, missing: 0 }]);
    expect(m.title).toBe("Została 1 sesja do celu");
    expect(m.gap).toBeNull();
    const bez = weekModel([pole("s:p1", "2026-11-19")], profil, ZEGAR);
    expect(bez.goals[0]).toMatchObject({ done: 0, planned: 1, missing: 1 });
    expect(bez.gap?.action).toMatchObject({ kind: "plan", what: "other" });
    expect(bez.gap?.text).toBe("Do celu brakuje 1 sesji — na drugą nie ma jeszcze terminu.");
    const trzy = weekModel([], { ...profil, tracked: { ...profil.tracked, "pole dance": { on: true, goal: 3 } } }, ZEGAR);
    expect(trzy.gap?.text).toBe("Do celu brakuje 3 sesji — nie mają jeszcze terminu.");
    const jedna = weekModel([], { ...profil, tracked: { ...profil.tracked, "pole dance": { on: true, goal: 1 } } }, ZEGAR);
    expect(jedna.gap?.text).toBe("Do celu brakuje 1 sesji — nie ma jeszcze terminu.");
    const bezCelu = weekModel([], { ...profil, tracked: { ...profil.tracked, "pole dance": { on: true, goal: null } } }, ZEGAR);
    expect(bezCelu.goals).toEqual([]);
    expect(bezCelu.gap).toBeNull();
  });
});

describe("weekModel: tydzień od niedzieli i do potwierdzenia", () => {
  it("weekStart sun: tydzień nd 15 – sob 21", () => {
    const m = weekModel([], { ...PROFIL, weekStart: "sun" }, ZEGAR);
    expect([m.from, m.to]).toEqual(["2026-11-15", "2026-11-21"]);
    expect(m.days[0].date).toBe("2026-11-15");
  });

  it("trening do potwierdzenia liczy się do planu", () => {
    const item = wpis({ key: "s:t", date: "2026-11-17", startMin: 300, durationMin: 60, distanceKm: 5 });
    const m = weekModel([item], { ...PROFIL, workoutsGoalOn: false }, ZEGAR);
    expect(m.days[1].items[0].status).toBe("toConfirm");
    expect(m.goals[0]).toMatchObject({ done: 0, planned: 5, missing: 20 });
  });
});

describe("moveDays", () => {
  it("w niedzielę moveDays daje 6 kolejnych dni", () => {
    const dni = moveDays([], wpis({ date: "2026-11-22" }), { today: "2026-11-22", nowMin: 600 });
    expect(dni.map((d) => d.date)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]);
    expect(dni.every((d) => d.free)).toBe(true);
  });

  it("zajęty dzień ma free=false, niezrobiony i sam trening go nie zajmują", () => {
    const ruszany = wpis({ key: "s:m", date: "2026-11-16" });
    const dni = moveDays(
      [ruszany, wpis({ key: "s:1", date: "2026-11-18" }), wpis({ key: "s:2", date: "2026-11-19", skippedAt: "2026-11-19T10:00:00Z" })],
      ruszany,
      ZEGAR,
    );
    expect(dni[0]).toEqual({ date: "2026-11-18", free: false });
    expect(dni[1]).toEqual({ date: "2026-11-19", free: true });
  });

  it("pomija dzień samego treningu", () => {
    const dni = moveDays([], wpis({ date: "2026-11-19" }), ZEGAR);
    expect(dni).toHaveLength(6);
    expect(dni.map((d) => d.date)).not.toContain("2026-11-19");
  });
});

describe("ownSport", () => {
  it("tylko gdy bieg i siłownia wyłączone, a inny sport włączony", () => {
    expect(ownSport(undefined)).toBeNull();
    expect(ownSport({ run: { on: true, goal: null }, gym: { on: false, goal: null }, tenis: { on: true, goal: 1 } })).toBeNull();
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, tenis: { on: false, goal: null } })).toBeNull();
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 }, tenis: { on: true, goal: null } })).toEqual({ name: "Pole dance", goal: 2 });
  });
});
