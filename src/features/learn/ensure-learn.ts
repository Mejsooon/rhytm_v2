// Zakłada Naukę przy pierwszym wejściu do aplikacji: ustawienia, gatunki i książki z dawnej tabeli (tylko czyta stare strony).
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";

import type { FieldConfig, FieldType } from "@/features/pages/fields";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { booksFromTable, type NewBook } from "./import-books";

// true = moduł jest. Błąd daje log i false, następne wejście spróbuje znowu. cache(): pasek i strona dzielą jedno wywołanie.
export const ensureLearn = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: bladLogowania,
  } = await supabase.auth.getUser();
  if (!user) {
    if (bladLogowania && !isAuthSessionMissingError(bladLogowania)) console.error("Nauka: nie udało się sprawdzić użytkownika", bladLogowania);
    return false;
  }

  try {
    // Next zapamiętuje identyczne GET-y w jednym renderze, więc loadLearn czyta learn_settings innymi kolumnami niż user_id
    const { data: jest, error: bladUstawien } = await supabase.from("learn_settings").select("user_id").eq("user_id", user.id).maybeSingle();
    if (bladUstawien) throw bladUstawien;
    if (jest) return true;

    // Także strony i tabele z Kosza: ich książki trafiają do Kosza
    const { data: strony, error: bladStron } = await supabase
      .from("pages")
      .select("id, deleted_at, page_blocks(id, content, position, deleted_at, page_fields(id, name, type, config, position, is_title))")
      .eq("user_id", user.id)
      .eq("template_key", "books")
      .eq("page_blocks.type", "table");
    if (bladStron) throw bladStron;

    let cel: number | null = null;
    const ksiazki: NewBook[] = [];
    for (const strona of strony ?? []) {
      for (const blok of strona.page_blocks.sort((a, b) => a.position - b.position)) {
        const usunieto = blok.deleted_at ?? strona.deleted_at;
        const zTabeli = (blok.content as { settings?: { year_goal?: unknown } } | null)?.settings?.year_goal;
        // Pierwszy poprawny cel wygrywa
        if (cel === null && usunieto === null && typeof zTabeli === "number" && Number.isInteger(zTabeli) && zTabeli >= 1 && zTabeli <= 1000) cel = zTabeli;

        const wiersze: Parameters<typeof booksFromTable>[1] = [];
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
        ksiazki.push(...booksFromTable(pola, wiersze, usunieto));
      }
    }

    const { error } = await supabase.rpc("ensure_learn", { p_goal: cel, p_books: ksiazki as unknown as Json });
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Nie udało się założyć Nauki", e);
    return false;
  }
});
