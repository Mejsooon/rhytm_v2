import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, changeOccurrence, loadOccurrence, awayClock } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  changeOccurrence: vi.fn(),
  loadOccurrence: vi.fn(),
  awayClock: vi.fn(),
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
// Today's clock in the destination time zone; no trip by default
vi.mock("./away-clock", () => ({ awayClock }));
vi.mock("@/features/calendar/actions", () => ({ changeOccurrence }));
vi.mock("@/features/calendar/load-occurrence", () => ({ loadOccurrence }));

import {
  extendOccurrence,
  finishBlock,
  insertFromTemplate,
  moveOccurrence,
  restoreOccurrence,
  saveDaySummary,
  setBlockStatus,
  undoFinishBlock,
  undoMovedRest,
} from "./status-actions";

const B1 = "b1000000-0000-4000-8000-000000000001";
const B2 = "b2000000-0000-4000-8000-000000000002";
const NEW_BLOCK = "b9000000-0000-4000-8000-000000000009";
const PROJECT = "a1000000-0000-4000-8000-000000000001";
const ZP = "a7000000-0000-4000-8000-000000000001";

const series = {
  id: B1,
  user_id: "u1",
  title: "Nauka",
  category_id: "c1000000-0000-4000-8000-000000000001",
  note: "note",
  start_local: "2026-11-01T08:00:00",
  duration_min: 60,
  timezone: "Europe/Warsaw",
  recurrence: { freq: "daily" },
  remind: true,
  created_at: null,
  updated_at: null,
};

// An occurrence on `date` at `startMin` (the day and start may come from a move)
function occurrence(date: string, startMin: number, recurring = true) {
  return {
    block: recurring ? series : { ...series, recurrence: null, start_local: `${date}T08:00:00` },
    occurrence: {
      key: `${B1}:${date}`,
      blockId: B1,
      date,
      startMin,
      durationMin: 60,
      title: "Nauka",
      categoryId: series.category_id,
      note: "note",
      remind: true,
      recurring,
      recurrence: recurring ? series.recurrence : null,
      modified: false,
    },
  };
}

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  // 8.12.2026, 13:00 in Warsaw
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    block_statuses: fakeTable({ single: { moves: 2 } }),
    blocks: fakeTable({ single: { id: NEW_BLOCK } }),
    tasks: fakeTable({ data: [] }),
    // single null = a block without a project
    project_blocks: fakeTable({ data: [], single: null }),
  };
  rpc.mockResolvedValue({ data: null, error: null });
  from.mockImplementation((name: string) => tables[name]);
  loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 480));
  changeOccurrence.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("during a trip in another time zone", () => {
  it("a block that has started at the destination can be confirmed, a later one cannot", async () => {
    // 21:00 at the destination, 13:00 in Warsaw
    awayClock.mockResolvedValue({ today: "2026-12-08", nowMin: 1260 });
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 1200));
    expect(await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).toEqual({ ok: true });
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 1320));
    expect((await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).ok).toBe(false);
    awayClock.mockResolvedValue(null);
  });

  it("a block can be moved to a time that has not passed at the destination yet", async () => {
    // Only 07:00 at the destination
    awayClock.mockResolvedValue({ today: "2026-12-08", nowMin: 420 });
    const na = (startMin: number) => moveOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-08", startMin }, scope: "all" });
    expect((await na(600)).ok).toBe(true);
    expect((await na(400)).ok).toBe(false);
    awayClock.mockResolvedValue(null);
  });
});

describe("setBlockStatus", () => {
  it("without a session redirects to /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).rejects.toThrow(
      "REDIRECT:/logowanie",
    );
  });

  it("a block of today can be skipped before it starts, a block of tomorrow cannot", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 840));
    expect((await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "missed" })).ok).toBe(true);
    expect((await setBlockStatus({ blockId: B1, date: "2026-12-08", status: null })).ok).toBe(true);
    loadOccurrence.mockResolvedValue(occurrence("2026-12-09", 840));
    expect((await setBlockStatus({ blockId: B1, date: "2026-12-09", status: "missed" })).ok).toBe(false);
  });

  it("the block starts in an hour → ok: false, nothing saved", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 840));
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(result).toEqual({ ok: false, message: "Ten blok jeszcze się nie zaczął." });
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("done with a reason → rejected", async () => {
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done", reason: "tired" });
    expect(result.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("missed with tired → upsert with the status and decision date, without moves", async () => {
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "missed", reason: "tired" });
    expect(result).toEqual({ ok: true });
    const [row, options] = tables.block_statuses.upsert.mock.calls[0];
    expect(row).toEqual({
      block_id: B1,
      user_id: "u1",
      occurrence_date: "2026-12-08",
      status: "missed",
      reason: "tired",
      decided_at: expect.any(String),
    });
    expect(row).not.toHaveProperty("moves");
    expect(options).toEqual({ onConflict: "block_id,occurrence_date" });
    for (const route of ["/dzis", "/kalendarz", "/nauka", "/nauka/kursy", "/projekty"]) expect(revalidatePath).toHaveBeenCalledWith(route);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
  });

  it("keeps the moment of a decision sent later, but never one from the future", async () => {
    const upserted = () => tables.block_statuses.upsert.mock.lastCall![0].decided_at;
    const earlier = new Date(Date.now() - 3_600_000).toISOString();
    await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done", at: earlier });
    expect(upserted()).toBe(earlier);
    await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done", at: new Date(Date.now() + 3_600_000).toISOString() });
    expect(Date.parse(upserted())).toBeLessThanOrEqual(Date.now());
  });

  it("null → clears the status, reason and decision date", async () => {
    await setBlockStatus({ blockId: B1, date: "2026-12-08", status: null });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: null, reason: null, decided_at: null }),
      expect.anything(),
    );
  });

  it("no occurrence → ok: false", async () => {
    loadOccurrence.mockResolvedValue(null);
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(result.ok).toBe(false);
  });

  it("a failed reading is not a refusal, so the phone sends it again", async () => {
    loadOccurrence.mockRejectedValue(new Error("timeout"));
    const message = "Nie udało się zapisać. Spróbuj ponownie.";
    expect(await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" })).toEqual({ ok: false, message });
  });

  it("partial → saves partial", async () => {
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "partial" });
    expect(result).toEqual({ ok: true });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial" }), expect.anything());
  });

  it("partial on an old database (23514) → saves done, with fallback", async () => {
    tables.block_statuses.upsert = vi
      .fn()
      .mockReturnValueOnce(fakeTable({ error: { code: "23514", message: "check" } }))
      .mockReturnValue(fakeTable());
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "partial" });
    expect(result).toEqual({ ok: true, fallback: true });
    expect(tables.block_statuses.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ status: "done" }), expect.anything());
  });

  it("another error at done → no retry, ok: false", async () => {
    tables.block_statuses.upsert = vi.fn(() => fakeTable({ error: { code: "23514", message: "check" } }));
    const result = await setBlockStatus({ blockId: B1, date: "2026-12-08", status: "done" });
    expect(result.ok).toBe(false);
    expect(tables.block_statuses.upsert).toHaveBeenCalledTimes(1);
  });
});

describe("moveOccurrence", () => {
  it("series, whole block → changeOccurrence for this one only, then moves + 1 under the original date", async () => {
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09", startMin: 600 },
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: B1,
        occurrence_date: "2026-12-08",
        moves: 3,
        moved_at: expect.any(String),
        status: null,
      }),
      { onConflict: "block_id,occurrence_date" },
    );
  });

  it("one-off block, whole block → moves under the NEW date", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 480, false));
    await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ occurrence_date: "2026-12-09", moves: 3 }),
      expect.anything(),
    );
  });

  it("another hour on the same day is not counted", async () => {
    expect((await moveOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-08", startMin: 1200 }, scope: "all" })).ok).toBe(true);
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ moves: 2, moved_at: null, status: null }), expect.anything());
  });

  it("changeOccurrence error → the same message, without moves", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok nie może przechodzić przez północ." });
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 1420 },
      scope: "all",
    });
    expect(result).toEqual({ ok: false, message: "Blok nie może przechodzić przez północ." });
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("only open tasks (1 of 3) → a new block, 2 tasks move, the original is done", async () => {
    tables.tasks = fakeTable({
      data: [
        { id: "t1", done: true },
        { id: "t2", done: false },
        { id: "t3", done: false },
      ],
    });
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(result).toEqual({ ok: true, id: NEW_BLOCK });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.blocks.insert).toHaveBeenCalledWith({
      user_id: "u1",
      title: "Nauka",
      category_id: series.category_id,
      note: "note",
      remind: true,
      duration_min: 60,
      timezone: "Europe/Warsaw",
      start_local: "2026-12-09T10:00:00",
      recurrence: null,
    });
    expect(tables.tasks.update).toHaveBeenCalledWith({
      block_id: NEW_BLOCK,
      occurrence_date: "2026-12-09",
      due_date: "2026-12-09",
    });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", ["t2", "t3"]);
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: B1,
        occurrence_date: "2026-12-08",
        status: "done",
        moves: 3,
      }),
      expect.anything(),
    );
  });

  it("only open tasks: an error moving tasks → the new block is deleted, ok: false", async () => {
    tables.tasks = fakeTable({
      data: [
        { id: "t1", done: true },
        { id: "t2", done: false },
      ],
    });
    tables.tasks.update = vi.fn(() => fakeTable({ error: { message: "x" } }));
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(result.ok).toBe(false);
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.eq).toHaveBeenCalledWith("id", NEW_BLOCK);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  describe("only open tasks and the project", () => {
    const moveRest = () =>
      moveOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-09", startMin: 600 }, scope: "rest" });
    beforeEach(() => {
      tables.tasks = fakeTable({ data: [{ id: "t1", done: true }, { id: "t2", done: false }] });
    });

    it.each([
      ["series", "project"],
      ["project", "project"],
      ["calendar", "calendar"],
    ])("a \"%s\" block → the new block in the same project as \"%s\"", async (original, copied) => {
      tables.project_blocks = fakeTable({ single: { project_id: PROJECT, origin: original } });
      expect(await moveRest()).toEqual({ ok: true, id: NEW_BLOCK });
      expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: NEW_BLOCK, p_project: PROJECT, p_origin: copied });
      // Before the tasks: a project task would link the new block itself as "calendar"
      expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(tables.tasks.update.mock.invocationCallOrder[0]);
    });

    it("without a project links nothing", async () => {
      expect((await moveRest()).ok).toBe(true);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("a link error → the new block is deleted, the tasks stay, ok: false", async () => {
      tables.project_blocks = fakeTable({ single: { project_id: PROJECT, origin: "series" } });
      rpc.mockResolvedValue({ data: null, error: { message: "x" } });
      expect((await moveRest()).ok).toBe(false);
      expect(tables.blocks.delete).toHaveBeenCalled();
      expect(tables.tasks.update).not.toHaveBeenCalled();
    });

    it("a project read error → nothing is created", async () => {
      tables.project_blocks = fakeTable({ error: { message: "x" } });
      expect((await moveRest()).ok).toBe(false);
      expect(tables.blocks.insert).not.toHaveBeenCalled();
    });
  });

  it("only open tasks with none done → rejected", async () => {
    tables.tasks = fakeTable({ data: [{ id: "t1", done: false }] });
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "rest",
    });
    expect(result.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("a slot yesterday → \"Wybierz termin w przyszłości.\"", async () => {
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-07", startMin: 600 },
      scope: "all",
    });
    expect(result).toEqual({ ok: false, message: "Wybierz termin w przyszłości." });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("the occurrence is already in the target slot (second click) → ok without changes", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-09", 600));
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
  it("a one-off block already moved (second click, old date) → ok without changes", async () => {
    loadOccurrence.mockImplementation(async (_s: unknown, _id: string, date: string) =>
      date === "2026-12-09" ? occurrence("2026-12-09", 600, false) : null,
    );
    const result = await moveOccurrence({
      blockId: B1,
      date: "2026-12-08",
      to: { date: "2026-12-09", startMin: 600 },
      scope: "all",
    });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});

describe("saveDaySummary", () => {
  it("2 statuses and 1 move → one upsert with 2 rows, one move", async () => {
    const result = await saveDaySummary({
      items: [
        { blockId: B1, date: "2026-12-07", status: "done" },
        { blockId: B2, date: "2026-12-08", status: "missed", reason: "no_time" },
        { blockId: B1, date: "2026-12-08", status: "move", to: { date: "2026-12-09", startMin: 600 } },
      ],
    });
    expect(result).toEqual({ ok: true });
    const rows = tables.block_statuses.upsert.mock.calls[0][0];
    expect(rows).toEqual([
      expect.objectContaining({ block_id: B1, occurrence_date: "2026-12-07", status: "done", reason: null }),
      expect.objectContaining({ block_id: B2, occurrence_date: "2026-12-08", status: "missed", reason: "no_time" }),
    ]);
    expect(changeOccurrence).toHaveBeenCalledTimes(1);
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ blockId: B1, scope: "this" }));
  });

  it("a move error → \"Zapisano 2 z 3. Spróbuj ponownie.\"", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "x" });
    const result = await saveDaySummary({
      items: [
        { blockId: B1, date: "2026-12-07", status: "done" },
        { blockId: B2, date: "2026-12-08", status: "missed" },
        { blockId: B1, date: "2026-12-08", status: "move", to: { date: "2026-12-09", startMin: 600 } },
      ],
    });
    expect(result).toEqual({ ok: false, message: "Zapisano 2 z 3. Spróbuj ponownie." });
  });

  it("moving only the open tasks again with the same id → no second block", async () => {
    tables.tasks = fakeTable({ data: [{ id: "t1", done: true }] });
    tables.blocks = fakeTable({ single: { id: NEW_BLOCK } });
    const rest = { blockId: B1, date: "2026-12-08", status: "move" as const, scope: "rest" as const, newId: NEW_BLOCK, to: { date: "2026-12-09", startMin: 600 } };
    expect(await saveDaySummary({ items: [rest] })).toEqual({ ok: true });
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("a move without a slot → rejected, nothing saved", async () => {
    const result = await saveDaySummary({
      items: [{ blockId: B1, date: "2026-12-08", status: "move" }],
    });
    expect(result.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});

const B3 = "b3000000-0000-4000-8000-000000000003";
const T1 = "71000000-0000-4000-8000-000000000001";
const T2 = "72000000-0000-4000-8000-000000000002";
const T3 = "73000000-0000-4000-8000-000000000003";
const task = (id: string, done: boolean) => ({
  id,
  title: `Zadanie ${id.slice(0, 2)}`,
  done,
  done_at: done ? "2026-12-08T09:00:00Z" : null,
  position: 0,
  due_date: "2026-12-08",
});
const NO_STATUS = { status: null, reason: null, decided_at: null, moves: 0, moved_at: null };

describe("finishBlock", () => {
  beforeEach(() => {
    tables.block_statuses = fakeTable({ single: NO_STATUS });
    tables.tasks = fakeTable({ data: [task(T1, true), task(T2, false), task(T3, false)] });
    // B3 = tomorrow's target block (a moved occurrence: key 12-09, day 12-10)
    loadOccurrence.mockImplementation(async (_s: unknown, id: string, date: string) =>
      id === B3 ? { ...occurrence("2026-12-10", 600), occurrence: { ...occurrence("2026-12-10", 600).occurrence, key: `${B3}:${date}`, blockId: B3 } } : occurrence("2026-12-08", 480),
    );
  });

  it("partial + move open tasks → the status, tasks to the target, data for the undo", async () => {
    const result = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "partial",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(result).toEqual({
      ok: true,
      moved: 2,
      undo: {
        status: { status: null, reason: null, decidedAt: null, moves: 0, movedAt: null },
        movedIds: [T2, T3],
        dueDate: "2026-12-08",
        deleted: [],
        pinned: null,
      },
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial" }), expect.anything());
    expect(tables.tasks.update).toHaveBeenCalledWith({ block_id: B3, occurrence_date: "2026-12-09", due_date: "2026-12-10" });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [T2, T3]);
  });

  it("remove from the plan → tasks deleted, full rows in undo", async () => {
    const result = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(result.ok && result.undo.deleted).toEqual([task(T2, false), task(T3, false)]);
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [T2, T3]);
  });

  it("a deleted project task → undo remembers the link", async () => {
    tables.tasks = fakeTable({ data: [{ ...task(T2, false), project_task_id: ZP }] });
    const result = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(tables.tasks.select).toHaveBeenCalledWith(expect.stringContaining("project_task_id"));
    expect(result.ok && result.undo.deleted[0].project_task_id).toBe(ZP);
  });

  it("a project task moved to a block without a project → undo remembers the block to unlink", async () => {
    const finishWithMove = () =>
      finishBlock({ blockId: B1, date: "2026-12-08", status: "partial", rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } } });
    tables.tasks = fakeTable({ data: [{ ...task(T2, false), project_task_id: ZP }] });
    const withoutProject = await finishWithMove();
    expect(withoutProject.ok && withoutProject.undo.pinned).toBe(B3);
    // The target already has a project: it keeps it
    tables.project_blocks = fakeTable({ single: { block_id: B3 } });
    const withProject = await finishWithMove();
    expect(withProject.ok && withProject.undo.pinned).toBeNull();
  });

  it("the target's project unknown (read error) → nothing saved", async () => {
    tables.tasks = fakeTable({ data: [{ ...task(T2, false), project_task_id: ZP }] });
    tables.project_blocks = fakeTable({ error: { message: "x" } });
    const result = await finishBlock({ blockId: B1, date: "2026-12-08", status: "partial", rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } } });
    expect(result.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
    expect(tables.tasks.update).not.toHaveBeenCalled();
  });

  it("the block has not started yet → error, tasks untouched", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-08", 840));
    const result = await finishBlock({ blockId: B1, date: "2026-12-08", status: "done", rest: { kind: "delete" } });
    expect(result).toEqual({ ok: false, message: "Ten blok jeszcze się nie zaczął." });
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("the target is the same occurrence or someone else's block → rejected", async () => {
    const toItself = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "done",
      rest: { kind: "move", to: { blockId: B1, date: "2026-12-08" } },
    });
    expect(toItself.ok).toBe(false);
    loadOccurrence.mockImplementation(async (_s: unknown, id: string) => (id === B3 ? null : occurrence("2026-12-08", 480)));
    const foreign = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "done",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(foreign.ok).toBe(false);
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });

  it("an error moving tasks → the status goes back to the previous one", async () => {
    tables.tasks.update = vi.fn(() => fakeTable({ error: { message: "x" } }));
    const result = await finishBlock({
      blockId: B1,
      date: "2026-12-08",
      status: "partial",
      rest: { kind: "move", to: { blockId: B3, date: "2026-12-09" } },
    });
    expect(result.ok).toBe(false);
    expect(tables.block_statuses.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: null, decided_at: null }),
      expect.anything(),
    );
  });
});

describe("undoFinishBlock", () => {
  it("restores the status, moves the tasks back and inserts the deleted ones with the same id", async () => {
    const result = await undoFinishBlock({
      blockId: B1,
      date: "2026-12-08",
      undo: {
        status: { status: "missed", reason: "tired", decidedAt: "2026-12-08T09:00:00Z", moves: 1, movedAt: null },
        movedIds: [T2],
        dueDate: "2026-12-08",
        deleted: [task(T3, false)],
      },
    });
    expect(result).toEqual({ ok: true });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "missed", reason: "tired", decided_at: "2026-12-08T09:00:00Z" }),
      expect.anything(),
    );
    expect(tables.tasks.update).toHaveBeenCalledWith({ block_id: B1, occurrence_date: "2026-12-08", due_date: "2026-12-08" });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      { ...task(T3, false), user_id: "u1", block_id: B1, occurrence_date: "2026-12-08" },
    ]);
  });

  it("a task from the client comes back as open, and a bad title rejects everything", async () => {
    const undo = { status: null, movedIds: [], dueDate: "2026-12-08", deleted: [task(T3, true)] };
    expect(await undoFinishBlock({ blockId: B1, date: "2026-12-08", undo })).toEqual({ ok: true });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ id: T3, done: false, done_at: null }),
    ]);
    tables.tasks.insert.mockClear();
    const invalid = { ...undo, deleted: [{ ...task(T3, false), title: "x".repeat(201) }] };
    expect((await undoFinishBlock({ blockId: B1, date: "2026-12-08", undo: invalid })).ok).toBe(false);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });
});

describe("undoFinishBlock: project", () => {
  const runUndo = (undo: Partial<Parameters<typeof undoFinishBlock>[0]["undo"]>) =>
    undoFinishBlock({ blockId: B1, date: "2026-12-08", undo: { status: null, movedIds: [], dueDate: "2026-12-08", deleted: [], ...undo } });

  it("a deleted task comes back with its link, a linked block stays linked", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    expect(await runUndo({ deleted: [{ ...task(T3, false), project_task_id: ZP }] })).toEqual({ ok: true });
    expect(tables.tasks.insert).toHaveBeenCalledWith([expect.objectContaining({ id: T3, project_task_id: ZP })]);
    expect(tables.project_blocks.delete).not.toHaveBeenCalled();
  });

  it("unlinks a target linked by the moved task, but not a block whose project was chosen later", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    expect(await runUndo({ movedIds: [T2], pinned: B3 })).toEqual({ ok: true });
    expect(tables.project_blocks.delete).toHaveBeenCalled();
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B3]);
    expect(tables.project_blocks.eq).toHaveBeenCalledWith("origin", "calendar");
  });

  it("a block unlinked by hand earlier stays without a project although the project task comes back", async () => {
    expect(await runUndo({ deleted: [{ ...task(T3, false), project_task_id: ZP }] })).toEqual({ ok: true });
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B1]);
  });

  it("an unlink error is visible", async () => {
    tables.project_blocks = fakeTable({ single: { block_id: B1 } });
    tables.project_blocks.delete = vi.fn(() => fakeTable({ error: { message: "x" } }));
    expect((await runUndo({ movedIds: [T2], pinned: B3 })).ok).toBe(false);
  });
});

describe("extendOccurrence", () => {
  it("+15 min only for this occurrence, undo = the previous slot", async () => {
    const result = await extendOccurrence({ blockId: B1, date: "2026-12-08" });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-08",
      scope: "this",
      patch: { durationMin: 75 },
    });
    expect(result).toEqual({ ok: true, undo: { date: "2026-12-08", startMin: 480, durationMin: 60 } });
  });

  it("a change error (such as midnight) → the same message", async () => {
    changeOccurrence.mockResolvedValue({ ok: false, message: "Blok nie może przechodzić przez północ." });
    expect(await extendOccurrence({ blockId: B1, date: "2026-12-08" })).toEqual({
      ok: false,
      message: "Blok nie może przechodzić przez północ.",
    });
  });
});

describe("restoreOccurrence", () => {
  it("a one-off block moved to tomorrow → comes back (also into the past), the status under the old key", async () => {
    loadOccurrence.mockResolvedValue(occurrence("2026-12-09", 600, false));
    const result = await restoreOccurrence({
      blockId: B1,
      date: "2026-12-09",
      to: { date: "2026-12-07", startMin: 480, durationMin: 60 },
      status: { status: "missed", reason: null, decidedAt: "2026-12-07T10:00:00Z", moves: 0, movedAt: null },
    });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: B1,
      date: "2026-12-09",
      scope: "this",
      patch: { date: "2026-12-07", startMin: 480, durationMin: 60 },
      undo: true,
    });
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ occurrence_date: "2026-12-07", status: "missed", moves: 0 }),
      expect.anything(),
    );
    expect(tables.block_statuses.delete).toHaveBeenCalled();
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("occurrence_date", "2026-12-09");
    // The project stays as it is
    expect(from).not.toHaveBeenCalledWith("project_blocks");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a one-off block that is back already (second try) → only the status", async () => {
    loadOccurrence.mockImplementation(async (_s: unknown, _id: string, date: string) => (date === "2026-12-07" ? occurrence("2026-12-07", 480, false) : null));
    const result = await restoreOccurrence({ blockId: B1, date: "2026-12-09", to: { date: "2026-12-07", startMin: 480, durationMin: 60 }, status: null });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).toHaveBeenCalledWith(expect.objectContaining({ occurrence_date: "2026-12-07" }), expect.anything());
  });

  it("the same slot, no status → changes nothing", async () => {
    const result = await restoreOccurrence({ blockId: B1, date: "2026-12-08", to: { date: "2026-12-08", startMin: 480, durationMin: 60 } });
    expect(result).toEqual({ ok: true });
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(tables.block_statuses.upsert).not.toHaveBeenCalled();
  });
});

describe("undoMovedRest", () => {
  const input = { blockId: B1, date: "2026-12-08", newId: NEW_BLOCK, dueDate: "2026-12-08", status: null };

  it("takes every task of the new block back, then deletes the block", async () => {
    tables.tasks = fakeTable({ data: [{ id: T1 }, { id: T2 }] });
    expect(await undoMovedRest(input)).toEqual({ ok: true });
    expect(tables.tasks.update).toHaveBeenCalledWith({ block_id: B1, occurrence_date: "2026-12-08", due_date: "2026-12-08" });
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [T1, T2]);
    expect(tables.blocks.delete).toHaveBeenCalled();
  });

  it("the tasks could not be read → the block stays, because deleting it would delete them", async () => {
    tables.tasks = fakeTable({ error: { message: "x" } });
    expect((await undoMovedRest(input)).ok).toBe(false);
    expect(tables.blocks.delete).not.toHaveBeenCalled();
  });
});

describe("insertFromTemplate", () => {
  it("one-off blocks today at the same times, without tasks; returns ids", async () => {
    tables.blocks = fakeTable({ data: [{ id: NEW_BLOCK }, { id: B3 }] });
    loadOccurrence.mockImplementation(async (_s: unknown, id: string, date: string) =>
      id === B2 ? { ...occurrence(date, 900), occurrence: { ...occurrence(date, 900).occurrence, title: "Bieg", categoryId: null } } : occurrence(date, 480),
    );
    const result = await insertFromTemplate({
      items: [
        { blockId: B1, date: "2026-12-01" },
        { blockId: B2, date: "2026-12-01" },
      ],
    });
    expect(result).toEqual({ ok: true, ids: [NEW_BLOCK, B3] });
    expect(tables.blocks.insert).toHaveBeenCalledWith([
      expect.objectContaining({ title: "Nauka", start_local: "2026-12-08T08:00:00", recurrence: null, duration_min: 60 }),
      expect.objectContaining({ title: "Bieg", category_id: null, start_local: "2026-12-08T15:00:00" }),
    ]);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });

  it("no occurrence → ok: false, nothing inserted", async () => {
    loadOccurrence.mockResolvedValue(null);
    const result = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }] });
    expect(result.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("copies a live project in progress or planned as \"calendar\" to the right block", async () => {
    tables.project_blocks = fakeTable({ data: [{ block_id: B2, project_id: PROJECT }] });
    tables.blocks = fakeTable({ data: [{ id: NEW_BLOCK }, { id: B3 }] });
    const result = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }, { blockId: B2, date: "2026-12-01" }] });
    expect(result.ok).toBe(true);
    expect(tables.project_blocks.in).toHaveBeenCalledWith("block_id", [B1, B2]);
    expect(tables.project_blocks.is).toHaveBeenCalledWith("projects.deleted_at", null);
    expect(tables.project_blocks.in).toHaveBeenCalledWith("projects.status", ["wip", "plan"]);
    const inserted = tables.blocks.insert.mock.calls[0][0];
    expect(tables.project_blocks.insert).toHaveBeenCalledWith([
      { block_id: inserted[1].id, user_id: "u1", project_id: PROJECT, origin: "calendar" },
    ]);
  });

  it("a link error → the inserted blocks are deleted, ok: false", async () => {
    tables.project_blocks = fakeTable({ data: [{ block_id: B1, project_id: PROJECT }] });
    tables.project_blocks.insert = vi.fn(() => fakeTable({ error: { message: "x" } }));
    tables.blocks = fakeTable({ data: [{ id: NEW_BLOCK }] });
    const result = await insertFromTemplate({ items: [{ blockId: B1, date: "2026-12-01" }] });
    expect(result.ok).toBe(false);
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.in).toHaveBeenCalledWith("id", [tables.blocks.insert.mock.calls[0][0][0].id]);
  });
});
