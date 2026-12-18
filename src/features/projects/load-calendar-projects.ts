// Projekty dla Kalendarza i Dziś. Osobno od load-calendar, bo tamten plik trafia do przeglądarki (minutesNow).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { BlockProject, CalendarData } from "@/features/calendar/load-calendar";
import { readAllPages } from "@/features/learn/load-learn";
import { loadModules } from "@/features/modules/load-modules";
import type { Database } from "@/types/database";
import { loadProjectOptions } from "./load-projects";

// Projekty do wyboru w oknie bloku i projekt każdego przypiętego bloku (także wstrzymany i zakończony, bez Kosza).
// Bloki jednorazowe od `from` (początek zakresu widoku), serie wszystkie; bez `from` cała historia.
// Błąd odczytu nie psuje ekranu: puste dane i log.
export async function loadCalendarProjects(
  supabase: SupabaseClient<Database>,
  userId: string,
  from?: IsoDate,
): Promise<Pick<CalendarData, "projects" | "blockProjects" | "projectCategoryId" | "projectTasks">> {
  // Moduł usunięty z konta: bloki zostają w Kalendarzu, ale bez projektu i bez pola „Projekt”
  if (!(await loadModules(supabase, userId)).includes("projekty"))
    return { projects: [], blockProjects: new Map(), projectCategoryId: null, projectTasks: new Map() };
  const [projects, przypiete, ustawienia, zadania] = await Promise.all([
    loadProjectOptions(supabase, userId).catch((e) => {
      console.error("loadCalendarProjects: lista", e);
      return [];
    }),
    readAllPages((pierwszy, ostatni) => {
      const zapytanie = supabase
        .from("project_blocks")
        .select("block_id, origin, projects!inner(id, title, status, color), blocks!inner(id)")
        .eq("user_id", userId)
        .is("projects.deleted_at", null);
      return (from ? zapytanie.or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`, { referencedTable: "blocks" }) : zapytanie)
        .order("block_id", { ascending: true })
        .range(pierwszy, ostatni);
    }).catch((e) => {
      console.error("loadCalendarProjects: bloki", e);
      return [];
    }),
    supabase.from("project_settings").select("category_id").eq("user_id", userId).maybeSingle(),
    readAllPages((pierwszy, ostatni) => {
      const zapytanie = supabase
        .from("tasks")
        .select("project_task_id, project_tasks!inner(project_milestones(name), projects!inner(id, title, status, color))")
        .eq("user_id", userId)
        .is("project_tasks.projects.deleted_at", null);
      return (from ? zapytanie.gte("due_date", from) : zapytanie).order("id", { ascending: true }).range(pierwszy, ostatni);
    }).catch((e) => {
      console.error("loadCalendarProjects: zadania", e);
      return [];
    }),
  ]);
  if (ustawienia.error) console.error("loadCalendarProjects: kategoria", ustawienia.error);
  return {
    projects,
    projectCategoryId: ustawienia.data?.category_id ?? null,
    projectTasks: new Map(
      zadania.map((z) => {
        const { projects: p, project_milestones: m } = z.project_tasks;
        return [z.project_task_id!, { milestone: m?.name ?? null, project: { ...p, status: p.status as BlockProject["status"] } }];
      }),
    ),
    // Wartości origin i status pilnuje check w bazie
    blockProjects: new Map(przypiete.map((p) => [p.block_id, { ...p.projects, status: p.projects.status as BlockProject["status"], origin: p.origin as BlockProject["origin"] }])),
  };
}
