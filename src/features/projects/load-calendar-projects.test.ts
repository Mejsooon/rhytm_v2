import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("./ensure-projects", () => ({ ensureProjects: async () => true }));

import { loadCalendarProjects } from "./load-calendar-projects";

const P = "a1000000-0000-4000-8000-000000000001";
let tables: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tables[t] } as never;

beforeEach(() => {
  tables = { projects: fakeTable({ data: [{ id: P, title: "rhytm", status: "wip", color: 2 }] }), project_blocks: fakeTable({ data: [] }), project_settings: fakeTable({ data: { category_id: "k1" } }), tasks: fakeTable({ data: [] }) };
});

describe("loadCalendarProjects", () => {
  const link = (block_id: string, origin: string) => ({ block_id, origin, projects: { id: P, title: "rhytm", status: "done", color: 2 } });

  it("projects to choose from and the project of every block with its origin, without the trash, in pages of 1000", async () => {
    const fullPage = Array.from({ length: 1000 }, (_, i) => link(`b${i}`, "calendar"));
    tables.project_blocks = fakeTable({ pages: [fullPage, [link("last", "series")]] });
    const loaded = await loadCalendarProjects(supabase, "u1");
    expect(loaded.projects).toEqual([{ id: P, title: "rhytm", status: "wip", color: 2 }]);
    expect(loaded.blockProjects.size).toBe(1001);
    expect(loaded.projectCategoryId).toBe("k1");
    expect(loaded.blockProjects.get("last")).toEqual({ id: P, title: "rhytm", status: "done", color: 2, origin: "series" });
    expect(tables.project_blocks.is).toHaveBeenCalledWith("projects.deleted_at", null);
    expect(tables.project_blocks.or).not.toHaveBeenCalled();
  });

  it("milestone and project of the tasks on block lists, from the start of the range", async () => {
    tables.tasks = fakeTable({ data: [{ project_task_id: "z1", project_tasks: { project_milestones: { name: "Makiety" }, projects: { id: P, title: "rhytm", status: "wip", color: 2 } } }] });
    const loaded = await loadCalendarProjects(supabase, "u1", "2026-11-16");
    expect(loaded.projectTasks?.get("z1")).toEqual({ milestone: "Makiety", project: { id: P, title: "rhytm", status: "wip", color: 2 } });
    expect(tables.tasks.gte).toHaveBeenCalledWith("due_date", "2026-11-16");
  });

  it("with a range start: series and one-off blocks from that day", async () => {
    await loadCalendarProjects(supabase, "u1", "2026-11-16");
    expect(tables.project_blocks.or).toHaveBeenCalledWith("recurrence.not.is.null,start_local.gte.2026-11-16T00:00:00", { referencedTable: "blocks" });
  });

  it("a read error gives a log and empty data, not an exception; the other half stays", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables.project_blocks = fakeTable({ error: { message: "boom" } });
    const withoutLinks = await loadCalendarProjects(supabase, "u1");
    expect(withoutLinks.projects).toHaveLength(1);
    expect(withoutLinks.blockProjects.size).toBe(0);
    tables.projects = fakeTable({ error: { message: "boom" } });
    tables.project_blocks = fakeTable({ data: [link("b", "project")] });
    const withoutList = await loadCalendarProjects(supabase, "u1");
    expect(withoutList.projects).toEqual([]);
    expect(withoutList.blockProjects.size).toBe(1);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
