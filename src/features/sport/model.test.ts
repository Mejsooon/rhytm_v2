import { describe, expect, it } from "vitest";
import { EXERCISE_LIBRARY, exerciseCatalog } from "./library";
import {
  effectiveKg,
  epley1rm,
  parseKgInput,
  parseRepsInput,
  firstReps,
  formatDuration,
  formatKg,
  formatLastUsed,
  formatRest,
  parseRest,
  plPlural,
  formatKm,
  formatPace,
  parseDuration,
  parseKm,
  formatVolume,
  historyOrder,
  monthGrid,
  recordSetIds,
  runFormInput,
  sessionItems,
  sessionVolume,
  sportItemHref,
  estimateMinutes,
  sportStatus,
  templateOccurrences,
  weekStats,
  type GymSetRow,
  type ExerciseRow,
  type RunRow,
  type SessionRow,
  type SkipRow,
  type TemplateRow,
  type SportItem,
  formatSet,
  kindOf,
  previousSets,
  setLabels,
} from "./model";

it("historyOrder: by start, then by id at the same start, the same both ways", () => {
  const a = { startLocal: "2026-11-17T17:00:00", sessionId: "a" };
  const b = { ...a, sessionId: "b" };
  const earlier = { startLocal: "2026-11-16T17:00:00", sessionId: "c" };
  expect([b, a, earlier].sort(historyOrder)).toEqual([earlier, a, b]);
  expect([a, b, earlier].sort(historyOrder)).toEqual([earlier, a, b]);
  expect(historyOrder(a, { ...a })).toBe(0);
});

const set = (o: Partial<GymSetRow>): GymSetRow => ({
  id: "x",
  user_id: "u",
  session_id: "s",
  exercise_id: "e1",
  exercise_position: 1,
  set_no: 1,
  weight_kg: 60,
  reps: 8,
  done: true,
  set_type: "N",
  duration_s: null,
  distance_km: null,
  ...o,
});

describe("pace and formatting", () => {
  it("formats pace, duration, distance and weight", () => {
    expect(formatPace(348)).toBe("5:48");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(2700)).toBe("45:00");
    expect(formatKm(8)).toBe("8,0");
    expect(formatKg(72.5)).toBe("72,5");
    expect(formatKg(null)).toBe("mc");
  });

  it("formatKg for a bodyweight exercise: \"mc\" or \"mc + dociążenie\"", () => {
    expect(formatKg(null, true)).toBe("mc");
    expect(formatKg(0, true)).toBe("mc");
    expect(formatKg(5, true)).toBe("mc + 5");
    expect(formatKg(2.5, true)).toBe("mc + 2,5");
  });
});

describe("effectiveKg", () => {
  it("push-ups without added weight at 72 kg → 72", () => {
    expect(effectiveKg(null, true, 72)).toBe(72);
    expect(effectiveKg(0, true, 72)).toBe(72);
  });
  it("push-ups with +5 → 77", () => {
    expect(effectiveKg(5, true, 72)).toBe(77);
  });
  it("no weight in the profile → null", () => {
    expect(effectiveKg(null, true, null)).toBeNull();
    expect(effectiveKg(5, true, null)).toBeNull();
  });
  it("a regular exercise is unchanged", () => {
    expect(effectiveKg(60, false, 72)).toBe(60);
    expect(effectiveKg(null, false, 72)).toBeNull();
    expect(effectiveKg(60, false, null)).toBe(60);
  });

  it("formats volume with a thousands space and a decimal comma", () => {
    expect(formatVolume(5640)).toBe("5 640");
    expect(formatVolume(652.5)).toBe("652,5");
    expect(formatVolume(12345.25)).toBe("12 345,3");
    expect(formatVolume(0)).toBe("0");
  });
});

describe("1RM and volume", () => {
  it("Epley rounds to 0.5", () => {
    expect(epley1rm(70, 6)).toBe(84);
    expect(epley1rm(72.5, 5)).toBe(84.5);
  });
  it("volume counts only completed sets with a weight", () => {
    expect(
      sessionVolume(
        [
          { exercise_id: "e1", weight_kg: null, reps: 10, done: true },
          { exercise_id: "e1", weight_kg: 60, reps: 8, done: false },
        ],
        new Set(),
        72,
      ),
    ).toBe(0);
    expect(
      sessionVolume(
        [{ exercise_id: "e1", weight_kg: 60, reps: 8, done: true }],
        new Set(),
        72,
      ),
    ).toBe(480);
    expect(
      sessionVolume(
        [
          { exercise_id: "e1", weight_kg: 60, reps: 8, done: true },
          { exercise_id: "e1", weight_kg: null, reps: 12, done: true },
        ],
        new Set(),
        72,
      ),
    ).toBe(480);
  });

  it("volume of a bodyweight exercise: (profile weight + added weight) × reps", () => {
    const sets = [
      { exercise_id: "pompki", weight_kg: null, reps: 10, done: true },
      { exercise_id: "pompki", weight_kg: 5, reps: 8, done: true },
      { exercise_id: "lawka", weight_kg: 60, reps: 8, done: true },
    ];
    expect(sessionVolume(sets, new Set(["pompki"]), 72)).toBe(720 + 616 + 480);
    // Without a weight in the profile, bodyweight sets count 0
    expect(sessionVolume(sets, new Set(["pompki"]), null)).toBe(480);
  });
});

describe("runFormInput", () => {
  const form = {
    id: null,
    kind: "tempo" as const,
    date: "2026-11-17",
    start: "16:00",
    distanceText: "10,5",
    durationText: "52:00",
    difficulty: 7,
    note: "ok",
    showInCalendar: true,
    plannedMin: 46,
    feeling: "good" as const,
  };

  it("a valid form → saveRun input (without an id for a new run)", () => {
    expect(runFormInput(form)).toEqual({
      ok: true,
      input: {
        kind: "tempo",
        date: "2026-11-17",
        start: "16:00",
        distanceKm: 10.5,
        durationS: 3120,
        difficulty: 7,
        note: "ok",
        showInCalendar: true,
        plannedMin: 46,
        feeling: "good",
      },
    });
  });

  it("empty fields → null (without a duration the run is a plan), id when editing", () => {
    const result = runFormInput({
      ...form,
      id: "b1",
      distanceText: " ",
      durationText: "",
    });
    expect(result).toEqual({
      ok: true,
      input: expect.objectContaining({
        id: "b1",
        distanceKm: null,
        durationS: null,
      }),
    });
  });

  it("bad text and a bad time → field errors, distance required with a duration", () => {
    expect(
      runFormInput({
        ...form,
        start: "25:00",
        distanceText: "dużo",
        durationText: "5 min",
      }),
    ).toEqual({
      ok: false,
      errors: {
        distanceKm: "Dystans musi być między 0,1 a 100 km.",
        durationS: "Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52.",
        start: "Podaj godzinę w formacie GG:MM.",
      },
    });
    expect(runFormInput({ ...form, start: "7:05", distanceText: "" })).toEqual({
      ok: false,
      errors: { distanceKm: "Dystans musi być między 0,1 a 100 km." },
    });
    expect(runFormInput({ ...form, start: "7:05" })).toMatchObject({ ok: true, input: { start: "07:05" } });
  });
});

describe("recordSetIds", () => {
  it("the first session has no record, then only the heaviest set above the maximum", () => {
    const result = recordSetIds(
      [
        {
          sessionId: "s2",
          startLocal: "2026-11-10T10:00:00",
          completed: true,
          sets: [
            set({ id: "b1", weight_kg: 72.5 }),
            set({ id: "b2", weight_kg: 72.5, set_no: 2 }),
            set({ id: "b3", weight_kg: 71, set_no: 3 }),
            set({ id: "bn", weight_kg: null, set_no: 4 }),
          ],
        },
        {
          sessionId: "s1",
          startLocal: "2026-11-03T10:00:00",
          completed: true,
          sets: [set({ id: "a1", weight_kg: 70 })],
        },
      ],
      "e1",
      false,
      null,
    );
    expect([...result]).toEqual(["b1"]);
  });
  it("a session with bodyweight sets only gives no record and does not change the maximum", () => {
    const result = recordSetIds(
      [
        {
          sessionId: "s1",
          startLocal: "2026-11-03T10:00:00",
          completed: true,
          sets: [set({ id: "a1", weight_kg: 70 })],
        },
        {
          sessionId: "s2",
          startLocal: "2026-11-10T10:00:00",
          completed: true,
          sets: [set({ id: "b1", weight_kg: null })],
        },
        {
          sessionId: "s3",
          startLocal: "2026-11-17T10:00:00",
          completed: true,
          sets: [set({ id: "c1", weight_kg: 72.5 })],
        },
      ],
      "e1",
      false,
      null,
    );
    expect([...result]).toEqual(["c1"]);
  });
  it("sets that are not completed neither set the maximum nor are a record", () => {
    const result = recordSetIds(
      [
        {
          sessionId: "s1",
          startLocal: "2026-11-03T10:00:00",
          completed: true,
          sets: [set({ id: "a1", weight_kg: 100, done: false })],
        },
        {
          sessionId: "s2",
          startLocal: "2026-11-10T10:00:00",
          completed: true,
          sets: [set({ id: "b1", weight_kg: 60 })],
        },
      ],
      "e1",
      false,
      null,
    );
    expect(result.size).toBe(0);
  });
});

describe("history: only finished workouts, stable order at the same time", () => {
  it("recordSetIds leaves out unfinished sessions (no maximum, no record)", () => {
    const result = recordSetIds(
      [
        {
          sessionId: "s1",
          startLocal: "2026-11-03T10:00:00",
          completed: true,
          sets: [set({ id: "a1", weight_kg: 60 })],
        },
        // Future / unfinished one with a completed set does not count
        {
          sessionId: "s2",
          startLocal: "2026-11-10T10:00:00",
          completed: false,
          sets: [set({ id: "b1", weight_kg: 100 })],
        },
        {
          sessionId: "s3",
          startLocal: "2026-11-17T10:00:00",
          completed: true,
          sets: [set({ id: "c1", weight_kg: 65 })],
        },
      ],
      "e1",
      false,
      null,
    );
    expect([...result]).toEqual(["c1"]);
  });

  it("recordSetIds at an equal startLocal orders by sessionId (regardless of the input order)", () => {
    const a = {
      sessionId: "a",
      startLocal: "2026-11-10T10:00:00",
      completed: true,
      sets: [set({ id: "a1", weight_kg: 60 })],
    };
    const b = {
      sessionId: "b",
      startLocal: "2026-11-10T10:00:00",
      completed: true,
      sets: [set({ id: "b1", weight_kg: 65 })],
    };
    expect([...recordSetIds([a, b], "e1", false, null)]).toEqual(["b1"]);
    expect([...recordSetIds([b, a], "e1", false, null)]).toEqual(["b1"]);
  });
});

const template = (o: Partial<TemplateRow> = {}): TemplateRow => ({
  id: "t1",
  user_id: "u",
  name: "Push",
  weekdays: [1, 4],
  start_time: "18:30:00",
  last_used_at: null,
  created_at: null,
  plan_since: "2026-01-01",
  ...o,
});

const item = (o: Partial<SportItem> = {}): SportItem => ({
  key: "s:1",
  kind: "gym",
  sessionId: "1",
  templateId: null,
  date: "2026-11-18",
  startMin: 600,
  durationMin: 60,
  title: "Push",
  planned: true,
  showInCalendar: true,
  startLocal: null,
  endLocal: null,
  distanceKm: null,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: null,
  note: null,
  skipReason: null,
  feeling: null,
  ...o,
});

describe("sportStatus", () => {
  // Wednesday 18.11, plan 10:00–11:00
  const o = (nowMin: number) => ({ today: "2026-11-18", nowMin });
  it("a completed workout is done, also with an old skipped_at", () => {
    expect(sportStatus(item({ planned: false }), o(0))).toBe("done");
    expect(sportStatus(item({ planned: false, skippedAt: "2026-11-18T08:00:00Z" }), o(0))).toBe("done");
  });
  it("skipped_at means missed, also in the future", () => {
    expect(sportStatus(item({ date: "2026-11-20", skippedAt: "2026-11-18T08:00:00Z" }), o(630))).toBe("missed");
  });
  it("today before the start is planned", () => {
    expect(sportStatus(item(), o(599))).toBe("planned");
  });
  it("today from start to end is live", () => {
    expect(sportStatus(item(), o(600))).toBe("live");
    expect(sportStatus(item(), o(659))).toBe("live");
  });
  it("today from the end is toConfirm", () => {
    expect(sportStatus(item(), o(660))).toBe("toConfirm");
  });
  it("a 23:30–00:30 workout is still live at 00:15 the next day", () => {
    const overnight = item({ date: "2026-11-17", startMin: 1410 });
    expect(sportStatus(overnight, { today: "2026-11-17", nowMin: 1439 })).toBe("live");
    expect(sportStatus(overnight, o(15))).toBe("live");
    expect(sportStatus(overnight, o(30))).toBe("missed");
    expect(sportStatus(item({ date: "2026-11-16", startMin: 1410 }), o(15))).toBe("missed");
  });
  it("an earlier day is missed, a later one is planned", () => {
    expect(sportStatus(item({ date: "2026-11-17" }), o(0))).toBe("missed");
    expect(sportStatus(item({ date: "2026-11-19" }), o(1439))).toBe("planned");
  });
  it("a workout started and abandoned a week ago is missed", () => {
    expect(sportStatus(item({ date: "2026-11-11", startedAt: "2026-11-11T09:00:00Z" }), o(600))).toBe("missed");
    // started_at does not make a plan live
    expect(sportStatus(item({ startedAt: "2026-11-18T07:00:00Z" }), o(500))).toBe("planned");
  });
});

describe("estimateMinutes", () => {
  it("5 min + sets × (0.75 min + rest)", () => {
    expect(estimateMinutes([{ sets_count: 4, rest_s: 120 }, { sets_count: 3, rest_s: 90 }])).toBe(23);
  });
  it("an empty list is 60 min", () => {
    expect(estimateMinutes([])).toBe(60);
  });
});

describe("templateOccurrences", () => {
  // 2026-11-16 is a Monday, 2026-11-19 a Thursday
  const from = "2026-11-16";
  const to = "2026-11-22";
  it("a past day since plan_since is an occurrence, a day before it is not", () => {
    const found = templateOccurrences([template({ plan_since: "2026-11-12" })], [], [], [], "2026-11-01", to);
    // Mon 9.11 falls before plan_since
    expect(found.map((i) => i.key)).toEqual(["t:t1:2026-11-12", "t:t1:2026-11-16", "t:t1:2026-11-19"]);
    expect(found[0]).toMatchObject({ startMin: 18 * 60 + 30, planned: true, kind: "gym", title: "Push", sessionId: null });
  });
  it("each template has its own plan_since and its own duration", () => {
    const found = templateOccurrences(
      [template(), template({ id: "t2", plan_since: "2026-11-19" })],
      [
        { template_id: "t1", sets_count: 4, rest_s: 120 },
        { template_id: "t1", sets_count: 3, rest_s: 90 },
      ],
      [],
      [],
      from,
      to,
    );
    expect(found.map((i) => i.key)).toEqual(["t:t1:2026-11-16", "t:t1:2026-11-19", "t:t2:2026-11-19"]);
    // Duration from the items of its own template, 60 min without items
    expect(found.map((i) => i.durationMin)).toEqual([23, 23, 60]);
  });
  it("a day from template_skips does not come back", () => {
    const skip: SkipRow = { template_id: "t1", date: "2026-11-16", user_id: "u", trip_id: null };
    expect(templateOccurrences([template()], [], [skip], [], from, to).map((i) => i.date)).toEqual(["2026-11-19"]);
  });
  it("a session with that template_date replaces the occurrence", () => {
    const session = { id: "s1", template_id: "t1", template_date: "2026-11-19", draft: false } as SessionRow;
    expect(templateOccurrences([template()], [], [], [session], from, to).map((i) => i.date)).toEqual(["2026-11-16"]);
  });
  it("a draft does not replace the occurrence", () => {
    const draft = { id: "s1", template_id: "t1", template_date: "2026-11-19", draft: true } as SessionRow;
    expect(templateOccurrences([template()], [], [], [draft], from, to).map((i) => i.date)).toEqual(["2026-11-16", "2026-11-19"]);
  });
});

describe("sessionItems", () => {
  const session = (o: Partial<SessionRow>): SessionRow => ({
    started_at: null,
    skipped_at: null,
    skip_reason: null,
    draft: false,
    id: "s1",
    user_id: "u",
    type: "run",
    title: "Spokojny",
    start_local: "2026-11-16T07:00:00",
    end_local: null,
    completed: false,
    show_in_calendar: true,
    template_id: null,
    template_date: null,
    note: null,
    difficulty: null,
    kcal: null,
    created_at: null,
    ...o,
  });
  it("a workout moved to another day keeps the plan day of its template", () => {
    const [i] = sessionItems([session({ type: "gym", template_id: "t1", template_date: "2026-11-12", start_local: "2026-11-16T17:00:00" })], []);
    expect(i).toMatchObject({ date: "2026-11-16", templateDate: "2026-11-12" });
  });

  it("gym takes kcal from the session", () => {
    expect(sessionItems([session({ type: "gym", completed: true, kcal: 370 })], [])[0].kcal).toBe(370);
  });

  const run = (o: Partial<RunRow>): RunRow => ({
    session_id: "s1",
    user_id: "u",
    kind: "easy",
    distance_km: 10,
    duration_s: 3600,
    difficulty: null,
    weight_kg_snapshot: 72,
    kcal: 700,
    feeling: null,
    ...o,
  });
  it("a completed run takes its duration from duration_s, a plan is 60 min, gym is 90 min", () => {
    const items = sessionItems(
      [
        session({}),
        session({ id: "s2" }),
        session({ id: "s3", type: "gym", title: "Push" }),
      ],
      [run({}), run({ session_id: "s2", duration_s: null })],
    );
    expect(items[0]).toMatchObject({
      key: "s:s1",
      kind: "run",
      date: "2026-11-16",
      startMin: 420,
      durationMin: 60,
      planned: false,
      runKind: "easy",
    });
    expect(items[1]).toMatchObject({ planned: true, durationMin: 60 });
    expect(items[2]).toMatchObject({
      kind: "gym",
      planned: true,
      durationMin: 90,
      runKind: null,
    });
  });
  it("end_local comes first, a completed workout is not a plan", () => {
    const items = sessionItems(
      [
        session({
          type: "gym",
          completed: true,
          end_local: "2026-11-16T08:15:00",
        }),
      ],
      [],
    );
    expect(items[0]).toMatchObject({ planned: false, durationMin: 75 });
  });
  it("passes on the dates, reason and feeling", () => {
    const [b, g] = sessionItems(
      [
        session({ end_local: "2026-11-16T08:00:00" }),
        session({ id: "s3", type: "gym", skipped_at: "2026-11-16T09:00:00Z", skip_reason: "tired" }),
      ],
      [run({ feeling: "good" })],
    );
    expect(b).toMatchObject({ startLocal: "2026-11-16T07:00:00", endLocal: "2026-11-16T08:00:00", feeling: "good", skipReason: null });
    expect(g).toMatchObject({ endLocal: null, feeling: null, skipReason: "tired" });
  });
  it("difficulty: a run from runs, gym from the session", () => {
    const items = sessionItems(
      [
        session({ difficulty: 9 }),
        session({ id: "s3", type: "gym", completed: true, difficulty: 7 }),
      ],
      [run({ difficulty: 4 })],
    );
    expect(items[0].difficulty).toBe(4);
    expect(items[1].difficulty).toBe(7);
  });
});

describe("weekStats", () => {
  const run = (
    date: string,
    km: number | null,
    s: number | null,
    planned = false,
  ): SportItem => ({
    key: date,
    kind: "run",
    sessionId: date,
    templateId: null,
    date,
    startMin: 0,
    durationMin: 60,
    title: "x",
    planned,
    showInCalendar: true,
    distanceKm: km,
    durationS: s,
    kcal: null,
    difficulty: null,
    runKind: "easy",
    note: null,
    startLocal: null,
    endLocal: null,
    skipReason: null,
    feeling: null,
  });
  it("sums km and pace of completed runs", () => {
    const week = weekStats(
      [
        run("2026-11-16", 10, 3480),
        run("2026-11-18", 6, 2130),
        run("2026-11-20", 5, null, true),
        run("2026-11-23", 9, 3000),
      ],
      "2026-11-16",
    );
    expect(week.km).toBe(16);
    expect(week.paceS).toBe((3480 + 2130) / 16);
    expect(week.done).toBe(2);
  });
  it("without runs the pace is null", () => {
    expect(weekStats([], "2026-11-16").paceS).toBeNull();
  });
});

describe("weekStats (week from Sunday)", () => {
  it("counts 7 days from Sunday like the monthGrid row", () => {
    const weekRow = monthGrid("2026-11", "sun")[2]; // 15–21 November
    expect(weekRow[0]).toBe("2026-11-15");
    expect(weekRow[6]).toBe("2026-11-21");
    const b = (date: string): SportItem => ({
      key: date,
      kind: "run",
      sessionId: date,
      templateId: null,
      date,
      startMin: 0,
      durationMin: 60,
      title: "x",
      planned: false,
      showInCalendar: true,
      distanceKm: 5,
      durationS: 1500,
      kcal: 300,
      difficulty: null,
      runKind: "easy",
      note: null,
      startLocal: null,
      endLocal: null,
      skipReason: null,
      feeling: null,
    });
    const week = weekStats(
      [b("2026-11-14"), b("2026-11-15"), b("2026-11-20"), b("2026-11-22")],
      weekRow[0],
    );
    expect(week.km).toBe(10);
    expect(week.done).toBe(2);
    const saturdayWeek = weekStats([b("2026-11-21"), b("2026-11-22")], weekRow[0]);
    expect(saturdayWeek.done).toBe(1);
  });
  it("a run without a distance does not spoil the pace", () => {
    const week = weekStats(
      [
        {
          key: "a",
          kind: "run",
          sessionId: "a",
          templateId: null,
          date: "2026-11-16",
          startMin: 0,
          durationMin: 60,
          title: "x",
          planned: false,
          showInCalendar: true,
          distanceKm: null,
          durationS: 3000,
          kcal: null,
          difficulty: null,
          runKind: "easy",
          note: null,
          startLocal: null,
          endLocal: null,
          skipReason: null,
          feeling: null,
        },
        {
          key: "b",
          kind: "run",
          sessionId: "b",
          templateId: null,
          date: "2026-11-17",
          startMin: 0,
          durationMin: 60,
          title: "x",
          planned: false,
          showInCalendar: true,
          distanceKm: 5,
          durationS: 1500,
          kcal: null,
          difficulty: null,
          runKind: "easy",
          note: null,
          startLocal: null,
          endLocal: null,
          skipReason: null,
          feeling: null,
        },
      ],
      "2026-11-16",
    );
    expect(week.paceS).toBe(300);
    expect(week.km).toBe(5);
  });
});

describe("monthGrid", () => {
  it("6 x 7, the start depends on week_start", () => {
    const fromMonday = monthGrid("2026-11", "mon");
    expect(fromMonday).toHaveLength(6);
    expect(fromMonday[0]).toHaveLength(7);
    expect(fromMonday[0][0]).toBe("2026-10-26");
    // 1 November 2026 is a Sunday, so with week_start = sun the grid starts with it
    expect(monthGrid("2026-11", "sun")[0][0]).toBe("2026-11-01");
    expect(monthGrid("2026-10", "sun")[0][0]).toBe("2026-09-27");
  });
});

describe("firstReps", () => {
  it("the first number of the reps text", () => {
    expect(firstReps("8–10")).toBe(8);
    expect(firstReps("12")).toBe(12);
    expect(firstReps("AMRAP")).toBeNull();
  });
});

describe("exercise library", () => {
  it("muscle groups of old rows map to the mockup list, and \"moje\" is every name outside the library", () => {
    const row = (name: string, muscle_group: string | null, o: object = {}) =>
      ({ id: name, user_id: "u", name, muscle_group, created_at: null, bodyweight: false, kind: null, equipment: null, note: null, rest_s: null, hidden: false, ...o }) as ExerciseRow;
    const k = exerciseCatalog([row("hip thrust", "pośladki"), row("Rower", "ramiona", { equipment: "Brak / inne", hidden: true })]);
    expect(k.find((c) => c.name === "hip thrust")).toMatchObject({ group: "Nogi", equipment: "Sztanga", own: false });
    expect(k.find((c) => c.name === "Rower")).toMatchObject({ group: "Inne", equipment: "", own: true, hidden: true });
    // The library does not duplicate an exercise the user already has
    expect(k.filter((c) => c.name.toLowerCase() === "hip thrust")).toHaveLength(1);
    expect(k.find((c) => c.name === "Deska")).toMatchObject({ id: null, kind: "dur" });
    // A custom "Deska" with a weight stays custom, while the older "Pompki" without a measurement and "Przysiad" with
    // bodyweight are built-in
    const oldRows = exerciseCatalog([row("Deska", "brzuch"), row("Pompki", "klatka", { bodyweight: true }), row("Przysiad", "nogi", { kind: "wbw" })]);
    expect(["Deska", "Pompki", "Przysiad"].map((n) => oldRows.find((c) => c.name === n)?.own)).toEqual([true, false, false]);
  });
  it("the library has no duplicates", () => {
    const n = EXERCISE_LIBRARY.map((e) => e.name.toLowerCase());
    expect(new Set(n).size).toBe(n.length);
  });
});

describe("parseDuration and parseKm", () => {
  it("duration: mm:ss and h:mm:ss, bad text → null", () => {
    expect(parseDuration("58:00")).toBe(3480);
    expect(parseDuration("1:02:05")).toBe(3725);
    expect(parseDuration(" 0:56:40 ")).toBe(3400);
    expect(parseDuration("58")).toBeNull();
    expect(parseDuration("58:70")).toBeNull();
    expect(parseDuration("1:75:00")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
  });

  it("distance: comma or dot, bad text → null", () => {
    expect(parseKm("10,5")).toBe(10.5);
    expect(parseKm("10.5")).toBe(10.5);
    expect(parseKm("8")).toBe(8);
    expect(parseKm("-1")).toBeNull();
    expect(parseKm("x")).toBeNull();
  });
});

describe("gym workout fields", () => {
  it("parseKgInput: comma, dot, empty and \"mc\" mean bodyweight, bad text → undefined", () => {
    expect(parseKgInput("72,5")).toBe(72.5);
    expect(parseKgInput(" 70.25 ")).toBe(70.25);
    expect(parseKgInput("0")).toBe(0);
    expect(parseKgInput("")).toBeNull();
    expect(parseKgInput("MC")).toBeNull();
    expect(parseKgInput("1000,5")).toBeUndefined();
    expect(parseKgInput("7,555")).toBeUndefined();
    expect(parseKgInput("abc")).toBeUndefined();
    expect(parseKgInput("-5")).toBeUndefined();
  });

  it("parseRepsInput: integers 0–999, empty → null, bad text → undefined", () => {
    expect(parseRepsInput("8")).toBe(8);
    expect(parseRepsInput(" 12 ")).toBe(12);
    expect(parseRepsInput("")).toBeNull();
    expect(parseRepsInput("1000")).toBeUndefined();
    expect(parseRepsInput("8,5")).toBeUndefined();
    expect(parseRepsInput("x")).toBeUndefined();
  });
});

describe("templates: rest, plural forms, \"ostatnio\"", () => {
  it("parseRest: m:ss → seconds, up to 30:00; bad text → null", () => {
    expect(parseRest("2:00")).toBe(120);
    expect(parseRest(" 1:30 ")).toBe(90);
    expect(parseRest("0:45")).toBe(45);
    expect(parseRest("30:00")).toBe(1800);
    expect(parseRest("30:01")).toBeNull();
    expect(parseRest("2:60")).toBeNull();
    expect(parseRest("2")).toBeNull();
    expect(parseRest("")).toBeNull();
    expect(parseRest("abc")).toBeNull();
  });

  it("formatRest: seconds → m:ss", () => {
    expect(formatRest(120)).toBe("2:00");
    expect(formatRest(90)).toBe("1:30");
    expect(formatRest(45)).toBe("0:45");
    expect(formatRest(parseRest("3:05") as number)).toBe("3:05");
  });

  it("plPlural: 1 / 2–4 (without 12–14) / the rest", () => {
    const cw = (n: number) => plPlural(n, "ćwiczenie", "ćwiczenia", "ćwiczeń");
    expect(cw(1)).toBe("1 ćwiczenie");
    expect(cw(4)).toBe("4 ćwiczenia");
    expect(cw(5)).toBe("5 ćwiczeń");
    expect(cw(12)).toBe("12 ćwiczeń");
    expect(cw(22)).toBe("22 ćwiczenia");
    expect(cw(0)).toBe("0 ćwiczeń");
    expect(plPlural(13, "seria", "serie", "serii")).toBe("13 serii");
  });

  it("formatLastUsed: day in the profile time zone, none → —", () => {
    expect(formatLastUsed("2026-11-12T10:00:00.000Z", "Europe/Warsaw")).toBe(
      "czw 12.11",
    );
    // 23:30 UTC is already Friday in Warsaw
    expect(formatLastUsed("2026-11-12T23:30:00+00:00", "Europe/Warsaw")).toBe(
      "pt 13.11",
    );
    expect(formatLastUsed(null, "Europe/Warsaw")).toBe("—");
  });
});

describe("sportItemHref", () => {
  it("leads to the month of the workout with its key in `wybrany`", () => {
    expect(sportItemHref({ date: "2026-11-19", key: "t:t1:2026-11-19" })).toBe(
      "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19",
    );
    expect(sportItemHref({ date: "2026-12-01", key: "s:abc" })).toBe(
      "/sport?miesiac=2026-12&wybrany=s:abc",
    );
  });
});

describe("bodyweight exercises in the history", () => {
  const history = [
    {
      sessionId: "s1",
      startLocal: "2026-11-03T10:00:00",
      completed: true,
      sets: [set({ id: "a1", weight_kg: null, reps: 12 })],
    },
    {
      sessionId: "s2",
      startLocal: "2026-11-10T10:00:00",
      completed: true,
      sets: [
        set({ id: "b1", weight_kg: null, reps: 10 }),
        set({ id: "b2", set_no: 2, weight_kg: 5, reps: 8 }),
      ],
    },
  ];

  it("a record with the effective weight: bodyweight + 5 beats bodyweight alone", () => {
    expect([...recordSetIds(history, "e1", true, 72)]).toEqual(["b2"]);
  });

  it("no records without a weight in the profile", () => {
    expect(recordSetIds(history, "e1", true, null).size).toBe(0);
  });
});

describe("set types and exercise kinds", () => {
  const history = [
    { sessionId: "a", startLocal: "2026-11-01T10:00:00", completed: true, sets: [set({ id: "a1", session_id: "a", weight_kg: 70 })] },
    {
      sessionId: "b",
      startLocal: "2026-11-08T10:00:00",
      completed: true,
      sets: [
        set({ id: "b1", session_id: "b", weight_kg: 100, set_type: "W" }),
        set({ id: "b2", session_id: "b", set_no: 2, weight_kg: 90, set_type: "D" }),
        set({ id: "b3", session_id: "b", set_no: 3, weight_kg: 72.5 }),
      ],
    },
  ];

  it("a warm-up does not count for volume, a drop set does", () => {
    expect(sessionVolume(history[1].sets, new Set(), null)).toBe(90 * 8 + 72.5 * 8);
  });

  it("a record leaves out the warm-up and the drop set", () => {
    expect([...recordSetIds(history, "e1", false, null)]).toEqual(["b3"]);
  });

  it("previous sets are the completed sets of the last earlier session", () => {
    expect(previousSets(history, "b", "e1").map((s) => s.id)).toEqual(["a1"]);
    expect(previousSets(history, "nowa", "e1").map((s) => s.id)).toEqual(["b1", "b2", "b3"]);
    expect(previousSets(history, "a", "e1")).toEqual([]);
  });

  it("labels: working sets are numbered, the rest use a letter", () => {
    expect(setLabels([{ set_type: "W" }, { set_type: "N" }, { set_type: "D" }, { set_type: "N" }, { set_type: "F" }])).toEqual(["R", "1", "D", "2", "F"]);
  });

  it("kind: an older bodyweight exercise has +kg", () => {
    expect(kindOf({ kind: null, bodyweight: true })).toBe("wbw");
    expect(kindOf({ kind: null, bodyweight: false })).toBe("wr");
    expect(kindOf({ kind: "dur", bodyweight: false })).toBe("dur");
  });

  it("the text of a set result depends on the kind", () => {
    const s = set({ weight_kg: 72.5, reps: 5, duration_s: 90, distance_km: 5 });
    expect(formatSet(s, "wr")).toBe("72,5 × 5");
    expect(formatSet(s, "wbw")).toBe("+72,5 × 5");
    expect(formatSet(s, "bw")).toBe("5 powt.");
    expect(formatSet(s, "dur")).toBe("01:30");
    expect(formatSet(s, "dist")).toBe("5,0 km · 01:30");
    expect(formatSet(set({ reps: null }), "wr")).toBeNull();
  });
});

it("templateOccurrences stops at the last year of the app", () => {
  const everyDay = template({ plan_since: "2026-11-12", weekdays: [1, 2, 3, 4, 5, 6, 7] });
  expect(templateOccurrences([everyDay], [], [], [], "9999-12-29", "9999-12-31")).toEqual([]);
  expect(templateOccurrences([everyDay], [], [], [], "2099-12-31", "9999-12-31").map((i) => i.date)).toEqual(["2099-12-31"]);
});
