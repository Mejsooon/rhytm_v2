// Separate from load-calendar, because that file ends up in the browser (minutesNow)
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { BlockProject, CalendarData } from "@/features/calendar/load-calendar";
import { readAllPages } from "@/features/learn/load-learn";
import { loadModules } from "@/features/modules/load-modules";
import type { Database } from "@/types/database";
import { loadProjectOptions } from "./load-projects";

// Projects to choose from in the block dialog and the project of every pinned block (also on hold and finished, without
// the trash). One-off blocks from `from` (the start of the view range), all series; without `from` the whole history. A
// read error does not break the screen: empty data and a log.
export async function loadCalendarProjects(
  supabase: SupabaseClient<Database>,
  userId: string,
  from?: IsoDate,
): Promise<Pick<CalendarData, "projects" | "blockProjects" | "projectCategoryId" | "projectTasks">> {
  // The module was removed from the account: blocks stay in the calendar, but without a project and without the
  // "Projekt" field
  if (!(await loadModules(supabase, userId)).includes("projekty"))
    return { projects: [], blockProjects: new Map(), projectCategoryId: null, projectTasks: new Map() };
  const [projects, pinned, settings, tasks] = await Promise.all([
    loadProjectOptions(supabase, userId).catch((e) => {
      console.error("loadCalendarProjects: lista", e);
      return [];
    }),
    readAllPages((first, last) => {
      const query = supabase
        .from("project_blocks")
        .select("block_id, origin, projects!inner(id, title, status, color), blocks!inner(id)")
        .eq("user_id", userId)
        .is("projects.deleted_at", null);
      return (from ? query.or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`, { referencedTable: "blocks" }) : query)
        .order("block_id", { ascending: true })
        .range(first, last);
    }).catch((e) => {
      console.error("loadCalendarProjects: bloki", e);
      return [];
    }),
    supabase.from("project_settings").select("category_id").eq("user_id", userId).maybeSingle(),
    readAllPages((first, last) => {
      const query = supabase
        .from("tasks")
        .select("project_task_id, project_tasks!inner(project_milestones(name), projects!inner(id, title, status, color))")
        .eq("user_id", userId)
        .is("project_tasks.projects.deleted_at", null);
      return (from ? query.gte("due_date", from) : query).order("id", { ascending: true }).range(first, last);
    }).catch((e) => {
      console.error("loadCalendarProjects: zadania", e);
      return [];
    }),
  ]);
  if (settings.error) console.error("loadCalendarProjects: kategoria", settings.error);
  return {
    projects,
    projectCategoryId: settings.data?.category_id ?? null,
    projectTasks: new Map(
      tasks.map((row) => {
        const { projects: p, project_milestones: m } = row.project_tasks;
        return [row.project_task_id!, { milestone: m?.name ?? null, project: { ...p, status: p.status as BlockProject["status"] } }];
      }),
    ),
    // A check in the database guards the values of origin and status
    blockProjects: new Map(pinned.map((p) => [p.block_id, { ...p.projects, status: p.projects.status as BlockProject["status"], origin: p.origin as BlockProject["origin"] }])),
  };
}
