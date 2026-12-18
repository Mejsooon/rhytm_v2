import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import {
  loadExercise,
  loadSport,
  loadTemplate,
  loadUsedExercises,
  loadWorkout,
} from "./load-sport";
import type { ExerciseRow } from "./model";

const RUN = "b1000000-0000-4000-8000-000000000001";
const GYM = "b1000000-0000-4000-8000-000000000002";
const OLD = "b1000000-0000-4000-8000-000000000003";
const TEMPLATE = "c1000000-0000-4000-8000-000000000001";
const SQUAT = "d1000000-0000-4000-8000-000000000001";
const DEADLIFT = "d1000000-0000-4000-8000-000000000002";

type Fake = ReturnType<typeof fakeTable>;

// Each from(name) takes the next mock from the list (the last stays)
function client(tables: Record<string, Fake | Fake[]>) {
  return {
    from: (name: string) => {
      const t = tables[name] ?? fakeTable({ data: [] });
      if (!Array.isArray(t)) return t;
      return t.length > 1 ? t.shift() : t[0];
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  } as any;
}

const runSession = {
  id: RUN,
  user_id: "u1",
  type: "run",
  title: "Spokojny",
  start_local: "2026-11-16T07:00:00",
  end_local: null,
  note: null,
  completed: true,
  show_in_calendar: true,
  template_id: null,
  template_date: null,
  created_at: null,
};
const gymSession = {
  ...runSession,
  id: GYM,
  type: "gym",
  title: "Trening siłowy",
  start_local: "2026-11-17T17:00:00",
  end_local: "2026-11-17T18:15:00",
};
// A template without days gives no occurrences
const PLAN = { weekdays: [], start_time: "17:00:00", plan_since: "2026-01-01" };
const set = (
  id: string,
  sessionId: string,
  exerciseId: string,
  pos: number,
  setNo: number,
  kg: number | null,
) => ({
  id,
  user_id: "u1",
  session_id: sessionId,
  exercise_id: exerciseId,
  exercise_position: pos,
  set_no: setNo,
  weight_kg: kg,
  reps: 8,
  done: true,
});

// In-memory database: filters and sorts like PostgREST
type Row = Record<string, unknown>;
function base(data: Record<string, Row[]>, errors: Record<string, string> = {}) {
  return {
    from: (name: string) => {
      let rows = data[name] ?? [];
      const keys: [string, number][] = [];
      let range: [number, number] = [0, Infinity];
      let single = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa zapytania
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] === v);
          return q;
        },
        in: (k: string, v: unknown[]) => {
          rows = rows.filter((r) => v.includes(r[k]));
          return q;
        },
        order: (k: string, o?: { ascending?: boolean }) => {
          keys.push([k, o?.ascending === false ? -1 : 1]);
          return q;
        },
        range: (from: number, to: number) => {
          range = [from, to + 1];
          return q;
        },
        limit: (n: number) => {
          range = [0, n];
          return q;
        },
        maybeSingle: () => {
          single = true;
          return q;
        },
        then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
          const list = [...rows]
            .sort((x, y) => {
              for (const [k, sign] of keys) {
                if (x[k] !== y[k]) return String(x[k]) < String(y[k]) ? -sign : sign;
              }
              return 0;
            })
            .slice(...range);
          const error = errors[name] ? { message: errors[name] } : null;
          return Promise.resolve({ data: single ? (list[0] ?? null) : list, error }).then(ok, fail);
        },
      };
      return q;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  } as any;
}

let tables: Record<string, Fake | Fake[]>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z")); // Wednesday
  tables = {
    profiles: fakeTable({
      single: {
        timezone: "Europe/Warsaw",
        week_start: "mon",
        clock: "24",
        weight_kg: 72.5,
        workouts_goal_on: true,
        weekly_workouts_goal: null,
        km_goal_on: false,
        weekly_km_goal: 30,
      },
    }),
    runs: fakeTable({
      data: [
        {
          session_id: RUN,
          user_id: "u1",
          kind: "easy",
          distance_km: 8,
          duration_s: 2880,
          difficulty: 4,
          weight_kg_snapshot: 72.5,
          kcal: 600,
        },
      ],
    }),
    workout_templates: fakeTable({
      data: [
        {
          id: TEMPLATE,
          user_id: "u1",
          name: "Push",
          weekdays: [3, 5],
          start_time: "17:00:00",
          last_used_at: null,
          created_at: null,
        },
      ],
    }),
    workout_template_items: fakeTable({
      data: [
        {
          id: "p2",
          template_id: TEMPLATE,
          exercise_id: DEADLIFT,
          position: 2,
          sets_count: 3,
          reps_text: "5",
          rest_s: 180,
          user_id: "u1",
        },
        {
          id: "p1",
          template_id: TEMPLATE,
          exercise_id: SQUAT,
          position: 1,
          sets_count: 4,
          reps_text: "8–10",
          rest_s: 120,
          user_id: "u1",
        },
      ],
    }),
    template_skips: fakeTable({
      data: [{ template_id: TEMPLATE, user_id: "u1", date: "2026-11-20" }],
    }),
    exercises: fakeTable({
      data: [
        {
          id: DEADLIFT,
          user_id: "u1",
          name: "Martwy ciąg",
          muscle_group: "plecy",
          created_at: null,
        },
        {
          id: SQUAT,
          user_id: "u1",
          name: "Przysiad",
          muscle_group: "nogi",
          created_at: null,
        },
      ],
      single: {
        id: SQUAT,
        user_id: "u1",
        name: "Przysiad",
        muscle_group: "nogi",
        created_at: null,
      },
    }),
    gym_sets: fakeTable({
      data: [
        set("s3", GYM, SQUAT, 1, 2, 65),
        set("s2", GYM, SQUAT, 1, 1, 62.5),
        set("s1", OLD, SQUAT, 1, 1, 60),
      ],
    }),
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("loadSport", () => {
  const templatePush = {
    id: TEMPLATE,
    user_id: "u1",
    name: "Push",
    weekdays: [3, 5],
    start_time: "17:00:00",
    last_used_at: null,
    created_at: null,
    plan_since: "2026-11-13",
  };
  const session = { ...gymSession, draft: false, skipped_at: null, skip_reason: null, created_at: "2026-11-01T10:00:00Z" };
  const draft = { ...session, completed: false, draft: true, title: "Push" };
  const exercise = { user_id: "u1", muscle_group: "nogi", created_at: null };
  const item = { template_id: TEMPLATE, user_id: "u1", sets_count: 3, reps_text: "5", rest_s: 120 };
  let data: Record<string, Row[]>;

  beforeEach(() => {
    data = {
      profiles: [
        {
          user_id: "u1",
          timezone: "Europe/Warsaw",
          week_start: "mon",
          clock: "24",
          weight_kg: 72.5,
          workouts_goal_on: true,
          weekly_workouts_goal: null,
          km_goal_on: false,
          weekly_km_goal: 30,
        },
      ],
      sport_sessions: [{ ...runSession, draft: false }, session],
      runs: [{ session_id: RUN, user_id: "u1", kind: "easy", distance_km: 8, duration_s: 2880, difficulty: 4, kcal: 600, feeling: "good" }],
      workout_templates: [templatePush],
      workout_template_items: [
        { ...item, id: "p2", exercise_id: DEADLIFT, position: 2 },
        { ...item, id: "p1", exercise_id: SQUAT, position: 1 },
      ],
      template_skips: [{ template_id: TEMPLATE, user_id: "u1", date: "2026-11-20" }],
      exercises: [
        { ...exercise, id: DEADLIFT, name: "Martwy ciąg" },
        { ...exercise, id: SQUAT, name: "Przysiad" },
      ],
      gym_sets: [set("s3", GYM, SQUAT, 1, 2, 65), set("s2", GYM, SQUAT, 1, 1, 62.5), set("s1", OLD, SQUAT, 1, 1, 60)],
    };
  });

  it("profile with default goals, day and minutes in the profile time zone", async () => {
    const d = await loadSport(base(data), "u1", "2026-11");
    expect(d).toMatchObject({ today: "2026-11-18", nowMin: 660, month: "2026-11", draft: null, activityKinds: [] });
    expect(d.profile).toEqual({
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      weightKg: 72.5,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      kmGoalOn: false,
      weeklyKmGoal: 30,
      // No tracked_sports in the profile = running and gym on
      tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    });
  });

  it("bad month → current one", async () => {
    expect((await loadSport(base(data), "u1", "2026-13")).month).toBe("2026-11");
  });

  it("up to 24 months ahead, back to 2000-01, anything else → current month", async () => {
    const shownMonth = async (m: string) => (await loadSport(base(data), "u1", m)).month;
    expect(await shownMonth("2028-11")).toBe("2028-11");
    expect(await shownMonth("2028-12")).toBe("2026-11");
    expect(await shownMonth("2000-01")).toBe("2000-01");
    expect(await shownMonth("1999-12")).toBe("2026-11");
  });

  it("items: all sessions and occurrences from plan_since to the end of the grid, without skipped ones", async () => {
    data.sport_sessions.push({ ...session, id: OLD, start_local: "2024-01-05T17:00:00" });
    const d = await loadSport(base(data), "u1", "2026-11");
    expect(d.items.map((i) => i.key)).toEqual([
      `s:${OLD}`,
      `t:${TEMPLATE}:2026-11-13`,
      `s:${RUN}`,
      `s:${GYM}`,
      `t:${TEMPLATE}:2026-11-18`,
      // Fri 20.11 is in template_skips
      `t:${TEMPLATE}:2026-11-25`,
      `t:${TEMPLATE}:2026-11-27`,
      `t:${TEMPLATE}:2026-12-02`,
      `t:${TEMPLATE}:2026-12-04`,
    ]);
    expect(d.items.find((i) => i.key === `s:${RUN}`)).toMatchObject({ planned: false, distanceKm: 8, kcal: 600, feeling: "good" });
  });

  it("past month: occurrences still reach 14 days from today", async () => {
    const d = await loadSport(base(data), "u1", "2026-09");
    expect(d.items.at(-1)?.key).toBe(`t:${TEMPLATE}:2026-12-02`);
  });

  it("an occurrence moved to another month does not show on the old day", async () => {
    data.sport_sessions.push({
      ...session,
      id: OLD,
      completed: false,
      start_local: "2027-01-08T17:00:00",
      template_id: TEMPLATE,
      template_date: "2026-11-13",
    });
    const keys = (await loadSport(base(data), "u1", "2026-11")).items.map((i) => i.key);
    expect(keys).not.toContain(`t:${TEMPLATE}:2026-11-13`);
    expect(keys).toContain(`s:${OLD}`);
  });

  it("a draft does not go to items; draft is set only with a filled set", async () => {
    const EMPTY = "b1000000-0000-4000-8000-000000000004";
    data.sport_sessions.push(
      { ...draft, id: OLD, template_id: TEMPLATE, template_date: "2026-11-18", start_local: "2026-11-18T09:00:00" },
      // Newer, but without a filled set
      { ...draft, id: EMPTY, created_at: "2026-11-18T09:00:00Z" },
    );
    data.gym_sets.push({ ...set("s4", EMPTY, SQUAT, 1, 1, null), reps: null, done: false });
    const d = await loadSport(base(data), "u1", "2026-11");
    const keys = d.items.map((i) => i.key);
    expect(keys).not.toContain(`s:${OLD}`);
    expect(keys).not.toContain(`s:${EMPTY}`);
    expect(keys).toContain(`t:${TEMPLATE}:2026-11-18`);
    expect(d.draft).toEqual({ id: OLD, title: "Push", date: "2026-11-18" });
    // Draft sets are not history
    expect(d.setsHistory.map((h) => h.sessionId)).toEqual([GYM]);
  });

  it("a draft with only a weight is an unfinished log too", async () => {
    data.sport_sessions = [{ ...draft, id: OLD }];
    data.gym_sets = [{ ...set("s1", OLD, SQUAT, 1, 1, 60), reps: null, done: false }];
    expect((await loadSport(base(data), "u1", "2026-11")).draft?.id).toBe(OLD);
  });

  it("withoutSets leaves out the gym set history and keeps the workouts", async () => {
    const dbClient = base(data);
    const from = vi.spyOn(dbClient, "from");
    const d = await loadSport(dbClient, "u1", "", { withoutSets: true });
    expect(d.setsHistory).toEqual([]);
    expect(d.items.map((i) => i.key)).toContain(`s:${RUN}`);
    expect(from).not.toHaveBeenCalledWith("gym_sets");
  });

  it("takes the newest of several drafts", async () => {
    data.sport_sessions = [
      { ...draft, id: OLD, created_at: "2026-11-10T09:00:00Z" },
      { ...draft, id: GYM, created_at: "2026-11-12T09:00:00Z" },
    ];
    expect((await loadSport(base(data), "u1", "2026-11")).draft?.id).toBe(GYM);
  });

  it("templates with items in order and exercise names", async () => {
    const d = await loadSport(base(data), "u1", "2026-11");
    expect(d.templates[0].items.map((i) => i.exerciseName)).toEqual(["Przysiad", "Martwy ciąg"]);
  });

  it("set history grouped by session, ascending by start, by id on a tie", async () => {
    data.sport_sessions.push({ ...session, id: OLD, start_local: "2026-11-10T17:00:00" });
    const d = await loadSport(base(data), "u1", "2026-11");
    expect(d.setsHistory.map((h) => h.sessionId)).toEqual([OLD, GYM]);
    expect(d.setsHistory[1].sets.map((s) => s.id)).toEqual(["s2", "s3"]);

    data.sport_sessions[2] = { ...session, id: OLD };
    const tied = await loadSport(base(data), "u1", "2026-11");
    expect(tied.setsHistory.map((h) => h.sessionId)).toEqual([GYM, OLD]);
  });

  it("reads more than 1000 sessions in pages", async () => {
    data.sport_sessions = Array.from({ length: 1001 }, (_, i) => ({ ...session, id: `x${String(i).padStart(4, "0")}` }));
    data.workout_templates = [];
    expect((await loadSport(base(data), "u1", "2026-11")).items).toHaveLength(1001);
  });

  it.each(["sport_sessions", "runs", "workout_templates", "template_skips", "activity_kinds"])("a query error in %s reaches the error boundary", async (table) => {
    await expect(loadSport(base(data, { [table]: "x" }), "u1", "2026-11")).rejects.toThrow("x");
  });

  it("loadWorkout: an open draft has its sets in the history, other drafts do not", async () => {
    data.sport_sessions = [
      { ...session, id: OLD, start_local: "2026-11-10T17:00:00" },
      { ...draft, id: GYM },
      { ...draft, id: RUN },
    ];
    data.gym_sets.push(set("s9", RUN, SQUAT, 1, 1, 90));
    const d = await loadWorkout(base(data), "u1", GYM);
    expect(d?.history.map((h) => h.sessionId)).toEqual([OLD, GYM]);
    expect(d?.history[1].sets.map((s) => s.id)).toEqual(["s2", "s3"]);
  });
});

describe("loadWorkout", () => {
  it("not a uuid → null", async () => {
    expect(await loadWorkout(client(tables), "u1", "abc")).toBeNull();
  });

  it("no session → null", async () => {
    tables.sport_sessions = fakeTable({ single: null });
    expect(await loadWorkout(client(tables), "u1", GYM)).toBeNull();
  });

  it("session with sets and exercise history", async () => {
    tables.sport_sessions = [
      fakeTable({ single: gymSession }),
      fakeTable({
        data: [
          {
            id: GYM,
            start_local: "2026-11-17T17:00:00",
            title: "Trening siłowy",
            completed: true,
          },
          {
            id: OLD,
            start_local: "2026-11-10T17:00:00",
            title: "Push",
            completed: true,
          },
        ],
      }),
    ];
    const d = await loadWorkout(client(tables), "u1", GYM);
    expect(d?.session.id).toBe(GYM);
    expect(d?.history.map((h) => h.sessionId)).toEqual([OLD, GYM]);
    expect(d?.exercises).toHaveLength(2);
    expect(d?.templateName).toBeNull();
  });

  it("a workout from a template has the template name", async () => {
    tables.sport_sessions = [
      fakeTable({ single: { ...gymSession, template_id: TEMPLATE } }),
      fakeTable({ data: [] }),
    ];
    tables.workout_templates = fakeTable({ data: [{ id: OLD, name: "Pull", ...PLAN }, { id: TEMPLATE, name: "Push", ...PLAN }] });
    const d = await loadWorkout(client(tables), "u1", GYM);
    expect(d?.templateName).toBe("Push");
  });

  it("a template deleted in the meantime → templateName null", async () => {
    tables.sport_sessions = [
      fakeTable({ single: { ...gymSession, template_id: TEMPLATE } }),
      fakeTable({ data: [] }),
    ];
    tables.workout_templates = fakeTable({ data: [] });
    const d = await loadWorkout(client(tables), "u1", GYM);
    expect(d?.templateName).toBeNull();
  });

  describe("next workout from the template", () => {
    const planned = { ...gymSession, completed: false, draft: false, template_id: TEMPLATE, skipped_at: null, skip_reason: null };
    const loadWith = (skips: unknown[]) => {
      tables.sport_sessions = [
        fakeTable({ single: { ...gymSession, template_id: TEMPLATE } }),
        fakeTable({ data: [] }),
        fakeTable({
          data: [
            // Wednesday 16.11 has passed: missed, so it is not the next one
            { ...planned, id: OLD, start_local: "2026-11-16T17:00:00", template_date: "2026-11-16" },
            { ...planned, id: RUN, start_local: "2026-11-21T17:00:00", template_date: "2026-11-21" },
          ],
        }),
      ];
      tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE, name: "Push", weekdays: [4], start_time: "17:00:00", plan_since: "2026-01-01" }] });
      tables.template_skips = fakeTable({ data: skips });
      return loadWorkout(client(tables), "u1", GYM);
    };

    it("the nearest occurrence of the template, a missed session does not count", async () => {
      expect((await loadWith([]))?.next?.key).toBe(`t:${TEMPLATE}:2026-11-19`);
    });

    it("a skipped occurrence gives way to the next planned session", async () => {
      expect((await loadWith([{ template_id: TEMPLATE, date: "2026-11-19" }]))?.next?.key).toBe(`s:${RUN}`);
    });

    it("a moved session still takes its plan day", async () => {
      const templateSessions = fakeTable({ data: [{ ...planned, id: RUN, start_local: "2026-11-21T17:00:00", template_date: "2026-11-19" }] });
      tables.sport_sessions = [fakeTable({ single: { ...gymSession, template_id: TEMPLATE } }), fakeTable({ data: [] }), templateSessions];
      tables.workout_templates = fakeTable({ data: [{ id: TEMPLATE, name: "Push", weekdays: [4], start_time: "17:00:00", plan_since: "2026-01-01" }] });
      tables.template_skips = fakeTable({ data: [] });
      const d = await loadWorkout(client(tables), "u1", GYM);
      expect(d?.next?.key).toBe(`s:${RUN}`);
      // The query is limited to dates and has no drafts
      expect(templateSessions.eq).toHaveBeenCalledWith("draft", false);
      expect(templateSessions.or).toHaveBeenCalledWith("template_date.gte.2026-11-18,start_local.gte.2026-11-18T00:00:00");
    });

    it("a workout without a template has no next one", async () => {
      tables.sport_sessions = [fakeTable({ single: gymSession }), fakeTable({ data: [] })];
      expect((await loadWorkout(client(tables), "u1", GYM))?.next).toBeNull();
    });
  });
});

describe("loadTemplate and loadExercise", () => {
  it("loadTemplate: none → null", async () => {
    tables.workout_templates = fakeTable({ single: null });
    expect(await loadTemplate(client(tables), "u1", TEMPLATE)).toBeNull();
  });

  it("loadUsedExercises asks only about custom exercises and leaves out built-in ones", async () => {
    const sets = fakeTable({ data: [{ exercise_id: "moje" }, { exercise_id: "moje" }] });
    const exercises = [{ id: "moje", name: "Wioślarz" }, { id: "gotowe", name: "deska", kind: "dur" }] as ExerciseRow[];
    expect(await loadUsedExercises(client({ gym_sets: sets }), "u1", exercises)).toEqual(["moje"]);
    expect(sets.in).toHaveBeenCalledWith("exercise_id", ["moje"]);
    expect(await loadUsedExercises(client({}), "u1", exercises.slice(1))).toEqual([]);
  });

  it("loadExercise: exercise with history", async () => {
    tables.sport_sessions = fakeTable({
      data: [
        {
          id: GYM,
          start_local: "2026-11-17T17:00:00",
          title: "Trening siłowy",
          completed: true,
        },
      ],
    });
    const d = await loadExercise(client(tables), "u1", SQUAT);
    expect(d?.exercise.name).toBe("Przysiad");
    expect(d?.history).toHaveLength(1);
  });

  it("loadExercise: template with the exercise: the last used of several, null without a template", async () => {
    tables.workout_template_items = fakeTable({
      data: [
        { template_id: TEMPLATE },
        { template_id: "c1000000-0000-4000-8000-000000000002" },
      ],
    });
    tables.workout_templates = fakeTable({
      data: [
        { id: "a", name: "Stary", weekdays: [], start_time: "17:00:00", last_used_at: "2026-10-01T10:00:00Z" },
        { id: "b", name: "Nowy", weekdays: [], start_time: "17:00:00", last_used_at: "2026-11-10T10:00:00Z" },
        { id: "c", name: "Nieużywany", weekdays: [], start_time: "17:00:00", last_used_at: null },
      ],
    });
    tables.template_skips = fakeTable({ data: [] });
    const d = await loadExercise(client(tables), "u1", SQUAT);
    expect(d?.templateName).toBe("Nowy");

    tables.workout_template_items = fakeTable({ data: [] });
    const withoutTemplate = await loadExercise(client(tables), "u1", SQUAT);
    expect(withoutTemplate?.templateName).toBeNull();
  });

  it("loadExercise: the next workout is the nearest template occurrence, with its rep range", async () => {
    tables.workout_template_items = fakeTable({ data: [{ template_id: TEMPLATE, reps_text: "5–8" }] });
    tables.workout_templates = fakeTable({
      data: [{ id: TEMPLATE, name: "Push", weekdays: [1, 2, 3, 4, 5, 6, 7], start_time: "18:00:00", last_used_at: null }],
    });
    tables.template_skips = fakeTable({ data: [] });
    const d = await loadExercise(client(tables), "u1", SQUAT);
    expect(d?.repsText).toBe("5–8");
    expect(d?.next).toMatchObject({ templateId: TEMPLATE, title: "Push", date: d?.today, startMin: 1080, sessionId: null });
  });

  it("loadExercise: the next workout leaves out missed and skipped ones, takes the nearest planned one", async () => {
    const plan = { ...gymSession, completed: false, draft: false, template_id: null, skipped_at: null, skip_reason: null };
    const sessions = [
      // Today 09:00–10:30, now 11:00: to confirm, not the next one
      { ...plan, id: "e1000000-0000-4000-8000-000000000001", start_local: "2026-11-18T09:00:00", end_local: "2026-11-18T10:30:00" },
      // Tomorrow, but missed
      { ...plan, id: "e1000000-0000-4000-8000-000000000002", start_local: "2026-11-19T17:00:00", skipped_at: "2026-11-18T08:00:00Z" },
      { ...plan, id: "e1000000-0000-4000-8000-000000000003", start_local: "2026-11-21T17:00:00" },
    ];
    tables.workout_template_items = fakeTable({ data: [] });
    tables.gym_sets = fakeTable({ data: sessions.map((s, i) => set(`g${i}`, s.id, SQUAT, 1, 1, 60)) });
    tables.sport_sessions = [fakeTable({ data: sessions }), fakeTable({ data: sessions })];
    const d = await loadExercise(client(tables), "u1", SQUAT);
    expect(d?.next?.sessionId).toBe("e1000000-0000-4000-8000-000000000003");
  });

  it("loadExercise: not a uuid → null", async () => {
    expect(await loadExercise(client(tables), "u1", "x")).toBeNull();
  });
});
