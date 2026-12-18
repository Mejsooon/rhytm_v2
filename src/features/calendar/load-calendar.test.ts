import { describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { buildTodayBlocks } from "@/features/today/status-model";
import { expandOccurrences, type BlockRow } from "./occurrences";
import {
  loadCalendar,
  loadPageDates,
  loadRenewals,
  loadTerms,
  minutesNow,
  pickBlocksForRange,
} from "./load-calendar";

function block(id: string, start: string, recurrence: unknown = null): BlockRow {
  return {
    id,
    user_id: "u1",
    title: id,
    start_local: start,
    duration_min: 60,
    category_id: null,
    note: null,
    recurrence: recurrence as BlockRow["recurrence"],
    remind: false,
    timezone: "Europe/Warsaw",
    created_at: null,
    updated_at: null,
  };
}

const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };

describe("pickBlocksForRange", () => {
  it("takes a series without until and skips one that ended before the range", () => {
    const result = pickBlocksForRange(
      [
        block("no-until", "2026-10-06T08:00:00", { freq: "daily" }),
        block("until-october", "2026-10-06T08:00:00", {
          freq: "daily",
          until: "2026-10-31",
        }),
      ],
      NOVEMBER.from,
      NOVEMBER.to,
    );
    expect(result.map((b) => b.id)).toEqual(["no-until"]);
  });

  it("a series with until equal to the start of the range stays", () => {
    const result = pickBlocksForRange(
      [
        block("s", "2026-10-06T08:00:00", {
          freq: "daily",
          until: "2026-11-01",
        }),
      ],
      NOVEMBER.from,
      NOVEMBER.to,
    );
    expect(result).toHaveLength(1);
  });

  it("skips blocks that start after the range", () => {
    const result = pickBlocksForRange(
      [
        block("later", "2026-12-01T08:00:00", { freq: "daily" }),
        block("one-off-later", "2026-12-02T08:00:00"),
      ],
      NOVEMBER.from,
      NOVEMBER.to,
    );
    expect(result).toEqual([]);
  });

  it("takes a one-off block only when its day is in the range", () => {
    const result = pickBlocksForRange(
      [
        block("in-range", "2026-11-10T08:00:00"),
        block("before", "2026-10-30T08:00:00"),
      ],
      NOVEMBER.from,
      NOVEMBER.to,
    );
    expect(result.map((b) => b.id)).toEqual(["in-range"]);
  });
});

describe("minutesNow", () => {
  it("counts minutes from midnight in the given time zone", () => {
    // 2026-11-17 11:30 UTC = 12:30 in Warsaw
    expect(minutesNow("Europe/Warsaw", new Date("2026-11-17T11:30:00Z"))).toBe(
      750,
    );
  });
});

// A fake client: every table returns its rows regardless of the filters
function client(tables: Record<string, ReturnType<typeof fakeTable>>) {
  return {
    from: (table: string) => tables[table] ?? fakeTable({ data: [] }),
  } as never;
}

describe("loadCalendar", () => {
  const profile = {
    timezone: "Europe/Warsaw",
    weekStart: "mon" as const,
    clock: "24" as const,
    currency: "zł",
  };

  it("returns the picked blocks, exceptions, tasks, categories and the profile", async () => {
    const result = await loadCalendar(
      client({
        blocks: fakeTable({
          data: [
            block("no-until", "2026-10-06T08:00:00", { freq: "daily" }),
            block("until-october", "2026-10-06T08:00:00", {
              freq: "daily",
              until: "2026-10-31",
            }),
          ],
        }),
        block_exceptions: fakeTable({ data: [] }),
        tasks: fakeTable({ data: [{ id: "t1" }] }),
        categories: fakeTable({ data: [{ id: "c1" }] }),
      }),
      "u1",
      NOVEMBER,
      profile,
    );
    expect(result.blocks.map((b) => b.id)).toEqual(["no-until"]);
    expect(result.tasks).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
    expect(result.profile).toEqual(profile);
  });

  it("also loads a one-off block whose exception moves its occurrence into the range", async () => {
    const moved = block("moved", "2026-10-28T08:00:00");
    const exception = {
      block_id: "moved",
      user_id: "u1",
      occurrence_date: "2026-10-28",
      kind: "modified",
      new_start_local: "2026-11-02T09:00:00",
      new_duration_min: null,
      new_title: null,
    };
    // The first blocks query (range) finds nothing, the second one (by id) returns the block
    const blocks = fakeTable({ data: [] });
    let calls = 0;
    const originalThen = blocks.then;
    blocks.then = (
      ok: (v: unknown) => unknown,
      onError?: (e: unknown) => unknown,
    ) => {
      calls += 1;
      if (calls === 2) {
        return Promise.resolve({ data: [moved], error: null }).then(
          ok,
          onError,
        );
      }
      return originalThen(ok, onError);
    };
    const result = await loadCalendar(
      client({
        blocks,
        block_exceptions: fakeTable({ data: [exception] }),
        tasks: fakeTable({ data: [] }),
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      NOVEMBER,
      profile,
    );
    expect(result.blocks.map((b) => b.id)).toEqual(["moved"]);
    expect(result.exceptions).toHaveLength(1);
  });

  it("throws when one of the queries fails", async () => {
    await expect(
      loadCalendar(
        client({
          blocks: fakeTable({ data: null, error: { message: "boom" } }),
          block_exceptions: fakeTable({ data: [] }),
          tasks: fakeTable({ data: [] }),
          categories: fakeTable({ data: [] }),
        }),
        "u1",
        NOVEMBER,
        profile,
      ),
    ).rejects.toThrow("boom");
  });
  it("asks for one-off blocks only from the start of the range (series have no lower limit)", async () => {
    const blocks = fakeTable({ data: [] });
    await loadCalendar(
      client({
        blocks,
        block_exceptions: fakeTable({ data: [] }),
        tasks: fakeTable({ data: [] }),
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      NOVEMBER,
      profile,
    );
    expect(blocks.or).toHaveBeenCalledWith(
      "recurrence.not.is.null,start_local.gte.2026-11-01T00:00:00",
    );
  });

  it("also loads tasks of an occurrence moved into the range from outside (old data)", async () => {
    const series = block("series", "2026-10-06T08:00:00", { freq: "weekly" });
    // Tuesday 27 Oct moved to Mon 2 Nov; the task has the old due date (27 Oct)
    const exception = {
      block_id: "series",
      user_id: "u1",
      occurrence_date: "2026-10-27",
      kind: "modified",
      new_start_local: "2026-11-02T09:00:00",
      new_duration_min: null,
      new_title: null,
    };
    const taskInRange = {
      id: "t1",
      block_id: "series",
      occurrence_date: "2026-11-03",
      position: 1,
    };
    const movedTask = {
      id: "t2",
      block_id: "series",
      occurrence_date: "2026-10-27",
      position: 0,
    };
    const otherDayTask = {
      id: "t3",
      block_id: "series",
      occurrence_date: "2026-10-20",
      position: 0,
    };
    const tasks = fakeTable({ data: [taskInRange] });
    let calls = 0;
    const originalThen = tasks.then;
    tasks.then = (
      ok: (v: unknown) => unknown,
      onError?: (e: unknown) => unknown,
    ) => {
      calls += 1;
      if (calls === 2) {
        return Promise.resolve({
          data: [movedTask, otherDayTask, taskInRange],
          error: null,
        }).then(ok, onError);
      }
      return originalThen(ok, onError);
    };
    const result = await loadCalendar(
      client({
        blocks: fakeTable({ data: [series] }),
        block_exceptions: fakeTable({ data: [exception] }),
        tasks,
        categories: fakeTable({ data: [] }),
      }),
      "u1",
      NOVEMBER,
      profile,
    );
    expect(tasks.in).toHaveBeenCalledWith("block_id", ["series"]);
    expect(tasks.in).toHaveBeenCalledWith("occurrence_date", ["2026-10-27"]);
    expect(result.tasks.map((t) => t.id)).toEqual(["t2", "t1"]);
  });

  describe("block statuses", () => {
    const row = {
      block_id: "b1",
      occurrence_date: "2026-11-10",
      status: "missed",
      reason: "tired",
      moves: 1,
      moved_at: "2026-11-10T09:00:00Z",
      decided_at: "2026-11-10T10:00:00Z",
    };
    const emptyTables = () => ({
      blocks: fakeTable({ data: [] }),
      block_exceptions: fakeTable({ data: [] }),
      tasks: fakeTable({ data: [] }),
      categories: fakeTable({ data: [] }),
    });

    it("reads the statuses of the view range and maps them to BlockStatusRow", async () => {
      const statuses = fakeTable({ data: [row] });
      const result = await loadCalendar(
        client({ ...emptyTables(), block_statuses: statuses }),
        "u1",
        NOVEMBER,
        profile,
        undefined,
        { withStatuses: true },
      );
      expect(statuses.gte).toHaveBeenCalledWith("occurrence_date", "2026-11-01");
      expect(statuses.lte).toHaveBeenCalledWith("occurrence_date", "2026-11-30");
      expect(result.statuses).toEqual([
        {
          blockId: "b1",
          date: "2026-11-10",
          status: "missed",
          reason: "tired",
          moves: 1,
          movedAt: "2026-11-10T09:00:00Z",
          decidedAt: "2026-11-10T10:00:00Z",
        },
      ]);
    });

    it("does not ask for block_statuses without withStatuses", async () => {
      const statuses = fakeTable({ data: [row] });
      const result = await loadCalendar(
        client({ ...emptyTables(), block_statuses: statuses }),
        "u1",
        NOVEMBER,
        profile,
        "2026-11-17",
      );
      expect(statuses.select).not.toHaveBeenCalled();
      expect(result.statuses).toEqual([]);
      expect(result.statusSince).toBe("2026-11-17");
    });

    it("no block_status_since → since = today", async () => {
      const result = await loadCalendar(
        client({ ...emptyTables(), profiles: fakeTable({ single: null }) }),
        "u1",
        NOVEMBER,
        profile,
        "2026-11-17",
        { withStatuses: true },
      );
      expect(result.statusSince).toBe("2026-11-17");
    });

    it("block_status_since from the profile goes to statusSince", async () => {
      const result = await loadCalendar(
        client({
          ...emptyTables(),
          profiles: fakeTable({ single: { block_status_since: "2026-11-05" } }),
        }),
        "u1",
        NOVEMBER,
        profile,
        "2026-11-17",
        { withStatuses: true },
      );
      expect(result.statusSince).toBe("2026-11-05");
    });

    it("also loads the status of an occurrence moved into the range from a day outside it", async () => {
      const series = block("b1", "2026-10-06T08:00:00", { freq: "weekly" });
      const exception = {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-10-27",
        kind: "modified",
        new_start_local: "2026-11-02T09:00:00",
        new_duration_min: null,
        new_title: null,
      };
      const outside = { ...row, occurrence_date: "2026-10-27" };
      const statuses = fakeTable({ data: [] });
      let calls = 0;
      const originalThen = statuses.then;
      statuses.then = (
        ok: (v: unknown) => unknown,
        onError?: (e: unknown) => unknown,
      ) => {
        calls += 1;
        if (calls === 2) {
          return Promise.resolve({
            data: [outside, { ...row, occurrence_date: "2026-10-20" }],
            error: null,
          }).then(ok, onError);
        }
        return originalThen(ok, onError);
      };
      const result = await loadCalendar(
        client({
          ...emptyTables(),
          blocks: fakeTable({ data: [series] }),
          block_exceptions: fakeTable({ data: [exception] }),
          block_statuses: statuses,
        }),
        "u1",
        NOVEMBER,
        profile,
        undefined,
        { withStatuses: true },
      );
      expect(statuses.in).toHaveBeenCalledWith("occurrence_date", [
        "2026-10-27",
      ]);
      expect(result.statuses.map((s) => s.date)).toEqual(["2026-10-27"]);
    });

    it("the status of a moved occurrence is under the blockId:origDate key", async () => {
      // Tuesday 10 Nov moved to Wednesday 11 Nov; the status belongs to the ORIGINAL date
      const series = block("b1", "2026-11-03T08:00:00", { freq: "weekly" });
      const exception = {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-11-10",
        kind: "modified",
        new_start_local: "2026-11-11T09:00:00",
        new_duration_min: null,
        new_title: null,
      } as never;
      const occurrences = expandOccurrences(
        [series],
        [exception],
        "2026-11-10",
        "2026-11-12",
      );
      const result = await loadCalendar(
        client({
          ...emptyTables(),
          block_statuses: fakeTable({ data: [row] }),
        }),
        "u1",
        NOVEMBER,
        profile,
        undefined,
        { withStatuses: true },
      );
      const blocks = buildTodayBlocks({
        occurrences,
        tasks: [],
        statuses: result.statuses,
        today: "2026-11-20",
        nowMin: 600,
        since: "2026-11-01",
      });
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toMatchObject({
        key: "b1:2026-11-10",
        day: "2026-11-11",
        origDate: "2026-11-10",
        status: "missed",
        reason: "tired",
      });
    });
  });

  describe("sport (workouts in the main calendar)", () => {
    const session = (o: Record<string, unknown>) => ({
      id: "s1",
      user_id: "u1",
      type: "run",
      title: "Spokojny",
      start_local: "2026-11-10T07:00:00",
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
    const template = {
      id: "t1",
      user_id: "u1",
      name: "Push",
      weekdays: [4], // Thursdays
      start_time: "18:30:00",
      plan_since: "2026-11-01",
      last_used_at: null,
      created_at: null,
    };

    it("sessions in the range (with run data) and template occurrences from plan_since; without those hidden in the calendar", async () => {
      const sessions = fakeTable({
        data: [
          session({}),
          session({ id: "s2", show_in_calendar: false }),
          // A session from a template for Thursday 19 Nov replaces its occurrence
          session({
            id: "s3",
            type: "gym",
            title: "Push",
            start_local: "2026-11-19T18:30:00",
            completed: false,
            template_id: "t1",
            template_date: "2026-11-19",
          }),
        ],
      });
      const runs = fakeTable({
        data: [
          {
            session_id: "s1",
            user_id: "u1",
            kind: "easy",
            distance_km: 10,
            duration_s: 3480,
            difficulty: null,
            kcal: null,
            weight_kg_snapshot: null,
          },
        ],
      });
      const result = await loadCalendar(
        client({
          sport_sessions: sessions,
          runs,
          workout_templates: fakeTable({ data: [template] }),
          template_skips: fakeTable({
            data: [{ template_id: "t1", date: "2026-11-26", user_id: "u1" }],
          }),
        }),
        "u1",
        NOVEMBER,
        profile,
        "2026-11-18",
      );
      // 5 and 12 Nov are past (missed since plan_since), 19 Nov has a session, 26 Nov is skipped
      expect(result.sport.map((i) => i.key)).toEqual(["t:t1:2026-11-05", "s:s1", "t:t1:2026-11-12", "s:s3"]);
      expect(result.sport[1]).toMatchObject({
        planned: false,
        distanceKm: 10,
        durationMin: 58,
      });
      expect(result.sport[3]).toMatchObject({ planned: true, kind: "gym" });
      expect(sessions.or).toHaveBeenCalledWith(
        "and(start_local.gte.2026-11-01T00:00:00,start_local.lt.2026-12-01T00:00:00),and(template_date.gte.2026-11-01,template_date.lte.2026-11-30)",
      );
      expect(runs.in).toHaveBeenCalledWith("session_id", ["s1"]);
    });

    it("loadCalendar skips drafts", async () => {
      const sessions = fakeTable({ data: [] });
      await loadCalendar(client({ sport_sessions: sessions }), "u1", NOVEMBER, profile, "2026-11-18");
      expect(sessions.eq).toHaveBeenCalledWith("draft", false);
    });

    it("a template occurrence next Thursday is a plan with the template's time and estimated duration", async () => {
      const result = await loadCalendar(
        client({
          workout_templates: fakeTable({ data: [template] }),
          workout_template_items: fakeTable({ data: [{ template_id: "t1", sets_count: 4, rest_s: 120 }] }),
        }),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
        profile,
        "2026-11-18",
      );
      expect(result.sport).toEqual([
        expect.objectContaining({
          key: "t:t1:2026-11-19",
          date: "2026-11-19",
          startMin: 18 * 60 + 30,
          durationMin: 16,
          planned: true,
        }),
      ]);
    });

    it("a session moved out of the range (its start is outside) only blocks the occurrence", async () => {
      const result = await loadCalendar(
        client({
          sport_sessions: fakeTable({
            data: [
              session({
                id: "s4",
                type: "gym",
                start_local: "2026-11-24T10:00:00",
                template_id: "t1",
                template_date: "2026-11-19",
              }),
            ],
          }),
          workout_templates: fakeTable({ data: [template] }),
        }),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
        profile,
        "2026-11-18",
      );
      expect(result.sport).toEqual([]);
    });
  });
});

describe("loadRenewals", () => {
  const renewalField = (config: Record<string, unknown> = {}) => ({
    id: "f-ren",
    block_id: "b1",
    name: "Data odnowienia",
    config: { cycle_field_id: "f-kw", active_field_id: "f-active", ...config },
    page_blocks: {
      id: "b1",
      page_id: "p1",
      deleted_at: null,
      pages: {
        id: "p1",
        title: "Subscriptions",
        deleted_at: null,
        is_system: false,
      },
    },
  });
  const tableFields = (renewalConfig: Record<string, unknown> = {}) => [
    {
      id: "f-name",
      block_id: "b1",
      name: "Nazwa",
      type: "text",
      config: { empty_label: "Bez nazwy" },
      position: 0,
      is_title: true,
    },
    {
      id: "f-kw",
      block_id: "b1",
      name: "Kwota cykliczna",
      type: "recurring",
      config: { default_cycle: "month" },
      position: 1,
      is_title: false,
    },
    {
      id: "f-ren",
      block_id: "b1",
      name: "Data odnowienia",
      type: "renewal",
      config: {
        cycle_field_id: "f-kw",
        active_field_id: "f-active",
        ...renewalConfig,
      },
      position: 2,
      is_title: false,
    },
    {
      id: "f-category",
      block_id: "b1",
      name: "Kategoria",
      type: "select",
      config: { options: [{ id: "o1", label: "Rozrywka", color: "" }] },
      position: 3,
      is_title: false,
    },
    {
      id: "f-active",
      block_id: "b1",
      name: "Aktywna",
      type: "checkbox",
      config: {},
      position: 4,
      is_title: false,
    },
  ];
  const netflix = {
    id: "r1",
    block_id: "b1",
    values: {
      "f-name": "Netflix",
      "f-kw": { amount: 43, cycle: "month" },
      "f-ren": "2026-10-21",
      "f-category": "o1",
      "f-active": true,
    },
  };

  // page_fields is queried twice: first the renewal fields (with the page embedded), then the fields of the blocks
  function renewalsClient(
    renewalFields: ReturnType<typeof fakeTable>,
    tableFields: ReturnType<typeof fakeTable>,
    rows: ReturnType<typeof fakeTable>,
  ) {
    let fieldQueries = 0;
    return {
      from: (table: string) => {
        if (table === "page_fields") {
          fieldQueries += 1;
          return fieldQueries === 1 ? renewalFields : tableFields;
        }
        if (table === "page_rows") return rows;
        return fakeTable({ data: [] });
      },
    } as never;
  }

  it("reads rows in pages of 1000", async () => {
    const fullPage = Array.from({ length: 1000 }, (_, i) => ({
      ...netflix,
      id: `w${i}`,
    }));
    const result = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField()] }),
        fakeTable({ data: tableFields() }),
        fakeTable({ pages: [fullPage, [netflix]] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result.items).toHaveLength(1001);
  });

  it("computes monthly occurrences in a week and a month range", async () => {
    const week = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField()] }),
        fakeTable({ data: tableFields() }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(week.items).toEqual([
      {
        key: "f-ren:r1:2026-11-21",
        fieldId: "f-ren",
        pageId: "p1",
        pageTitle: "Subscriptions",
        rowId: "r1",
        date: "2026-11-21",
        next: "2026-12-21",
        title: "Netflix",
        amount: 43,
        cycle: "month",
        categoryName: "Kategoria",
        categoryLabel: "Rozrywka",
      },
    ]);
    expect(week.sources).toEqual([
      expect.objectContaining({
        fieldId: "f-ren",
        pageId: "p1",
        name: "Subscriptions",
        shown: true,
      }),
    ]);

    const month = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField()] }),
        fakeTable({ data: tableFields() }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-09-28", to: "2026-11-08" },
    );
    // Nothing before the anchor, then 21 Oct (the anchor)
    expect(month.items.map((i) => i.date)).toEqual(["2026-10-21"]);
  });

  it("skips an inactive row and asks only for blocks, pages and rows that are not deleted", async () => {
    const renewalFields = fakeTable({ data: [renewalField()] });
    const rows = fakeTable({
      data: [
        netflix,
        {
          ...netflix,
          id: "r2",
          values: { ...netflix.values, "f-name": "Disney+", "f-active": false },
        },
      ],
    });
    const result = await loadRenewals(
      renewalsClient(renewalFields, fakeTable({ data: tableFields() }), rows),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result.items.map((i) => i.title)).toEqual(["Netflix"]);
    expect(renewalFields.eq).toHaveBeenCalledWith("type", "renewal");
    expect(renewalFields.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
    expect(renewalFields.is).toHaveBeenCalledWith(
      "page_blocks.pages.deleted_at",
      null,
    );
    // The old Books and Projects pages have their own modules
    expect(renewalFields.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)", { referencedTable: "page_blocks.pages" });
    expect(rows.is).toHaveBeenCalledWith("deleted_at", null);
    // a subscription with its calendar switch off
    expect(rows.eq).toHaveBeenCalledWith("remind", true);
  });

  it("show_in_calendar:false gives shown=false, and the occurrences are still computed", async () => {
    const result = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField({ show_in_calendar: false })] }),
        fakeTable({ data: tableFields({ show_in_calendar: false }) }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result.sources[0].shown).toBe(false);
    expect(result.items).toHaveLength(1);
  });

  it("next is counted from the anchor, not from the occurrence (31 Jan → 28 Feb, next 31 Mar)", async () => {
    const result = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField()] }),
        fakeTable({ data: tableFields() }),
        fakeTable({
          data: [
            {
              ...netflix,
              values: { ...netflix.values, "f-ren": "2027-01-31" },
            },
          ],
        }),
      ),
      "u1",
      { from: "2027-02-01", to: "2027-02-28" },
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      date: "2027-02-28",
      next: "2027-03-31",
    });
  });

  it("without an amount field amount is null, and the cycle comes from the field's own cycle", async () => {
    const result = await loadRenewals(
      renewalsClient(
        fakeTable({
          data: [renewalField({ cycle_field_id: undefined, cycle: "year" })],
        }),
        fakeTable({
          data: tableFields({ cycle_field_id: undefined, cycle: "year" }).filter(
            (f) => f.id !== "f-kw",
          ),
        }),
        fakeTable({ data: [netflix] }),
      ),
      "u1",
      { from: "2027-10-01", to: "2027-10-31" },
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      amount: null,
      cycle: "year",
      date: "2027-10-21",
      next: "2028-10-21",
    });
  });

  it("without renewal fields returns empty lists and makes no more queries", async () => {
    const tableFields = fakeTable({ data: [] });
    const rows = fakeTable({ data: [] });
    const result = await loadRenewals(
      renewalsClient(fakeTable({ data: [] }), tableFields, rows),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result).toEqual({ items: [], sources: [] });
    expect(tableFields.select).not.toHaveBeenCalled();
    expect(rows.select).not.toHaveBeenCalled();
  });

  it("several renewal fields on a page: the source name includes the field name; a query error throws", async () => {
    const secondField = {
      ...renewalField(),
      id: "f-ren2",
      name: "Koniec próby",
    };
    const result = await loadRenewals(
      renewalsClient(
        fakeTable({ data: [renewalField(), secondField] }),
        fakeTable({ data: tableFields() }),
        fakeTable({ data: [] }),
      ),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result.sources.map((s) => s.name)).toEqual([
      "Subscriptions · Data odnowienia",
      "Subscriptions · Koniec próby",
    ]);
    await expect(
      loadRenewals(
        renewalsClient(
          fakeTable({ data: null, error: { message: "boom" } }),
          fakeTable({ data: [] }),
          fakeTable({ data: [] }),
        ),
        "u1",
        { from: "2026-11-16", to: "2026-11-22" },
      ),
    ).rejects.toThrow("boom");
  });
});

describe("loadTerms", () => {
  const row = (id: string, course: unknown) => ({
    id,
    course_id: "c1",
    name: "Test modułu 7",
    date: "2026-11-19",
    start_min: 1020,
    done_at: null,
    learn_courses: course,
  });

  it("maps terms to entries with the course title", async () => {
    const result = await loadTerms(
      client({ learn_terms: fakeTable({ data: [row("t1", { title: "CCNA 1", deleted_at: null }), { ...row("t2", { title: "CCNA 1" }), start_min: null, done_at: "2026-11-20T10:00:00Z" }] }) }),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result).toEqual([
      { key: "term:t1", id: "t1", courseId: "c1", courseTitle: "CCNA 1", name: "Test modułu 7", date: "2026-11-19", startMin: 1020, done: false },
      { key: "term:t2", id: "t2", courseId: "c1", courseTitle: "CCNA 1", name: "Test modułu 7", date: "2026-11-19", startMin: null, done: true },
    ]);
  });

  it("a read error gives an empty list and a log, not an exception", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadTerms(
      client({ learn_terms: fakeTable({ data: null, error: { message: "boom" } }) }),
      "u1",
      { from: "2026-11-16", to: "2026-11-22" },
    );
    expect(result).toEqual([]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("loadPageDates", () => {
  const pageBlocks = { deleted_at: null, pages: { id: "p1", title: "Zakupy" } };
  const field = (id: string, over: Record<string, unknown> = {}) => ({
    id, block_id: "b1", name: id, type: "date", config: { show_in_calendar: true }, is_title: false, page_blocks: pageBlocks, ...over,
  });
  const TITLE = field("title", { type: "text", is_title: true, config: { empty_label: "Bez nazwy" } });
  const week = { from: "2026-11-16", to: "2026-11-22" };

  it("only columns with \"Pokaż w Kalendarzu\" on and dates in the range, ascending", async () => {
    const rows = fakeTable({
      data: [
        { id: "r1", block_id: "b1", values: { title: "Krzesło", due: "2026-11-20", start: "2026-11-16", none: "2026-11-18", off: "2026-11-18" } },
        // The second column is out of range, the name is empty
        { id: "r2", block_id: "b1", values: { due: "2026-11-17", start: "2026-12-24" } },
        // An invalid value
        { id: "r3", block_id: "b1", values: { title: "Zła", due: "2026-11-99" } },
      ],
    });
    const fields = fakeTable({ data: [TITLE, field("due"), field("start"), field("none", { config: {} }), field("off", { config: { show_in_calendar: false } })] });
    const result = await loadPageDates(client({ page_fields: fields, page_rows: rows }), "u1", week);
    expect(result.map((p) => [p.date, p.title, p.fieldName])).toEqual([
      ["2026-11-16", "Krzesło", "start"],
      ["2026-11-17", "Bez nazwy", "due"],
      ["2026-11-20", "Krzesło", "due"],
    ]);
    expect(result[2]).toEqual({
      key: "page:due:r1", rowId: "r1", pageId: "p1", pageTitle: "Zakupy", fieldId: "due", fieldName: "due", title: "Krzesło", date: "2026-11-20",
    });
    // The query leaves out the Trash, system pages, pages moved to modules and dates out of range
    expect(fields.is).toHaveBeenCalledWith("page_blocks.deleted_at", null);
    expect(fields.is).toHaveBeenCalledWith("page_blocks.pages.deleted_at", null);
    expect(fields.eq).toHaveBeenCalledWith("page_blocks.pages.is_system", false);
    expect(fields.or).toHaveBeenCalledWith(expect.stringContaining("not.in.(books,projects)"), { referencedTable: "page_blocks.pages" });
    expect(rows.is).toHaveBeenCalledWith("deleted_at", null);
    expect(rows.or).toHaveBeenCalledWith(
      "and(values->>due.gte.2026-11-16,values->>due.lte.2026-11-22),and(values->>start.gte.2026-11-16,values->>start.lte.2026-11-22)",
    );
  });

  it("without columns that are switched on it does not read rows", async () => {
    const rows = fakeTable({ data: [] });
    expect(await loadPageDates(client({ page_fields: fakeTable({ data: [TITLE, field("none", { config: {} })] }), page_rows: rows }), "u1", week)).toEqual([]);
    expect(rows.select).not.toHaveBeenCalled();
  });

  it.each(["page_fields", "page_rows"])("a read error in %s gives an empty list and a log, not an exception", async (table) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const tables = { page_fields: fakeTable({ data: [TITLE, field("due")] }), [table]: fakeTable({ data: null, error: { message: "boom" } }) };
    expect(await loadPageDates(client(tables), "u1", week)).toEqual([]);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
