import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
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

import { cancelGymLog, openGymLog, saveGymLog, switchDraftTemplate } from "./gym-actions";

const SESSION = "b1000000-0000-4000-8000-000000000001";
const OTHER = "b1000000-0000-4000-8000-000000000002";
const TEMPLATE = "c1000000-0000-4000-8000-000000000001";
const TEMPLATE2 = "c1000000-0000-4000-8000-000000000002";
const SQUAT = "d1000000-0000-4000-8000-000000000001";
const BENCH = "d1000000-0000-4000-8000-000000000003";
const S1 = "e1000000-0000-4000-8000-000000000001";
const S2 = "e1000000-0000-4000-8000-000000000002";
const S3 = "e1000000-0000-4000-8000-000000000003";
const S4 = "e1000000-0000-4000-8000-000000000004";

type Fake = ReturnType<typeof fakeTable>;
// A table may have a queue of mocks: each from(name) takes the next one (the last stays)
let tables: Record<string, Fake | Fake[]>;
const table = (name: string) => tables[name] as Fake;

// A template for Mondays and Tuesdays; Wednesday 18.11.2026 is today
const template = { id: TEMPLATE, name: "Push", weekdays: [1, 2], start_time: "17:00:00", plan_since: "2026-11-01" };
const item = (p: object = {}) => ({
  id: "f1000000-0000-4000-8000-000000000001",
  template_id: TEMPLATE,
  exercise_id: SQUAT,
  position: 1,
  sets_count: 4,
  reps_text: "8–10",
  rest_s: 180,
  ...p,
});
const set = (id: string, p: object = {}) => ({ id, exercise_id: SQUAT, exercise_position: 1, set_no: 1, reps: 8, set_type: "N", ...p });
const logInput = { date: "2026-11-18", start: "09:30", durationMin: 60, difficulty: 7, note: "ok", updateTemplate: false };
const failing = () => fakeTable({ error: { message: "x" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // 11:00 in Warsaw
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: true, error: null });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", weight_kg: 70 } }),
    sport_sessions: fakeTable({ data: [], single: { id: SESSION } }),
    exercises: fakeTable({ data: [] }),
    gym_sets: fakeTable({ data: [] }),
    workout_templates: fakeTable({ single: template }),
    workout_template_items: fakeTable({ data: [item()] }),
    template_skips: fakeTable({ data: [] }),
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
    ["openGymLog", () => openGymLog({ date: "2026-11-18" })],
    ["switchDraftTemplate", () => switchDraftTemplate(SESSION, null)],
    ["saveGymLog", () => saveGymLog(SESSION, logInput)],
    ["cancelGymLog", () => cancelGymLog(SESSION)],
  ])("%s redirects to /logowanie", async (_n, action) => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(action()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

describe("openGymLog", () => {
  it("from an occurrence: a draft with the plan day, the template duration and empty sets, without updating last use", async () => {
    expect(await openGymLog({ date: "2026-11-17", start: "17:00", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESSION });
    expect(table("sport_sessions").insert).toHaveBeenCalledWith({
      user_id: "u1",
      type: "gym",
      title: "Push",
      draft: true,
      template_id: TEMPLATE,
      template_date: "2026-11-17",
      start_local: "2026-11-17T17:00:00",
      // 5 + 4 × (0.75 + 3) = 20 min
      end_local: "2026-11-17T17:20:00",
    });
    expect(vi.mocked(table("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
    expect(table("workout_templates").update).not.toHaveBeenCalled();
  });

  it("an occurrence with a session returns it, without new sets", async () => {
    const read = fakeTable({ single: { id: OTHER, template_id: TEMPLATE, skipped_at: null } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), read];
    expect(await openGymLog({ date: "2026-11-17", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: OTHER });
    expect(read.eq).toHaveBeenCalledWith("template_date", "2026-11-17");
    expect(table("gym_sets").insert).not.toHaveBeenCalled();
  });

  it("an occurrence with a completed workout: the second workout of that day is a separate draft without a plan day", async () => {
    const read = fakeTable({ single: { id: OTHER, template_id: TEMPLATE, skipped_at: null, draft: false, completed: true } });
    const second = fakeTable({ data: [], single: { id: SESSION } });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), read, second];
    expect(await openGymLog({ date: "2026-11-17", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESSION });
    expect(second.insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: TEMPLATE, template_date: null, draft: true }));
    expect(vi.mocked(table("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
  });

  it("an occurrence with a completed workout and an empty draft of the template: returns that draft", async () => {
    const read = fakeTable({ single: { id: OTHER, template_id: TEMPLATE, skipped_at: null, draft: false, completed: true } });
    const draft = fakeTable({ data: [{ id: SESSION }] });
    tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), read, draft];
    expect(await openGymLog({ date: "2026-11-17", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: SESSION });
    expect(draft.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: null }));
    expect(draft.insert).not.toHaveBeenCalled();
  });

  it("an occurrence with an open draft or a missed workout returns the existing session", async () => {
    for (const existing of [
      { id: OTHER, template_id: TEMPLATE, skipped_at: null, draft: true, completed: false },
      { id: OTHER, template_id: TEMPLATE, skipped_at: "2026-11-17T20:00:00Z", draft: false, completed: false },
    ]) {
      tables.sport_sessions = [fakeTable({ error: { code: "23505" } }), fakeTable({ single: existing })];
      expect(await openGymLog({ date: "2026-11-17", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toEqual({ ok: true, id: OTHER });
    }
  });

  it("an empty log without a time ends now, also when it started before midnight", async () => {
    await openGymLog({ date: "2026-11-18" });
    expect(table("sport_sessions").insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Trening siłowy", template_id: null, template_date: null, start_local: "2026-11-18T10:00:00", end_local: "2026-11-18T11:00:00" }),
    );
    vi.setSystemTime(new Date("2026-11-17T23:20:00Z")); // 00:20 in Warsaw
    await openGymLog({ date: "2026-11-18" });
    expect(table("sport_sessions").insert).toHaveBeenLastCalledWith(
      expect.objectContaining({ start_local: "2026-11-17T23:20:00", end_local: "2026-11-18T00:20:00" }),
    );
  });

  it("without a plan reuses an empty draft of that template with a new date and leaves a draft with sets alone", async () => {
    const update = fakeTable({ data: [{ id: OTHER }] });
    tables.sport_sessions = [fakeTable({ data: [] }), fakeTable({ data: [{ id: SESSION }, { id: OTHER }] }), update];
    tables.gym_sets = fakeTable({ data: [{ session_id: SESSION, done: true, weight_kg: null, reps: 8, duration_s: null, distance_km: null }] });
    expect(await openGymLog({ date: "2026-11-18", start: "09:00", templateId: TEMPLATE })).toEqual({ ok: true, id: OTHER });
    expect(update.update).toHaveBeenCalledWith({ title: "Push", start_local: "2026-11-18T09:00:00", end_local: "2026-11-18T09:20:00", template_date: null });
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
    expect(update.eq).toHaveBeenCalledWith("id", OTHER);
    expect(update.eq).toHaveBeenCalledWith("draft", true);
    expect(update.insert).not.toHaveBeenCalled();
  });

  it("an empty draft left by a deleted template comes back as an empty workout, without the old exercises", async () => {
    const update = fakeTable({ data: [{ id: OTHER }] });
    tables.sport_sessions = [fakeTable({ data: [{ id: OTHER, title: "Push" }] }), update];
    expect(await openGymLog({ date: "2026-11-18", start: "09:00" })).toEqual({ ok: true, id: OTHER });
    expect(update.update).toHaveBeenCalledWith(expect.objectContaining({ title: "Trening siłowy" }));
    expect(table("gym_sets").delete).toHaveBeenCalled();
    expect(table("gym_sets").eq).toHaveBeenCalledWith("session_id", OTHER);
    // A set entered at this moment in another tab stays
    expect(table("gym_sets").eq).toHaveBeenCalledWith("done", false);
  });

  it("a reopened \"Pusty trening\" keeps exercises added without values", async () => {
    tables.sport_sessions = [fakeTable({ data: [{ id: OTHER, title: "Trening siłowy" }] }), fakeTable({ data: [{ id: OTHER }] })];
    expect(await openGymLog({ date: "2026-11-18", start: "09:00" })).toEqual({ ok: true, id: OTHER });
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
  });

  describe("template without an occurrence (\"Dodaj trening\")", () => {
    const openLog = () => openGymLog({ date: "2026-11-17", templateId: TEMPLATE });

    const MOVED = "b1000000-0000-4000-8000-000000000003";
    const session = (id: string, start_local: string, p: object = {}) => ({ id, template_id: TEMPLATE, start_local, skipped_at: null, draft: false, ...p });
    const TODAY = "2026-11-17T17:00:00";
    const expectNothingNew = () => {
      expect(table("sport_sessions").insert).not.toHaveBeenCalled();
      expect(table("sport_sessions").update).not.toHaveBeenCalled();
      expect(table("gym_sets").insert).not.toHaveBeenCalled();
    };

    it.each([
      ["z tego dnia", "2026-11-17"],
      ["przeniesiony na ten dzień", "2026-11-16"],
      ["skopiowany", null],
    ])("a %s plan is returned unchanged instead of a second workout", async (_n, template_date) => {
      tables.sport_sessions = fakeTable({ data: [session(OTHER, TODAY, { template_date })] });
      expect(await openLog()).toEqual({ ok: true, id: OTHER });
      const t = table("sport_sessions");
      expect(t.eq).toHaveBeenCalledWith("user_id", "u1");
      expect(t.eq).toHaveBeenCalledWith("template_id", TEMPLATE);
      expect(t.eq).toHaveBeenCalledWith("completed", false);
      expect(t.or).toHaveBeenCalledWith("template_date.eq.2026-11-17,and(start_local.gte.2026-11-17,start_local.lt.2026-11-18)");
      expectNothingNew();
    });

    it("a plan of that day moved to another day is returned too", async () => {
      tables.sport_sessions = fakeTable({ data: [session(OTHER, "2026-11-20T17:00:00")] });
      expect(await openLog()).toEqual({ ok: true, id: OTHER });
      expectNothingNew();
    });

    it("a workout on that day wins over one moved elsewhere, and a not skipped one over a skipped one", async () => {
      const onThisDay = session(OTHER, "2026-11-16T17:00:00");
      tables.sport_sessions = fakeTable({ data: [onThisDay, session(MOVED, TODAY)] });
      expect(await openLog()).toEqual({ ok: true, id: MOVED });
      const skipped = session(OTHER, "2026-11-17T08:00:00", { skipped_at: "2026-11-17T09:00:00Z" });
      tables.sport_sessions = fakeTable({ data: [skipped, session(MOVED, TODAY), session(SESSION, "2026-11-17T19:00:00")] });
      expect(await openLog()).toEqual({ ok: true, id: MOVED });
    });

    it("a draft with sets is returned unchanged, an empty one gets a new schedule and keeps the plan day", async () => {
      tables.sport_sessions = fakeTable({ data: [session(OTHER, TODAY, { draft: true })] });
      tables.gym_sets = fakeTable({ data: [{ session_id: OTHER, done: false, weight_kg: 60, reps: null, duration_s: null, distance_km: null }] });
      expect(await openLog()).toEqual({ ok: true, id: OTHER });
      expectNothingNew();
      tables.gym_sets = fakeTable({ data: [] });
      expect(await openGymLog({ date: "2026-11-17", start: "09:00", templateId: TEMPLATE })).toEqual({ ok: true, id: OTHER });
      expect(table("sport_sessions").update).toHaveBeenCalledWith({ start_local: "2026-11-17T09:00:00", end_local: "2026-11-17T09:20:00" });
      expect(table("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
    });

    it("an empty morning draft gives way to the plan, a draft with sets does not", async () => {
      const draft = session(OTHER, "2026-11-17T08:00:00", { draft: true });
      // A plan for the evening and a plan of that day moved to Friday
      for (const start of [TODAY, "2026-11-20T17:00:00"]) {
        tables.sport_sessions = fakeTable({ data: [draft, session(MOVED, start)] });
        expect(await openLog()).toEqual({ ok: true, id: MOVED });
        expectNothingNew();
      }
      tables.gym_sets = fakeTable({ data: [{ session_id: OTHER, done: false, weight_kg: 60, reps: null, duration_s: null, distance_km: null }] });
      expect(await openLog()).toEqual({ ok: true, id: OTHER });
    });

    it("a missed workout of that day comes back with the template sets", async () => {
      tables.sport_sessions = fakeTable({ data: [session(OTHER, TODAY, { skipped_at: "2026-11-17T20:00:00Z" })] });
      expect(await openLog()).toEqual({ ok: true, id: OTHER });
      expect(vi.mocked(table("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
      expect(table("sport_sessions").insert).not.toHaveBeenCalled();
    });

    it("without an unfinished workout on that day (completed or none) creates a separate draft without a plan day", async () => {
      tables.sport_sessions = fakeTable({ data: [], single: { id: SESSION } });
      expect(await openLog()).toEqual({ ok: true, id: SESSION });
      expect(table("sport_sessions").insert).toHaveBeenCalledWith(expect.objectContaining({ template_id: TEMPLATE, template_date: null, draft: true }));
    });

    it("a read error creates nothing", async () => {
      tables.sport_sessions = failing();
      expect(await openLog()).toMatchObject({ ok: false });
      expect(table("sport_sessions").insert).not.toHaveBeenCalled();
    });
  });

  it("when the template sets are not saved, the draft disappears", async () => {
    tables.gym_sets = failing();
    expect(await openGymLog({ date: "2026-11-17", templateId: TEMPLATE, occurrenceDate: "2026-11-17" })).toMatchObject({ ok: false });
    expect(table("sport_sessions").delete).toHaveBeenCalled();
  });

  it("an occurrence without a template is rejected", async () => {
    expect(await openGymLog({ date: "2026-11-17", occurrenceDate: "2026-11-17" })).toMatchObject({ ok: false });
    expect(table("sport_sessions").insert).not.toHaveBeenCalled();
  });
});

describe("switchDraftTemplate", () => {
  const draft = (p: object = {}) => fakeTable({ data: [{ id: SESSION }], single: { template_id: TEMPLATE, draft: true, start_local: "2026-11-18T09:00:00", ...p } });

  it("changes the template, title and sets, and clears the plan day", async () => {
    tables.sport_sessions = draft();
    tables.workout_templates = fakeTable({ single: { name: "Pull" } });
    expect(await switchDraftTemplate(SESSION, TEMPLATE2)).toEqual({ ok: true, id: SESSION });
    expect(table("gym_sets").delete).toHaveBeenCalled();
    expect(table("gym_sets").insert).toHaveBeenCalled();
    // Duration from the new template: 5 + 4 × (0.75 + 3) = 20 min
    expect(table("sport_sessions").update).toHaveBeenCalledWith({ title: "Pull", template_id: TEMPLATE2, template_date: null, end_local: "2026-11-18T09:20:00" });
    expect(table("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
  });

  it("to an empty one deletes the sets and adds no new ones", async () => {
    tables.sport_sessions = draft();
    expect(await switchDraftTemplate(SESSION, null)).toEqual({ ok: true, id: SESSION });
    expect(table("gym_sets").insert).not.toHaveBeenCalled();
    expect(table("sport_sessions").update).toHaveBeenCalledWith({ title: "Trening siłowy", template_id: null, template_date: null, end_local: "2026-11-18T10:00:00" });
  });

  it("the same template deletes nothing; a plan, a completed workout and someone else's template do not either", async () => {
    tables.sport_sessions = draft();
    tables.gym_sets = fakeTable({ data: [{ exercise_id: SQUAT }] });
    expect(await switchDraftTemplate(SESSION, TEMPLATE)).toEqual({ ok: true, id: SESSION });
    tables.sport_sessions = draft({ draft: false });
    expect(await switchDraftTemplate(SESSION, TEMPLATE2)).toMatchObject({ ok: false });
    tables.sport_sessions = draft();
    tables.workout_templates = fakeTable({ single: null });
    expect(await switchDraftTemplate(SESSION, TEMPLATE2)).toMatchObject({ ok: false });
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
  });
});

describe("switchDraftTemplate: interrupted change", () => {
  const TRY_AGAIN = { ok: false, message: "Szablon nie zmienił się do końca. Wybierz go jeszcze raz." };
  const draft = () => fakeTable({ data: [{ id: SESSION }], single: { template_id: TEMPLATE, draft: true, start_local: "2026-11-18T09:00:00" } });

  it("an error in the last write asks to pick the template again, and picking the old one rebuilds its sets", async () => {
    tables.sport_sessions = [draft(), failing()];
    expect(await switchDraftTemplate(SESSION, TEMPLATE2)).toEqual(TRY_AGAIN);

    // The draft has the old template, but already the sets of the new one
    tables.sport_sessions = draft();
    tables.gym_sets = fakeTable({ data: [{ exercise_id: BENCH }] });
    expect(await switchDraftTemplate(SESSION, TEMPLATE)).toEqual({ ok: true, id: SESSION });
    expect(table("gym_sets").delete).toHaveBeenCalled();
    expect(vi.mocked(table("gym_sets").insert).mock.calls[0][0][0]).toMatchObject({ exercise_id: SQUAT });
    // The same template keeps the plan day
    expect(table("sport_sessions").update).toHaveBeenCalledWith({ title: "Push", template_id: TEMPLATE, end_local: "2026-11-18T09:20:00" });
  });

  it("an error while inserting sets asks to pick the template again too", async () => {
    tables.sport_sessions = draft();
    tables.gym_sets = [fakeTable(), failing()];
    expect(await switchDraftTemplate(SESSION, TEMPLATE2)).toEqual(TRY_AGAIN);
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
    // The sets in the database already differ from the screen
    expect(revalidatePath).toHaveBeenCalledWith("/sport/trening/[id]", "page");
  });
});

describe("saveGymLog", () => {
  const session = (p: object = {}) => fakeTable({ single: { template_id: null, template_date: null, draft: true, completed: false, ...p } });
  const savedRow = () => fakeTable({ data: [{ id: SESSION }] });
  beforeEach(() => {
    tables.gym_sets = fakeTable({ data: [set(S1)] });
  });

  it("saving does not lose sets with reps, deletes empty ones", async () => {
    const write = savedRow();
    tables.sport_sessions = [session(), write];
    const read = fakeTable({ data: [set(S1)] });
    const deletion = fakeTable();
    tables.gym_sets = [fakeTable(), read, deletion];
    expect(await saveGymLog(SESSION, logInput)).toEqual({ ok: true, id: SESSION });
    expect(write.update).toHaveBeenCalledWith({
      completed: true,
      draft: false,
      start_local: "2026-11-18T09:30:00",
      end_local: "2026-11-18T10:30:00",
      difficulty: 7,
      // (5 MET − 1) × 70 kg × 1 h
      kcal: 280,
      note: "ok",
      skipped_at: null,
      skip_reason: null,
    });
    expect(deletion.delete).toHaveBeenCalledTimes(1);
    expect(deletion.eq).toHaveBeenCalledWith("session_id", SESSION);
    expect(deletion.eq).toHaveBeenCalledWith("done", false);
  });

  it("editing a completed one: a change of time or difficulty recalculates kcal, the note alone keeps the old value", async () => {
    const oldSession = { draft: false, completed: true, start_local: "2026-11-18T09:30:00", end_local: "2026-11-18T10:30:00", difficulty: 7, kcal: 320 };
    for (const [patch, kcal] of [
      [{ note: "inna" }, 320],
      [{ difficulty: 9 }, 350],
      [{ durationMin: 90 }, 420],
    ] as const) {
      const write = savedRow();
      tables.sport_sessions = [session(oldSession), write];
      expect(await saveGymLog(SESSION, { ...logInput, ...patch })).toMatchObject({ ok: true });
      expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ kcal }));
    }
  });

  it("without a weight in the profile the workout is saved without kcal", async () => {
    const write = savedRow();
    tables.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", weight_kg: null } });
    tables.sport_sessions = [session(), write];
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: true });
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ kcal: null }));
  });

  it("a set with only a distance and no done survives the save, an empty one disappears", async () => {
    let rows = [
      { ...set(S1), reps: null, duration_s: null, distance_km: 2.5, done: false },
      { ...set(S2), reps: 0, duration_s: null, distance_km: null, done: false },
    ];
    const steps: string[] = [];
    tables.sport_sessions = [session(), savedRow()];
    const marking = fakeTable();
    marking.or = vi.fn((filter: string) => {
      steps.push("marking");
      const fields = filter.split(",").map((part) => part.replace(/\.gt\.0$/, "")) as ("reps" | "duration_s" | "distance_km")[];
      rows = rows.map((r) => ({ ...r, done: r.done || fields.some((p) => Number(r[p]) > 0) }));
      return marking;
    });
    const read = fakeTable();
    read.then = (ok: (v: unknown) => unknown) => {
      steps.push("read");
      return Promise.resolve({ data: rows.filter((r) => r.done), error: null }).then(ok);
    };
    const deletion = fakeTable();
    deletion.delete = vi.fn(() => {
      steps.push("deletion");
      rows = rows.filter((r) => r.done);
      return deletion;
    });
    tables.gym_sets = [marking, read, deletion];
    expect(await saveGymLog(SESSION, logInput)).toEqual({ ok: true, id: SESSION });
    expect(marking.update).toHaveBeenCalledWith({ done: true });
    expect(marking.eq).toHaveBeenCalledWith("session_id", SESSION);
    expect(steps.slice(0, 3)).toEqual(["marking", "read", "deletion"]);
    expect(rows.map((r) => r.id)).toEqual([S1]);
  });

  it("an error while marking sets with values stops the save before it touches the session", async () => {
    tables.sport_sessions = fakeTable({ single: { template_id: null, template_date: null, draft: true, completed: false } });
    tables.gym_sets = failing();
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: false });
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
  });

  it("a failed deletion of empty sets says the workout is saved, and a retry finishes the job", async () => {
    tables.sport_sessions = [session(), savedRow()];
    tables.gym_sets = [fakeTable(), fakeTable({ data: [set(S1)] }), failing()];
    expect(await saveGymLog(SESSION, logInput)).toEqual({ ok: false, saved: true, message: "Trening jest zapisany, ale zostały puste serie. Spróbuj ponownie." });
    await new Promise((r) => setTimeout(r, 0));

    const deletion = fakeTable();
    tables.sport_sessions = [session({ draft: false, completed: true }), savedRow()];
    tables.gym_sets = [fakeTable(), fakeTable({ data: [set(S1)] }), deletion];
    expect(await saveGymLog(SESSION, logInput)).toEqual({ ok: true, id: SESSION });
    expect(deletion.delete).toHaveBeenCalled();
  });

  it("deletes nothing without a set with a value or after a session save error", async () => {
    tables.sport_sessions = [session(), savedRow()];
    tables.gym_sets = fakeTable({ data: [] });
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: false });
    tables.sport_sessions = [session(), failing()];
    tables.gym_sets = fakeTable({ data: [set(S1)] });
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: false });
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
  });

  it("duration 1–1440 min, difficulty 1–10", async () => {
    for (const bad of [{ durationMin: 0 }, { durationMin: 1441 }, { difficulty: 11 }])
      expect(await saveGymLog(SESSION, { ...logInput, ...bad })).toMatchObject({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });

  it("a future date (in the profile time zone) is rejected before anything is saved", async () => {
    expect(await saveGymLog(SESSION, { ...logInput, date: "2026-11-19" })).toEqual({
      ok: false,
      field: "date",
      message: "Zrobiony trening nie może być w przyszłości.",
    });
    expect(table("gym_sets").update).not.toHaveBeenCalled();
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
    // 00:20 in Warsaw: still 18.11 in UTC, already 19.11 in the profile time zone
    vi.setSystemTime(new Date("2026-11-18T23:20:00Z"));
    tables.sport_sessions = [session(), savedRow()];
    expect(await saveGymLog(SESSION, { ...logInput, date: "2026-11-19" })).toMatchObject({ ok: true });
  });

  it("a log of a Tuesday plan saved with a Monday date closes Monday when the template has Monday", async () => {
    const write = savedRow();
    tables.sport_sessions = [session({ template_id: TEMPLATE, template_date: "2026-11-17" }), fakeTable({ data: [] }), write];
    expect(await saveGymLog(SESSION, { ...logInput, date: "2026-11-16" })).toMatchObject({ ok: true });
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: "2026-11-16" }));
    expect(table("workout_templates").update).toHaveBeenCalledWith({ last_used_at: "2026-11-18T10:00:00.000Z" });
  });

  it("a log of a Thursday plan saved on Wednesday closes Thursday", async () => {
    const write = savedRow();
    tables.sport_sessions = [session({ template_id: TEMPLATE, template_date: "2026-11-19" }), fakeTable({ data: [] }), write];
    tables.workout_templates = fakeTable({ single: { ...template, weekdays: [4] } });
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: true });
    expect(vi.mocked(write.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("a second log from the template on the same day is a separate workout without template_date", async () => {
    const write = savedRow();
    const others = fakeTable({ data: [{ id: OTHER, template_id: TEMPLATE, template_date: "2026-11-17", draft: false }] });
    tables.sport_sessions = [session({ template_id: TEMPLATE }), others, write];
    expect(await saveGymLog(SESSION, { ...logInput, date: "2026-11-17" })).toMatchObject({ ok: true });
    expect(others.neq).toHaveBeenCalledWith("id", SESSION);
    expect(vi.mocked(write.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("a day removed from the plan and a day taken at the last moment do not change the plan day", async () => {
    const write = savedRow();
    tables.sport_sessions = [session({ template_id: TEMPLATE }), fakeTable({ data: [] }), write];
    tables.template_skips = fakeTable({ data: [{ template_id: TEMPLATE, date: "2026-11-17" }] });
    await saveGymLog(SESSION, { ...logInput, date: "2026-11-17" });
    expect(vi.mocked(write.update).mock.calls[0][0]).not.toHaveProperty("template_date");
    // The work in after() takes mocks from the same queue, so wait until it finishes
    await new Promise((r) => setTimeout(r, 0));

    const taken = fakeTable({ error: { code: "23505" } });
    const second = savedRow();
    tables.template_skips = fakeTable({ data: [] });
    tables.sport_sessions = [session({ template_id: TEMPLATE }), fakeTable({ data: [] }), taken, second];
    expect(await saveGymLog(SESSION, { ...logInput, date: "2026-11-17" })).toMatchObject({ ok: true });
    expect(taken.update).toHaveBeenCalledWith(expect.objectContaining({ template_date: "2026-11-17" }));
    expect(vi.mocked(second.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("a workout planned earlier keeps its plan day", async () => {
    const write = savedRow();
    tables.sport_sessions = [session({ template_id: TEMPLATE, template_date: "2026-11-17", draft: false }), write];
    await saveGymLog(SESSION, { ...logInput, date: "2026-11-16" });
    expect(vi.mocked(write.update).mock.calls[0][0]).not.toHaveProperty("template_date");
  });

  it("updating the template keeps the rep range and the rests", async () => {
    const removedId = "f1000000-0000-4000-8000-000000000002";
    tables.sport_sessions = [session({ template_id: TEMPLATE, draft: false }), savedRow()];
    tables.workout_template_items = fakeTable({ data: [item(), item({ id: removedId, exercise_id: OTHER, position: 2 })] });
    tables.gym_sets = fakeTable({
      data: [
        set(S1, { exercise_id: BENCH, set_type: "W", reps: 12 }),
        set(S2, { exercise_id: BENCH, set_no: 2, reps: 6 }),
        set(S3, { exercise_position: 2 }),
        set(S4, { exercise_position: 2, set_no: 2 }),
      ],
    });
    expect(await saveGymLog(SESSION, { ...logInput, updateTemplate: true })).toMatchObject({ ok: true });
    const t = table("workout_template_items");
    expect(t.upsert).toHaveBeenCalledWith([
      // New exercise: the id of its first set, so another save does not add it twice
      { id: S1, user_id: "u1", template_id: TEMPLATE, exercise_id: BENCH, position: 1, sets_count: 1, reps_text: "6", rest_s: 90 },
      { id: item().id, user_id: "u1", template_id: TEMPLATE, exercise_id: SQUAT, position: 2, sets_count: 2, reps_text: "8–10", rest_s: 180 },
    ]);
    // First the new items, then deleting the spare ones: after an error the template is not left empty
    expect(t.not).toHaveBeenCalledWith("id", "in", `(${S1},${item().id})`);
    expect(vi.mocked(t.upsert).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(t.delete).mock.invocationCallOrder[0]);
  });

  it("without a template updateTemplate does nothing; a template error does not revert the workout and says it is saved", async () => {
    tables.sport_sessions = [session(), savedRow()];
    expect(await saveGymLog(SESSION, { ...logInput, updateTemplate: true })).toMatchObject({ ok: true });
    expect(table("workout_template_items").upsert).not.toHaveBeenCalled();
    // The work in after() takes mocks from the same queue, so wait until it finishes
    await new Promise((r) => setTimeout(r, 0));

    tables.sport_sessions = [session({ template_id: TEMPLATE, draft: false }), savedRow()];
    tables.workout_template_items = [fakeTable({ data: [item()] }), failing()];
    const result = await saveGymLog(SESSION, { ...logInput, updateTemplate: true });
    expect(result).toEqual({ ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." });
    expect(revalidatePath).toHaveBeenCalledWith("/sport");
  });

  it("a second click and a second tab save the same, without a second notification or last use update", async () => {
    const record = [
      { ...set(S2), session_id: OTHER, weight_kg: 60, done: true },
      { ...set(S1), session_id: SESSION, weight_kg: 80, done: true },
    ];
    const history = fakeTable({
      data: [
        { id: OTHER, start_local: "2026-11-10T17:00:00", title: "Push", completed: true },
        { id: SESSION, start_local: "2026-11-18T09:30:00", title: "Push", completed: true },
      ],
    });
    tables.exercises = fakeTable({ data: [{ id: SQUAT, name: "Przysiad", kind: null, bodyweight: false }] });
    tables.gym_sets = fakeTable({ data: record });
    const plan = { template_id: TEMPLATE, template_date: "2026-11-18", draft: false };
    const afterWork = () => new Promise((r) => setTimeout(r, 0));

    tables.sport_sessions = [session(plan), savedRow(), history];
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: true });
    await afterWork();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", expect.objectContaining({ p_ref: `${SESSION}:${SQUAT}` }));
    expect(table("workout_templates").update).toHaveBeenCalledTimes(1);

    // Second attempt after the save
    tables.sport_sessions = [session({ ...plan, completed: true }), savedRow(), history];
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: true });
    // In parallel: a read from before the save while the first save has just finished the workout
    const lateRead = fakeTable({ data: [] });
    const repeated = savedRow();
    tables.sport_sessions = [session(plan), lateRead, repeated, history];
    expect(await saveGymLog(SESSION, logInput)).toMatchObject({ ok: true });
    expect(lateRead.eq).toHaveBeenCalledWith("completed", false);
    expect(repeated.eq).toHaveBeenCalledWith("completed", true);
    await afterWork();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(table("workout_templates").update).toHaveBeenCalledTimes(1);
  });

  it("someone else's or a deleted workout returns an error", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    expect(await saveGymLog(SESSION, logInput)).toEqual({ ok: false, message: "Nie znaleziono treningu." });
  });
});

describe("saveGymLog: record notification", () => {
  const weightSet = (id: string, session_id: string, exercise_id: string, weight_kg: number, reps: number) => ({
    id, session_id, exercise_id, weight_kg, reps, set_no: 1, exercise_position: 0, done: true, set_type: "N",
    duration_s: null, distance_km: null,
  });
  // The action does not await the work in after(), so wait until it finishes
  const finish = async () => {
    const result = await saveGymLog(SESSION, logInput);
    await new Promise((r) => setTimeout(r, 0));
    return result;
  };
  const workout = (sets: unknown[]) => {
    tables.gym_sets = fakeTable({ data: sets });
    tables.sport_sessions = fakeTable({
      data: [
        { id: OTHER, start_local: "2026-11-10T17:00:00", title: "Push", completed: true },
        { id: SESSION, start_local: "2026-11-18T09:30:00", title: "Push", completed: true },
      ],
      single: { id: SESSION, start_local: "2026-11-18T09:30:00", template_id: null, completed: false },
    });
    tables.exercises = fakeTable({
      data: [
        { id: SQUAT, name: "Przysiad", kind: null, bodyweight: false },
        { id: BENCH, name: "Wyciskanie na ławce", kind: null, bodyweight: false },
      ],
    });
  };

  it("a set heavier than the earlier maximum → one event per exercise", async () => {
    workout([
      weightSet(S1, OTHER, SQUAT, 75, 5),
      weightSet(S2, SESSION, SQUAT, 80.5, 3),
      weightSet(S3, OTHER, BENCH, 60, 5),
      weightSet(S4, SESSION, BENCH, 60, 8), // an equal weight is not a record
    ]);
    expect(await finish()).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_event_notification", {
      p_kind: "record",
      p_ref: `${SESSION}:${SQUAT}`,
      p_title: "Nowy rekord: przysiad",
      p_body: "Sport · szacowany 1RM 88,5 kg",
      p_url: "/sport",
    });
  });

  it("the first session of an exercise → no event", async () => {
    workout([weightSet(S2, SESSION, SQUAT, 80, 3)]);
    expect(await finish()).toMatchObject({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC error (old database) → still finished", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    workout([weightSet(S1, OTHER, SQUAT, 75, 5), weightSet(S2, SESSION, SQUAT, 80, 3)]);
    expect(await finish()).toMatchObject({ ok: true });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("RPC throws → still finished", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockRejectedValue(new Error("sieć"));
    workout([weightSet(S1, OTHER, SQUAT, 75, 5), weightSet(S2, SESSION, SQUAT, 80, 3)]);
    expect(await finish()).toMatchObject({ ok: true });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("RPC returns false → ok", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    workout([weightSet(S1, OTHER, SQUAT, 75, 5), weightSet(S2, SESSION, SQUAT, 80, 3)]);
    expect(await finish()).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("cancelGymLog", () => {
  const session = (p: object = {}) => fakeTable({ data: [{ id: SESSION }], single: { template_id: TEMPLATE, draft: false, completed: false, ...p } });

  it("cancelling a draft deletes it, cancelling a plan keeps its schedule and empty sets", async () => {
    tables.sport_sessions = session({ draft: true });
    expect(await cancelGymLog(SESSION)).toEqual({ ok: true });
    expect(table("sport_sessions").delete).toHaveBeenCalled();
    expect(table("sport_sessions").eq).toHaveBeenCalledWith("draft", true);
    expect(table("template_skips").upsert).not.toHaveBeenCalled();

    tables.sport_sessions = session();
    expect(await cancelGymLog(SESSION)).toEqual({ ok: true });
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
    expect(table("sport_sessions").update).not.toHaveBeenCalled();
    expect(table("gym_sets").delete).toHaveBeenCalled();
    expect(vi.mocked(table("gym_sets").insert).mock.calls[0][0]).toHaveLength(4);
  });

  it("when the empty sets of a plan are not rebuilt, asks to try again, and the second attempt inserts them", async () => {
    tables.sport_sessions = session();
    tables.gym_sets = [fakeTable(), failing()];
    expect(await cancelGymLog(SESSION)).toEqual({ ok: false, message: "Trening został w planie, ale bez serii. Spróbuj ponownie." });
    expect(revalidatePath).toHaveBeenCalledWith("/sport/trening/[id]", "page");
    tables.gym_sets = fakeTable();
    expect(await cancelGymLog(SESSION)).toEqual({ ok: true });
    expect(table("gym_sets").insert).toHaveBeenCalled();
  });

  it("a plan without a template (such as a workout copy) keeps its exercises and loses the values", async () => {
    tables.sport_sessions = session({ template_id: null });
    expect(await cancelGymLog(SESSION)).toEqual({ ok: true });
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
    expect(table("gym_sets").update).toHaveBeenCalledWith({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false });
  });

  it("cancelling a finished workout deletes nothing", async () => {
    tables.sport_sessions = session({ completed: true });
    expect(await cancelGymLog(SESSION)).toMatchObject({ ok: false });
    expect(table("sport_sessions").delete).not.toHaveBeenCalled();
    expect(table("gym_sets").delete).not.toHaveBeenCalled();
    expect(table("gym_sets").update).not.toHaveBeenCalled();
  });
});
