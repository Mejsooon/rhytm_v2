import { describe, expect, it } from "vitest";

import type { SportProfile } from "./load-sport";
import type { SportItem } from "./model";
import { moveDays, ownSport, weekModel } from "./week-model";

// Today is Tuesday 17.11.2026, 10:00; week Mon 16 – Sun 22
const CLOCK = { today: "2026-11-17", nowMin: 600 };

function sportItem(over: Partial<SportItem>): SportItem {
  return {
    key: "k", kind: "run", sessionId: "s", templateId: null, date: "2026-11-17", startMin: 1080, durationMin: 60,
    title: "Spokojny", planned: true, showInCalendar: true, distanceKm: null, durationS: null, kcal: null,
    difficulty: null, runKind: null, note: null, startLocal: null, endLocal: null, skipReason: null, feeling: null, ...over,
  };
}

const PROFILE: SportProfile = {
  timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", weightKg: null,
  workoutsGoalOn: true, weeklyWorkoutsGoal: 4, kmGoalOn: true, weeklyKmGoal: 25,
};

// Mockup: a 10 km run is live, Push on Thu, cycling on Fri, a long run of 14 km on Sat
const WEEK = [
  sportItem({ key: "s:a", date: "2026-11-17", startMin: 540, durationMin: 120, title: "Bieg 10 km", distanceKm: 10 }),
  sportItem({ key: "s:b", kind: "gym", date: "2026-11-19", startMin: 1140, durationMin: 90, title: "Push" }),
  sportItem({ key: "s:c", kind: "other", date: "2026-11-20", title: "Rower", distanceKm: 25 }),
  sportItem({ key: "s:d", date: "2026-11-21", title: "Długi bieg", distanceKm: 14, sessionId: "d" }),
];

describe("weekModel", () => {
  it("values from the mockup: plan 10 + 14 with a goal of 25 km", () => {
    const m = weekModel(WEEK, PROFILE, CLOCK);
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

  it("a run without sessionId is not extended: the action plans a run", () => {
    const m = weekModel(WEEK.map((i) => (i.key === "s:d" ? { ...i, sessionId: null } : i)), PROFILE, CLOCK);
    expect(m.gap).toMatchObject({ text: "Do celu brakuje 1 km.", action: { kind: "plan", what: "run", label: "Zaplanuj bieg" } });
  });

  it("a missed one does not count for the plan", () => {
    const m = weekModel([...WEEK, sportItem({ key: "s:x", date: "2026-11-16", distanceKm: 8, skippedAt: "2026-11-16T10:00:00Z" })], PROFILE, CLOCK);
    expect(m.goals[0].planned).toBe(24);
    expect(m.goals[0].missing).toBe(1);
  });

  it("km goal off: the gap counts workouts", () => {
    const m = weekModel(WEEK.slice(0, 2), { ...PROFILE, kmGoalOn: false }, CLOCK);
    expect(m.goals.map((g) => g.key)).toEqual(["workouts"]);
    expect(m.goals[0].missing).toBe(2);
    expect(m.gap?.text).toBe("Do celu brakuje 2 treningów.");
    expect(m.gap?.action).toMatchObject({ kind: "plan" });
  });

  it("both goals off: no gap and no goal title", () => {
    const m = weekModel(WEEK, { ...PROFILE, kmGoalOn: false, workoutsGoalOn: false }, CLOCK);
    expect(m.goals).toEqual([]);
    expect(m.gap).toBeNull();
    expect(m.title).toBe("");
    expect(m.covered).toBe(false);
  });

  it("goal reached: title, no gap, the plan covers the goal", () => {
    const doneItems = [sportItem({ key: "s:z", date: "2026-11-16", planned: false, distanceKm: 25, durationS: 7000 })];
    const m = weekModel(doneItems, { ...PROFILE, workoutsGoalOn: false }, CLOCK);
    expect(m.title).toBe("Cel tygodnia osiągnięty");
    expect(m.gap).toBeNull();
    expect(m.covered).toBe(true);
    expect(m.next).toBe("Do końca tygodnia nic więcej w planie.");
  });

  it("own sport: sessions of this sport and a gap without a date", () => {
    const ownProfile = { ...PROFILE, tracked: { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } } };
    const entry = (key: string, date: string, over: Partial<SportItem> = {}) => sportItem({ key, kind: "other", title: "Pole dance", date, ...over });
    const m = weekModel([entry("s:p1", "2026-11-19"), entry("s:p2", "2026-11-16", { planned: false, durationS: 3600 }), sportItem({ key: "s:r", distanceKm: 5 })], ownProfile, CLOCK);
    expect(m.goals).toEqual([{ key: "own", label: "Pole dance", done: 1, planned: 1, goal: 2, missing: 0 }]);
    expect(m.title).toBe("Została 1 sesja do celu");
    expect(m.gap).toBeNull();
    const empty = weekModel([entry("s:p1", "2026-11-19")], ownProfile, CLOCK);
    expect(empty.goals[0]).toMatchObject({ done: 0, planned: 1, missing: 1 });
    expect(empty.gap?.action).toMatchObject({ kind: "plan", what: "other" });
    expect(empty.gap?.text).toBe("Do celu brakuje 1 sesji — na drugą nie ma jeszcze terminu.");
    const three = weekModel([], { ...ownProfile, tracked: { ...ownProfile.tracked, "pole dance": { on: true, goal: 3 } } }, CLOCK);
    expect(three.gap?.text).toBe("Do celu brakuje 3 sesji — nie mają jeszcze terminu.");
    const one = weekModel([], { ...ownProfile, tracked: { ...ownProfile.tracked, "pole dance": { on: true, goal: 1 } } }, CLOCK);
    expect(one.gap?.text).toBe("Do celu brakuje 1 sesji — nie ma jeszcze terminu.");
    const withoutGoal = weekModel([], { ...ownProfile, tracked: { ...ownProfile.tracked, "pole dance": { on: true, goal: null } } }, CLOCK);
    expect(withoutGoal.goals).toEqual([]);
    expect(withoutGoal.gap).toBeNull();
  });
});

describe("weekModel: week from Sunday and to confirm", () => {
  it("weekStart sun: week from Sunday 15 to Saturday 21", () => {
    const m = weekModel([], { ...PROFILE, weekStart: "sun" }, CLOCK);
    expect([m.from, m.to]).toEqual(["2026-11-15", "2026-11-21"]);
    expect(m.days[0].date).toBe("2026-11-15");
  });

  it("a workout to confirm counts for the plan", () => {
    const item = sportItem({ key: "s:t", date: "2026-11-17", startMin: 300, durationMin: 60, distanceKm: 5 });
    const m = weekModel([item], { ...PROFILE, workoutsGoalOn: false }, CLOCK);
    expect(m.days[1].items[0].status).toBe("toConfirm");
    expect(m.goals[0]).toMatchObject({ done: 0, planned: 5, missing: 20 });
  });
});

describe("moveDays", () => {
  it("on Sunday moveDays gives the next 6 days", () => {
    const days = moveDays([], sportItem({ date: "2026-11-22" }), { today: "2026-11-22", nowMin: 600 });
    expect(days.map((d) => d.date)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]);
    expect(days.every((d) => d.free)).toBe(true);
  });

  it("a busy day has free=false, a missed one and the workout itself do not take it", () => {
    const movedItem = sportItem({ key: "s:m", date: "2026-11-16" });
    const days = moveDays(
      [movedItem, sportItem({ key: "s:1", date: "2026-11-18" }), sportItem({ key: "s:2", date: "2026-11-19", skippedAt: "2026-11-19T10:00:00Z" })],
      movedItem,
      CLOCK,
    );
    expect(days[0]).toEqual({ date: "2026-11-18", free: false });
    expect(days[1]).toEqual({ date: "2026-11-19", free: true });
  });

  it("leaves out the day of the workout itself", () => {
    const days = moveDays([], sportItem({ date: "2026-11-19" }), CLOCK);
    expect(days).toHaveLength(6);
    expect(days.map((d) => d.date)).not.toContain("2026-11-19");
  });
});

describe("ownSport", () => {
  it("only when running and gym are off and another sport is on", () => {
    expect(ownSport(undefined)).toBeNull();
    expect(ownSport({ run: { on: true, goal: null }, gym: { on: false, goal: null }, tenis: { on: true, goal: 1 } })).toBeNull();
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, tenis: { on: false, goal: null } })).toBeNull();
    expect(ownSport({ run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 }, tenis: { on: true, goal: null } })).toEqual({ name: "Pole dance", goal: 2 });
  });
});
