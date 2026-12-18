import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { loadToday } from "./load-today";

type Result = Parameters<typeof fakeTable>[0] & { count?: number };

// Fake client: each `from(table)` makes a new query (later calls for the same table get later results from the list),
// and all queries are kept for assertions.
function fakeClient(tables: Record<string, Result[]>) {
  const queries: { table: string; q: ReturnType<typeof fakeTable> }[] = [];
  const callCounts: Record<string, number> = {};
  const supabase = {
    from: (table: string) => {
      const i = callCounts[table] ?? 0;
      callCounts[table] = i + 1;
      const list = tables[table] ?? [];
      const result = list[Math.min(i, list.length - 1)] ?? { data: [] };
      const q = fakeTable(result as never);
      queries.push({ table, q });
      return q;
    },
  } as never;
  return { supabase, queries };
}

const PROFILE = {
  single: {
    timezone: "Europe/Warsaw",
    week_start: "mon",
    clock: "24",
    currency: "EUR",
    display_name: "Mejson",
    avatar_path: null,
    sleep_goal_min: 450,
    km_goal_on: true,
    weekly_km_goal: 30,
    workouts_goal_on: true,
    weekly_workouts_goal: 3,
    created_at: "2026-10-01T10:00:00Z",
  },
};

// Thursday 19.11.2026, 11:30 in Warsaw
const NOW = new Date("2026-11-19T10:30:00Z");

const task = (o: Record<string, unknown>) => ({
  id: "t",
  user_id: "u1",
  title: "z",
  done: false,
  due_date: null,
  block_id: "bx",
  occurrence_date: "2026-11-19",
  position: 0,
  ...o,
});

const session = (o: Record<string, unknown>) => ({
  id: "s1",
  user_id: "u1",
  type: "gym",
  title: "Push",
  start_local: "2026-11-18T18:00:00",
  end_local: null,
  completed: true,
  show_in_calendar: true,
  template_id: null,
  template_date: null,
  note: null,
  difficulty: null,
  created_at: null,
  ...o,
});

describe("loadToday", () => {
  it("puts together the profile, today, now and the week start by week_start", async () => {
    // The second profile query (confirmation settings) without a row → defaults
    const { supabase } = fakeClient({ profiles: [PROFILE, { data: null }] });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.today).toBe("2026-11-19");
    expect(result.nowMin).toBe(11 * 60 + 30);
    expect(result.weekStartDate).toBe("2026-11-16");
    expect(result.profile).toEqual({
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      currency: "€",
      displayName: "Mejson",
      avatarPath: null,
      sleepGoalMin: 450,
      kmGoalOn: true,
      weeklyKmGoal: 30,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      weightKg: null,
      sleepBedtime: "23:00",
      confirmAsk: true,
      eveningSummary: true,
      eveningSummaryMin: 1260,
      autoRoutines: true,
    });
  });

  it("maps the block confirmation settings from the profile", async () => {
    const { supabase } = fakeClient({
      profiles: [
        PROFILE,
        { single: { confirm_ask: false, evening_summary: false, evening_summary_min: 1200, auto_routines: false } },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.profile).toMatchObject({
      confirmAsk: false,
      eveningSummary: false,
      eveningSummaryMin: 1200,
      autoRoutines: false,
    });
  });

  it("missing confirmation columns (deploy before the migration) → defaults, no screen error", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE, { error: { message: "column profiles.confirm_ask does not exist" } }],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.profile).toMatchObject({
      confirmAsk: true,
      eveningSummary: true,
      eveningSummaryMin: 1260,
      autoRoutines: true,
    });
  });

  it("the default km goal is 25 when the profile has none", async () => {
    const { supabase } = fakeClient({
      profiles: [{ single: { ...PROFILE.single, weekly_km_goal: null } }],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.profile.weeklyKmGoal).toBe(25);
  });

  it("the week starts on Sunday when week_start = sun", async () => {
    const { supabase } = fakeClient({
      profiles: [{ single: { ...PROFILE.single, week_start: "sun" } }],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.weekStartDate).toBe("2026-11-15");
  });

  it("queries cover the previous and current month plus the week, and each is filtered by user_id", async () => {
    const { supabase, queries } = fakeClient({ profiles: [PROFILE] });
    await loadToday(supabase, "u1", NOW);

    for (const { table, q } of queries) {
      expect(q.eq, `tabela ${table}`).toHaveBeenCalledWith("user_id", "u1");
    }

    const checks = queries.find((query) => query.table === "habit_checks")!.q;
    // Checks without date limits: a habit streak needs the whole history
    expect(checks.gte).not.toHaveBeenCalled();
    expect(checks.lte).not.toHaveBeenCalled();
    const sleep = queries.find((query) => query.table === "sleep_logs")!.q;
    expect(sleep.gte).toHaveBeenCalledWith("date", "2026-09-20");
    expect(sleep.lte).toHaveBeenCalledWith("date", "2026-11-22");
    const weekBlocks = queries.filter((query) => query.table === "blocks")[0].q;
    // The window: from the start of the previous month to the end of the current one
    expect(weekBlocks.lte).toHaveBeenCalledWith(
      "start_local",
      "2026-11-30T23:59:59",
    );
    expect(weekBlocks.or).toHaveBeenCalledWith(
      "recurrence.not.is.null,start_local.gte.2026-10-01T00:00:00",
    );
  });

  it("hasStats: a day planned in onboarding is still a new account, yesterday's block is not", async () => {
    const withBlock = async (start_local: string) => {
      const block = { id: "b1", title: "Praca", start_local, duration_min: 60, recurrence: null, category_id: null };
      const { supabase } = fakeClient({ profiles: [PROFILE], blocks: [{ data: [block] }, { count: 1 }] });
      const data = await loadToday(supabase, "u1", NOW);
      return { data, today: data.today };
    };
    const { data, today } = await withBlock("2099-01-01T09:00:00");
    expect(data.hasStats).toBe(false);
    expect((await withBlock(`${today}T09:00:00`)).data.hasStats).toBe(false);
    expect((await withBlock("2026-11-01T09:00:00")).data.hasStats).toBe(true);
  });

  it("hasStats: an unsaved gym log does not count", async () => {
    const { supabase, queries } = fakeClient({ profiles: [PROFILE] });
    await loadToday(supabase, "u1", NOW);
    const countQuery = queries.find((query) => query.table === "sport_sessions" && query.q.select.mock.calls[0]?.[1]?.count === "exact");
    expect(countQuery?.q.eq).toHaveBeenCalledWith("draft", false);
  });

  it("returns tracked sports with the defaults and from the profile", async () => {
    const { supabase } = fakeClient({ profiles: [PROFILE] });
    const defaults = await loadToday(supabase, "u1", NOW);
    expect(defaults.tracked).toEqual({
      run: { on: true, goal: null },
      gym: { on: true, goal: null },
    });
    const { supabase: s2 } = fakeClient({
      profiles: [{ single: { ...PROFILE.single, tracked_sports: { "pole dance": { on: true, goal: 2 }, run: { on: false, goal: null } } } }],
    });
    const custom = await loadToday(s2, "u1", NOW);
    expect(custom.tracked.run.on).toBe(false);
    expect(custom.tracked["pole dance"]).toEqual({ on: true, goal: 2 });
  });

  it("occurrences: block occurrences of the whole data window", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      blocks: [
        {
          data: [
            {
              id: "b1",
              user_id: "u1",
              title: "Nauka",
              start_local: "2026-11-03T09:00:00",
              duration_min: 90,
              category_id: null,
              note: null,
              recurrence: null,
              remind: false,
              timezone: "Europe/Warsaw",
              created_at: null,
              updated_at: null,
            },
          ],
        },
      ],
      tasks: [
        {
          data: [
            task({ id: "z1", block_id: "b1", occurrence_date: "2026-11-03", due_date: "2026-11-03", done: true }),
            task({ id: "z2", block_id: "b1", occurrence_date: "2026-11-03", due_date: "2026-11-03", done: false }),
          ],
        },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.occurrences.map((o) => [o.blockId, o.date])).toEqual([["b1", "2026-11-03"]]);
  });

  it("tasks: one query, without overdue and undated ones", async () => {
    const { supabase, queries } = fakeClient({
      profiles: [PROFILE],
      tasks: [
        {
          data: [
            task({ id: "t-week", due_date: "2026-11-18" }),
            task({ id: "t-thu", due_date: "2026-11-19" }),
          ],
        },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.tasks.map((t) => t.id).sort()).toEqual(["t-thu", "t-week"]);
    expect(queries.filter((query) => query.table === "tasks")).toHaveLength(1);
  });

  it("habits with the week's checks turned into a map, sleep of the week", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      habits: [
        {
          data: [
            {
              id: "h1",
              name: "Czytanie",
              remind_at: null,
              show_on_today: true,
              created_at: "2026-10-01T10:00:00Z",
            },
          ],
        },
      ],
      habit_schedules: [
        {
          data: [
            {
              habit_id: "h1",
              valid_from: "2026-10-01",
              schedule_type: "daily",
              weekdays: [],
              times_per_week: null,
            },
          ],
        },
      ],
      habit_checks: [
        {
          data: [
            { habit_id: "h1", date: "2026-10-05" },
            { habit_id: "h1", date: "2026-11-17" },
            { habit_id: "h1", date: "2026-11-18" },
          ],
        },
      ],
      sleep_logs: [
        {
          data: [
            {
              date: "2026-11-19",
              slept_at: "23:00:00",
              woke_at: "07:00:00",
              feeling: 4,
              tags: null,
              note: null,
            },
          ],
        },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.habits).toHaveLength(1);
    expect(result.habits[0].schedules[0].type).toBe("daily");
    expect([...(result.checks.get("h1") ?? [])]).toEqual([
      "2026-10-05",
      "2026-11-17",
      "2026-11-18",
    ]);
    expect(result.sleepLogs).toEqual([
      {
        date: "2026-11-19",
        sleptAt: "23:00",
        wokeAt: "07:00",
        feeling: 4,
        tags: [],
        note: null,
      },
    ]);
  });

  it("habits have links to blocks, and amounts have dates (from yesterday: yesterday's block can be on Today)", async () => {
    const { supabase, queries } = fakeClient({
      profiles: [PROFILE],
      habits: [{ data: [{ id: "h1", name: "Woda", remind_at: null, show_on_today: true, created_at: "", goal_qty: 2 }] }],
      habit_blocks: [{ data: [{ habit_id: "h1", block_id: "b1", valid_from: "2026-11-01", valid_to: null }] }],
      habit_progress: [{ data: [{ habit_id: "h1", date: "2026-11-18", qty: 1.5 }] }],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.habits[0].links).toEqual([{ blockId: "b1", from: "2026-11-01", to: null }]);
    expect(result.progress).toEqual([{ habitId: "h1", date: "2026-11-18", qty: 1.5 }]);
    const quantities = queries.find((query) => query.table === "habit_progress")!.q;
    expect(quantities.gte).toHaveBeenCalledWith("date", "2026-11-18");
    expect(quantities.lte).toHaveBeenCalledWith("date", "2026-11-19");
  });

  it("sport: Today also counts workouts hidden in the calendar", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      sport_sessions: [
        {
          data: [
            session({ id: "visible" }),
            session({ id: "hidden", show_in_calendar: false }),
          ],
        },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.sportItems.map((i) => i.key)).toEqual([
      "s:visible",
      "s:hidden",
    ]);
  });

  it("today's block occurrences and the categories", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      blocks: [
        {
          data: [
            {
              id: "b1",
              user_id: "u1",
              title: "Uczelnia",
              start_local: "2026-11-19T09:00:00",
              duration_min: 60,
              category_id: "c1",
              note: null,
              recurrence: null,
              remind: false,
              timezone: "Europe/Warsaw",
              created_at: null,
              updated_at: null,
            },
          ],
        },
      ],
      categories: [{ data: [{ id: "c1", name: "Studia", color: "#123456" }] }],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.occurrencesToday.map((o) => o.blockId)).toEqual(["b1"]);
    expect(result.categories.map((k) => k.id)).toEqual(["c1"]);
  });

  it("occurrence statuses of the data window, the history boundary and the bedtime from the profile", async () => {
    const { supabase, queries } = fakeClient({
      profiles: [{ single: { ...PROFILE.single, block_status_since: "2026-11-10", sleep_bedtime: "23:30:00" } }],
      block_statuses: [
        {
          data: [
            {
              block_id: "b1",
              user_id: "u1",
              occurrence_date: "2026-11-18",
              status: "done",
              reason: null,
              moves: 0,
              moved_at: null,
              decided_at: "2026-11-18T20:00:00Z",
            },
          ],
        },
      ],
    });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result.statuses[0]).toEqual({
      blockId: "b1",
      date: "2026-11-18",
      status: "done",
      reason: null,
      moves: 0,
      movedAt: null,
      decidedAt: "2026-11-18T20:00:00Z",
    });
    expect(result.statusSince).toBe("2026-11-10");
    expect(result.profile.sleepBedtime).toBe("23:30");
    const statuses = queries.filter((query) => query.table === "block_statuses");
    expect(statuses).toHaveLength(1);
    expect(statuses[0].q.gte).toHaveBeenCalledWith("occurrence_date", "2026-10-01");
    expect(statuses[0].q.lte).toHaveBeenCalledWith("occurrence_date", "2026-11-30");
  });

  describe("renewal card", () => {
    const PAGE = {
      id: "s",
      hidden: false,
      page_blocks: [
        {
          id: "b",
          page_fields: [
            { id: "n", name: "Nazwa", type: "text", config: {}, position: 0, is_title: true },
            { id: "p", name: "Kwota", type: "recurring", config: { system: true }, position: 1, is_title: false },
            { id: "r", name: "Odnowienie", type: "renewal", config: { system: true, cycle_field_id: "p" }, position: 2, is_title: false },
          ],
        },
      ],
    };
    const row = (id: string, r: string, remind = true) => ({
      id,
      values: { n: id, p: { amount: 43, cycle: "month" }, r },
      position: 0,
      deleted_at: null,
      created_at: "2026-10-01T00:00:00Z",
      remind,
      money_subscriptions: null,
    });
    const renewalName = async (rows: unknown[], page: object = {}, profile: object = {}) =>
      (
        await loadToday(
          fakeClient({
            profiles: [{ single: { ...PROFILE.single, ...profile } }, { data: null }],
            pages: [{ single: { ...PAGE, ...page } }, { data: [] }],
            page_rows: [{ data: rows }],
          }).supabase,
          "u1",
          NOW,
        )
      ).renewal?.name ?? null;

    it("only today or tomorrow, the nearest one with the reminder on", async () => {
      expect(await renewalName([row("Jutro", "2026-11-20"), row("Dziś", "2026-11-19")])).toBe("Dziś");
      expect(await renewalName([row("Jutro", "2026-11-20"), row("Dziś", "2026-11-19", false)])).toBe("Jutro");
      expect(await renewalName([row("Pojutrze", "2026-11-21")])).toBeNull();
    });

    it("no card when the module is hidden, it is off in settings or the read failed", async () => {
      expect(await renewalName([row("Dziś", "2026-11-19")], { hidden: true })).toBeNull();
      expect(await renewalName([row("Dziś", "2026-11-19")], {}, { today_show_renewals: false })).toBeNull();
      const { supabase } = fakeClient({ profiles: [PROFILE], pages: [{ error: { message: "x" } }, { data: [] }] });
      expect((await loadToday(supabase, "u1", NOW)).renewal).toBeNull();
    });
  });

  it("an error of the statuses query throws", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      block_statuses: [{ error: { message: "statuses" } }],
    });
    await expect(loadToday(supabase, "u1", NOW)).rejects.toThrow("statuses");
  });

  it("a query error throws", async () => {
    const { supabase } = fakeClient({
      profiles: [PROFILE],
      habits: [{ error: { message: "boom" } }],
    });
    await expect(loadToday(supabase, "u1", NOW)).rejects.toThrow("boom");
  });
});

describe("loadToday: trip", () => {
  const trip = {
    id: "w1", title: "Tokio", country: "Japonia", route: "WAW → NRT", lat: 35.7, lon: 139.7, tz: "Asia/Tokyo", start_date: "2026-11-18", end_date: "2026-11-25", people: 1, budget: 5000,
    stay: "", stay_address: "", stay_lat: null, stay_lon: null, template: null, color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: [], packing_seen: false, created_at: "2026-11-01T10:00:00Z", deleted_at: null,
  };

  it("during a trip counts the day, clock and time zone of the screen at the destination", async () => {
    const { supabase } = fakeClient({ profiles: [PROFILE], trips: [{ data: [trip] }] });
    // 22:30 in Warsaw is already 20.11, 06:30 in Tokyo
    const result = await loadToday(supabase, "u1", new Date("2026-11-19T21:30:00Z"));
    expect(result).toMatchObject({ today: "2026-11-20", nowMin: 390, profile: { timezone: "Asia/Tokyo" }, trip: { shift: "+8 h" } });
  });

  it("a trip read error hides only the card", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = fakeClient({ profiles: [PROFILE], trips: [{ error: { message: "brak tabeli" } }] });
    const result = await loadToday(supabase, "u1", NOW);
    expect(result).toMatchObject({ trip: null, today: "2026-11-19", profile: { timezone: "Europe/Warsaw" } });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
