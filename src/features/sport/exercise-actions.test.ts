import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { deleteExercise, saveExercise, setExerciseHidden } from "./exercise-actions";

const ID = "d1000000-0000-4000-8000-000000000001";
const ITEM = "f1000000-0000-4000-8000-000000000001";
const fresh = { name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur" } as const;

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;
const own = (o: object = {}) => fakeTable({ data: [{ id: ID, name: "Wioślarz" }], single: { id: ID, name: "Wioślarz", kind: "wr", bodyweight: false, ...o } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = { exercises: own(), gym_sets: fakeTable({ data: [] }), workout_template_items: fakeTable({ data: [] }) };
  from.mockImplementation((t: string) => tables[t]);
});

describe("without a session", () => {
  it.each([
    ["saveExercise", () => saveExercise(fresh)],
    ["setExerciseHidden", () => setExerciseHidden({ id: ID }, true)],
    ["deleteExercise", () => deleteExercise(ID)],
  ])("%s redirects to /logowanie", async (_n, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("saveExercise", () => {
  it("a new one requires a name and a muscle group, and saves the measurement with the bodyweight flag", async () => {
    expect(await saveExercise({ ...fresh, name: " " })).toMatchObject({ ok: false });
    expect(await saveExercise({ ...fresh, group: "" as "Nogi" })).toEqual({ ok: false, message: "Wybierz partię mięśni." });
    expect(tables.exercises.insert).not.toHaveBeenCalled();
    expect(await saveExercise({ ...fresh, kind: "wbw" })).toEqual({ ok: true, id: ID });
    expect(tables.exercises.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Rozciąganie bioder", kind: "wbw", bodyweight: true, muscle_group: "Nogi", equipment: null });
  });

  it("a taken name, also one from the library, points at the field", async () => {
    expect(await saveExercise({ ...fresh, id: ID, name: "deska" })).toEqual({ ok: false, message: "Takie ćwiczenie już jest.", field: "name" });
    tables.exercises = fakeTable({ error: { code: "23505", message: "dup" } });
    expect(await saveExercise(fresh)).toEqual({ ok: false, message: "Takie ćwiczenie już jest.", field: "name" });
  });

  it("a built-in one changes only the rest and the note", async () => {
    tables.exercises = fakeTable({ single: { name: "Deska", kind: "dur", bodyweight: false } });
    expect(await saveExercise({ ...fresh, id: ID, name: "Inna", kind: "wr", restS: 60, note: " mata " })).toEqual({ ok: true, id: ID });
    expect(tables.exercises.update).toHaveBeenCalledWith({ rest_s: 60, note: "mata" });
  });

  it("completed sets block a change of measurement, but not of the name", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: "s" }] });
    expect(await saveExercise({ ...fresh, id: ID })).toMatchObject({ ok: false });
    expect(tables.exercises.update).not.toHaveBeenCalled();
    expect(await saveExercise({ ...fresh, id: ID, kind: "wr" })).toEqual({ ok: true, id: ID });
    expect(tables.gym_sets.update).not.toHaveBeenCalled();
  });

  it("a change of measurement clears unfinished sets and replaces the target in templates", async () => {
    tables.workout_template_items = fakeTable({ data: [{ id: ITEM, reps_text: "8–12" }] });
    const order: string[] = [];
    for (const t of ["exercises", "workout_template_items"]) tables[t].update.mockImplementation(() => (order.push(t), tables[t]));
    // The former targets go back for undo, and the exercise is saved last
    expect(await saveExercise({ ...fresh, id: ID })).toEqual({ ok: true, id: ID, targets: [{ id: ITEM, repsText: "8–12" }] });
    expect(order).toEqual(["workout_template_items", "exercises"]);
    expect(tables.gym_sets.update).toHaveBeenCalledWith({ weight_kg: null, reps: null, duration_s: null, distance_km: null });
    expect(tables.gym_sets.eq).toHaveBeenCalledWith("done", false);
    expect(tables.workout_template_items.update).toHaveBeenCalledWith({ reps_text: "45 s" });
  });

  it("when the exercise is not saved, templates get their targets back, and a retry does everything", async () => {
    tables.workout_template_items = fakeTable({ data: [{ id: ITEM, reps_text: "8–12" }] });
    let fails = true;
    tables.exercises.update = vi.fn(() => fakeTable({ error: fails ? { code: "x" } : null }));
    expect(await saveExercise({ ...fresh, id: ID })).toMatchObject({ ok: false });
    expect(tables.workout_template_items.update.mock.calls).toEqual([[{ reps_text: "45 s" }], [{ reps_text: "8–12" }]]);
    fails = false;
    expect(await saveExercise({ ...fresh, id: ID })).toMatchObject({ ok: true, targets: [{ id: ITEM, repsText: "8–12" }] });
  });

  it("undoing a change of measurement restores the targets, also when the exercise became built-in after it", async () => {
    tables.exercises = fakeTable({ data: [], single: { name: "Deska", kind: "dur", bodyweight: false } });
    tables.workout_template_items = fakeTable({ data: [{ id: ITEM, reps_text: "45 s" }] });
    expect(await saveExercise({ ...fresh, id: ID, name: "Deska", kind: "wr", targets: [{ id: ITEM, repsText: "8–12" }] })).toMatchObject({ ok: true });
    expect(tables.workout_template_items.update).toHaveBeenCalledWith({ reps_text: "8–12" });
    expect(tables.exercises.update).toHaveBeenCalledWith(expect.objectContaining({ name: "Deska", kind: "wr" }));
  });

  it("a custom exercise named like a library one but measured differently can be fully edited", async () => {
    tables.exercises = fakeTable({ data: [], single: { name: "Deska", kind: null, bodyweight: false } });
    expect(await saveExercise({ ...fresh, id: ID, name: "Deska", group: "Brzuch", kind: "wr" })).toEqual({ ok: true, id: ID });
    expect(tables.exercises.update).toHaveBeenCalledWith(expect.objectContaining({ muscle_group: "Brzuch" }));
  });
});

describe("hiding and deleting", () => {
  it("a built-in exercise without a row gets one when hidden", async () => {
    tables.exercises = fakeTable({ data: [], single: { id: ID } });
    tables.exercises.update = vi.fn(() => fakeTable({ data: [{ id: ID }] }));
    expect(await setExerciseHidden({ name: "Deska" }, true)).toEqual({ ok: true, id: ID });
    expect(tables.exercises.insert).toHaveBeenCalledWith(expect.objectContaining({ name: "Deska", kind: "dur", equipment: "Masa ciała" }));
    expect(tables.exercises.update).toHaveBeenCalledWith({ hidden: true });
    expect(await setExerciseHidden({ name: "Nieznane" }, true)).toMatchObject({ ok: false });
  });

  it("deletes only unused custom ones", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: "s" }] });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    tables.gym_sets = fakeTable({ data: [] });
    tables.workout_template_items = fakeTable({ data: [{ id: "p" }] });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    expect(tables.exercises.delete).not.toHaveBeenCalled();
    tables.workout_template_items = fakeTable({ data: [] });
    expect(await deleteExercise(ID)).toEqual({ ok: true });
    expect(tables.exercises.delete).toHaveBeenCalledTimes(1);

    tables.exercises = fakeTable({ single: { name: "Deska", kind: "dur", bodyweight: false } });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    expect(tables.exercises.delete).not.toHaveBeenCalled();
  });
});
