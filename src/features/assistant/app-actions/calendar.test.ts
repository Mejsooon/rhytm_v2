import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { FRI, MON, NOW, SAT, THU, TODAY, uid, USER } from "../changes/test-plan";
import { calendar } from "./calendar";
import { refOf } from "./core";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";

let db: Account;
const ALL = ["blocks", "block_exceptions", "tasks", "block_statuses", "habit_blocks", "learn_course_blocks", "project_blocks", "trash_items", "categories", "project_settings", "project_tasks", "project_log"];
const ref = (name: string) => refOf(uid(name));
const named = (title: string) => db.all("blocks").filter((b) => b.title === title);
const category = (name: string, position: number, o: object = {}) => ({ id: uid(name), user_id: USER, name, color: "#15803d", position, is_system: false, hidden: false, created_at: "2026-11-01", ...o });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  createClient.mockImplementation(async () => db.client);
  // The database works out the days skipped by a trip by itself; the account in memory does not
  db.tables.block_exceptions = db.tables.block_exceptions.filter((e) => e.trip_id === null);
  db.tables.categories = [category("Dom", 0), category("Kursy", 1), category("Trening", 2, { is_system: true })];
  db.tables.blocks.find((b) => b.title === "Obiad")!.category_id = uid("Dom");
  db.tables.project_settings[0].category_id = uid("Dom");
  // Columns that the account in memory gives to every new learn_ row
  Object.assign(db.tables.learn_course_blocks[0], { deleted_at: null, done_at: null });
  // What it leaves out of the SQL: the other fields of split_block_series, set_block_project and move_category
  const { rpc } = db.client;
  db.client.rpc = async (name, args) => {
    if (name === "move_category") {
      db.all("categories").slice(0, 2).forEach((c, i) => Object.assign(c, { position: 1 - i }));
      return { data: null, error: null };
    }
    if (name === "set_block_project") {
      const { p_block, p_project, p_origin } = args as Record<string, string | null>;
      db.tables.project_blocks = db.all("project_blocks").filter((p) => p.block_id !== p_block);
      if (p_project) db.all("project_blocks").push({ block_id: p_block, user_id: USER, project_id: p_project, origin: p_origin });
      return { data: null, error: null };
    }
    const reply = await rpc(name, args);
    const { p_patch } = args as { p_patch?: Record<string, unknown> };
    if (name !== "split_block_series" || !p_patch) return reply;
    const { start_time, project, ...fields } = p_patch;
    expect(start_time).toBeUndefined();
    Object.assign(db.all("blocks").find((b) => b.id === reply.data)!, fields);
    if (project === null) db.tables.project_blocks = db.all("project_blocks").filter((p) => p.block_id !== reply.data);
    return reply;
  };
});
afterEach(() => void vi.useRealTimers());

// Carries the action out, looks at the result and undoes it
async function there(name: string, input: object, look: () => void | Promise<void>) {
  const before = tables(db, ...ALL);
  const { undo, planned } = await carryOut(db, name, input);
  await look();
  expect(tables(db, ...ALL)).not.toEqual(before);
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...ALL)).toEqual(before);
  return planned;
}

describe("blocks for the agent", () => {
  it("adds a repeating block with its category, project and tasks", async () => {
    await there("new_block", { title: "Gitara", date: SAT, start: "08:00", minutes: 45, repeat: [1, 3], until: "2026-12-31", category: "dom", project: "Fanaberia", note: "Strojenie", tasks: ["Gama C", "Akordy"] }, () => {
      // Saturday does not belong to the series
      expect(named("Gitara")).toMatchObject([{ start_local: `${MON}T08:00:00`, duration_min: 45, recurrence: { freq: "custom", byWeekday: [1, 3], until: "2026-12-31" }, category_id: uid("Dom"), note: "Strojenie", remind: true }]);
      expect(db.all("tasks").filter((t) => t.block_id === named("Gitara")[0].id)).toMatchObject([{ title: "Gama C", occurrence_date: MON }, { title: "Akordy" }]);
      expect(db.all("project_blocks")).toContainEqual(expect.objectContaining({ block_id: named("Gitara")[0].id, origin: "calendar" }));
    });
  });

  it("edits the fields of a one-off block and makes it repeat", async () => {
    await there("edit_block", { id: ref("Fryzjer"), title: "Barber", category: "Kursy", note: "Krótko", remind: true }, () => expect(named("Barber")).toMatchObject([{ category_id: uid("Kursy"), note: "Krótko", remind: true }]));
    await there("edit_block", { id: ref("Obiad"), category: "" }, () => expect(named("Obiad")[0].category_id).toBeNull());
    await there("edit_block", { id: ref("Fryzjer"), repeat: "weekly", until: "2026-12-31" }, () => {
      expect(named("Fryzjer")[0].recurrence).toEqual({ freq: "weekly", until: "2026-12-31" });
      expect(db.all("tasks").some((t) => t.title === "Grzebień")).toBe(true);
    });
  });

  it("changes this day, this and the following, or the whole series", async () => {
    const id = ref("Nauka");
    await there("edit_block", { id, date: THU, scope: "this", title: "Powtórka" }, () => expect(db.occurrences(THU)).toContain(`Powtórka ${THU} 19:00 60`));
    await there("edit_block", { id, date: THU, scope: "following", title: "Kurs", note: "Od teraz", repeat: "weekdays" }, () => {
      expect(named("Nauka")[0].recurrence).toEqual({ freq: "daily", until: "2026-11-18" });
      const [made] = named("Kurs");
      expect(made).toMatchObject({ start_local: `${THU}T19:00:00`, note: "Od teraz", recurrence: { freq: "weekdays", until: "2026-12-20" } });
      expect(db.all("tasks").filter((t) => t.block_id === made.id)).toHaveLength(3);
      expect(db.all("habit_blocks")).toContainEqual(expect.objectContaining({ block_id: made.id, valid_from: THU }));
    });
    await there("edit_block", { id, scope: "all", title: "Czytanie", start: "06:00", minutes: 30 }, () => expect(named("Czytanie")).toMatchObject([{ start_local: "2026-11-02T06:00:00", duration_min: 30 }]));
    await there("edit_block", { id, scope: "all", repeat: "weekly" }, () => expect(db.all("tasks").filter((t) => t.block_id === uid("Nauka"))).toHaveLength(0));
  });

  it("ends a series, makes it endless, stops its repeating and takes it out of its project", async () => {
    await there("edit_block", { id: ref("Nauka"), until: THU }, () => {
      expect(named("Nauka")[0].recurrence).toEqual({ freq: "daily", until: THU });
      expect(db.all("tasks").map((t) => t.title)).not.toContain("Rozdział 3");
    });
    await there("edit_block", { id: ref("Nauka"), until: "" }, () => expect(named("Nauka")[0].recurrence).toEqual({ freq: "daily" }));
    await there("edit_block", { id: ref("Angielski"), date: "2026-11-30", scope: "following", repeat: "none" }, () => expect(named("Angielski").map((b) => b.recurrence)).toEqual([{ freq: "weekly", until: "2026-11-29" }, null]));
    await there("edit_block", { id: ref("Praca"), date: MON, scope: "following", project: "" }, () => {
      const [, made] = named("Praca");
      expect(db.all("project_blocks").map((p) => p.block_id)).toEqual([uid("Praca")]);
      expect(db.all("tasks").filter((t) => t.block_id === made.id)).toEqual([]);
    });
  });

  it("puts a whole series in the Trash, and undoing leaves nothing there", async () => {
    const planned = await there("delete_series", { id: ref("Nauka") }, () => {
      expect(named("Nauka")).toEqual([]);
      expect(db.all("trash_items")).toHaveLength(1);
    });
    expect(planned.needsClick).toBe(true);
  });

  it("never throws away what was added to the new part of a series", async () => {
    const { undo } = await carryOut(db, "edit_block", { id: ref("Nauka"), date: THU, scope: "following", title: "Kurs" });
    await carryOut(db, "add_block_tasks", { id: refOf(named("Kurs")[0].id as string), date: FRI, titles: ["Nowe"] });
    expect(await undo({ force: true })).toMatchObject({ ok: false, message: expect.stringContaining("doszło później") });
    expect(db.all("tasks").some((t) => t.title === "Nowe")).toBe(true);
  });

  it("leaves the days of a trip to the database", async () => {
    db.tables.block_exceptions.push(...[FRI, "2026-11-10"].map((date) => ({ block_id: uid("Nauka"), user_id: USER, occurrence_date: date, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: uid("trip") })));
    const { undo } = await carryOut(db, "delete_series", { id: ref("Nauka") });
    await undo();
    expect(db.all("block_exceptions").filter((e) => e.trip_id !== null).map((e) => e.occurrence_date)).toEqual(["2026-11-10"]);
  });
});

describe("the day and its tasks for the agent", () => {
  it("marks a block, gives a reason and takes the mark off", async () => {
    const status = (date: string) => db.all("block_statuses").find((s) => s.block_id === uid("Nauka") && s.occurrence_date === date);
    await there("set_block_status", { id: ref("Nauka"), date: "2026-11-15", status: "missed", reason: "tired" }, () => expect(status("2026-11-15")).toMatchObject({ status: "missed", reason: "tired" }));
    await there("set_block_status", { id: ref("Nauka"), date: "2026-11-16", status: "none" }, () => expect(status("2026-11-16")).toMatchObject({ status: null, decided_at: null }));
  });

  it("adds, renames, ticks, moves and deletes tasks", async () => {
    const titles = (block: string, date: string) => db.all("tasks").filter((t) => t.block_id === uid(block) && t.occurrence_date === date).map((t) => t.title);
    await there("add_block_tasks", { id: ref("Nauka"), date: THU, titles: ["Notatki", "Quiz"] }, () => expect(titles("Nauka", THU)).toEqual(["Rozdział 1", "Rozdział 2", "Notatki", "Quiz"]));
    await there("edit_block_tasks", { tasks: [{ id: ref("Grzebień"), title: "Szczotka", done: true }, { id: ref("Słówka"), done: true }] }, () => expect(db.all("tasks").filter((t) => t.done).map((t) => t.title)).toEqual(["Szczotka", "Słówka"]));
    // The day to which an occurrence was moved points at it too
    await there("move_block_tasks", { tasks: [ref("Grzebień")], to: ref("Nauka"), date: "2026-11-25" }, () => expect(db.all("tasks").find((t) => t.title === "Grzebień")).toMatchObject({ block_id: uid("Nauka"), occurrence_date: "2026-11-25", due_date: "2026-11-26" }));
    const planned = await there("delete_block_tasks", { tasks: [ref("Grzebień"), ref("Słówka")] }, () => expect([...titles("Fryzjer", FRI), ...titles("Angielski", MON)]).toEqual([]));
    expect(planned.needsClick).toBe(true);
  });

  it("a tick that the database carries over to the project goes back on both sides", async () => {
    const [task] = db.all("tasks").filter((t) => t.title === "Umowa");
    const [source] = db.all("project_tasks").filter((t) => t.title === "Umowa");
    // It was ticked at an exact time, which the project does not know
    Object.assign(task, { done: true, done_at: "2026-11-16T09:30:00+00:00" });
    Object.assign(source, { status: "done", done_on: "2026-11-16" });
    // The triggers tasks_to_project, tasks_from_project and project_tasks_to_blocks
    const { from } = db.client;
    db.client.from = (table) => {
      const query = from(table);
      const { update, upsert } = query;
      query.update = (values) => {
        if (table === "project_tasks" && (values as { status?: string }).status === "done") Object.assign(task, { done: true, done_at: "2026-11-16T12:00:00+00:00" });
        // Like the trigger, only when the tick itself changes
        if (table === "tasks" && (values as { done?: boolean }).done === false) {
          Object.assign(source, { status: "todo", done_on: null });
          db.all("project_log").push({ id: uid("log"), user_id: USER, project_id: uid("Fanaberia"), day: TODAY, text: "do zrobienia: Umowa" });
        }
        return update(values);
      };
      query.upsert = (values, o) => {
        if (table === "project_tasks") Object.assign(task, { done: true, done_at: "2026-11-16T12:00:00+00:00" });
        const isDone = source.status === "done";
        const rows = [values].flat().map((row) => (table === "tasks" ? { ...row, done: isDone, done_at: isDone ? row.done_at : null } : row));
        return upsert(rows, o);
      };
      return query;
    };
    await there("edit_block_tasks", { tasks: [{ id: ref("Umowa"), done: false }] }, () => expect(source.status).toBe("todo"));
  });

  it("moves the rest of a block to a new one", async () => {
    db.all("tasks").find((t) => t.title === "Rozdział 1")!.done = true;
    await there("move_rest_of_block", { id: ref("Nauka"), date: THU, to: SAT, start: "12:00" }, () => {
      const made = named("Nauka")[1];
      expect(made).toMatchObject({ start_local: `${SAT}T12:00:00`, recurrence: null });
      expect(db.all("tasks").filter((t) => t.block_id === made.id).map((t) => t.title)).toEqual(["Rozdział 2"]);
    });
  });
});

describe("categories for the agent", () => {
  it("adds, changes, hides, moves and deletes them", async () => {
    await there("save_block_category", { name: "Muzyka", color: "fioletowy" }, () => expect(db.all("categories").at(-1)).toMatchObject({ name: "Muzyka", color: "#7c3aed", position: 3 }));
    await there("save_block_category", { id: ref("Dom"), name: "Mieszkanie", hidden: true }, () => expect(db.all("categories")[0]).toMatchObject({ name: "Mieszkanie", hidden: true, color: "#15803d" }));

    await there("save_block_category", { id: ref("Kursy"), move: "up" }, () => expect(db.all("categories").map((c) => c.position)).toEqual([1, 0, 2]));
    // ON DELETE SET NULL
    const { from } = db.client;
    db.client.from = (table) => {
      const query = from(table);
      const remove = query.delete;
      if (table === "categories")
        query.delete = () => {
          for (const row of [...db.all("blocks"), ...db.all("project_settings")]) if (row.category_id === uid("Dom")) row.category_id = null;
          return remove();
        };
      return query;
    };
    await there("delete_block_category", { id: ref("Dom") }, () => expect(db.all("categories")).toHaveLength(2));
  });
});

describe("refusals and the list", () => {
  it("says what is wrong", async () => {
    const refused = (name: string, input: object) => expect(plan(db, name, input)).rejects;
    await refused("edit_block", { id: ref("Nauka"), title: "X" }).toThrow(/podaj scope/);
    await refused("edit_block", { id: ref("Nauka"), scope: "following", title: "X" }).toThrow(/podaj date/);
    await refused("edit_block", { id: ref("Nauka"), date: THU, scope: "this", note: "X" }).toThrow(/tylko title/);
    await refused("edit_block", { id: ref("Nauka"), date: THU, scope: "following", repeat: [1] }).toThrow(/musi obejmować/);
    await refused("edit_block", { id: ref("Fryzjer"), repeat: [1] }).toThrow(/musi obejmować/);
    await refused("edit_block", { id: ref("Nauka"), until: "2026-10-01" }).toThrow(/przed początkiem/);
    await refused("edit_block", { id: ref("Fryzjer"), start: "10:00" }).toThrow(/change/);
    await refused("edit_block", { id: ref("Nauka"), date: "2026-11-28", scope: "this", title: "X" }).toThrow(/nie ma w dniu/);
    await refused("edit_block", { id: ref("Nauka"), scope: "all", category: "Praca" }).toThrow(/Są: Dom, Kursy/);
    await refused("new_block", { title: "X", date: FRI, start: "15:45" }).toThrow(/„Fryzjer”.*evenIfBusy/);
    await refused("new_block", { title: "X", date: FRI, start: "23:30" }).toThrow(/północ/);
    await refused("set_block_status", { id: ref("Obiad"), status: "done" }).toThrow(/jeszcze się nie zaczął/);
    await refused("move_rest_of_block", { id: ref("Nauka"), date: THU, to: SAT, start: "12:00" }).toThrow(/część zadań/);
    await refused("edit_block_tasks", { tasks: [{ id: "#00000000", done: true }] }).toThrow(/zadanie/);
    await refused("delete_series", { id: ref("Fryzjer") }).toThrow(/change/);
    await refused("save_block_category", { name: "dom" }).toThrow(/już jest/);
    await refused("save_block_category", { id: ref("Trening"), name: "X" }).toThrow(/nie można zmienić/);
    await refused("delete_block_category", { id: ref("Trening") }).toThrow(/ukryć/);
    // The trigger would link this block to the project while undoing
    db.tables.project_blocks = [];
    await refused("delete_block_tasks", { tasks: [ref("Umowa")] }).toThrow(/nie dałoby się cofnąć/);
  });

  it("lists blocks, their days and tasks, and categories with references", async () => {
    const lines = await calendar.list(envOf(db), {});
    const line = (start: string) => lines.find((l) => l.startsWith(start));
    expect(line(ref("Fryzjer"))).toBe(`${ref("Fryzjer")} blok „Fryzjer”, pt. 20.11 (${FRI}) 15:30, 45 min, bez kategorii, zadania: ${ref("Grzebień")} „Grzebień”`);
    expect(line(ref("Nauka"))).toContain(`codziennie do 2026-12-20, 19:00, 60 min, bez kategorii, dni: 2026-11-16 zrobiony; ${THU} zadania: ${ref("Rozdział 1")} „Rozdział 1”`);
    expect(line(ref("Nauka"))).toContain("2026-11-25 przeniesiony na 2026-11-26 7:00, 60 min, zadania:");
    expect(line(ref("Obiad"))).toContain("kategoria „Dom”");
    expect((await calendar.always!(envOf(db))).find((l) => l.startsWith(ref("Trening")))).toContain("stała");
    expect(await calendar.list(envOf(db), { name: "grzebien" })).toHaveLength(1);
    expect(await calendar.list(envOf(db), { from: "2026-10-01", to: "2026-10-10" })).toEqual([]);
  });
});
