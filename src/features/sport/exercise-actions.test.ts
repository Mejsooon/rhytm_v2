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
const nowe = { name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur" } as const;

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;
const wlasne = (o: object = {}) => fakeTable({ data: [{ id: ID, name: "Wioślarz" }], single: { id: ID, name: "Wioślarz", kind: "wr", bodyweight: false, ...o } });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = { exercises: wlasne(), gym_sets: fakeTable({ data: [] }), workout_template_items: fakeTable({ data: [] }) };
  from.mockImplementation((t: string) => tables[t]);
});

describe("bez sesji", () => {
  it.each([
    ["saveExercise", () => saveExercise(nowe)],
    ["setExerciseHidden", () => setExerciseHidden({ id: ID }, true)],
    ["deleteExercise", () => deleteExercise(ID)],
  ])("%s przekierowuje na /logowanie", async (_n, akcja) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(akcja()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("saveExercise", () => {
  it("nowe wymaga nazwy i partii, a zapisuje pomiar z flagą masy ciała", async () => {
    expect(await saveExercise({ ...nowe, name: " " })).toMatchObject({ ok: false });
    expect(await saveExercise({ ...nowe, group: "" as "Nogi" })).toEqual({ ok: false, message: "Wybierz partię mięśni." });
    expect(tables.exercises.insert).not.toHaveBeenCalled();
    expect(await saveExercise({ ...nowe, kind: "wbw" })).toEqual({ ok: true, id: ID });
    expect(tables.exercises.insert).toHaveBeenCalledWith({ user_id: "u1", name: "Rozciąganie bioder", kind: "wbw", bodyweight: true, muscle_group: "Nogi", equipment: null });
  });

  it("zajęta nazwa, także z biblioteki, wskazuje pole", async () => {
    expect(await saveExercise({ ...nowe, id: ID, name: "deska" })).toEqual({ ok: false, message: "Takie ćwiczenie już jest.", field: "name" });
    tables.exercises = fakeTable({ error: { code: "23505", message: "dup" } });
    expect(await saveExercise(nowe)).toEqual({ ok: false, message: "Takie ćwiczenie już jest.", field: "name" });
  });

  it("gotowe zmienia tylko przerwę i notatkę", async () => {
    tables.exercises = fakeTable({ single: { name: "Deska", kind: "dur", bodyweight: false } });
    expect(await saveExercise({ ...nowe, id: ID, name: "Inna", kind: "wr", restS: 60, note: " mata " })).toEqual({ ok: true, id: ID });
    expect(tables.exercises.update).toHaveBeenCalledWith({ rest_s: 60, note: "mata" });
  });

  it("zapisane serie blokują zmianę pomiaru, ale nie nazwy", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: "s" }] });
    expect(await saveExercise({ ...nowe, id: ID })).toMatchObject({ ok: false });
    expect(tables.exercises.update).not.toHaveBeenCalled();
    expect(await saveExercise({ ...nowe, id: ID, kind: "wr" })).toEqual({ ok: true, id: ID });
    expect(tables.gym_sets.update).not.toHaveBeenCalled();
  });

  it("zmiana pomiaru czyści niedokończone serie i podmienia cel w szablonach", async () => {
    expect(await saveExercise({ ...nowe, id: ID })).toEqual({ ok: true, id: ID });
    expect(tables.gym_sets.update).toHaveBeenCalledWith({ weight_kg: null, reps: null, duration_s: null, distance_km: null });
    expect(tables.gym_sets.eq).toHaveBeenCalledWith("done", false);
    expect(tables.workout_template_items.update).toHaveBeenCalledWith({ reps_text: "45 s" });
  });
});

describe("ukrywanie i usuwanie", () => {
  it("gotowe ćwiczenie bez wiersza dostaje go przy ukryciu", async () => {
    tables.exercises = fakeTable({ data: [], single: { id: ID } });
    tables.exercises.update = vi.fn(() => fakeTable({ data: [{ id: ID }] }));
    expect(await setExerciseHidden({ name: "Deska" }, true)).toEqual({ ok: true, id: ID });
    expect(tables.exercises.insert).toHaveBeenCalledWith(expect.objectContaining({ name: "Deska", kind: "dur", equipment: "Masa ciała" }));
    expect(tables.exercises.update).toHaveBeenCalledWith({ hidden: true });
    expect(await setExerciseHidden({ name: "Nieznane" }, true)).toMatchObject({ ok: false });
  });

  it("usuwa tylko nieużyte własne", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: "s" }] });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    tables.gym_sets = fakeTable({ data: [] });
    tables.workout_template_items = fakeTable({ data: [{ id: "p" }] });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    expect(tables.exercises.delete).not.toHaveBeenCalled();
    tables.workout_template_items = fakeTable({ data: [] });
    expect(await deleteExercise(ID)).toEqual({ ok: true });
    expect(tables.exercises.delete).toHaveBeenCalledTimes(1);

    tables.exercises = fakeTable({ single: { name: "Deska" } });
    expect(await deleteExercise(ID)).toMatchObject({ ok: false });
    expect(tables.exercises.delete).not.toHaveBeenCalled();
  });
});
