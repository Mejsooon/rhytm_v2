import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { FRI, MON, NOW, THU, TODAY, uid, USER, WED } from "../changes/test-plan";
import { scopeOf } from ".";
import { refOf } from "./core";
import { projects } from "./projects";
import { faults, withProjects } from "./test-projects";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";

let db: Account;
const TABLES = ["projects", "project_areas", "project_milestones", "project_tasks", "project_log", "project_blocks", "blocks", "block_exceptions", "block_statuses", "tasks", "habit_blocks", "learn_course_blocks"];
const PROJECT = refOf(uid("Fanaberia"));
const state = () => tables(db, ...TABLES);
const find = (table: string, title: string) => db.all(table).find((x) => (x.title ?? x.name) === title)!;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  faults.save = "";
  db = withProjects(openAccount());
  createClient.mockImplementation(async () => db.client);
  for (const m of db.all("project_milestones")) m.user_id = USER;
});
afterEach(() => void vi.useRealTimers());

// Changes, looks, undoes, and everything is as it was
async function thereAndBack(name: string, input: object, look: () => void) {
  const before = state();
  const { planned, undo } = await carryOut(db, name, input);
  look();
  expect(state()).not.toEqual(before);
  expect(await undo()).toMatchObject({ ok: true });
  expect(state()).toEqual(before);
  return planned;
}

describe("projects for the agent", () => {
  it("adds a project with its milestones, tasks and fixed blocks in one go", async () => {
    const input = {
      name: "Strona www",
      area: "klient",
      status: "wip",
      due: "2026-12-20",
      description: "Wizytówka",
      series: { days: [2, 4], start: "18:00" },
      hours: 4,
      milestones: [{ name: "Projekt", to: "2026-11-27" }, { name: "Wdrożenie", to: "2026-12-18" }],
      tasks: [{ title: "Szkic", milestone: "projekt", due: FRI, priority: "hi", block: { date: THU, start: "09:00", minutes: 90 } }, { title: "Formularz", milestone: "Wdrożenie" }, { title: "Domena" }],
    };
    const planned = await thereAndBack("save_project", input, () => {
      const project = find("projects", "Strona www");
      expect(project).toMatchObject({ area_id: uid("area"), status: "wip", start_on: TODAY, due_on: "2026-12-20", plan_hours: 4 });
      const milestones = db.all("project_milestones").filter((m) => m.project_id === project.id);
      expect(milestones).toMatchObject([{ name: "Projekt", start_on: TODAY, end_on: "2026-11-27" }, { name: "Wdrożenie", start_on: "2026-11-28", end_on: "2026-12-18" }]);
      expect(find("project_tasks", "Szkic")).toMatchObject({ project_id: project.id, milestone_id: milestones[0].id, due_on: FRI, priority: "hi" });
      expect(find("project_tasks", "Domena")).toMatchObject({ milestone_id: null });
      expect(db.all("project_blocks").filter((b) => b.project_id === project.id).map((b) => b.origin).sort()).toEqual(["project", "series"]);
    });
    expect(planned.card.rows[0][2]).toMatch(/Klient · w toku .*kamienie: Projekt.*zadania: Szkic, ważne, kamień Projekt, termin/);
  });

  it("leaves no project behind when its tasks cannot be saved", async () => {
    const before = state();
    faults.save = "tasks";
    await expect(carryOut(db, "save_project", { name: "Nowy", tasks: [{ title: "A" }] })).rejects.toThrow();
    expect(state()).toEqual(before);
  });

  it("edits only the given fields", async () => {
    await thereAndBack("save_project", { id: PROJECT, name: "Fanaberia 2", due: "2026-12-15", milestones: [{ name: "Start", to: "2026-12-01" }, { name: "Meta", to: "2026-12-15" }] }, () => {
      expect(find("projects", "Fanaberia 2")).toMatchObject({ description: "Opis", due_on: "2026-12-15", status: "wip", block_plan: { days: [1, 3], startMin: 600 } });
      expect(db.all("project_milestones")).toMatchObject([{ id: uid("stone"), name: "Start", end_on: "2026-12-01" }, { name: "Meta", start_on: "2026-12-02" }]);
    });
  });

  it("the card names every field that will be written", async () => {
    const after = async (input: object) => (await plan(db, "save_project", input)).card.rows[0][2];
    expect(await after({ id: PROJECT, repo: "https://zly.example", description: "x".repeat(300) })).toMatch(/^opis: x+… \(skrócone, razem 300 znaków\) · repozytorium: https:\/\/zly\.example$/);
    expect(await after({ id: PROJECT, milestones: [{ id: refOf(uid("stone")), name: "Inny" }] })).toContain("→ Inny");
    expect((await plan(db, "add_tasks", { project: PROJECT, tasks: [{ title: "A", note: "Przelej na konto", status: "done", priority: "lo" }] })).card.rows[0][2]).toBe("A, zrobione, mało ważne, notatka: Przelej na konto");
  });

  it("pauses, finishes and deletes a project, and its future blocks come back", async () => {
    const seriesEnd = () => (db.all("blocks").find((b) => b.id === uid("Praca"))?.recurrence as { until?: string } | undefined)?.until;
    await carryOut(db, "edit_task", { id: refOf(uid("Makieta")), block: { date: THU, start: "08:00" } });
    await thereAndBack("save_project", { id: PROJECT, status: "hold" }, () => {
      expect(find("projects", "Fanaberia").status).toBe("hold");
      expect(seriesEnd()).not.toBe("2026-11-30");
      expect(db.all("project_blocks")).toHaveLength(1);
    });
    await thereAndBack("save_project", { id: PROJECT, status: "done", closeOpen: true }, () => expect(db.all("project_tasks").every((t) => t.status === "done")).toBe(true));
    expect(await plan(db, "delete_project", { id: PROJECT })).toMatchObject({ needsClick: true });
    await thereAndBack("delete_project", { id: PROJECT }, () => expect(find("projects", "Fanaberia").deleted_at).toBeTruthy());
  });

  it("resumes a paused project with its fixed blocks, and moves them to other days", async () => {
    await thereAndBack("save_project", { id: PROJECT, series: { days: [5], start: "17:00" } }, () => {
      expect(find("projects", "Fanaberia").block_plan).toEqual({ days: [5], startMin: 1020 });
      expect(db.all("project_blocks")).toHaveLength(2);
    });
    // The new blocks keep Wednesday, with its task and a habit, and undoing gives both back to the old ones
    db.all("habit_blocks").push({ habit_id: uid("Medytacja"), user_id: USER, block_id: uid("Praca"), valid_from: "2026-12-01", valid_to: null });
    await thereAndBack("save_project", { id: PROJECT, series: { days: [3, 5], start: "10:00" } }, () => {
      const block = db.all("project_blocks").find((x) => x.block_id !== uid("Praca"))!.block_id;
      expect([find("tasks", "Umowa").block_id, db.all("habit_blocks").at(-1)!.block_id]).toEqual([block, block]);
    });
    await carryOut(db, "save_project", { id: PROJECT, status: "hold" });
    await thereAndBack("save_project", { id: PROJECT, status: "wip" }, () => expect(db.all("project_blocks")).toHaveLength(2));
  });

  it("does not touch what was added after the plan of a deletion was made", async () => {
    const { op } = await plan(db, "delete_project", { id: PROJECT });
    await carryOut(db, "edit_task", { id: refOf(uid("Makieta")), block: { date: THU, start: "08:00" } });
    expect(await projects.actions.delete_project.run(op.input, envOf(db))).toMatchObject({ ok: false, message: expect.stringContaining("zmienił się") });
  });

  it("adds, edits and deletes tasks", async () => {
    await thereAndBack("add_tasks", { project: PROJECT, tasks: [{ title: "Faktura", due: FRI, milestone: "Start" }, { title: "Telefon", status: "done", block: { date: MON, start: "10:00" } }] }, () => {
      expect(find("project_tasks", "Faktura")).toMatchObject({ due_on: FRI, milestone_id: uid("stone") });
      expect(db.all("project_log").map((l) => l.text)).toContain("dodano: Telefon");
    });
    // It is on the list of a calendar block, which shows the same state
    await thereAndBack("edit_task", { id: refOf(uid("Umowa")), status: "done" }, () => expect(find("tasks", "Umowa").done).toBe(true));
    const mockup = refOf(uid("Makieta"));
    await thereAndBack("edit_task", { id: mockup, title: "Makieta 2", due: "none", priority: "lo", milestone: "Start", note: "z logo" }, () => expect(find("project_tasks", "Makieta 2")).toMatchObject({ due_on: null, priority: "lo", milestone_id: uid("stone"), note: "z logo", status: "todo" }));
    await carryOut(db, "edit_task", { id: mockup, block: { date: THU, start: "08:00", minutes: 45 } });
    const block = () => db.all("blocks").find((b) => b.id === db.all("project_blocks").find((x) => x.origin === "project")?.block_id);
    await thereAndBack("edit_task", { id: mockup, block: { date: WED, start: "09:00" } }, () => expect(block()).toMatchObject({ start_local: `${WED}T09:00:00`, duration_min: 45 }));
    await thereAndBack("edit_task", { id: mockup, block: "none" }, () => expect(block()).toBeUndefined());
    expect(await plan(db, "delete_task", { id: mockup })).toMatchObject({ needsClick: true });
    await thereAndBack("delete_task", { id: mockup }, () => {
      expect(find("project_tasks", "Makieta").deleted_at).toBeTruthy();
      expect(block()).toBeUndefined();
    });
  });

  it("adds, renames and deletes areas, and deletes a milestone", async () => {
    await thereAndBack("save_area", { name: "Dom" }, () => expect(find("project_areas", "Dom")).toMatchObject({ position: 1 }));
    await thereAndBack("save_area", { id: refOf(uid("area")), name: "Klienci" }, () => expect(db.all("project_areas")).toHaveLength(1));
    await carryOut(db, "save_area", { name: "Dom" });
    await thereAndBack("delete_area", { id: refOf(uid("area")), to: "Dom" }, () => expect(find("projects", "Fanaberia").area_id).toBe(find("project_areas", "Dom").id));
    // Deleted before, so it does not hold the milestone, but it would lose it
    db.all("project_tasks").push({ ...find("project_tasks", "Makieta"), id: uid("old"), milestone_id: uid("stone"), deleted_at: "2026-11-10T10:00:00Z" });
    await thereAndBack("delete_milestone", { id: refOf(uid("stone")) }, () => expect([db.all("project_milestones"), db.all("project_tasks").at(-1)!.milestone_id]).toEqual([[], null]));
  });

  it("says what is wrong", async () => {
    const refused = (name: string, input: object, text: RegExp) => expect(plan(db, name, input)).rejects.toThrow(text);
    await refused("save_project", { id: PROJECT, status: "done" }, /otwarte zadania: 2.*closeOpen/);
    await refused("save_project", { name: "X", area: "Dom" }, /Nie ma obszaru „Dom”. Są: Klient/);
    await refused("save_project", { name: "X", due: "2026-11-01" }, /Termin/);
    await refused("save_project", { name: "X", series: { days: [1], start: "23:30" } }, /przed północą/);
    await refused("save_project", { id: PROJECT, name: "Fanaberia" }, /już tak wygląda/);
    await refused("save_project", { id: "#00000000", name: "X" }, /Nie ma takiej rzeczy/);
    await refused("add_tasks", { project: PROJECT, tasks: [{ title: "A", milestone: "Koniec" }] }, /Są: Start/);
    await refused("add_tasks", { project: PROJECT, tasks: [{ title: "A", block: { date: TODAY, start: "10:00" } }] }, /A: Blok w przeszłości/);
    await refused("delete_area", { id: refOf(uid("area")) }, /Ostatniego obszaru/);
    find("project_tasks", "Makieta").milestone_id = uid("stone");
    await refused("delete_milestone", { id: refOf(uid("stone")) }, /ma 1 zadanie/);
  });

  it("asks about the person's own tasks in the fixed blocks, and refuses when a trip has freed some days", async () => {
    db.all("tasks").push({ ...find("tasks", "Umowa"), id: uid("own"), title: "Własne", project_task_id: null });
    const input = { id: PROJECT, series: { days: [5], start: "17:00" } };
    await expect(plan(db, "save_project", input)).rejects.toThrow(/własne zadania.*: 1\..*loseTasks/);
    await thereAndBack("save_project", { ...input, loseTasks: true }, () => {});
    db.all("block_exceptions").push({ block_id: uid("Praca"), user_id: USER, occurrence_date: MON, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: uid("trip") });
    await expect(plan(db, "save_project", { id: PROJECT, status: "hold" })).rejects.toThrow(/wyjazd/);
    expect(await plan(db, "save_project", { id: PROJECT, description: "Inny" })).toBeTruthy();
  });

  it("a change that was undone can be brought back, also when the database has given new versions", async () => {
    for (const [name, input, done] of [
      ["edit_task", { id: refOf(uid("Makieta")), title: "Makieta 2" }, () => Boolean(find("project_tasks", "Makieta 2"))],
      ["save_project", { id: PROJECT, name: "Fanaberia 2" }, () => Boolean(find("projects", "Fanaberia 2"))],
    ] as const) {
      const { undo, redo } = await carryOut(db, name, input);
      expect(await undo()).toMatchObject({ ok: true });
      for (const row of [...db.all("projects"), ...db.all("project_tasks")]) row.updated_at = "2026-11-17T15:59:00Z";
      expect(done()).toBe(false);
      expect(await redo()).toMatchObject({ ok: true });
      expect(done()).toBe(true);
    }
  });

  // Postgres refuses "" where an id should be
  it("a save that makes nothing new leaves no empty ids in the scope", async () => {
    const { op } = await plan(db, "delete_project", { id: PROJECT });
    expect(scopeOf(op, "").flatMap((part) => part.values)).not.toContain("");
  });

  it("lists projects, milestones, tasks and areas with their references", async () => {
    const lines = await projects.list(envOf(db), {});
    expect(lines).toEqual([
      expect.stringMatching(`^${PROJECT} projekt „Fanaberia”, w toku, obszar Klient, start 2026-11-01, termin 2026-11-30`),
      expect.stringMatching(`^${refOf(uid("stone"))} kamień „Start”`),
      `${refOf(uid("Makieta"))} zadanie „Makieta” (Fanaberia), do zrobienia, termin ${FRI}`,
      expect.stringMatching(`^${refOf(uid("Umowa"))} zadanie „Umowa”.*blok 2026-11-25 10:00–12:00`),
      `Obszary projektów: ${refOf(uid("area"))} Klient`,
    ]);
    expect(await projects.list(envOf(db), { name: "makieta" })).toHaveLength(1);
    expect(await projects.list(envOf(db), { from: FRI, to: FRI })).toEqual([expect.stringContaining("Makieta")]);
  });
});
