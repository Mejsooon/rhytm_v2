import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { FRI, NOW, THU, TODAY, uid } from "../changes/test-plan";
import { refOf } from "./core";
import { sport } from "./sport";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";

let db: Account;
const SPORT = ["sport_sessions", "runs", "gym_sets", "activities", "template_skips", "workout_templates", "workout_template_items"];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  createClient.mockImplementation(async () => db.client);
  // Today's workout of the plan
  db.tables.workout_templates[0].weekdays = [2, 5];
});
afterEach(() => void vi.useRealTimers());

// "Zrobiłem 4 × 8 podciąganie, dipy, podciąganie nóg i 4 × 8 leg curl 50 kg"
const DONE = { exercises: [{ name: "Podciąganie", sets: 4, reps: 8 }, { name: "Dipy", sets: 4, reps: 8 }, { name: "Unoszenie nóg", sets: 4, reps: 8 }, { name: "Leg curl", sets: 4, reps: 8, kg: 50 }] };
const sets = () => {
  const names = new Map(db.all("exercises").map((e) => [e.id, e.name]));
  return db.all("gym_sets").filter((s) => s.done).map((s) => `${names.get(s.exercise_id)} ${s.reps} ${s.weight_kg}`);
};

describe("sport for the agent", () => {
  it("the card shows the note, the difficulty and the feeling that will be saved", async () => {
    const after = async (name: string, input: object) => (await plan(db, name, input)).card.rows[0][2];
    const more = { difficulty: 8, note: "Uwaga" };
    expect(await after("log_workout", { ...DONE, ...more, minutes: 50 })).toBe("dziś, zrobiony · 50 min · trudność 8/10 · notatka: Uwaga");
    expect(await after("log_run", { km: 5, time: "25:00", feeling: "pain", ...more })).toContain("trudność 8/10 · samopoczucie: coś bolało · notatka: Uwaga");
    expect(await after("log_activity", { kind: "Rower", minutes: 60, ...more })).toContain("trudność 8/10 · notatka: Uwaga");
  });

  it("today's workout of the plan gets other exercises and is done, and \"Cofnij\" puts the plan back", async () => {
    const before = tables(db, ...SPORT);
    const { planned, undo } = await carryOut(db, "log_workout", DONE);
    expect(planned.card.rows).toEqual([["Klatka", "dziś, zaplanowane", "dziś, zrobiony"], ["Podciąganie", "", "4 × 8"], ["Dipy", "", "4 × 8"], ["Unoszenie nóg", "", "4 × 8"], ["Leg curl", "", "4 × 8 · 50 kg"]]);
    expect(sets()).toHaveLength(16);
    expect(sets()).toEqual(expect.arrayContaining(["Podciąganie 8 null", "Leg curl 8 50"]));
    expect(db.all("sport_sessions").filter((s) => s.completed)).toMatchObject([{ title: "Klatka", template_date: TODAY, draft: false }]);
    expect(await undo()).toMatchObject({ ok: true });
    expect({ ...tables(db, ...SPORT), workout_templates: [] }).toEqual({ ...before, workout_templates: [] });
  });

  it("the card says what was done in every exercise, also when its sets differ", async () => {
    const each = (...sets: [reps: number, kg: number][]) => sets.map(([reps, kg]) => ({ reps, kg }));
    const { card } = await plan(db, "log_workout", { exercises: [{ name: "Wiosłowanie", each: each([10, 60], [10, 60], [8, 60]) }, { name: "Przysiad", each: each([8, 80], [6, 90]) }, { name: "Plank", sets: 3, seconds: 60 }] });
    expect(card.rows.slice(1)).toEqual([["Wiosłowanie", "", "10, 10, 8 · 60 kg"], ["Przysiad", "", "8 × 80 kg, 6 × 90 kg"], ["Plank", "", "3 × 60 s"]]);
    const planned = await plan(db, "log_workout", { done: false, exercises: [{ name: "Wiosłowanie", sets: 2, kg: 60 }, { name: "Dipy", sets: 3 }] });
    expect(planned.card.rows.slice(1)).toEqual([["Wiosłowanie", "", "2 × 60 kg"], ["Dipy", "", "3 × seria"]]);
  });

  it("a workout that is done already is corrected, and a later change of it is not undone without asking", async () => {
    await carryOut(db, "log_workout", DONE);
    const done = db.all("sport_sessions").find((s) => s.completed)!;
    const { undo } = await carryOut(db, "log_workout", { id: refOf(done.id as string), exercises: [{ name: "Dipy", each: [{ reps: 10 }, { reps: 6 }] }] });
    expect(sets()).toEqual(["Dipy 10 null", "Dipy 6 null"]);
    db.all("gym_sets")[0].reps = 12;
    expect(await undo()).toMatchObject({ ok: false, conflict: expect.any(String) });
    expect(await undo({ force: true })).toMatchObject({ ok: true });
    expect(sets()).toHaveLength(16);
  });

  it("a planned run gets its result, a new one is added", async () => {
    const before = tables(db, ...SPORT);
    const run = db.all("sport_sessions").find((s) => s.title === "Spokojny")!;
    run.start_local = `${TODAY}T07:00:00`;
    const moved = tables(db, ...SPORT);
    const { undo } = await carryOut(db, "log_run", { km: 6.2, time: "35:10", feeling: "good" });
    expect(db.all("runs").find((r) => r.session_id === run.id)).toMatchObject({ distance_km: 6.2, duration_s: 2110, feeling: "good" });
    await undo();
    expect(tables(db, ...SPORT)).toEqual(moved);
    expect(before).not.toEqual(moved);
    const added = await carryOut(db, "log_run", { date: FRI, km: 5, start: "18:30" });
    expect(db.all("sport_sessions").at(-1)).toMatchObject({ start_local: `${FRI}T18:30:00`, completed: false });
    await added.undo();
    expect(tables(db, ...SPORT)).toEqual(moved);
  });

  it("missing and deleting a day of a template, a run and a template go back", async () => {
    const template = refOf(uid("Klatka"));
    for (const [name, input] of [["miss_workout", { id: template, reason: "tired" }], ["delete_workout", { id: template, date: FRI }], ["delete_workout", { id: refOf(uid("Bieg")), date: THU }], ["save_template", { id: template, weekdays: [1], exercises: [{ name: "Przysiad", sets: 5, reps: "5" }] }], ["delete_template", { id: template }], ["log_activity", { kind: "Rower", minutes: 45, km: 15 }]] as const) {
      const before = tables(db, ...SPORT);
      const { undo } = await carryOut(db, name, input);
      expect(tables(db, ...SPORT)).not.toEqual(before);
      expect(await undo()).toMatchObject({ ok: true });
      expect(tables(db, ...SPORT)).toEqual(before);
    }
  });

  it("says what is wrong, and a deletion waits for a click", async () => {
    await expect(plan(db, "log_workout", {})).rejects.toThrow(/nie ma jeszcze wpisanych serii/);
    await expect(plan(db, "log_workout", { ...DONE, date: FRI })).rejects.toThrow(/przyszłości/);
    await expect(plan(db, "log_run", { id: "#00000000", km: 5 })).rejects.toThrow(/Nie ma takiego treningu/);
    await expect(plan(db, "log_workout", DONE, ["habits"])).rejects.toThrow(/wyłączone/);
    expect(await plan(db, "delete_workout", { id: refOf(uid("Bieg")), date: THU })).toMatchObject({ needsClick: true });
  });

  it("never writes into a log that is open at the moment, and what was logged after a change stays", async () => {
    const { undo } = await carryOut(db, "save_template", { id: refOf(uid("Klatka")), exercises: [{ name: "Przysiad", sets: 5 }] });
    await carryOut(db, "log_workout", DONE);
    expect(await undo({ force: true })).toMatchObject({ ok: true });
    expect(sets()).toHaveLength(16);
    Object.assign(db.all("sport_sessions").at(-1)!, { completed: false, draft: true });
    await expect(plan(db, "log_workout", { ...DONE, date: "2026-11-16" })).rejects.toThrow(/niedokończony dziennik/);
  });

  it("done: false only changes the exercises of a planned workout", async () => {
    await expect(plan(db, "log_workout", { exercises: DONE.exercises, done: false, start: "20:00" })).rejects.toThrow(/narzędzie change/);
    const { undo } = await carryOut(db, "log_workout", { exercises: DONE.exercises, done: false });
    expect(db.all("gym_sets")).toHaveLength(16);
    expect(sets()).toEqual([]);
    expect(await undo()).toMatchObject({ ok: true });
  });

  it("lists workouts with their references", async () => {
    const lines = await sport.list(envOf(db), {});
    expect(lines).toEqual(expect.arrayContaining([expect.stringContaining(`${refOf(uid("Bieg"))} czw. 19.11 (${THU}) 7:00 bieg`), expect.stringContaining("szablon „Klatka”")]));
  });
});
