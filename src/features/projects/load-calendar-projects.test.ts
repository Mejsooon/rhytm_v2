import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("./ensure-projects", () => ({ ensureProjects: async () => true }));

import { loadCalendarProjects } from "./load-calendar-projects";

const P = "a1000000-0000-4000-8000-000000000001";
let tabele: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tabele[t] } as never;

beforeEach(() => {
  tabele = { projects: fakeTable({ data: [{ id: P, title: "rhytm", status: "wip", color: 2 }] }), project_blocks: fakeTable({ data: [] }), project_settings: fakeTable({ data: { category_id: "k1" } }), tasks: fakeTable({ data: [] }) };
});

describe("loadCalendarProjects", () => {
  const powiazanie = (block_id: string, origin: string) => ({ block_id, origin, projects: { id: P, title: "rhytm", status: "done", color: 2 } });

  it("projekty do wyboru i projekt każdego bloku z pochodzeniem, bez Kosza, stronami po 1000", async () => {
    const strona = Array.from({ length: 1000 }, (_, i) => powiazanie(`b${i}`, "calendar"));
    tabele.project_blocks = fakeTable({ pages: [strona, [powiazanie("ostatni", "series")]] });
    const w = await loadCalendarProjects(supabase, "u1");
    expect(w.projects).toEqual([{ id: P, title: "rhytm", status: "wip", color: 2 }]);
    expect(w.blockProjects.size).toBe(1001);
    expect(w.projectCategoryId).toBe("k1");
    expect(w.blockProjects.get("ostatni")).toEqual({ id: P, title: "rhytm", status: "done", color: 2, origin: "series" });
    expect(tabele.project_blocks.is).toHaveBeenCalledWith("projects.deleted_at", null);
    expect(tabele.project_blocks.or).not.toHaveBeenCalled();
  });

  it("kamień i projekt zadań na listach bloków, od początku zakresu", async () => {
    tabele.tasks = fakeTable({ data: [{ project_task_id: "z1", project_tasks: { project_milestones: { name: "Makiety" }, projects: { id: P, title: "rhytm", status: "wip", color: 2 } } }] });
    const w = await loadCalendarProjects(supabase, "u1", "2026-11-16");
    expect(w.projectTasks?.get("z1")).toEqual({ milestone: "Makiety", project: { id: P, title: "rhytm", status: "wip", color: 2 } });
    expect(tabele.tasks.gte).toHaveBeenCalledWith("due_date", "2026-11-16");
  });

  it("z początkiem zakresu: serie i bloki jednorazowe od tego dnia", async () => {
    await loadCalendarProjects(supabase, "u1", "2026-11-16");
    expect(tabele.project_blocks.or).toHaveBeenCalledWith("recurrence.not.is.null,start_local.gte.2026-11-16T00:00:00", { referencedTable: "blocks" });
  });

  it("błąd odczytu daje log i puste dane, nie wyjątek; druga połowa zostaje", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tabele.project_blocks = fakeTable({ error: { message: "boom" } });
    const bezPowiazan = await loadCalendarProjects(supabase, "u1");
    expect(bezPowiazan.projects).toHaveLength(1);
    expect(bezPowiazan.blockProjects.size).toBe(0);
    tabele.projects = fakeTable({ error: { message: "boom" } });
    tabele.project_blocks = fakeTable({ data: [powiazanie("b", "project")] });
    const bezListy = await loadCalendarProjects(supabase, "u1");
    expect(bezListy.projects).toEqual([]);
    expect(bezListy.blockProjects.size).toBe(1);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
