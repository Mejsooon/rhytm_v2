// Zakłada Projekty przy pierwszym wejściu do aplikacji: obszary i projekty z dawnej tabeli (tylko czyta stare strony).
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";

import { todayIso } from "@/components/controls/calendar-math";
import type { FieldConfig, FieldType } from "@/features/pages/fields";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Json } from "@/types/database";
import { projectsFromTable, type NewProject } from "./import-projects";

// true = moduł jest. Błąd daje log i false, następne wejście spróbuje znowu. cache(): pasek i strona dzielą jedno wywołanie.
export const ensureProjects = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: bladLogowania,
  } = await supabase.auth.getUser();
  if (!user) {
    if (bladLogowania && !isAuthSessionMissingError(bladLogowania)) console.error("Projekty: nie udało się sprawdzić użytkownika", bladLogowania);
    return false;
  }

  try {
    // Next zapamiętuje identyczne GET-y w jednym renderze: kto po założeniu modułu czyta project_settings, musi wybrać inne kolumny
    const { data: jest, error: bladUstawien } = await supabase.from("project_settings").select("user_id").eq("user_id", user.id).maybeSingle();
    if (bladUstawien) throw bladUstawien;
    if (jest) return true;

    const { data: profil, error: bladProfilu } = await supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle();
    if (bladProfilu) throw bladProfilu;
    const today = todayIso(safeTimezone(profil?.timezone));

    // Także strony i tabele z Kosza: ich projekty trafiają do Kosza
    const { data: strony, error: bladStron } = await supabase
      .from("pages")
      .select("id, deleted_at, page_blocks(id, position, deleted_at, page_fields(id, name, type, config, position, is_title))")
      .eq("user_id", user.id)
      .eq("template_key", "projects")
      .eq("page_blocks.type", "table");
    if (bladStron) throw bladStron;

    const obszary: string[] = [];
    const projekty: NewProject[] = [];
    for (const strona of strony ?? []) {
      for (const blok of strona.page_blocks.sort((a, b) => a.position - b.position)) {
        const wiersze: Parameters<typeof projectsFromTable>[1] = [];
        // PostgREST obcina odpowiedź do 1000 wierszy: czytamy stronami
        for (let od = 0; ; od += 1000) {
          const { data, error } = await supabase
            .from("page_rows")
            .select("id, values, created_at, deleted_at")
            .eq("block_id", blok.id)
            .order("id", { ascending: true })
            .range(od, od + 999);
          if (error) throw error;
          for (const w of data) {
            wiersze.push({
              id: w.id,
              values: (w.values ?? {}) as Record<string, unknown>,
              createdAt: w.created_at ?? new Date().toISOString(),
              deletedAt: w.deleted_at,
            });
          }
          if (data.length < 1000) break;
        }
        const pola = blok.page_fields
          .map((f) => ({
            id: f.id,
            name: f.name,
            type: f.type as FieldType,
            config: (f.config ?? {}) as FieldConfig,
            position: f.position,
            isTitle: f.is_title,
          }))
          .sort((a, b) => a.position - b.position);
        const { areas, projects } = projectsFromTable(pola, wiersze, blok.deleted_at ?? strona.deleted_at, today);
        // Powtórzenia między tabelami pomija ensure_projects
        obszary.push(...areas);
        projekty.push(...projects);
      }
    }

    const { error } = await supabase.rpc("ensure_projects", { p_areas: obszary, p_projects: projekty as unknown as Json });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Nie udało się założyć Projektów", e);
    return false;
  }
});
