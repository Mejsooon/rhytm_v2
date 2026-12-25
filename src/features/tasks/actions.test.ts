import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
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

import {
  addTask,
  deleteTask,
  renameTask,
  toggleTask,
} from "./actions";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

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
    tasks: fakeTable({
      data: [{ id: "f1000000-0000-4000-8000-000000000001" }],
      single: {
        id: "f1000000-0000-4000-8000-000000000001",
        title: "A",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
      },
    }),
    blocks: fakeTable({ single: block }),
    block_exceptions: fakeTable({ data: [] }),
  };
  from.mockImplementation((name: string) => tables[name]);
});

describe("task actions", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(
      toggleTask({ id: "f1000000-0000-4000-8000-000000000001", done: true }),
    ).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("toggleTask(done: true) sets done_at, false clears it", async () => {
    await toggleTask({
      id: "f1000000-0000-4000-8000-000000000001",
      done: true,
    });
    expect(tables.tasks.update).toHaveBeenLastCalledWith({
      done: true,
      done_at: expect.any(String),
    });
    await toggleTask({
      id: "f1000000-0000-4000-8000-000000000001",
      done: false,
    });
    expect(tables.tasks.update).toHaveBeenLastCalledWith({
      done: false,
      done_at: null,
    });
    for (const route of ["/kalendarz", "/dzis", "/nawyki"])
      expect(revalidatePath).toHaveBeenCalledWith(route);
  });

  it("toggleTask keeps the moment of a decision sent later", async () => {
    const at = new Date(Date.now() - 3_600_000).toISOString();
    await toggleTask({ id: "f1000000-0000-4000-8000-000000000001", done: true, at });
    expect(tables.tasks.update).toHaveBeenLastCalledWith({ done: true, done_at: at });
  });

  it("every task change also refreshes the projects", async () => {
    const id = "f1000000-0000-4000-8000-000000000001";
    for (const action of [
      () => addTask({ blockId: block.id, date: "2026-11-10", title: "A" }),
      () => toggleTask({ id, done: true }),
      () => renameTask({ id, title: "B" }),
      () => deleteTask({ id }),
    ]) {
      revalidatePath.mockClear();
      expect((await action()).ok).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith("/projekty");
      expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
    }
  });

  it("addTask attaches the task to an occurrence (occurrence_date = the original date)", async () => {
    const result = await addTask({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      title: " Kupić mleko ",
    });
    expect(result.ok).toBe(true);
    expect(tables.tasks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        title: "Kupić mleko",
        block_id: "b1000000-0000-4000-8000-000000000001",
        occurrence_date: "2026-11-10",
        due_date: "2026-11-10",
      }),
    );
  });

  it("addTask with an empty title returns ok: false and inserts nothing", async () => {
    const result = await addTask({
      blockId: "b1000000-0000-4000-8000-000000000001",
      date: "2026-11-10",
      title: "  ",
    });
    expect(result.ok).toBe(false);
    expect(tables.tasks.insert).not.toHaveBeenCalled();
  });

  it("renameTask trims the title and rejects an empty one", async () => {
    await renameTask({
      id: "f1000000-0000-4000-8000-000000000001",
      title: " Nowy ",
    });
    expect(tables.tasks.update).toHaveBeenCalledWith({ title: "Nowy" });
    tables.tasks.update.mockClear();
    expect(
      (
        await renameTask({
          id: "f1000000-0000-4000-8000-000000000001",
          title: "",
        })
      ).ok,
    ).toBe(false);
    expect(tables.tasks.update).not.toHaveBeenCalled();
  });

  it("deleteTask deletes by id", async () => {
    expect(
      await deleteTask({ id: "f1000000-0000-4000-8000-000000000001" }),
    ).toEqual({ ok: true });
    expect(tables.tasks.delete).toHaveBeenCalled();
    expect(tables.tasks.eq).toHaveBeenCalledWith(
      "id",
      "f1000000-0000-4000-8000-000000000001",
    );
  });

  it("no matching row (RLS or a wrong id) returns ok: false", async () => {
    tables.tasks = fakeTable({ data: [], single: null });
    expect(
      (
        await toggleTask({
          id: "f1000000-0000-4000-8000-000000000001",
          done: true,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await renameTask({
          id: "f1000000-0000-4000-8000-000000000001",
          title: "Nowy",
        })
      ).ok,
    ).toBe(false);
    expect(
      (await deleteTask({ id: "f1000000-0000-4000-8000-000000000001" })).ok,
    ).toBe(false);
  });

  it("an invalid id returns ok: false and saves nothing", async () => {
    expect((await toggleTask({ id: "t1", done: true })).ok).toBe(false);
    expect(tables.tasks.update).not.toHaveBeenCalled();
  });

  it("returns a message on a database error", async () => {
    tables.tasks = fakeTable({ error: { message: "boom" } });
    expect(
      await toggleTask({
        id: "f1000000-0000-4000-8000-000000000001",
        done: true,
      }),
    ).toEqual({ ok: false, message: SAVE_ERROR });
  });
});
