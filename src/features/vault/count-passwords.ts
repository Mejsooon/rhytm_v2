import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

// Only the number of entries, without values. 0 also after a failed read.
export async function countPasswords(supabase: SupabaseClient<Database>, userId: string): Promise<number> {
  const { data } = await supabase
    .from("pages")
    .select("page_blocks(page_rows(count))")
    .eq("user_id", userId)
    .eq("template_key", "passwords")
    .eq("is_system", true)
    .is("deleted_at", null)
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.page_rows.deleted_at", null);
  return (data ?? [])
    .flatMap((page) => page.page_blocks)
    .flatMap((block) => block.page_rows)
    .reduce((sum, row) => sum + row.count, 0);
}
