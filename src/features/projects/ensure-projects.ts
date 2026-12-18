import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";

import { todayIso } from "@/components/controls/calendar-math";
import type { FieldConfig, FieldType } from "@/features/pages/fields";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { projectsFromTable, type NewProject } from "./import-projects";

// true = the module is ready. An error gives a log and false, the next visit tries again. cache(): the sidebar and the
// page share one call.
export const ensureProjects = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (!user) {
    if (authError && !isAuthSessionMissingError(authError)) console.error("Projekty: nie udało się sprawdzić użytkownika", authError);
    return false;
  }

  try {
    // Next remembers identical GETs within one render: whoever reads project_settings after the module is set up must
    // select other columns
    const { data: existing, error: settingsError } = await supabase.from("project_settings").select("user_id").eq("user_id", user.id).maybeSingle();
    if (settingsError) throw settingsError;
    if (existing) return true;

    const { data: profile, error: profileError } = await supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const today = todayIso(safeTimezone(profile?.timezone));

    // Pages and tables from the trash too: their projects go to the trash
    const { data: pages, error: pagesError } = await supabase
      .from("pages")
      .select("id, deleted_at, page_blocks(id, position, deleted_at, page_fields(id, name, type, config, position, is_title))")
      .eq("user_id", user.id)
      .eq("template_key", "projects")
      .eq("page_blocks.type", "table");
    if (pagesError) throw pagesError;

    const allAreas: string[] = [];
    const allProjects: NewProject[] = [];
    for (const page of pages ?? []) {
      for (const block of page.page_blocks.sort((a, b) => a.position - b.position)) {
        const rows: Parameters<typeof projectsFromTable>[1] = [];
        // PostgREST cuts a response at 1000 rows
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from("page_rows")
            .select("id, values, created_at, deleted_at")
            .eq("block_id", block.id)
            .order("id", { ascending: true })
            .range(offset, offset + 999);
          if (error) throw error;
          for (const row of data) {
            rows.push({
              id: row.id,
              values: (row.values ?? {}) as Record<string, unknown>,
              createdAt: row.created_at ?? new Date().toISOString(),
              deletedAt: row.deleted_at,
            });
          }
          if (data.length < 1000) break;
        }
        const fields = block.page_fields
          .map((f) => ({
            id: f.id,
            name: f.name,
            type: f.type as FieldType,
            config: (f.config ?? {}) as FieldConfig,
            position: f.position,
            isTitle: f.is_title,
          }))
          .sort((a, b) => a.position - b.position);
        const { areas, projects } = projectsFromTable(fields, rows, block.deleted_at ?? page.deleted_at, today);
        // ensure_projects skips repeats between tables
        allAreas.push(...areas);
        allProjects.push(...projects);
      }
    }

    const { error } = await supabase.rpc("ensure_projects", { p_areas: allAreas, p_projects: allProjects as unknown as Json });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Nie udało się założyć Projektów", e);
    return false;
  }
});
