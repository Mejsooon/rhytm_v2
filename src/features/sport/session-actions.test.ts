import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath, planGymSession } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  planGymSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./actions", () => ({ planGymSession }));

import {
  deleteItems,
  duplicateSession,
  extendRun,
  markMissed,
  moveSession,
  restoreToPlan,
  undoSession,
} from "./session-actions";

const SESSION = "b1000000-0000-4000-8000-000000000001";
const TEMPLATE = "c1000000-0000-4000-8000-000000000001";
type Fake = ReturnType<typeof fakeTable>;
// A table may have a queue of mocks: each from(name) takes the next one (the last stays)
let tables: Record<string, Fake | Fake[]>;
const table = (name: string) => tables[name] as Fake;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    sport_sessions: fakeTable({ data: [{ id: SESSION }], single: { type: "run", started_at: null, completed: false } }),
    workout_templates: fakeTable({ single: { name: "Push", start_time: "17:00:00" } }),
    workout_template_items: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    exercises: fakeTable(),
    runs: fakeTable({ data: [{ session_id: SESSION }], single: { distance_km: 14 } }),
    template_skips: fakeTable(),
  };
  planGymSession.mockResolvedValue({ ok: true, id: SESSION, before: null });
  from.mockImplementation((name: string) => {
    const t = tables[name];
    if (!Array.isArray(t)) return t;
    return t.length > 1 ? t.shift() : t[0];
  });
});

describe("without a session", () => {
  it.each([
    ["markMissed", () => markMissed({ sessionId: SESSION }, null)],
    ["moveSession", () => moveSession({ sessionId: SESSION }, "2026-12-05")],
    ["duplicateSession", () => duplicateSession({ sessionId: SESSION }, "2026-12-05", "18:30")],
    ["restoreToPlan", () => restoreToPlan(SESSION)],
    ["extendRun", () => extendRun(SESSION, 15)],
    ["undoSession", () => undoSession(SESSION, null)],
    ["deleteItems", () => deleteItems({ sessionIds: [SESSION], occurrences: [] })],
  ])("%s redirects to /logowanie", async (_n, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

// A session row as the undo actions read it
const row = (changes: object = {}) => ({
  id: SESSION,
  type: "gym",
  start_local: "2026-12-01T17:00:00",
  end_local: "2026-12-01T18:15:00",
  show_in_calendar: true,
  skipped_at: null as string | null,
  skip_reason: null as string | null,
  completed: false,
  draft: false,
  template_id: null as string | null,
  template_date: null as string | null,
  ...changes,
});
const occurrence = { templateId: TEMPLATE, date: "2026-12-01" };
const set = (changes: object = {}) => ({ session_id: SESSION, done: false, weight_kg: null, reps: null, duration_s: null, distance_km: null, ...changes });

describe("duplicateSession", () => {
  const COPY = "b1000000-0000-4000-8000-000000000002";
  const copyOf = (source: object | null) => {
    const inserted = fakeTable({ single: { id: COPY } });
    tables.sport_sessions = [fakeTable({ single: source }), inserted];
    return inserted;
  };

  it("a done run becomes a plan with the distance, without results", async () => {
    const inserted = copyOf(row({ type: "run", title: "Spokojny", completed: true, end_local: null }));
    tables.runs = fakeTable({ single: { kind: "easy", distance_km: 8, duration_s: 2700 } });
    expect(await duplicateSession({ sessionId: SESSION }, "2026-12-05", "18:30")).toEqual({ ok: true, id: COPY, before: null });
    expect(inserted.insert).toHaveBeenCalledWith({
      user_id: "u1", type: "run", title: "Spokojny", template_id: null, show_in_calendar: true,
      start_local: "2026-12-05T18:30:00", end_local: "2026-12-05T19:15:00",
    });
    expect(table("runs").insert).toHaveBeenCalledWith({ user_id: "u1", session_id: COPY, kind: "easy", distance_km: 8 });
  });

  it("a gym workout keeps its exercises and series without values", async () => {
    copyOf(row({ title: "Push", template_id: TEMPLATE }));
    tables.gym_sets = fakeTable({ data: [{ exercise_id: "e1", exercise_position: 1, set_no: 1, set_type: "W" }] });
    expect(await duplicateSession({ sessionId: SESSION }, "2026-12-05", "18:30")).toMatchObject({ ok: true });
    expect(table("gym_sets").insert).toHaveBeenCalledWith([
      { exercise_id: "e1", exercise_position: 1, set_no: 1, set_type: "W", user_id: "u1", session_id: COPY, weight_kg: null, reps: null, done: false },
    ]);
  });

  it("a template occurrence takes the series of the template and no plan day", async () => {
    const inserted = copyOf(null);
    tables.workout_template_items = fakeTable({ data: [{ exercise_id: "e1", position: 1, sets_count: 2, rest_s: 90 }] });
    expect(await duplicateSession(occurrence, "2026-12-05", "18:30")).toMatchObject({ ok: true });
    expect(inserted.insert).toHaveBeenCalledWith(expect.not.objectContaining({ template_date: expect.anything() }));
    expect(table("gym_sets").insert.mock.calls[0][0]).toHaveLength(2);
  });

  it("without its details the copy is removed", async () => {
    const inserted = copyOf(row({ type: "run", title: "Spokojny" }));
    tables.runs = [fakeTable({ single: { kind: "easy", distance_km: 8, duration_s: null } }), fakeTable({ error: { message: "x" } })];
    expect(await duplicateSession({ sessionId: SESSION }, "2026-12-05", "18:30")).toMatchObject({ ok: false });
    expect(inserted.delete).toHaveBeenCalled();
  });
});

describe("markMissed", () => {
  it("a missed occurrence creates a session with the reason, without sets and template_skips", async () => {
    const inserted = fakeTable({ single: { id: SESSION } });
    tables.sport_sessions = [fakeTable({ single: null }), inserted];
    expect(await markMissed(occurrence, "tired")).toEqual({ ok: true, id: SESSION, before: null });
    expect(inserted.insert).toHaveBeenCalledWith({
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: "2026-12-01T17:00:00",
      end_local: "2026-12-01T18:00:00",
      template_id: TEMPLATE,
      template_date: "2026-12-01",
      skipped_at: "2026-12-02T10:00:00.000Z",
      skip_reason: "tired",
    });
    expect(table("gym_sets").insert).not.toHaveBeenCalled();
    expect(table("template_skips").upsert).not.toHaveBeenCalled();
    expect(table("workout_templates").update).not.toHaveBeenCalled();
  });

  it("a session gets the reason and returns its state for undo", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row() }), write];
    expect(await markMissed({ sessionId: SESSION }, null)).toEqual({
      ok: true,
      id: SESSION,
      before: { startLocal: "2026-12-01T17:00:00", endLocal: "2026-12-01T18:15:00", showInCalendar: true, skippedAt: null, skipReason: null },
    });
    expect(write.update).toHaveBeenCalledWith({ skipped_at: "2026-12-02T10:00:00.000Z", skip_reason: null });
    expect(write.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(write.eq).toHaveBeenCalledWith("completed", false);
  });

  it.each([[occurrence], [{ sessionId: SESSION }]])("a draft with filled sets stays, the action returns an error", async (target) => {
    const read = fakeTable({ single: row({ draft: true, template_id: TEMPLATE, template_date: "2026-12-01" }) });
    tables.sport_sessions = read;
    tables.gym_sets = fakeTable({ data: [set(), set({ duration_s: 60 })] });
    expect(await markMissed(target, "tired")).toEqual({ ok: false, message: "Masz niedokończony wpis tego treningu." });
    expect(read.delete).not.toHaveBeenCalled();
    expect(read.insert).not.toHaveBeenCalled();
  });

  it.each([[occurrence], [{ sessionId: SESSION }]])("an empty draft disappears and a missed session takes its place", async (target) => {
    const deletion = fakeTable({ data: [{ id: SESSION }] });
    const inserted = fakeTable({ single: { id: "nowa" } });
    tables.sport_sessions = [
      fakeTable({ single: row({ draft: true, template_id: TEMPLATE, template_date: "2026-12-01" }) }),
      deletion,
      inserted,
    ];
    tables.gym_sets = fakeTable({ data: [set()] });
    expect(await markMissed(target, null)).toEqual({ ok: true, id: "nowa", before: null });
    expect(deletion.delete).toHaveBeenCalled();
    expect(deletion.eq).toHaveBeenCalledWith("draft", true);
    expect(inserted.insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: TEMPLATE, template_date: "2026-12-01" }));
  });

  it("when the session of that day was created in the meantime (23505), marks it and returns its state", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [
      fakeTable({ single: null }),
      fakeTable({ error: { code: "23505" }, single: null }),
      fakeTable({ single: row() }),
      write,
    ];
    expect(await markMissed(occurrence, "tired")).toMatchObject({ ok: true, id: SESSION, before: { startLocal: "2026-12-01T17:00:00" } });
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ skip_reason: "tired" }));
  });

  it("does not accept a completed workout or a bad reason", async () => {
    expect(await markMissed({ sessionId: SESSION }, "lenistwo" as never)).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
    tables.sport_sessions = fakeTable({ single: row({ completed: true }) });
    expect(await markMissed({ sessionId: SESSION }, null)).toMatchObject({ ok: false });
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
  });
});

describe("moveSession", () => {
  it("a move clears the reason", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ skipped_at: "2026-12-01T20:00:00+00:00", skip_reason: "weather" }) }), write];
    expect(await moveSession({ sessionId: SESSION }, "2026-12-05")).toEqual({
      ok: true,
      id: SESSION,
      before: expect.objectContaining({ skippedAt: "2026-12-01T20:00:00+00:00", skipReason: "weather" }),
    });
    expect(write.update).toHaveBeenCalledWith({
      start_local: "2026-12-05T17:00:00",
      end_local: "2026-12-05T18:15:00",
      skipped_at: null,
      skip_reason: null,
      draft: false,
    });
  });

  it("without times keeps the duration, also past midnight; a session without an end stays without one", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ start_local: "2026-12-01T23:30:00", end_local: "2026-12-02T00:45:00" }) }), write];
    await moveSession({ sessionId: SESSION }, "2026-12-31");
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ start_local: "2026-12-31T23:30:00", end_local: "2027-01-01T00:45:00" }));
    const withoutEnd = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ type: "run", end_local: null }) }), withoutEnd];
    await moveSession({ sessionId: SESSION }, "2026-12-05", "08:00");
    expect(withoutEnd.update).toHaveBeenCalledWith(expect.objectContaining({ start_local: "2026-12-05T08:00:00", end_local: null }));
  });

  it("a new duration past midnight and the calendar switch are saved", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row() }), write];
    await moveSession({ sessionId: SESSION }, "2026-12-05", "23:30", "00:45", { endDate: "2026-12-06", showInCalendar: false });
    expect(write.update).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-12-05T23:30:00", end_local: "2026-12-06T00:45:00", show_in_calendar: false }),
    );
  });

  it("an occurrence plans a session with the template day, also when it ends past midnight", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    tables.workout_templates = fakeTable({ single: { name: "Push", start_time: "23:00:00" } });
    expect(await moveSession(occurrence, "2026-12-05")).toEqual({ ok: true, id: SESSION, before: null });
    expect(planGymSession).toHaveBeenCalledWith({
      templateId: TEMPLATE,
      originalDate: "2026-12-01",
      date: "2026-12-05",
      start: "23:00",
      endDate: "2026-12-06",
      end: "00:00",
      showInCalendar: true,
    });
  });

  it("a taken over draft goes into the plan, and undo gives it back as a draft without deleting it", async () => {
    const draft = row({ draft: true, start_local: "2026-12-02T09:00:00", end_local: null, template_id: TEMPLATE, template_date: "2026-12-01" });
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: draft }), write];
    const result = await moveSession(occurrence, "2026-12-05");
    expect(result).toMatchObject({ ok: true, before: { draft: true, startLocal: "2026-12-02T09:00:00" } });
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ draft: false, start_local: "2026-12-05T17:00:00", end_local: "2026-12-05T18:00:00" }));
    expect(planGymSession).not.toHaveBeenCalled();
    if (!result.ok) return;
    await undoSession(SESSION, result.before);
    expect(write.update).toHaveBeenLastCalledWith(expect.objectContaining({ draft: true, start_local: "2026-12-02T09:00:00" }));
    expect(write.delete).not.toHaveBeenCalled();
  });

  it("a missed session without sets goes back to the plan with empty template sets", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ skipped_at: "2026-12-01T20:00:00+00:00", template_id: TEMPLATE }) }), write];
    tables.workout_template_items = fakeTable({ data: [{ exercise_id: "e1", position: 1, sets_count: 2, rest_s: 90 }] });
    expect(await moveSession({ sessionId: SESSION }, "2026-12-05")).toMatchObject({ ok: true });
    expect(table("gym_sets").insert).toHaveBeenCalledWith([
      expect.objectContaining({ session_id: SESSION, exercise_id: "e1", set_no: 1, done: false }),
      expect.objectContaining({ set_no: 2 }),
    ]);
  });

  it("does not move a completed one, does not accept an end before the start", async () => {
    tables.sport_sessions = fakeTable({ single: row({ completed: true }) });
    expect(await moveSession({ sessionId: SESSION }, "2026-12-05")).toMatchObject({ ok: false });
    tables.sport_sessions = fakeTable({ single: row() });
    expect(await moveSession({ sessionId: SESSION }, "2026-12-05", "18:00", "17:00")).toEqual({ ok: false, message: "Koniec musi być po początku." });
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
  });
});

describe("restoreToPlan", () => {
  it("clears the missed state and reason, the schedule stays", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ skipped_at: "2026-12-01T20:00:00+00:00", skip_reason: "injury" }) }), write];
    expect(await restoreToPlan(SESSION)).toMatchObject({ ok: true, before: { skipReason: "injury" } });
    expect(write.update).toHaveBeenCalledWith({ skipped_at: null, skip_reason: null });
  });
});

describe("extendRun", () => {
  it("extending 14 → 15 km makes the block proportionally longer", async () => {
    const write = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ single: row({ type: "run", end_local: "2026-12-01T18:24:00" }) }), write];
    expect(await extendRun(SESSION, 15)).toMatchObject({ ok: true, before: { endLocal: "2026-12-01T18:24:00", distanceKm: 14 } });
    expect(table("runs").update).toHaveBeenCalledWith({ distance_km: 15 });
    expect(write.update).toHaveBeenCalledWith({ end_local: "2026-12-01T18:30:00" });
  });

  it("when the block is not saved, the distance goes back to the previous one", async () => {
    tables.sport_sessions = [fakeTable({ single: row({ type: "run" }) }), fakeTable({ error: { message: "x" } })];
    expect(await extendRun(SESSION, 15)).toMatchObject({ ok: false });
    expect(table("runs").update).toHaveBeenLastCalledWith({ distance_km: 14 });
  });

  it("does not accept a gym workout or a bad distance", async () => {
    expect(await extendRun(SESSION, 301)).toMatchObject({ ok: false });
    tables.sport_sessions = fakeTable({ single: row() });
    expect(await extendRun(SESSION, 15)).toMatchObject({ ok: false });
    expect(table("runs").update).not.toHaveBeenCalled();
  });
});

describe("undoSession", () => {
  const before = {
    startLocal: "2026-12-01T17:00:00",
    endLocal: "2026-12-01T18:15:00",
    showInCalendar: true,
    skippedAt: "2026-12-01T20:00:00.123456+00:00",
    skipReason: "weather" as const,
  };

  it("undoing a move restores the schedule, skipped_at and the reason", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION }] });
    expect(await undoSession(SESSION, before)).toEqual({ ok: true });
    const t = table("sport_sessions");
    expect(t.update).toHaveBeenCalledWith({
      start_local: "2026-12-01T17:00:00",
      end_local: "2026-12-01T18:15:00",
      show_in_calendar: true,
      skipped_at: "2026-12-01T20:00:00.123456+00:00",
      skip_reason: "weather",
    });
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(table("runs").update).not.toHaveBeenCalled();
  });

  it("undoing an extension restores the distance too", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION }] });
    await undoSession(SESSION, { ...before, distanceKm: 14 });
    expect(table("runs").update).toHaveBeenCalledWith({ distance_km: 14 });
  });

  it("undoing a new session deletes it without template_skips", async () => {
    tables.sport_sessions = fakeTable({ data: [{ id: SESSION }] });
    expect(await undoSession(SESSION, null)).toEqual({ ok: true });
    const t = table("sport_sessions");
    expect(t.delete).toHaveBeenCalled();
    expect(t.eq).toHaveBeenCalledWith("completed", false);
    expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(table("template_skips").upsert).not.toHaveBeenCalled();
  });

  it("does not delete a new session with a filled set", async () => {
    tables.gym_sets = fakeTable({ data: [set({ reps: 8 })] });
    expect(await undoSession(SESSION, null)).toMatchObject({ ok: false });
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("does not delete a completed session and says why", async () => {
    tables.sport_sessions = fakeTable({ single: row({ completed: true }) });
    expect(await undoSession(SESSION, null)).toEqual({ ok: false, message: "Ten trening jest już zapisany jako zrobiony." });
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("a completed or someone else's session (no row) returns an error", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await undoSession(SESSION, before)).toMatchObject({ ok: false });
    expect(await undoSession(SESSION, null)).toMatchObject({ ok: false });
  });

  it.each([
    [{ ...before, startLocal: "jutro" }],
    [{ ...before, endLocal: "2026-12-01T16:00:00" }],
    [{ ...before, skippedAt: null }],
    [{ ...before, distanceKm: -1 }],
  ])("a bad state from the client is rejected without a query", async (state) => {
    expect(await undoSession(SESSION, state)).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("deleteItems", () => {
  const OTHER = "b1000000-0000-4000-8000-000000000002";
  const occurrence = { templateId: TEMPLATE, date: "2026-11-20" };

  it("first skips the template days (the given ones and those of the sessions, each once, also skipped by a trip), then deletes own sessions", async () => {
    tables.sport_sessions = fakeTable({
      data: [
        { template_id: TEMPLATE, template_date: "2026-11-19" },
        { template_id: TEMPLATE, template_date: "2026-11-20" },
        { template_id: null, template_date: null },
      ],
    });
    expect(await deleteItems({ sessionIds: [SESSION, OTHER], occurrences: [occurrence] })).toEqual({ ok: true });
    const t = table("sport_sessions");
    expect(t.delete).toHaveBeenCalledTimes(1);
    // Read and deletion: both by id and only own rows
    expect(t.in.mock.calls).toEqual([["id", [SESSION, OTHER]], ["id", [SESSION, OTHER]]]);
    expect(t.eq.mock.calls).toEqual([["user_id", "u1"], ["user_id", "u1"]]);
    expect(table("template_skips").upsert.mock.invocationCallOrder[0]).toBeLessThan(t.delete.mock.invocationCallOrder[0]);
    expect(table("template_skips").upsert).toHaveBeenCalledWith(
      [
        { template_id: TEMPLATE, user_id: "u1", date: "2026-11-20", trip_id: null },
        { template_id: TEMPLATE, user_id: "u1", date: "2026-11-19", trip_id: null },
      ],
      { onConflict: "template_id,date" },
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dzis");
  });

  it("a session that is already gone counts as deleted", async () => {
    tables.sport_sessions = fakeTable({ data: [] });
    expect(await deleteItems({ sessionIds: [SESSION], occurrences: [] })).toEqual({ ok: true });
    expect(table("template_skips").upsert).not.toHaveBeenCalled();
  });

  it("an error while saving skips deletes nothing", async () => {
    tables.sport_sessions = fakeTable({ data: [{ template_id: TEMPLATE, template_date: "2026-11-19" }] });
    tables.template_skips = fakeTable({ error: { code: "500" } });
    expect(await deleteItems({ sessionIds: [SESSION], occurrences: [] })).toMatchObject({ ok: false });
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("an error while reading sessions saves and deletes nothing", async () => {
    tables.sport_sessions = fakeTable({ error: { code: "500" } });
    expect(await deleteItems({ sessionIds: [SESSION], occurrences: [occurrence] })).toMatchObject({ ok: false });
    expect(table("template_skips").upsert).not.toHaveBeenCalled();
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
  });

  it("an error in the second delete batch: all skips are saved, screens refreshed, the result has an error", async () => {
    const read = (day: string) => fakeTable({ data: [{ template_id: TEMPLATE, template_date: day }] });
    const deletion = fakeTable({ data: [] });
    tables.sport_sessions = [read("2026-11-12"), read("2026-11-19"), deletion, fakeTable({ error: { code: "500" } })];
    const ids = Array.from({ length: 150 }, (_, n) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`);
    expect(await deleteItems({ sessionIds: ids, occurrences: [] })).toMatchObject({ ok: false });
    expect(table("template_skips").upsert).toHaveBeenCalledWith(
      ["2026-11-12", "2026-11-19"].map((date) => ({ template_id: TEMPLATE, user_id: "u1", trip_id: null, date })),
      expect.anything(),
    );
    expect(deletion.delete).toHaveBeenCalled();
    expect(deletion.in).toHaveBeenCalledWith("id", ids.slice(0, 100));
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
  });

  it("bad data and more than 500 items are rejected without a query", async () => {
    expect(await deleteItems({ sessionIds: ["zly"], occurrences: [] })).toMatchObject({ ok: false });
    expect(await deleteItems({ sessionIds: Array(300).fill(SESSION), occurrences: Array(201).fill(occurrence) })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });
});
