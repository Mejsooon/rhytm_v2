import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";

const mocks = vi.hoisted(() => ({ saveGymLog: vi.fn(), saveTemplate: vi.fn(), replaceWorkoutSets: vi.fn(), sessionsWithValues: vi.fn(), exerciseIdsByName: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/sport/gym-actions", () => ({ saveGymLog: mocks.saveGymLog }));
vi.mock("@/features/sport/actions", () => ({ saveTemplate: mocks.saveTemplate }));
vi.mock("@/features/sport/replace-sets", () => ({ replaceWorkoutSets: mocks.replaceWorkoutSets }));
vi.mock("@/features/sport/template-sets", () => ({ sessionsWithValues: mocks.sessionsWithValues, exerciseIdsByName: mocks.exerciseIdsByName }));

import { type PhoneWorkout, savePhoneWorkout, workoutSchema } from "./workout";

const ID = "b1000000-0000-4000-8000-000000000001";
const PLAN = "b1000000-0000-4000-8000-000000000002";
const TEMPLATE = "c1000000-0000-4000-8000-000000000001";
const SQUAT = "d1000000-0000-4000-8000-000000000001";
const set = { type: "N" as const, kg: 100, reps: 5, seconds: null, km: null };
const workout: PhoneWorkout = {
  id: ID,
  isEdit: false,
  plan: null,
  templateId: null,
  title: "Trening",
  log: { date: "2026-11-18", start: "17:00", durationMin: 60, difficulty: 7, note: "", updateTemplate: false },
  newTemplate: null,
  exercises: [{ id: SQUAT, name: "Przysiad", restS: 120, sets: [set] }],
};

type Fake = ReturnType<typeof fakeTable>;
let sessions: Fake[];
let sets: Fake;
const others: Record<string, Fake> = {};
const supabase = { from: (name: string) => (name === "sport_sessions" ? (sessions.length > 1 ? sessions.shift() : sessions[0]) : name === "gym_sets" ? sets : others[name]) } as unknown as SupabaseClient<Database>;
const save = (change: Partial<PhoneWorkout> = {}) => savePhoneWorkout(supabase, "u1", workoutSchema.parse({ ...workout, ...change }));

const none = () => fakeTable({ single: null });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.saveGymLog.mockResolvedValue({ ok: true, id: ID });
  mocks.replaceWorkoutSets.mockResolvedValue(true);
  mocks.sessionsWithValues.mockResolvedValue(new Set());
  sets = fakeTable();
  others.exercises = fakeTable({ data: [{ id: SQUAT, name: "Przysiad" }] });
  others.workout_templates = fakeTable({ single: { id: TEMPLATE } });
});

it("saves an empty workout under the id from the phone", async () => {
  const inserted = fakeTable();
  sessions = [none(), inserted];
  expect(await save()).toEqual({ ok: true, id: ID });
  expect(inserted.insert).toHaveBeenCalledWith(expect.objectContaining({ id: ID, draft: true, template_id: null, template_date: null, start_local: "2026-11-18T17:00:00", end_local: "2026-11-18T18:00:00" }));
  expect(mocks.replaceWorkoutSets).toHaveBeenCalledWith(supabase, "u1", ID, [expect.objectContaining({ name: "Przysiad", sets: [set] })], true);
  expect(mocks.saveGymLog).toHaveBeenCalledWith(ID, expect.objectContaining({ durationMin: 60 }));
});

it("does nothing more for one that is already saved", async () => {
  sessions = [fakeTable({ single: { id: ID, completed: true } })];
  expect(await save()).toEqual({ ok: true, id: ID });
  expect(mocks.replaceWorkoutSets).not.toHaveBeenCalled();
});

it("finishes one whose first sending broke off", async () => {
  sessions = [fakeTable({ single: { id: ID, completed: false } })];
  expect(await save()).toEqual({ ok: true, id: ID });
  expect(sessions[0].insert).not.toHaveBeenCalled();
  expect(mocks.replaceWorkoutSets).toHaveBeenCalled();
});

it("takes the place of the plan", async () => {
  const taken = fakeTable({ data: [{ id: ID }] });
  sessions = [none(), fakeTable({ single: { id: PLAN } }), taken];
  expect(await save({ plan: { sessionId: PLAN } })).toEqual({ ok: true, id: ID });
  expect(taken.update).toHaveBeenCalledWith({ id: ID });
  expect(taken.eq).toHaveBeenCalledWith("id", PLAN);
});

it("leaves a plan that was filled on another device", async () => {
  mocks.sessionsWithValues.mockResolvedValue(new Set([PLAN]));
  const first = fakeTable({ error: { code: "23505" } });
  const second = fakeTable();
  sessions = [none(), fakeTable({ single: { id: PLAN } }), first, second];
  expect(await save({ plan: { templateId: TEMPLATE, date: "2026-11-18" }, templateId: TEMPLATE })).toEqual({ ok: true, id: ID });
  expect(first.insert).toHaveBeenCalledWith(expect.objectContaining({ template_date: "2026-11-18" }));
  expect(second.insert).toHaveBeenCalledWith(expect.objectContaining({ template_date: null, template_id: TEMPLATE }));
});

it("does not save next to a plan it could not read", async () => {
  sessions = [none(), fakeTable({ error: { message: "x" } })];
  expect(await save({ plan: { sessionId: PLAN } })).toMatchObject({ ok: false });
  expect(mocks.saveGymLog).not.toHaveBeenCalled();
});

it("puts the old sets back when the changed ones do not save", async () => {
  sessions = [fakeTable({ single: { id: ID, completed: true } })];
  sets = fakeTable({ data: [{ id: "old" }] });
  mocks.replaceWorkoutSets.mockResolvedValue(false);
  expect(await save({ isEdit: true })).toMatchObject({ ok: false });
  expect(sets.upsert).toHaveBeenCalledWith([{ id: "old" }]);
});

it("joins an exercise that was renamed to another one", async () => {
  sessions = [none(), fakeTable()];
  await save({ exercises: [{ id: SQUAT, name: "Stara nazwa", restS: 90, sets: [set] }, { id: null, name: "przysiad", restS: 90, sets: [set] }] });
  expect(mocks.replaceWorkoutSets.mock.calls[0][3]).toEqual([expect.objectContaining({ name: "Przysiad", sets: [set, set] })]);
});

it("makes a template from the workout", async () => {
  sessions = [none(), fakeTable()];
  mocks.saveTemplate.mockResolvedValue({ ok: false, message: "x" });
  const warmUp = { ...set, type: "W" as const, reps: 10 };
  expect(await save({ newTemplate: "Nogi", exercises: [{ id: SQUAT, name: "Przysiad", restS: 150, sets: [warmUp, set, set] }] })).toMatchObject({ ok: false, saved: true });
  expect(mocks.saveTemplate).toHaveBeenCalledWith({ name: "Nogi", weekdays: [], startTime: "18:00", items: [{ exerciseName: "Przysiad", setsCount: 2, repsText: "5", restS: 150 }] });
});

it("refuses a set without a result", () => {
  expect(workoutSchema.safeParse({ ...workout, exercises: [{ ...workout.exercises[0], sets: [{ ...set, reps: 0 }] }] }).success).toBe(false);
});
