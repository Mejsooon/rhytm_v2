import { describe, expect, it } from "vitest";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { TaskRow } from "@/features/tasks/model";
import {
  MISS_REASONS,
  buildTodayBlocks,
  occurrenceStatus,
  pendingBlocks,
  suggestion,
  type BlockStatusRow,
  type TodayBlock,
} from "./status-model";

const TODAY = "2026-12-08";
const CTX = { today: TODAY, nowMin: 16 * 60 + 20, since: "2026-12-01" };
const BLOCK = { day: TODAY, startMin: 16 * 60, durationMin: 60, tasksDone: 0, tasksTotal: 0 };

const statusRow = (o: Partial<BlockStatusRow>): BlockStatusRow => ({
  blockId: "b1",
  date: TODAY,
  status: null,
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});

describe("occurrenceStatus", () => {
  it("today 16:00–17:00 at 16:20 without a row → running", () => {
    expect(occurrenceStatus(BLOCK, undefined, CTX)).toBe("running");
  });

  it("at 17:00 → pending (it does not confirm itself)", () => {
    expect(occurrenceStatus(BLOCK, undefined, { ...CTX, nowMin: 17 * 60 })).toBe("pending");
  });

  it("before the start today and tomorrow → planned", () => {
    expect(occurrenceStatus(BLOCK, undefined, { ...CTX, nowMin: 15 * 60 })).toBe("planned");
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-09" }, undefined, CTX)).toBe("planned");
  });

  it("a row with a decision wins even during the block", () => {
    expect(occurrenceStatus(BLOCK, statusRow({ status: "done" }), CTX)).toBe("done");
    expect(occurrenceStatus(BLOCK, statusRow({ status: "missed", reason: "tired" }), CTX)).toBe("missed");
  });

  it("a row without a decision (only a move) does not change the status", () => {
    const moved = statusRow({ moves: 1, movedAt: "2026-12-07T10:00:00Z" });
    expect(occurrenceStatus(BLOCK, moved, CTX)).toBe("running");
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-07" }, moved, CTX)).toBe("pending");
  });

  it("a day before the boundary: the derived status, as in blockStatus", () => {
    const old = { ...BLOCK, day: "2026-11-30", tasksTotal: 3 };
    expect(occurrenceStatus(old, undefined, CTX)).toBe("missed");
    expect(occurrenceStatus({ ...old, tasksDone: 1 }, undefined, CTX)).toBe("done");
    expect(occurrenceStatus({ ...old, tasksTotal: 0 }, undefined, CTX)).toBe("done");
  });

  it("a day before the boundary but with a decision → the decision", () => {
    const old = { ...BLOCK, day: "2026-11-30", tasksTotal: 3, tasksDone: 3 };
    expect(occurrenceStatus(old, statusRow({ status: "missed" }), CTX)).toBe("missed");
  });

  it("a day on the boundary without a row → pending", () => {
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-01" }, undefined, CTX)).toBe("pending");
  });

  it("the boundary is a UTC date, today is a date in the profile time zone: today's block after local midnight, when the boundary = today (UTC yesterday), is pending", () => {
    // The migration on 7.12 at 23:30 UTC = 8.12 00:30 in Warsaw: the boundary is 2026-12-07 and today is 8.12 locally
    const ctx = { today: TODAY, nowMin: 23 * 60, since: "2026-12-07" };
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-07", tasksTotal: 2 }, undefined, ctx)).toBe("pending");
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-06", tasksTotal: 2 }, undefined, ctx)).toBe("missed");
    // The boundary is in the future relative to local today (a time zone behind UTC): today's block is still derived
    const westOfUtc = { today: "2026-12-07", nowMin: 20 * 60, since: TODAY };
    expect(occurrenceStatus({ ...BLOCK, day: "2026-12-07" }, undefined, westOfUtc)).toBe("done");
  });

  it("a block 23:00–23:59 at 23:59 of that day → pending", () => {
    const late = { ...BLOCK, startMin: 23 * 60, durationMin: 59 };
    expect(occurrenceStatus(late, undefined, { ...CTX, nowMin: 23 * 60 + 58 })).toBe("running");
    expect(occurrenceStatus(late, undefined, { ...CTX, nowMin: 23 * 60 + 59 })).toBe("pending");
  });
});

const occurrence = (o: Partial<Occurrence>): Occurrence => ({
  key: `b1:${TODAY}`,
  blockId: "b1",
  date: TODAY,
  startMin: 600,
  durationMin: 60,
  title: "Nauka",
  categoryId: "c1",
  note: null,
  remind: false,
  recurring: false,
  recurrence: null,
  modified: false,
  ...o,
});

const task = (o: Partial<TaskRow>): TaskRow =>
  ({
    id: "t",
    user_id: "u1",
    title: "z",
    done: false,
    due_date: null,
    block_id: "b1",
    occurrence_date: TODAY,
    position: 0,
    ...o,
  }) as TaskRow;

describe("buildTodayBlocks", () => {
  it("a series occurrence moved to tomorrow: the row by key, progress from the original date", () => {
    const yesterday = "2026-12-07";
    const tomorrow = "2026-12-09";
    const blocks = buildTodayBlocks({
      occurrences: [
        occurrence({ key: `b1:${yesterday}`, date: tomorrow, recurring: true, modified: true }),
      ],
      tasks: [
        task({ id: "z1", occurrence_date: yesterday, due_date: tomorrow, done: true }),
        task({ id: "z2", occurrence_date: yesterday, due_date: tomorrow }),
        task({ id: "z3", occurrence_date: tomorrow }),
      ],
      statuses: [
        statusRow({ date: yesterday, moves: 1, movedAt: "2026-12-07T18:00:00Z" }),
        statusRow({ date: tomorrow, status: "done", decidedAt: "x" }),
      ],
      today: TODAY,
      nowMin: 600,
      since: "2026-12-01",
    });
    expect(blocks).toEqual<TodayBlock[]>([
      {
        key: `b1:${yesterday}`,
        blockId: "b1",
        origDate: yesterday,
        day: tomorrow,
        startMin: 600,
        durationMin: 60,
        title: "Nauka",
        categoryId: "c1",
        tasksDone: 1,
        tasksTotal: 2,
        habitsDone: 0,
        habitsTotal: 0,
        status: "planned",
        reason: null,
        moves: 1,
        movedAt: "2026-12-07T18:00:00Z",
        decidedAt: null,
      },
    ]);
  });

  it("undone with a reason and without a row", () => {
    const [withRow, withoutRow] = buildTodayBlocks({
      occurrences: [
        occurrence({ key: "b1:2026-12-07", date: "2026-12-07" }),
        occurrence({ key: "b2:2026-12-07", blockId: "b2", date: "2026-12-07" }),
      ],
      tasks: [],
      statuses: [statusRow({ date: "2026-12-07", status: "missed", reason: "no_time", decidedAt: "x" })],
      today: TODAY,
      nowMin: 0,
      since: "2026-12-01",
    });
    expect([withRow.status, withRow.reason, withRow.decidedAt]).toEqual(["missed", "no_time", "x"]);
    expect([withoutRow.status, withoutRow.reason, withoutRow.moves, withoutRow.movedAt]).toEqual(["pending", null, 0, null]);
  });

  it("a habit changes neither the status nor the suggestion of the block", () => {
    // Before the history boundary the status comes from the tasks: 0/2 is missed although the habit is checked
    const day = "2026-11-30";
    const input = {
      occurrences: [occurrence({ key: `b1:${day}`, date: day })],
      tasks: [
        task({ id: "z1", occurrence_date: day }),
        task({ id: "z2", occurrence_date: day }),
      ],
      statuses: [],
      today: TODAY,
      nowMin: 600,
      since: "2026-12-01",
    };
    const habit = { habit: { id: "h1" }, date: day, done: true, canToggle: true } as HabitBlockItem;
    const [withoutHabit] = buildTodayBlocks(input);
    const [withHabit] = buildTodayBlocks({ ...input, habitItems: new Map([[`b1:${day}`, [habit]]]) });
    expect(withHabit).toEqual({ ...withoutHabit, habitsDone: 1, habitsTotal: 1 });
    expect(withHabit.status).toBe("missed");
    expect(suggestion(withHabit)).toEqual(suggestion(withoutHabit));
  });
});

const block = (o: Partial<TodayBlock>): TodayBlock => ({
  key: "k",
  blockId: "b",
  origDate: TODAY,
  day: TODAY,
  startMin: 0,
  durationMin: 60,
  title: "t",
  categoryId: null,
  tasksDone: 0,
  tasksTotal: 0,
  habitsDone: 0,
  habitsTotal: 0,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});

describe("pendingBlocks", () => {
  it("today and yesterday, day descending, start ascending; other statuses and older ones (also 3 days old) are skipped", () => {
    const list = [
      block({ key: "wczoraj 8", day: "2026-12-07", startMin: 480 }),
      block({ key: "dziś 16", startMin: 960 }),
      block({ key: "8 dni temu", day: "2026-11-30" }),
      block({ key: "3 dni temu", day: "2026-12-05" }),
      block({ key: "dziś 13", startMin: 780 }),
      block({ key: "zrobiony", status: "done" }),
      block({ key: "running-now", status: "running" }),
    ];
    expect(pendingBlocks(list, TODAY).map((b) => b.key)).toEqual(["dziś 13", "dziś 16", "wczoraj 8"]);
  });
});

describe("suggestion", () => {
  const NO_HABITS = { habitsDone: 0, habitsTotal: 0 };

  it("a block of one habit follows that habit", () => {
    const block = { tasksDone: 0, tasksTotal: 0, habitsTotal: 1 };
    expect(suggestion({ ...block, habitsDone: 1 }).pick).toBe("done");
    expect(suggestion({ ...block, habitsDone: 0 }).pick).toBe("missed");
  });

  it.each([
    [0, 0, { verdict: "zrobiony", detail: "blok bez zadań", pick: "done" }],
    [2, 3, { verdict: "zrobiony", detail: "2 z 3 zadań odhaczone", pick: "done" }],
    [3, 3, { verdict: "zrobiony", detail: "3 z 3 zadań odhaczone", pick: "done" }],
    [1, 1, { verdict: "zrobiony", detail: "1 z 1 zadania odhaczone", pick: "done" }],
    [2, 4, { verdict: "przenieś resztę", detail: "2 z 4 zadań zostały", pick: "move" }],
    [1, 2, { verdict: "przenieś resztę", detail: "1 z 2 zadań zostały", pick: "move" }],
    [1, 3, { verdict: "częściowo", detail: "1 z 3 zadań", pick: "move" }],
    [0, 1, { verdict: "niezrobiony", detail: "0 z 1 zadania", pick: "missed" }],
    [0, 5, { verdict: "niezrobiony", detail: "0 z 5 zadań", pick: "missed" }],
  ] as const)("(%i, %i)", (d, t, expected) => {
    expect(suggestion({ tasksDone: d, tasksTotal: t, ...NO_HABITS })).toEqual(expected);
  });

  it("thresholds: 3d ≥ 2t is done (4 of 6), just below it move the rest (3 of 5)", () => {
    expect(suggestion({ tasksDone: 4, tasksTotal: 6, ...NO_HABITS }).verdict).toBe("zrobiony");
    expect(suggestion({ tasksDone: 3, tasksTotal: 5, ...NO_HABITS }).verdict).toBe("przenieś resztę");
    expect(suggestion({ tasksDone: 2, tasksTotal: 5, ...NO_HABITS }).verdict).toBe("częściowo");
  });
});

describe("MISS_REASONS", () => {
  it("four reasons in the mockup's order", () => {
    expect(Object.entries(MISS_REASONS)).toEqual([
      ["no_time", "Brak czasu"],
      ["tired", "Zmęczenie"],
      ["unexpected", "Coś wypadło"],
      ["forgot", "Wyleciało z głowy"],
    ]);
  });
});
