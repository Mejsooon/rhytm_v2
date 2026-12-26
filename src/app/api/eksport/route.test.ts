import { beforeEach, describe, expect, it, vi } from "vitest";

// Client mock: every from(table).select(columns).order(...).range(start, end) records the call and returns what
// `respond` gives for the table and the range
type Call = {
  table: string;
  columns: string;
  eq: [string, string][];
  order: string[];
  start: number;
  end: number;
};
const { getUser, state } = vi.hoisted(() => ({
  getUser: vi.fn(),
  state: {
    calls: [] as {
      table: string;
      columns: string;
      eq: [string, string][];
      order: string[];
      start: number;
      end: number;
    }[],
    respond: (() => ({ data: [], error: null })) as (
      table: string,
      start: number,
    ) => { data: unknown[] | null; error: { message: string } | null },
    rpc: vi.fn(),
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc: state.rpc,
    from: (table: string) => ({
      select: (columns: string) => {
        const call: Call = {
          table,
          columns,
          eq: [],
          order: [],
          start: -1,
          end: -1,
        };
        const query = {
          eq: (column: string, value: string) => {
            call.eq.push([column, value]);
            return query;
          },
          order: (column: string) => {
            call.order.push(column);
            return query;
          },
          range: async (start: number, end: number) => {
            call.start = start;
            call.end = end;
            state.calls.push(call);
            return state.respond(table, start);
          },
        };
        return query;
      },
    }),
  }),
}));

import { GET } from "./route";

describe("GET /api/eksport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.calls = [];
    state.respond = (table, start) =>
      table === "profiles" && start === 0
        ? { data: [{ user_id: "u1", timezone: "Europe/Warsaw" }], error: null }
        : { data: [], error: null };
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
  });

  it("without a session → 401 JSON", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Brak sesji" });
    expect(state.calls).toHaveLength(0);
  });

  it("headers and JSON shape", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 UTC on 24 Nov = 00:30 on 25 Nov in Warsaw → the date comes from the profile
    vi.setSystemTime(new Date("2026-11-24T23:30:00Z"));
    const res = await GET();
    vi.useRealTimers();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe(
      "application/json; charset=utf-8",
    );
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="humaday-export-2026-11-25.json"',
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const text = await res.text();
    expect(text).toContain('\n  "format": "rhytm-eksport"');
    const json = JSON.parse(text);
    expect(json).toMatchObject({
      format: "rhytm-eksport",
      wersja: 1,
      utworzono: "2026-11-24T23:30:00.000Z",
      konto: { id: "u1", email: "ala@example.com" },
      pominiete: [],
    });
    expect(Object.keys(json.tabele)).toEqual([
      "profiles",
      "health_consents",
      "notification_settings",
      "categories",
      "blocks",
      "block_exceptions",
      "block_statuses",
      "tasks",
      "habits",
      "habit_schedules",
      "habit_checks",
      "habit_progress",
      "habit_blocks",
      "habit_notes",
      "sleep_logs",
      "workout_templates",
      "workout_template_items",
      "template_skips",
      "sport_sessions",
      "runs",
      "activities",
      "activity_kinds",
      "exercises",
      "gym_sets",
      "pages",
      "page_blocks",
      "page_fields",
      "page_rows",
      "money_settings",
      "money_accounts",
      "money_categories",
      "money_limits",
      "money_transactions",
      "money_subscriptions",
      "learn_settings",
      "learn_genres",
      "learn_books",
      "learn_courses",
      "learn_lesson_log",
      "learn_course_blocks",
      "learn_terms",
      "project_settings",
      "project_areas",
      "projects",
      "project_milestones",
      "project_tasks",
      "project_blocks",
      "project_log",
      "food_goals",
      "food_products",
      "food_recipes",
      "food_recipe_items",
      "food_entries",
      "food_shopping",
      "trips",
      "trip_points",
      "trip_bookings",
      "trip_items",
      "assistant_settings",
      "assistant_consents",
      "assistant_conversations",
      "assistant_messages",
      "assistant_requests",
      "assistant_changes",
      "assistant_returns",
      "assistant_memories",
      "assistant_habit_reviews",
      "trash_items",
      "notifications",
      "feedback",
      "vaults",
      "push_subscriptions",
    ]);
    expect(json.tabele.profiles).toEqual([
      { user_id: "u1", timezone: "Europe/Warsaw" },
    ]);
  });

  it("paging: 1000 + 1 rows → queries until an empty page", async () => {
    state.respond = (table, start) => {
      if (table !== "tasks") return { data: [], error: null };
      const count = start === 0 ? 1000 : start === 1000 ? 1 : 0;
      return {
        data: Array.from({ length: count }, (_, i) => ({ id: `t${start + i}` })),
        error: null,
      };
    };
    const json = JSON.parse(await (await GET()).text());
    const taskCalls = state.calls.filter((call) => call.table === "tasks");
    expect(taskCalls.map((call) => [call.start, call.end])).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(taskCalls[0].order).toEqual(["id"]);
    expect(json.tabele.tasks).toHaveLength(1001);
  });

  it("every table is filtered explicitly by the user_id of the signed-in user", async () => {
    await GET();
    expect(state.calls.length).toBeGreaterThanOrEqual(24);
    for (const call of state.calls) expect(call.eq).toEqual([["user_id", "u1"]]);
  });

  it("an incomplete page does not end the read, only an empty one does", async () => {
    state.respond = (table, start) =>
      table === "pages"
        ? { data: start < 1000 ? [{ id: `p${start}` }] : [], error: null }
        : { data: [], error: null };
    const json = JSON.parse(await (await GET()).text());
    expect(
      state.calls.filter((call) => call.table === "pages").map((call) => call.start),
    ).toEqual([0, 1000]);
    expect(json.tabele.pages).toEqual([{ id: "p0" }]);
  });

  it("after a withdrawn consent health data still comes, and a failed read is reported instead of empty tables", async () => {
    state.respond = (table, start) =>
      table === "profiles" && start === 0 ? { data: [{ user_id: "u1", health_consent: false }], error: null } : { data: [], error: null };
    const health = ["sleep_logs", "workout_templates", "workout_template_items", "template_skips", "sport_sessions", "runs", "activities", "gym_sets", "food_goals", "food_entries"];
    state.rpc.mockResolvedValue({ data: Object.fromEntries(health.map((t) => [t, [{ id: t }]])), error: null });
    const json = JSON.parse(await (await GET()).text());
    expect(state.rpc).toHaveBeenCalledWith("export_health_data");
    for (const table of health) expect(json.tabele[table]).toEqual([{ id: table }]);
    expect(json.pominiete).toEqual([]);

    state.rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const failed = JSON.parse(await (await GET()).text());
    expect(failed.pominiete).toEqual(health);
    expect(failed.tabele.sleep_logs).toBeUndefined();
  });

  it("with the consent the tables are read as usual", async () => {
    await GET();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("a composite key is sorted by all its columns", async () => {
    await GET();
    expect(
      state.calls.find((call) => call.table === "habit_checks")?.order,
    ).toEqual(["habit_id", "date"]);
    expect(
      state.calls.find((call) => call.table === "block_statuses")?.order,
    ).toEqual(["block_id", "occurrence_date"]);
  });

  it("an error in one table → `pominiete`, the rest is there", async () => {
    state.respond = (table, start) =>
      table === "push_subscriptions"
        ? { data: null, error: { message: "relation does not exist" } }
        : { data: start === 0 ? [{ id: "x" }] : [], error: null };
    const json = JSON.parse(await (await GET()).text());
    expect(json.pominiete).toEqual(["push_subscriptions"]);
    expect(json.tabele.push_subscriptions).toBeUndefined();
    expect(json.tabele.pages).toEqual([{ id: "x" }]);
  });

  it("push_subscriptions without device keys", async () => {
    await GET();
    const columns = state.calls.find(
      (call) => call.table === "push_subscriptions",
    )?.columns;
    expect(columns).toBe("id, label, enabled, created_at, last_seen_at");
    expect(columns).not.toMatch(/endpoint|p256dh|\bauth\b/);
  });
});
