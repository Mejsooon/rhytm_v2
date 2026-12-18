import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";

import type { FieldConfig, FieldType } from "@/features/pages/fields";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { booksFromTable, type NewBook } from "./import-books";

// true = the module exists. An error gives a log entry and false, the next visit tries again. cache(): the sidebar and
// the page share one call.
export const ensureLearn = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (!user) {
    if (authError && !isAuthSessionMissingError(authError)) console.error("Nauka: nie udało się sprawdzić użytkownika", authError);
    return false;
  }

  try {
    // Next memoizes identical GETs within one render, so loadLearn reads learn_settings with columns other than user_id
    const { data: existing, error: settingsError } = await supabase.from("learn_settings").select("user_id").eq("user_id", user.id).maybeSingle();
    if (settingsError) throw settingsError;
    if (existing) return true;

    // Also pages and tables from the trash: their books go to the trash
    const { data: pages, error: pagesError } = await supabase
      .from("pages")
      .select("id, deleted_at, page_blocks(id, content, position, deleted_at, page_fields(id, name, type, config, position, is_title))")
      .eq("user_id", user.id)
      .eq("template_key", "books")
      .eq("page_blocks.type", "table");
    if (pagesError) throw pagesError;

    let goal: number | null = null;
    const books: NewBook[] = [];
    for (const page of pages ?? []) {
      for (const block of page.page_blocks.sort((a, b) => a.position - b.position)) {
        const deletedAt = block.deleted_at ?? page.deleted_at;
        const fromTable = (block.content as { settings?: { year_goal?: unknown } } | null)?.settings?.year_goal;
        if (goal === null && deletedAt === null && typeof fromTable === "number" && Number.isInteger(fromTable) && fromTable >= 1 && fromTable <= 1000) goal = fromTable;

        const rows: Parameters<typeof booksFromTable>[1] = [];
        // PostgREST cuts a response to 1000 rows, so it is read in pages
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase
            .from("page_rows")
            .select("id, values, created_at, deleted_at")
            .eq("block_id", block.id)
            .order("id", { ascending: true })
            .range(from, from + 999);
          if (error) throw error;
          for (const result of data) {
            rows.push({
              id: result.id,
              values: (result.values ?? {}) as Record<string, unknown>,
              createdAt: result.created_at ?? new Date().toISOString(),
              deletedAt: result.deleted_at,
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
        books.push(...booksFromTable(fields, rows, deletedAt));
      }
    }

    const { error } = await supabase.rpc("ensure_learn", { p_goal: goal, p_books: books as unknown as Json });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Nie udało się założyć Nauki", e);
    return false;
  }
});
