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

import { changeOccurrence, createBlock, loadMoveBusy } from "./actions";
import { expandOccurrences } from "./occurrences";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const BLOCK_ID = "b1000000-0000-4000-8000-000000000001";
const PROJECT_ID = "a1000000-0000-4000-8000-000000000001";

const input = {
  title: "Nauka",
  categoryId: null,
  date: "2026-11-17", // Tuesday
  startMin: 480,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};

// A daily series from 1 November
const block = {
  id: "b1000000-0000-4000-8000-000000000001",
  user_id: "u1",
  title: "Nauka",
  category_id: null,
  note: null,
  start_local: "2026-11-01T08:00:00",
  duration_min: 60,
  timezone: "Europe/Warsaw",
  recurrence: { freq: "daily" },
  remind: true,
  created_at: null,
  updated_at: null,
};

let tables: Record<string, ReturnType<typeof fakeTable>>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  tables = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw" } }),
    categories: fakeTable({
      data: [],
      single: { id: "c1000000-0000-4000-8000-000000000001", is_system: false },
    }),
    blocks: fakeTable({
      data: [{ id: "b1000000-0000-4000-8000-000000000001" }],
      single: { id: "b1000000-0000-4000-8000-000000000001" },
    }),
    tasks: fakeTable(),
    block_exceptions: fakeTable({ data: [] }),
    block_statuses: fakeTable(),
    projects: fakeTable({ single: { id: PROJECT_ID } }),
  };
  from.mockImplementation((name: string) => tables[name]);
  rpc.mockResolvedValue({ data: "new", error: null });
});

describe("createBlock", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createBlock(input)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("until before the start date → ok: false, no insert", async () => {
    const result = await createBlock({
      ...input,
      recurrence: { freq: "daily", until: "2026-11-16" },
    });
    expect(result).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("an empty title or too short a duration → ok: false, no insert", async () => {
    expect((await createBlock({ ...input, title: "  " })).ok).toBe(false);
    expect((await createBlock({ ...input, durationMin: 10 })).ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("a system category → ok: false, no insert", async () => {
    tables.categories = fakeTable({
      single: { id: "c1000000-0000-4000-8000-000000000001", is_system: true },
    });
    const result = await createBlock({
      ...input,
      categoryId: "c1000000-0000-4000-8000-000000000001",
    });
    expect(result.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("a valid block → insert with the profile time zone, revalidate", async () => {
    tables.profiles = fakeTable({ single: { timezone: "Europe/Berlin" } });
    const result = await createBlock(input);
    expect(result).toEqual({ ok: true, id: "b1000000-0000-4000-8000-000000000001" });
    expect(tables.blocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        title: "Nauka",
        start_local: "2026-11-17T08:00:00",
        duration_min: 60,
        timezone: "Europe/Berlin",
        recurrence: null,
        note: null,
        remind: true,
      }),
    );
    for (const route of ["/kalendarz", "/dzis", "/nawyki", "/nauka", "/nauka/kursy", "/projekty"])
      expect(revalidatePath).toHaveBeenCalledWith(route);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
  });

  it("a save error → message", async () => {
    tables.blocks = fakeTable({ error: { message: "boom" } });
    expect(await createBlock(input)).toEqual({ ok: false, message: SAVE_ERROR });
  });

  it("weekdays starting on a Saturday begin on the next Monday", async () => {
    await createBlock({
      ...input,
      date: "2026-11-21", // Saturday
      recurrence: { freq: "weekdays" },
      tasks: ["A"],
    });
    expect(tables.blocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ start_local: "2026-11-23T08:00:00" }),
    );
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        occurrence_date: "2026-11-23",
        due_date: "2026-11-23",
      }),
    ]);
  });

  it("tasks: ['A','B'] inserts 2 tasks with occurrence_date = date", async () => {
    await createBlock({ ...input, tasks: ["A", "B"] });
    expect(tables.tasks.insert).toHaveBeenCalledWith([
      expect.objectContaining({
        user_id: "u1",
        title: "A",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-17",
      }),
      expect.objectContaining({
        user_id: "u1",
        title: "B",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-17",
      }),
    ]);
  });

  it("project → the block is linked with the given origin; only projects in progress or planned and outside the Trash", async () => {
    const result = await createBlock({ ...input, project: { id: PROJECT_ID, origin: "project" } });
    expect(result.ok).toBe(true);
    expect(tables.projects.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.projects.in).toHaveBeenCalledWith("status", ["wip", "plan"]);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: BLOCK_ID, p_project: PROJECT_ID, p_origin: "project" });
  });

  it("without a project the links stay untouched", async () => {
    await createBlock(input);
    await createBlock({ ...input, project: null });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("someone else's, a deleted or a finished project → error, no insert", async () => {
    tables.projects = fakeTable({ single: null });
    const result = await createBlock({ ...input, project: { id: PROJECT_ID, origin: "calendar" } });
    expect(result).toEqual({ ok: false, message: "Wybierz inny projekt." });
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("the \"series\" origin is rejected when creating", async () => {
    const result = await createBlock({ ...input, project: { id: PROJECT_ID, origin: "series" as never } });
    expect(result.ok).toBe(false);
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("an error linking the project → the block is deleted, message", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const result = await createBlock({ ...input, project: { id: PROJECT_ID, origin: "calendar" } });
    expect(result).toEqual({ ok: false, message: SAVE_ERROR });
    expect(tables.blocks.delete).toHaveBeenCalled();
    expect(tables.blocks.eq).toHaveBeenCalledWith("id", BLOCK_ID);
  });
});

describe("changeOccurrence: project", () => {
  const change = (scope: "this" | "following" | "all", project: { id: string; origin: "series" | "project" | "calendar" } | null | undefined) =>
    changeOccurrence({ blockId: BLOCK_ID, date: "2026-11-10", scope, patch: { title: "Inny", ...(project === undefined ? {} : { project }) } });

  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: block.id }], single: block });
  });

  it("all → linked with the origin, then the block is changed", async () => {
    expect((await change("all", { id: PROJECT_ID, origin: "series" })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: BLOCK_ID, p_project: PROJECT_ID, p_origin: "series" });
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(tables.blocks.update.mock.invocationCallOrder[0]);
    expect(tables.blocks.update.mock.calls[0][0]).not.toHaveProperty("project");
  });

  it("project: null unlinks", async () => {
    expect((await change("all", null)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("set_block_project", { p_block: BLOCK_ID, p_project: null, p_origin: null });
  });

  it("changing other fields leaves the project alone", async () => {
    expect((await change("all", undefined)).ok).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a linking error → block and tasks untouched, so a retry does not move the series twice", async () => {
    tables.blocks = fakeTable({ data: [{ id: block.id }], single: { ...block, recurrence: { freq: "weekly" }, start_local: "2026-12-07T08:00:00" } });
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const result = await changeOccurrence({
      blockId: BLOCK_ID,
      date: "2026-12-14",
      scope: "all",
      patch: { date: "2026-12-21", project: { id: PROJECT_ID, origin: "calendar" } },
    });
    expect(result).toEqual({ ok: false, message: SAVE_ERROR });
    expect(rpc).toHaveBeenCalledOnce();
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("repetition ending before it starts → the project is untouched", async () => {
    const result = await changeOccurrence({
      blockId: BLOCK_ID,
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "daily", until: "2026-10-01" }, project: { id: PROJECT_ID, origin: "calendar" } },
    });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an error reading the project → the plain save error, no changes (also when creating)", async () => {
    tables.projects = fakeTable({ error: { message: "x" } });
    expect(await change("all", { id: PROJECT_ID, origin: "calendar" })).toEqual({ ok: false, message: SAVE_ERROR });
    expect(await createBlock({ ...input, project: { id: PROJECT_ID, origin: "calendar" } })).toEqual({ ok: false, message: SAVE_ERROR });
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(tables.blocks.insert).not.toHaveBeenCalled();
  });

  it("this and following → the project goes into the series split, without a separate save", async () => {
    const project = { id: PROJECT_ID, origin: "calendar" as const };
    await change("following", project);
    await change("following", null);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "split_block_series", expect.objectContaining({ p_patch: { title: "Inny", project } }));
    expect(rpc).toHaveBeenNthCalledWith(2, "split_block_series", expect.objectContaining({ p_patch: { title: "Inny", project: null } }));
  });

  it("only this occurrence of a series → the project is skipped", async () => {
    expect((await change("this", { id: PROJECT_ID, origin: "calendar" })).ok).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("someone else's or a deleted project → error, nothing saved", async () => {
    tables.projects = fakeTable({ single: null });
    expect(await change("all", { id: PROJECT_ID, origin: "calendar" })).toEqual({ ok: false, message: "Wybierz inny projekt." });
    expect(tables.projects.is).toHaveBeenCalledWith("deleted_at", null);
    expect(tables.blocks.update).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("changeOccurrence", () => {
  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: block.id }], single: block });
  });

  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(
      changeOccurrence({
        blockId: "b1000000-0000-4000-8000-000000000001",
        date: "2026-11-10",
        scope: "this",
        delete: true,
      }),
    ).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("this + a title change → upserts an exception", async () => {
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { title: "Inny" },
    });
    expect(result.ok).toBe(true);
    expect(tables.block_exceptions.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
        kind: "modified",
        new_title: "Inny",
      }),
      expect.anything(),
    );
  });

  it("this + values equal to the series (a change undone) → the exception is deleted, tasks on the original day", async () => {
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { title: "Nauka", startMin: 480, durationMin: 60 },
    });
    expect(result.ok).toBe(true);
    expect(tables.block_exceptions.upsert).not.toHaveBeenCalled();
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.eq).toHaveBeenCalledWith("occurrence_date", "2026-11-10");
    expect(tables.tasks.update).toHaveBeenCalledWith({ due_date: "2026-11-10" });
  });

  it("following in the middle of a series → rpc split_block_series", async () => {
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "following",
      patch: { title: "Inny" },
    });
    expect(result.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("split_block_series", {
      p_block_id: "b1000000-0000-4000-8000-000000000001",
      p_from: "2026-11-10",
      p_patch: { title: "Inny" },
      p_delete: false,
    });
  });

  it("this + delete: when the cancellation fails, the tasks stay", async () => {
    tables.block_exceptions = fakeTable({ error: { message: "x" } });
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(result.ok).toBe(false);
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("this + delete → a cancelled exception and the tasks deleted", async () => {
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(result.ok).toBe(true);
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.eq).toHaveBeenCalledWith(
      "occurrence_date",
      "2026-11-10",
    );
    expect(tables.tasks.update).not.toHaveBeenCalled();
    expect(tables.block_exceptions.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
        kind: "cancelled",
      }),
      expect.anything(),
    );
  });

  it("all + delete → the block goes to the Trash; discard → deleted at once", async () => {
    const removal = { blockId: "b1000000-0000-4000-8000-000000000001", date: "2026-11-10", scope: "all" as const, delete: true };
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await changeOccurrence(removal)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("trash_block", { p_id: removal.blockId });
    expect(tables.blocks.delete).not.toHaveBeenCalled();
    await changeOccurrence({ ...removal, discard: true });
    expect(tables.blocks.delete).toHaveBeenCalled();
  });

  it("the result says where the edited occurrence is now", async () => {
    const blockId = "b1000000-0000-4000-8000-000000000001";
    const change = (date: string, patch: object, o = {}) => {
      tables.blocks = fakeTable({ data: [{ id: blockId }], single: { ...block, recurrence: { freq: "weekly" }, start_local: "2026-11-03T08:00:00", ...o } });
      return changeOccurrence({ blockId, date, scope: "all", patch });
    };
    // A Tuesday series moved to Wednesdays
    expect(await change("2026-11-10", { date: "2026-11-11" })).toEqual({ ok: true, date: "2026-11-11" });
    // A series without repetition becomes a block on the day it started
    expect(await change("2026-11-10", { recurrence: null })).toEqual({ ok: true, date: "2026-11-03" });
    // The pattern has no such day: the nearest day of the new series
    expect(await change("2026-11-10", { recurrence: { freq: "custom", byWeekday: [5] } })).toEqual({ ok: true, date: "2026-11-13" });
    // A one-off Saturday block turned into weekdays
    expect(await change("2026-11-21", { recurrence: { freq: "weekdays" } }, { recurrence: null, start_local: "2026-11-21T08:00:00" })).toEqual({ ok: true, date: "2026-11-23" });
    expect(await change("2026-11-10", { title: "Inny" })).toEqual({ ok: true });
  });

  it("all with a new weekdays repetition normalizes the start date", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: { ...block, start_local: "2026-11-21T08:00:00" },
    });
    await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-21",
      scope: "all",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(tables.blocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        recurrence: { freq: "weekdays" },
        start_local: "2026-11-23T08:00:00",
      }),
    );
  });

  it("a result that crosses midnight → ok: false, nothing saved", async () => {
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "this",
      patch: { startMin: 1400, durationMin: 60 },
    });
    expect(result.ok).toBe(false);
    expect(tables.block_exceptions.upsert).not.toHaveBeenCalled();
  });

  it("following with new weekdays from a Saturday → rejected, no rpc", async () => {
    // 2026-11-14 is a Saturday
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-14",
      scope: "following",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(result).toEqual({
      ok: false,
      message: "Nowe powtarzanie musi obejmować ten dzień.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("all with a changed repetition deletes tasks outside the new series", async () => {
    tables.tasks = fakeTable({
      data: [
        {
          id: "f1000000-0000-4000-8000-000000000001",
          occurrence_date: "2026-11-10",
        }, // Tuesday
        {
          id: "f2000000-0000-4000-8000-000000000002",
          occurrence_date: "2026-11-14",
        }, // Saturday
      ],
    });
    await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "weekdays" } },
    });
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.update).not.toHaveBeenCalled();
    expect(tables.tasks.in).toHaveBeenCalledWith("id", [
      "f2000000-0000-4000-8000-000000000002",
    ]);
  });

  it("a one-off block moved to another day → its tasks go with it, delete not called", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: { ...block, recurrence: null, start_local: "2026-11-10T08:00:00" },
    });
    tables.tasks = fakeTable({
      data: [
        {
          id: "f1000000-0000-4000-8000-000000000001",
          occurrence_date: "2026-11-10",
        },
      ],
    });
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(result.ok).toBe(true);
    expect(tables.tasks.update).toHaveBeenCalledWith({
      occurrence_date: "2026-11-12",
      due_date: "2026-11-12",
    });
    expect(tables.tasks.eq).toHaveBeenCalledWith("block_id", block.id);
    expect(tables.tasks.delete).not.toHaveBeenCalled();
  });

  it("changing a block nobody can see (0 rows) → ok: false", async () => {
    tables.blocks = fakeTable({ data: [], single: block });
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "all",
      patch: { title: "X" },
    });
    expect(result.ok).toBe(false);
  });

  it("an impossible date or a bad id → ok: false", async () => {
    expect(
      (
        await changeOccurrence({
          blockId: "b1000000-0000-4000-8000-000000000001",
          date: "2026-13-45",
          scope: "this",
          delete: true,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await changeOccurrence({
          blockId: "b1",
          date: "2026-11-10",
          scope: "this",
          delete: true,
        })
      ).ok,
    ).toBe(false);
  });

  it("a missing block → ok: false", async () => {
    tables.blocks = fakeTable({ data: null, single: null });
    const result = await changeOccurrence({
      blockId: "e0000000-0000-4000-8000-000000000000",
      date: "2026-11-10",
      scope: "this",
      delete: true,
    });
    expect(result.ok).toBe(false);
  });

  it("an rpc error → message", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await changeOccurrence({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      scope: "following",
      delete: true,
    });
    expect(result).toEqual({ ok: false, message: SAVE_ERROR });
  });
  it("all with a day change in a daily series → error, nothing saved", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-11" },
    });
    expect(result).toEqual({
      ok: false,
      message:
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
    });
    expect(tables.blocks.update).not.toHaveBeenCalled();
  });

  it("all with a day change in a custom series rotates the weekdays", async () => {
    // Mon + Wed from Mon 2026-11-02; Wed 11 Nov → Thu 12 Nov (+1)
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: {
        ...block,
        start_local: "2026-11-02T08:00:00",
        recurrence: { freq: "custom", byWeekday: [1, 3] },
      },
    });
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-11",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(result.ok).toBe(true);
    expect(tables.blocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "custom", byWeekday: [2, 4] },
      }),
    );
  });

  it("all with a day change in a weekly series moves the start, repetition unchanged", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: {
        ...block,
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "weekly" },
      },
    });
    await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    const changes = tables.blocks.update.mock.calls[0][0];
    expect(changes.start_local).toBe("2026-11-05T08:00:00");
    expect(changes.recurrence).toBeUndefined();
  });

  it("moving a series deletes exceptions on days outside the new pattern", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: {
        ...block,
        start_local: "2026-11-03T08:00:00",
        recurrence: { freq: "weekly" },
      },
    });
    // Exceptions on Tuesdays (the old day); after the move to Thursday none of them matches
    tables.block_exceptions = fakeTable({
      data: [
        { block_id: block.id, occurrence_date: "2026-11-17", kind: "cancelled" },
        { block_id: block.id, occurrence_date: "2026-11-24", kind: "modified" },
      ],
    });
    await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.in).toHaveBeenCalledWith("occurrence_date", [
      "2026-11-17",
      "2026-11-24",
    ]);
  });

  it("this with another day moves the due date of the occurrence's tasks to the new day", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "this",
      patch: { date: "2026-11-16" },
    });
    expect(result.ok).toBe(true);
    expect(tables.tasks.update).toHaveBeenCalledWith({
      due_date: "2026-11-16",
    });
    expect(tables.tasks.eq).toHaveBeenCalledWith("block_id", block.id);
    expect(tables.tasks.eq).toHaveBeenCalledWith(
      "occurrence_date",
      "2026-11-10",
    );
  });

  it("following with until before the split day → error, no rpc", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "following",
      patch: { recurrence: { freq: "daily", until: "2026-11-09" } },
    });
    expect(result).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("all with until before the series start → error, nothing saved", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "all",
      patch: { recurrence: { freq: "daily", until: "2026-10-31" } },
    });
    expect(result).toEqual({
      ok: false,
      message: "Koniec powtarzania nie może być przed początkiem.",
    });
    expect(tables.blocks.update).not.toHaveBeenCalled();
  });

  it("following with a day change on a middle occurrence → error, no rpc", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-10",
      scope: "following",
      patch: { date: "2026-11-11" },
    });
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("all turning a series into a one-off block deletes every exception (the block stays visible)", async () => {
    // A Tuesday series from 3 Nov with 24 Nov cancelled. Edited from 17 Nov: no repetition, day 24 Nov, "all".
    const series = {
      ...block,
      start_local: "2026-11-03T08:00:00",
      recurrence: { freq: "weekly" },
    };
    tables.blocks = fakeTable({ data: [{ id: block.id }], single: series });
    const cancellation = {
      block_id: block.id,
      user_id: "u1",
      occurrence_date: "2026-11-24",
      kind: "cancelled",
      new_start_local: null,
      new_duration_min: null,
      new_title: null,
      trip_id: null,
    };
    tables.block_exceptions = fakeTable({ data: [cancellation] });
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-11-17",
      scope: "all",
      patch: { date: "2026-11-24", recurrence: null },
    });
    expect(result.ok).toBe(true);
    const changes = tables.blocks.update.mock.calls[0][0];
    expect(changes).toEqual(
      expect.objectContaining({
        recurrence: null,
        start_local: "2026-11-24T08:00:00",
      }),
    );
    expect(tables.block_exceptions.delete).toHaveBeenCalled();
    expect(tables.block_exceptions.eq).toHaveBeenCalledWith(
      "block_id",
      block.id,
    );
    expect(tables.block_exceptions.in).not.toHaveBeenCalled();
    // Without exceptions the one-off block is visible on 24 Nov (the old cancellation would hide it)
    const afterSave = { ...series, ...changes };
    expect(
      expandOccurrences([afterSave], [], "2026-11-24", "2026-11-24"),
    ).toHaveLength(1);
    expect(
      expandOccurrences([afterSave], [cancellation], "2026-11-24", "2026-11-24"),
    ).toHaveLength(0);
  });
});

describe("changeOccurrence — statuses follow the block", () => {
  beforeEach(() => {
    tables.blocks = fakeTable({ data: [{ id: block.id }], single: block });
  });

  it("splitting a series from 10 Dec → statuses from 10 Dec move to the new series", async () => {
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-12-10",
      scope: "following",
      patch: { title: "Inny" },
    });
    expect(result.ok).toBe(true);
    expect(tables.block_statuses.update).toHaveBeenCalledWith({ block_id: "new" });
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("block_id", block.id);
    expect(tables.block_statuses.gte).toHaveBeenCalledWith("occurrence_date", "2026-12-10");
  });

  it("a one-off block moved from 8 Dec to 9 Dec → the status is stored under the new date", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: { ...block, recurrence: null, start_local: "2026-12-08T08:00:00" },
    });
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09", startMin: 600 },
    });
    expect(result.ok).toBe(true);
    expect(tables.block_statuses.update).toHaveBeenCalledWith({ occurrence_date: "2026-12-09" });
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("block_id", block.id);
    expect(tables.block_statuses.eq).toHaveBeenCalledWith("occurrence_date", "2026-12-08");
  });

  it("an error moving the status does not break the calendar change", async () => {
    tables.blocks = fakeTable({
      data: [{ id: block.id }],
      single: { ...block, recurrence: null, start_local: "2026-12-08T08:00:00" },
    });
    tables.block_statuses = fakeTable({ error: { message: "x" } });
    const result = await changeOccurrence({
      blockId: block.id,
      date: "2026-12-08",
      scope: "this",
      patch: { date: "2026-12-09" },
    });
    expect(result).toMatchObject({ ok: true });
  });
});

describe("changeOccurrence — counting what is put off", () => {
  const oneOff = { ...block, recurrence: null, start_local: "2026-12-08T08:00:00" };
  const weekly = { ...block, recurrence: { freq: "weekly" }, start_local: "2026-12-01T08:00:00" };
  const move = async (single: object, input: Omit<Parameters<typeof changeOccurrence>[0], "blockId" | "date">, moves: number | null = 2) => {
    tables.blocks = fakeTable({ data: [{ id: block.id }], single });
    tables.block_statuses = fakeTable({ single: moves === null ? null : { moves } });
    expect((await changeOccurrence({ blockId: block.id, date: "2026-12-08", ...input })).ok).toBe(true);
    return { counted: tables.block_statuses.upsert.mock.calls.map((args: unknown[]) => args[0]), updated: tables.block_statuses.update.mock.calls.map((args: object[]) => args[0]).filter((x: object) => "moves" in x) };
  };
  const row = (occurrence_date: string, moves: number) => ({ block_id: block.id, user_id: "u1", occurrence_date, moves, moved_at: expect.any(String) });

  it("a one-off block or one day of a series on a later day adds one, and leaves the status alone", async () => {
    // Exactly these columns: a status in the row would overwrite the decision
    expect(await move(oneOff, { scope: "all", patch: { date: "2026-12-10" } })).toEqual({ counted: [row("2026-12-10", 3)], updated: [] });
    expect(await move(weekly, { scope: "this", patch: { date: "2026-12-10" } }, null)).toEqual({ counted: [row("2026-12-08", 1)], updated: [] });
  });

  it.each([
    ["an earlier day", oneOff, { scope: "all" as const, patch: { date: "2026-12-07" } }],
    ["another hour", oneOff, { scope: "all" as const, patch: { date: "2026-12-08", startMin: 600 } }],
    ["a whole series", weekly, { scope: "all" as const, patch: { date: "2026-12-10" } }],
    ["a block that becomes a series", oneOff, { scope: "all" as const, patch: { date: "2026-12-10", recurrence: { freq: "weekly" as const } } }],
    ["an undo to a later day", oneOff, { scope: "all" as const, patch: { date: "2026-12-10" }, undo: true }],
  ])("%s does not count", async (_, single, input) => {
    expect(await move(single, input)).toEqual({ counted: [], updated: [] });
  });

  it("an undo takes one back, never below zero", async () => {
    const undo = { scope: "all" as const, patch: { date: "2026-12-07" }, undo: true };
    expect(await move(oneOff, undo)).toEqual({ counted: [], updated: [{ moves: 1 }] });
    expect(await move(oneOff, undo, 0)).toEqual({ counted: [], updated: [] });
  });
});

describe("loadMoveBusy", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the time of a skipped workout is free in the suggestions", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
    const session = (id: string, start: string, skipped: boolean) => ({
      id,
      user_id: "u1",
      type: "gym",
      title: "Push",
      start_local: start,
      end_local: null,
      completed: false,
      show_in_calendar: true,
      template_id: null,
      template_date: null,
      note: null,
      difficulty: null,
      draft: false,
      skipped_at: skipped ? "2026-11-17T09:00:00Z" : null,
      skip_reason: null,
      started_at: null,
    });
    tables.sport_sessions = fakeTable({
      data: [session("s1", "2026-11-17T08:00:00", true), session("s2", "2026-11-18T08:00:00", false)],
    });
    tables.blocks = fakeTable({ data: [] });
    tables.runs = fakeTable({ data: [] });
    tables.activities = fakeTable({ data: [] });
    tables.workout_templates = fakeTable({ data: [] });
    tables.workout_template_items = fakeTable({ data: [] });
    tables.template_skips = fakeTable({ data: [] });
    expect(await loadMoveBusy("x")).toEqual({
      ok: true,
      busy: [{ title: "Push", day: "2026-11-18", startMin: 480, endMin: 570 }],
    });
    expect(await loadMoveBusy(null, "2026-11-19")).toEqual({ ok: true, busy: [expect.objectContaining({ title: "Push", day: "2026-11-18" })] });
    expect(await loadMoveBusy(null, "2026-12-30")).toEqual({ ok: true, busy: [] });
    expect(await loadMoveBusy("s:s2", "2026-11-18")).toEqual({ ok: true, busy: [] });
    expect(await loadMoveBusy(null, "tomorrow")).toEqual({ ok: false });
  });
});
