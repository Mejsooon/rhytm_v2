import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { runKcal } from "./kcal";
import type { SportItem } from "./model";

const { getUser, from, rpc, revalidatePath, loadSportAll } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadSportAll: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("./load-sport", async (original) => ({ ...(await original<typeof import("./load-sport")>()), loadSportAll }));

import {
  addExercise,
  addSet,
  deleteSets,
  deleteTemplate,
  moveExercise,
  planGymSession,
  saveRun,
  saveSessionAsTemplate,
  saveTemplate,
  setExerciseBodyweight,
  updateSet,
  copyWorkout,
  updateExercise,
} from "./actions";
import { moveSession } from "./session-actions";

const SESSION = "b1000000-0000-4000-8000-000000000001";
const TEMPLATE = "c1000000-0000-4000-8000-000000000001";
const SQUAT = "d1000000-0000-4000-8000-000000000001";
const DEADLIFT = "d1000000-0000-4000-8000-000000000002";
const BENCH = "d1000000-0000-4000-8000-000000000003";
const SET = "e1000000-0000-4000-8000-000000000001";
const SET2 = "e1000000-0000-4000-8000-000000000002";

type Fake = ReturnType<typeof fakeTable>;
// A table may have a queue of mocks: each from(name) takes the next one (the last stays)
let tables: Record<string, Fake | Fake[]>;

const run = {
  kind: "easy" as const,
  date: "2026-11-18",
  start: "07:00",
  distanceKm: 10,
  durationS: null as number | null,
  difficulty: null as number | null,
  note: "",
  showInCalendar: true,
  plannedMin: null as number | null,
  feeling: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // 11:00 in Warsaw
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  loadSportAll.mockResolvedValue([]);
  tables = {
    profiles: fakeTable({
      single: { timezone: "Europe/Warsaw", weight_kg: 70 },
    }),
    sport_sessions: fakeTable({ data: [{ id: SESSION }], single: { id: SESSION } }),
    runs: fakeTable(),
    exercises: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    workout_templates: fakeTable({ single: { id: TEMPLATE } }),
    workout_template_items: fakeTable({ data: [] }),
    template_skips: fakeTable(),
  };
  from.mockImplementation((name: string) => {
    const t = tables[name];
    if (!Array.isArray(t)) return t;
    return t.length > 1 ? t.shift() : t[0];
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("without a session", () => {
  it.each([
    ["saveRun", () => saveRun(run)],
    ["addExercise", () => addExercise(SESSION, "Przysiad")],
    ["updateSet", () => updateSet(SET, { reps: 8 })],
    ["addSet", () => addSet(SESSION, SQUAT)],
    ["deleteSets", () => deleteSets([SET])],
    ["moveExercise", () => moveExercise(SESSION, SQUAT, DEADLIFT)],
    ["copyWorkout", () => copyWorkout(SESSION)],
    ["updateExercise", () => updateExercise(SQUAT, { rest_s: 60 })],
    [
      "saveTemplate",
      () =>
        saveTemplate({
          name: "Push",
          weekdays: [],
          startTime: "17:00",
          items: [],
        }),
    ],
    ["deleteTemplate", () => deleteTemplate(TEMPLATE)],
    ["saveSessionAsTemplate", () => saveSessionAsTemplate(SESSION, "Push")],
    ["setExerciseBodyweight", () => setExerciseBodyweight(SQUAT, true)],
  ])("%s redirects to /logowanie", async (_name, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("saveRun", () => {
  it("rejects a completed run dated tomorrow (today in the profile time zone), accepts a plan for tomorrow", async () => {
    vi.setSystemTime(new Date("2026-11-18T23:30:00Z")); // already 19.11 in Warsaw
    expect(await saveRun({ ...run, date: "2026-11-20", durationS: 3000 })).toEqual({
      ok: false,
      message: "Zrobiony trening nie może być w przyszłości.",
      field: "date",
    });
    expect((tables.sport_sessions as Fake).insert).not.toHaveBeenCalled();
    expect(await saveRun({ ...run, date: "2026-11-19", durationS: 3000 })).toMatchObject({ ok: true });
    expect(await saveRun({ ...run, date: "2026-11-20" })).toMatchObject({ ok: true });
  });

  it("without a duration saves a plan: duration_s and kcal are null", async () => {
    const result = await saveRun(run);
    expect(result).toEqual({ ok: true, id: SESSION });
    const sessions = tables.sport_sessions as Fake;
    expect(sessions.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        type: "run",
        title: "Spokojny",
        start_local: "2026-11-18T07:00:00",
        completed: false,
        show_in_calendar: true,
        note: null,
      }),
    );
    expect((tables.runs as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESSION,
        kind: "easy",
        distance_km: 10,
        duration_s: null,
        kcal: null,
        weight_kg_snapshot: null,
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
    expect(revalidatePath).toHaveBeenCalledWith("/kalendarz");
  });

  it("with a duration counts kcal from the profile weight and saves weight_kg_snapshot", async () => {
    await saveRun({ ...run, durationS: 3000, kind: "tempo" });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Tempo", completed: true }),
    );
    expect((tables.runs as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        duration_s: 3000,
        kcal: runKcal(10, 70),
        weight_kg_snapshot: 70,
      }),
    );
  });

  it("distance 0 with a duration → error on distanceKm, nothing saved", async () => {
    const result = await saveRun({ ...run, distanceKm: 0, durationS: 3000 });
    expect(result).toMatchObject({ ok: false, field: "distanceKm" });
    expect((tables.sport_sessions as Fake).insert).not.toHaveBeenCalled();
  });

  it("no distance with a duration → error on distanceKm", async () => {
    const result = await saveRun({ ...run, distanceKm: null, durationS: 3000 });
    expect(result).toMatchObject({ ok: false, field: "distanceKm" });
  });

  it("a plan without a distance is allowed", async () => {
    const result = await saveRun({ ...run, distanceKm: null });
    expect(result.ok).toBe(true);
  });

  it("an edit keeps the weight from the moment of the run", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 65 } });
    const result = await saveRun({ ...run, id: SESSION, durationS: 3000 });
    expect(result).toEqual({ ok: true, id: SESSION });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalled();
    expect((tables.runs as Fake).upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESSION,
        weight_kg_snapshot: 65,
        kcal: runKcal(10, 65),
      }),
      { onConflict: "session_id" },
    );
  });
});

describe("saveRun: end, feeling and a failed save", () => {
  it("a run result that starts after the planned end saves a new end", async () => {
    await saveRun({ ...run, id: SESSION, start: "19:30", durationS: 3000, feeling: "great" });
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-11-18T19:30:00", end_local: "2026-11-18T20:20:00", skipped_at: null, skip_reason: null }),
    );
    expect((tables.runs as Fake).upsert).toHaveBeenCalledWith(expect.objectContaining({ feeling: "great" }), expect.anything());
  });

  it("a plan of 8 km at 5:45 ends after 46 minutes", async () => {
    await saveRun({ ...run, distanceKm: 8, plannedMin: 46 });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(expect.objectContaining({ end_local: "2026-11-18T07:46:00" }));
  });

  it("a plan without a duration has no end and does not touch the missed state", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION }], single: { start_local: "2026-11-18T07:00:00", end_local: null, completed: false } });
    await saveRun({ ...run, id: SESSION });
    const changes = vi.mocked((tables.sport_sessions as Fake).update).mock.calls[0][0];
    expect(changes.end_local).toBeNull();
    expect(changes).not.toHaveProperty("skipped_at");
  });

  it("editing the note of a plan keeps the block length; a new day clears the missed state", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESSION }],
      single: { start_local: "2026-11-18T18:00:00", end_local: "2026-11-18T19:30:00", completed: false },
    });
    await saveRun({ ...run, id: SESSION, note: "las" });
    const t = tables.sport_sessions as Fake;
    expect(t.update).toHaveBeenLastCalledWith(expect.objectContaining({ start_local: "2026-11-18T07:00:00", end_local: "2026-11-18T08:30:00" }));
    expect(vi.mocked(t.update).mock.calls[0][0]).not.toHaveProperty("skipped_at");
    await saveRun({ ...run, id: SESSION, date: "2026-11-19" });
    expect(t.update).toHaveBeenLastCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null }));
  });

  it("edit: when the result is not saved, the session goes back to the plan", async () => {
    const oldSession = { title: "Spokojny", start_local: "2026-11-18T07:00:00", end_local: null, note: null, completed: false, show_in_calendar: true, skipped_at: null, skip_reason: null };
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION }], single: oldSession });
    tables.runs = [fakeTable({ single: null }), fakeTable({ error: { message: "x" } })];
    expect(await saveRun({ ...run, id: SESSION, durationS: 3000 })).toMatchObject({ ok: false });
    expect((tables.sport_sessions as Fake).update).toHaveBeenLastCalledWith(oldSession);
  });
});

describe("saveRun: record notification", () => {
  // A Sport entry with only the fields runRecords reads
  const entry = (id: string, distanceKm: number | null, durationS: number | null, p: Partial<SportItem> = {}) =>
    ({ key: `s:${id}`, kind: "run", title: "Spokojny", date: "2026-11-10", planned: false, distanceKm, durationS, ...p }) as SportItem;
  const OLD = "b1000000-0000-4000-8000-000000000002";
  // The action does not await the work in after(), so wait until it finishes
  const save = async (b: Parameters<typeof saveRun>[0]) => {
    const result = await saveRun(b);
    await new Promise((r) => setTimeout(r, 0));
    return result;
  };

  it("10 km faster than before → 10 km record", async () => {
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    expect(await save({ ...run, durationS: 2900 })).toEqual({ ok: true, id: SESSION });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESSION}:km10`,
      p_title: "Nowy rekord: 10 km",
      p_body: "Sport · 48:20",
      p_url: "/sport",
    });
  });

  it("two records at once → two events (10 km and the longest run)", async () => {
    loadSportAll.mockResolvedValue([entry(OLD, 9.9, 3000), entry(SESSION, 10.2, 2900)]);
    await save({ ...run, distanceKm: 10.2, durationS: 2900 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESSION}:km10`, p_title: "Nowy rekord: 10 km" }));
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESSION}:long`,
      p_title: "Nowy rekord: najdłuższy bieg",
      p_body: "Sport · 10,2 km",
      p_url: "/sport",
    });
  });

  it("the first result for a key → no event", async () => {
    loadSportAll.mockResolvedValue([entry(OLD, 5, 1500), entry(SESSION, 10, 2900)]);
    await save({ ...run, durationS: 2900 });
    // only the longest run had an earlier result (5 km), 10 km did not
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESSION}:long` }));
  });

  it("an equal or worse result → no event", async () => {
    loadSportAll.mockResolvedValue([entry(OLD, 10, 2900), entry(SESSION, 10, 2900)]);
    await save({ ...run, durationS: 2900 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("editing a record run without improving it → no event", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 70, distance_km: 10, duration_s: 2900 } });
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    expect(await save({ ...run, id: SESSION, durationS: 2900, note: "nowa notatka" })).toEqual({ ok: true, id: SESSION });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an edit that improves its own result → event", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: 70, distance_km: 10, duration_s: 2950 } });
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    await save({ ...run, id: SESSION, durationS: 2900 });
    // the longest run is unchanged (10 km), so only the 10 km event
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESSION}:km10` }));
  });

  it("completing a planned run → event, like a new run", async () => {
    tables.runs = fakeTable({ single: { weight_kg_snapshot: null, distance_km: 10, duration_s: null } });
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    await save({ ...run, id: SESSION, durationS: 2900 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESSION}:km10` }));
  });

  it("a planned run (no duration) → no event and no read", async () => {
    await save(run);
    expect(loadSportAll).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC error (old database) → still saved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    expect(await save({ ...run, durationS: 2900 })).toEqual({ ok: true, id: SESSION });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("read error → still saved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    loadSportAll.mockRejectedValue(new Error("sieć"));
    expect(await save({ ...run, durationS: 2900 })).toEqual({ ok: true, id: SESSION });
    expect(rpc).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("RPC returns false → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    loadSportAll.mockResolvedValue([entry(OLD, 10, 3000), entry(SESSION, 10, 2900)]);
    expect(await save({ ...run, durationS: 2900 })).toEqual({ ok: true, id: SESSION });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("sets", () => {
  it("updateSet saves only the given fields", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: SET }] });
    const result = await updateSet(SET, { weight_kg: 72.5, set_type: "W" });
    expect(result).toEqual({ ok: true });
    expect((tables.gym_sets as Fake).update).toHaveBeenCalledWith({
      weight_kg: 72.5,
      set_type: "W",
    });
    expect((tables.gym_sets as Fake).eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("reps of 0 or empty clear done, the weight alone does not change it", async () => {
    tables.gym_sets = fakeTable({ data: [{ id: SET }] });
    for (const [patch, done] of [
      [{ reps: 8 }, true],
      [{ reps: 0 }, false],
      [{ reps: null }, false],
      [{ duration_s: 600, distance_km: null }, true],
      [{ duration_s: null, distance_km: 2.5 }, true],
      [{ duration_s: null }, false],
    ] as const) {
      await updateSet(SET, patch);
      expect((tables.gym_sets as Fake).update).toHaveBeenLastCalledWith({ ...patch, done });
    }
    await updateSet(SET, { weight_kg: 70 });
    expect((tables.gym_sets as Fake).update).toHaveBeenLastCalledWith({ weight_kg: 70 });
  });

  it("addSet adds an empty set at the end of the exercise", async () => {
    tables.gym_sets = fakeTable({
      data: [
        { exercise_position: 2, set_no: 1, weight_kg: 60, reps: 8 },
        { exercise_position: 2, set_no: 2, weight_kg: 62.5, reps: 6 },
      ],
      single: { id: SET },
    });
    const result = await addSet(SESSION, SQUAT);
    expect(result).toEqual({ ok: true, id: SET });
    expect((tables.gym_sets as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SESSION,
        exercise_id: SQUAT,
        exercise_position: 2,
        set_no: 3,
        weight_kg: null,
        reps: null,
        done: false,
      }),
    );
  });
});

describe("deleteSets", () => {
  it("deletes exactly the given sets of the user, and missing ones count as success", async () => {
    tables.gym_sets = fakeTable({ data: [] });
    expect(await deleteSets([SET, SET2])).toEqual({ ok: true });
    const t = tables.gym_sets as Fake;
    expect(t.in).toHaveBeenCalledWith("id", [SET, SET2]);
    expect(t.eq.mock.calls).toEqual([["user_id", "u1"]]);
    expect(revalidatePath).toHaveBeenCalledWith("/sport/trening/[id]", "page");
  });

  it("an empty list, a bad id and a database error return an error", async () => {
    expect(await deleteSets([])).toMatchObject({ ok: false });
    expect(await deleteSets(["zly"])).toMatchObject({ ok: false });
    expect((tables.gym_sets as Fake).delete).not.toHaveBeenCalled();
    tables.gym_sets = fakeTable({ error: { message: "x" } });
    expect(await deleteSets([SET])).toMatchObject({ ok: false });
  });
});

describe("moveExercise", () => {
  const row = (exercise_id: string, exercise_position: number) => ({ exercise_id, exercise_position });
  // Saved positions in order: [exercise, position]
  const saved = () => {
    const t = tables.gym_sets as Fake;
    const ids = (t.eq.mock.calls as [string, string][]).filter(([k]) => k === "exercise_id").map(([, v]) => v);
    return (t.update.mock.calls as [{ exercise_position: number }][]).map(([w], i) => [ids[i], w.exercise_position]);
  };

  it("puts the exercise before the given one and saves only the changed positions", async () => {
    tables.gym_sets = fakeTable({ data: [row(SQUAT, 1), row(SQUAT, 1), row(DEADLIFT, 2), row(BENCH, 3)] });
    expect(await moveExercise(SESSION, BENCH, DEADLIFT)).toEqual({ ok: true });
    expect(saved()).toEqual([[BENCH, 2], [DEADLIFT, 3]]);
  });

  it("after an interrupted change (equal positions) a retry repairs the order", async () => {
    tables.gym_sets = fakeTable({ data: [row(DEADLIFT, 2), row(BENCH, 2)] });
    expect(await moveExercise(SESSION, BENCH, DEADLIFT)).toEqual({ ok: true });
    expect(saved()).toEqual([[BENCH, 1]]);
  });

  it("exercises outside the workout and a save error return an error", async () => {
    tables.gym_sets = fakeTable({ data: [row(SQUAT, 1)] });
    expect(await moveExercise(SESSION, SQUAT, DEADLIFT)).toMatchObject({ ok: false });
    tables.gym_sets = [fakeTable({ data: [row(SQUAT, 1), row(DEADLIFT, 2)] }), fakeTable({ error: { message: "x" } })];
    expect(await moveExercise(SESSION, DEADLIFT, SQUAT)).toMatchObject({ ok: false });
  });
});

describe("sets: race for the set number (23505)", () => {
  it("addSet with a taken number reads the sets again and inserts with the next number", async () => {
    const firstRead = fakeTable({
      data: [{ exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 }],
    });
    const taken = fakeTable({ error: { code: "23505", message: "dup" } });
    const secondRead = fakeTable({
      data: [
        { exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 },
        { exercise_position: 1, set_no: 2, weight_kg: 60, reps: 8 },
      ],
    });
    const inserted = fakeTable({ single: { id: SET } });
    tables.gym_sets = [firstRead, taken, secondRead, inserted];

    const result = await addSet(SESSION, SQUAT);
    expect(result).toEqual({ ok: true, id: SET });
    expect(taken.insert).toHaveBeenCalledWith(
      expect.objectContaining({ set_no: 2 }),
    );
    expect(inserted.insert).toHaveBeenCalledWith(
      expect.objectContaining({ set_no: 3 }),
    );
  });

  it("addSet: a second 23505 in a row → save error", async () => {
    const read = fakeTable({
      data: [{ exercise_position: 1, set_no: 1, weight_kg: 60, reps: 8 }],
    });
    const taken = fakeTable({ error: { code: "23505", message: "dup" } });
    tables.gym_sets = [read, taken, read, taken];
    const result = await addSet(SESSION, SQUAT);
    expect(result).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });

  it("addExercise: 23505 because the same exercise was added in parallel → returns it without a second insert", async () => {
    tables.exercises = fakeTable({
      data: [{ id: SQUAT, name: "Przysiad" }],
    });
    const taken = fakeTable({ error: { code: "23505", message: "dup" } });
    const retried = fakeTable({
      data: [{ exercise_id: SQUAT, exercise_position: 1 }],
    });
    tables.gym_sets = [fakeTable({ data: [] }), taken, retried];
    const result = await addExercise(SESSION, "Przysiad");
    expect(result).toEqual({ ok: true, id: SQUAT });
    expect(retried.insert).not.toHaveBeenCalled();
  });

  it("addExercise: 23505 without that exercise in the workout → one retry with a new position", async () => {
    tables.exercises = fakeTable({
      data: [{ id: SQUAT, name: "Przysiad" }],
    });
    const taken = fakeTable({ error: { code: "23505", message: "dup" } });
    const retried = fakeTable({
      data: [{ exercise_id: DEADLIFT, exercise_position: 1 }],
    });
    const inserted = fakeTable();
    tables.gym_sets = [fakeTable({ data: [] }), taken, retried, inserted];
    const result = await addExercise(SESSION, "Przysiad");
    expect(result).toEqual({ ok: true, id: SQUAT });
    expect(inserted.insert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ exercise_position: 2, set_no: 1 }),
      ]),
    );
  });
});

describe("saveTemplate", () => {
  const templateInput = {
    name: "Push",
    weekdays: [3, 1],
    startTime: "17:00",
    items: [
      { exerciseName: "Martwy ciąg", setsCount: 3, repsText: "5", restS: 180 },
      { exerciseName: "przysiad", setsCount: 4, repsText: "8–10", restS: 120 },
      {
        exerciseName: "Wyciskanie na ławce",
        setsCount: 3,
        repsText: "8",
        restS: 120,
      },
    ],
  };

  const savedTemplate = { id: TEMPLATE, user_id: "u1", name: "Push", weekdays: [1, 3], start_time: "17:00:00", plan_since: "2026-11-09", last_used_at: null, created_at: null };
  const exercises = [
    { id: SQUAT, name: "Przysiad" },
    { id: DEADLIFT, name: "Martwy ciąg" },
    { id: BENCH, name: "Wyciskanie na ławce" },
  ];

  // Mon 9.11 has a session, Wed 11.11 is skipped, Mon 16.11 is missed; Wed 18.11 is today
  it("changing the template days saves past missed days and moves plan_since", async () => {
    tables.exercises = fakeTable({ data: exercises });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    tables.template_skips = fakeTable({ data: [{ template_id: TEMPLATE, date: "2026-11-11" }] });
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION, template_id: TEMPLATE, template_date: "2026-11-09", draft: false }] });
    expect(await saveTemplate({ ...templateInput, id: TEMPLATE, weekdays: [2] })).toEqual({ ok: true, id: TEMPLATE });
    expect((tables.sport_sessions as Fake).upsert).toHaveBeenCalledWith(
      [
        {
          user_id: "u1",
          type: "gym",
          title: "Push",
          start_local: "2026-11-16T17:00:00",
          end_local: "2026-11-16T18:00:00",
          template_id: TEMPLATE,
          template_date: "2026-11-16",
          skipped_at: "2026-11-18T10:00:00.000Z",
        },
      ],
      { onConflict: "template_id,template_date", ignoreDuplicates: true },
    );
    expect((tables.workout_templates as Fake).update).toHaveBeenCalledWith({ name: "Push", weekdays: [2], start_time: "17:00", plan_since: "2026-11-18" });
  });

  it("changing only the template name leaves plan_since alone", async () => {
    tables.exercises = fakeTable({ data: exercises });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    expect(await saveTemplate({ ...templateInput, id: TEMPLATE, name: "Push A" })).toMatchObject({ ok: true });
    expect((tables.workout_templates as Fake).update).toHaveBeenCalledWith({ name: "Push A", weekdays: [1, 3], start_time: "17:00" });
    expect((tables.sport_sessions as Fake).upsert).not.toHaveBeenCalled();
  });

  it("an error while saving missed days stops the change of days", async () => {
    tables.exercises = fakeTable({ data: exercises });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
    expect(await saveTemplate({ ...templateInput, id: TEMPLATE, weekdays: [2] })).toMatchObject({ ok: false });
    expect((tables.workout_templates as Fake).update).not.toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).delete).not.toHaveBeenCalled();
  });

  it("change of days: an empty draft gives way to the missed day, a draft with sets stays", async () => {
    const FULL = "b1000000-0000-4000-8000-000000000002";
    tables.exercises = fakeTable({ data: exercises });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    const read = fakeTable({
      data: [
        { id: SESSION, template_id: TEMPLATE, template_date: "2026-11-09", draft: true },
        { id: FULL, template_id: TEMPLATE, template_date: "2026-11-11", draft: true },
      ],
    });
    const deletion = fakeTable();
    const write = fakeTable();
    tables.sport_sessions = [read, deletion, write];
    tables.gym_sets = fakeTable({ data: [{ session_id: FULL, done: false, weight_kg: null, reps: 8, duration_s: null, distance_km: null }] });
    expect(await saveTemplate({ ...templateInput, id: TEMPLATE, weekdays: [2] })).toMatchObject({ ok: true });
    expect(deletion.in).toHaveBeenCalledWith("id", [SESSION]);
    expect(deletion.eq).toHaveBeenCalledWith("draft", true);
    expect(vi.mocked(write.upsert).mock.calls[0][0].map((s: { template_date: string }) => s.template_date)).toEqual(["2026-11-09", "2026-11-16"]);
  });

  it("no name → error, nothing saved", async () => {
    const result = await saveTemplate({ ...templateInput, name: "  " });
    expect(result).toEqual({ ok: false, message: "Podaj nazwę." });
    expect((tables.workout_templates as Fake).insert).not.toHaveBeenCalled();
  });

  it("no exercises → error, nothing saved", async () => {
    const result = await saveTemplate({ ...templateInput, items: [] });
    expect(result.ok).toBe(false);
    expect((tables.workout_templates as Fake).insert).not.toHaveBeenCalled();
  });

  it("keeps the order of items and reuses existing exercises regardless of case", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad" },
        { id: DEADLIFT, name: "Martwy ciąg" },
        { id: BENCH, name: "Wyciskanie na ławce" },
      ],
    });
    const result = await saveTemplate(templateInput);
    expect(result).toEqual({ ok: true, id: TEMPLATE });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith({
      user_id: "u1",
      name: "Push",
      weekdays: [1, 3],
      start_time: "17:00",
      plan_since: "2026-11-18",
    });
    expect((tables.exercises as Fake).insert).not.toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          template_id: TEMPLATE,
          exercise_id: DEADLIFT,
          position: 1,
          sets_count: 3,
          reps_text: "5",
          rest_s: 180,
        }),
        expect.objectContaining({
          exercise_id: SQUAT,
          position: 2,
          sets_count: 4,
        }),
        expect.objectContaining({ exercise_id: BENCH, position: 3 }),
      ],
    );
  });

  it("an edit replaces the items", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad" },
        { id: DEADLIFT, name: "Martwy ciąg" },
        { id: BENCH, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    const result = await saveTemplate({ ...templateInput, id: TEMPLATE });
    expect(result).toEqual({ ok: true, id: TEMPLATE });
    expect((tables.workout_template_items as Fake).delete).toHaveBeenCalled();
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalled();
  });
  it("edit: an error while saving new items restores the old ones", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad" },
        { id: DEADLIFT, name: "Martwy ciąg" },
        { id: BENCH, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    const oldItems = [
      {
        id: "p1",
        user_id: "u1",
        template_id: TEMPLATE,
        exercise_id: SQUAT,
        position: 1,
        sets_count: 3,
        reps_text: "8–10",
        rest_s: 120,
      },
    ];
    const read = fakeTable({ data: oldItems });
    const removal = fakeTable();
    const failed = fakeTable({ error: { message: "x" } });
    const restored = fakeTable();
    tables.workout_template_items = [read, removal, failed, restored];

    const result = await saveTemplate({ ...templateInput, id: TEMPLATE });
    expect(result).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(removal.delete).toHaveBeenCalled();
    expect(restored.insert).toHaveBeenCalledWith(oldItems);
  });

  it("edit: when restoring the old items fails too → a clear error", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad" },
        { id: DEADLIFT, name: "Martwy ciąg" },
        { id: BENCH, name: "Wyciskanie na ławce" },
      ],
    });
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: savedTemplate });
    const oldItems = [
      {
        id: "p1",
        user_id: "u1",
        template_id: TEMPLATE,
        exercise_id: SQUAT,
        position: 1,
        sets_count: 3,
        reps_text: "8–10",
        rest_s: 120,
      },
    ];
    tables.workout_template_items = [
      fakeTable({ data: oldItems }),
      fakeTable(),
      fakeTable({ error: { message: "x" } }),
      fakeTable({ error: { message: "y" } }),
    ];

    const result = await saveTemplate({ ...templateInput, id: TEMPLATE });
    expect(result).toEqual({
      ok: false,
      message:
        "Nie udało się zapisać ćwiczeń szablonu ani przywrócić poprzednich. Dodaj je ponownie.",
    });
  });

  it("weekdays without repeats, ascending", async () => {
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad" },
        { id: DEADLIFT, name: "Martwy ciąg" },
        { id: BENCH, name: "Wyciskanie na ławce" },
      ],
    });
    await saveTemplate({ ...templateInput, weekdays: [5, 3, 5, 1, 3] });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ weekdays: [1, 3, 5] }),
    );
  });
});

describe("saveSessionAsTemplate", () => {
  it("groups sets by exercise in the order of the workout", async () => {
    tables.sport_sessions = fakeTable({
      single: { id: SESSION, start_local: "2026-11-18T17:30:00" },
    });
    tables.gym_sets = fakeTable({
      data: [
        { exercise_id: DEADLIFT, exercise_position: 1, set_no: 1, reps: 5 },
        { exercise_id: DEADLIFT, exercise_position: 1, set_no: 2, reps: 5 },
        { exercise_id: SQUAT, exercise_position: 2, set_no: 1, reps: null },
      ],
    });
    const result = await saveSessionAsTemplate(SESSION, "Nogi");
    expect(result).toEqual({ ok: true, id: TEMPLATE });
    expect((tables.workout_templates as Fake).insert).toHaveBeenCalledWith({
      user_id: "u1",
      name: "Nogi",
      weekdays: [],
      start_time: "17:30",
      plan_since: "2026-11-18",
    });
    expect((tables.workout_template_items as Fake).insert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          exercise_id: DEADLIFT,
          position: 1,
          sets_count: 2,
          reps_text: "5",
          rest_s: 90,
        }),
        expect.objectContaining({
          exercise_id: SQUAT,
          position: 2,
          sets_count: 1,
          reps_text: "8–10",
          rest_s: 90,
        }),
      ],
    );
  });
});

describe("setExerciseBodyweight", () => {
  it("saves the flag of the user's own exercise and refreshes the sport views", async () => {
    tables.exercises = fakeTable({ data: [{ id: SQUAT }] });
    const result = await setExerciseBodyweight(SQUAT, true);
    expect(result).toEqual({ ok: true });
    expect((tables.exercises as Fake).update).toHaveBeenCalledWith({
      bodyweight: true,
      kind: "wbw",
    });
    expect((tables.exercises as Fake).eq).toHaveBeenCalledWith("id", SQUAT);
    expect((tables.exercises as Fake).eq).toHaveBeenCalledWith("user_id", "u1");
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
    expect(revalidatePath).toHaveBeenCalledWith(
      "/sport/cwiczenia/[id]",
      "page",
    );
  });

  it("someone else's or missing exercise → error", async () => {
    tables.exercises = fakeTable({ data: [] });
    const result = await setExerciseBodyweight(SQUAT, false);
    expect(result).toEqual({ ok: false, message: "Nie znaleziono ćwiczenia." });
  });

  it("a bad id or a database error → \"Nie udało się zapisać\"", async () => {
    expect(await setExerciseBodyweight("x", true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    tables.exercises = fakeTable({ error: { code: "500", message: "x" } });
    expect(await setExerciseBodyweight(SQUAT, true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });
});

describe("deleting a template", () => {
  it("deleting a template leaves missed workouts in the history", async () => {
    const template = { id: TEMPLATE, name: "Push", weekdays: [1], start_time: "17:00:00", plan_since: "2026-11-09" };
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: template });
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await deleteTemplate(TEMPLATE)).toEqual({ ok: true });
    expect((tables.sport_sessions as Fake).upsert).toHaveBeenCalledWith(
      [expect.objectContaining({ template_date: "2026-11-09" }), expect.objectContaining({ template_date: "2026-11-16" })],
      expect.anything(),
    );
    expect((tables.workout_templates as Fake).delete).toHaveBeenCalled();

    // Without a saved history the template stays
    tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE }], single: template });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
    expect(await deleteTemplate(TEMPLATE)).toMatchObject({ ok: false });
    expect((tables.workout_templates as Fake).delete).not.toHaveBeenCalled();
  });
});

describe("copy and exercises", () => {
  it("a workout copy has no entered values", async () => {
    tables.sport_sessions = fakeTable({ single: { id: SESSION, title: "Push", start_local: "2026-11-11T17:00:00", template_id: TEMPLATE } });
    tables.gym_sets = fakeTable({ data: [{ exercise_id: SQUAT, exercise_position: 1, set_no: 1, weight_kg: 60, reps: 5, set_type: "W", done: true }] });
    expect(await copyWorkout(SESSION, "2026-11-25")).toEqual({ ok: true, id: SESSION });
    expect((tables.sport_sessions as Fake).insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Push", start_local: "2026-11-25T17:00:00", template_id: TEMPLATE }),
    );
    expect((tables.gym_sets as Fake).insert).toHaveBeenCalledWith([
      {
        user_id: "u1",
        session_id: SESSION,
        exercise_id: SQUAT,
        exercise_position: 1,
        set_no: 1,
        set_type: "W",
        weight_kg: null,
        reps: null,
        duration_s: null,
        distance_km: null,
        done: false,
      },
    ]);
  });
});

describe("moveSession on an occurrence (through the real planGymSession)", () => {
  const target = { templateId: TEMPLATE, date: "2026-11-16" };
  const template = { id: TEMPLATE, name: "Push", start_time: "17:00:00" };
  const session = {
    id: SESSION,
    template_id: TEMPLATE,
    start_local: "2026-11-16T18:00:00",
    end_local: "2026-11-16T19:00:00",
    show_in_calendar: false,
    skipped_at: null,
    skip_reason: null,
    draft: false,
  };
  const noRow = () => fakeTable({ single: null });
  beforeEach(() => {
    tables.workout_templates = fakeTable({ single: template });
  });

  it("new session: before is null and the schedule uses the template time", async () => {
    const write = fakeTable({ single: { id: SESSION } });
    tables.sport_sessions = [noRow(), write];
    expect(await moveSession(target, "2026-11-20")).toEqual({ ok: true, id: SESSION, before: null });
    expect(write.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Push",
        start_local: "2026-11-20T17:00:00",
        end_local: "2026-11-20T18:00:00",
        template_id: TEMPLATE,
        template_date: "2026-11-16",
        draft: false,
      }),
    );
    // Planning is not using the template
    expect((tables.workout_templates as Fake).update).not.toHaveBeenCalled();
  });

  it("when the sets of a new plan are not saved, the session just created disappears", async () => {
    const deletion = fakeTable();
    tables.sport_sessions = [noRow(), fakeTable({ single: { id: SESSION } }), deletion];
    // The duration loads, only the read of the sets fails
    tables.workout_template_items = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
    expect(await moveSession(target, "2026-11-20")).toMatchObject({ ok: false });
    expect(deletion.delete).toHaveBeenCalled();
    expect(deletion.eq).toHaveBeenCalledWith("id", SESSION);
  });

  it("a session created in the meantime returns its state and stays after an error", async () => {
    const conflict = () => fakeTable({ error: { code: "23505" }, single: null });
    const read = () => fakeTable({ single: session });
    tables.sport_sessions = [noRow(), conflict(), read(), read(), fakeTable({ data: [{ id: SESSION }] })];
    expect(await moveSession(target, "2026-11-20")).toEqual({
      ok: true,
      id: SESSION,
      before: { startLocal: "2026-11-16T18:00:00", endLocal: "2026-11-16T19:00:00", showInCalendar: false, skippedAt: null, skipReason: null },
    });
    const failure = fakeTable({ error: { message: "x" } });
    tables.sport_sessions = [noRow(), conflict(), read(), read(), failure];
    expect(await moveSession(target, "2026-11-20")).toMatchObject({ ok: false });
    expect(failure.delete).not.toHaveBeenCalled();
  });
});

describe("planGymSession: change of workout", () => {
  const plan = { sessionId: SESSION, date: "2026-11-20", start: "18:00", end: "19:00", showInCalendar: true };

  it("an existing draft of that day becomes the plan and returns its state", async () => {
    const draft = { id: SESSION, template_id: TEMPLATE, start_local: "2026-11-20T10:00:00", end_local: null, show_in_calendar: true, skipped_at: null, skip_reason: null, draft: true };
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.workout_templates = fakeTable({ single: { name: "Push" } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), fakeTable({ single: draft }), fakeTable({ single: draft }), write];
    expect(await planGymSession({ ...plan, sessionId: undefined, templateId: TEMPLATE })).toMatchObject({ ok: true, id: SESSION, before: { draft: true } });
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ draft: false, start_local: "2026-11-20T18:00:00" }));
    expect((tables.gym_sets as Fake).insert).not.toHaveBeenCalled();
  });

  it.each([
    ["moved", { completed: false }],
    ["completed", { completed: true }],
  ])("taken template day (%s session): the new plan is created alongside and leaves it alone", async (_n, state) => {
    const existing = fakeTable({ single: { id: "inna", draft: false, ...state } });
    const alongside = fakeTable({ single: { id: SESSION } });
    tables.workout_templates = fakeTable({ single: { name: "Push" } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), existing, alongside];
    expect(await planGymSession({ ...plan, sessionId: undefined, templateId: TEMPLATE })).toEqual({ ok: true, id: SESSION, before: null });
    expect(alongside.insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: TEMPLATE, template_date: null, start_local: "2026-11-20T18:00:00" }));
    expect(existing.update).not.toHaveBeenCalled();
    expect(alongside.update).not.toHaveBeenCalled();
  });

  it("entered sets block the change and nothing is deleted", async () => {
    tables.sport_sessions = fakeTable({
      single: { template_id: TEMPLATE, template_date: "2026-11-19", started_at: null, completed: false },
    });
    tables.gym_sets = fakeTable({ data: [{ weight_kg: 60, reps: 5, done: false }] });
    const result = await planGymSession({ ...plan, newTemplateId: null });
    expect(result.ok).toBe(false);
    expect((tables.gym_sets as Fake).delete).not.toHaveBeenCalled();
    expect((tables.sport_sessions as Fake).update).not.toHaveBeenCalled();
  });

  it("a change of schedule clears the skip", async () => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESSION }],
      single: { template_id: TEMPLATE, template_date: "2026-11-19", started_at: null, completed: false },
    });
    await planGymSession(plan);
    const t = tables.sport_sessions as Fake;
    expect(t.update).toHaveBeenCalledWith(expect.objectContaining({ skipped_at: null, skip_reason: null, draft: false }));
    // A workout started long ago and abandoned can be moved too
    expect(t.is).not.toHaveBeenCalled();
  });

  it.each([
    ["empty sets", null],
    ["weights of a made plan", 60],
  ])("to an empty one: skips the former occurrence, deletes %s and saves the new schedule", async (_n, weight_kg) => {
    tables.sport_sessions = fakeTable({
      data: [{ id: SESSION }],
      single: { template_id: TEMPLATE, template_date: "2026-11-19", started_at: null, completed: false },
    });
    tables.gym_sets = fakeTable({ data: [{ weight_kg, reps: null, done: false }] });
    expect(await planGymSession({ ...plan, newTemplateId: null })).toMatchObject({ ok: true, id: SESSION });
    expect((tables.template_skips as Fake).upsert).toHaveBeenCalledWith(
      { template_id: TEMPLATE, user_id: "u1", date: "2026-11-19", trip_id: null },
      expect.anything(),
    );
    expect((tables.sport_sessions as Fake).update).toHaveBeenCalledWith({
      title: "Trening siłowy",
      template_id: null,
      template_date: null,
    });
    expect((tables.gym_sets as Fake).delete).toHaveBeenCalled();
  });

  describe("a change of template that fails does not remove the day from the plan", () => {
    const OTHER_TEMPLATE = "c1000000-0000-4000-8000-000000000009";
    const oldSession = { title: "Push", template_id: TEMPLATE, template_date: "2026-11-19", completed: false };
    const busy = () => fakeTable({ error: { code: "23505" } });
    beforeEach(() => {
      tables.workout_templates = fakeTable({ single: { name: "Pull" } });
      tables.gym_sets = fakeTable({ data: [] });
    });

    it("occurrence: the other template already has that day → the new session disappears and the skip is not saved", async () => {
      const deletion = fakeTable();
      tables.sport_sessions = [fakeTable({ single: { id: SESSION } }), fakeTable({ single: oldSession }), busy(), deletion];
      const result = await planGymSession({ ...plan, sessionId: undefined, templateId: TEMPLATE, originalDate: "2026-11-19", newTemplateId: OTHER_TEMPLATE });
      expect(result).toEqual({ ok: false, message: "Ten szablon ma już trening tego dnia." });
      expect(deletion.delete).toHaveBeenCalled();
      expect((tables.template_skips as Fake).upsert).not.toHaveBeenCalled();
    });

    it("existing session: stays unchanged, without a skip and with its sets", async () => {
      tables.sport_sessions = [fakeTable({ single: oldSession }), busy()];
      expect(await planGymSession({ ...plan, newTemplateId: OTHER_TEMPLATE })).toEqual({ ok: false, message: "Ten szablon ma już trening tego dnia." });
      expect((tables.template_skips as Fake).upsert).not.toHaveBeenCalled();
      expect((tables.gym_sets as Fake).delete).not.toHaveBeenCalled();
    });

    it.each(["gym_sets", "template_skips"])("%s error after the session changed: the former template and day come back", async (table) => {
      const restore = fakeTable();
      tables.sport_sessions = [fakeTable({ single: oldSession }), fakeTable(), restore];
      if (table === "gym_sets") tables.gym_sets = [fakeTable({ data: [] }), fakeTable({ error: { message: "x" } })];
      else tables.template_skips = fakeTable({ error: { message: "x" } });
      expect(await planGymSession({ ...plan, newTemplateId: null })).toMatchObject({ ok: false });
      expect(restore.update).toHaveBeenCalledWith({ title: "Push", template_id: TEMPLATE, template_date: "2026-11-19" });
      if (table === "gym_sets") expect((tables.template_skips as Fake).upsert).not.toHaveBeenCalled();
    });
  });
});
