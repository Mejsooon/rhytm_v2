import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

const BATCH_SIZE = 100;
const MAX_BATCHES = 50;

// Cleans up images no row has linked to for a day. pg_net calls it once a day (dispatch_image_cleanup) with an empty
// body and the header Authorization: Bearer <CRON_SECRET>. Response { removed }. The Storage API deletes the files,
// because deleting only the row in storage.objects would leave the file.
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  // Compared in constant time, as in /api/cron/powiadomienia
  const token = Buffer.from(request.headers.get("authorization") ?? "");
  const secret = Buffer.from(`Bearer ${cronSecret ?? ""}`);
  if (!cronSecret || token.length !== secret.length || !timingSafeEqual(token, secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    console.error("Zdjęcia nie są sprzątane: brak SUPABASE_SECRET_KEY");
    return Response.json({ error: "supabase not configured" }, { status: 503 });
  }
  const supabase = createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let removed = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data: paths, error } = await supabase.rpc("stale_page_images", { p_limit: BATCH_SIZE });
    if (error) {
      console.error(`Nie udało się odczytać nieużywanych zdjęć: ${error.code ?? "błąd"}`);
      return Response.json({ error: "database", removed }, { status: 500 });
    }
    if (!paths?.length) break;
    const { data: deleted, error: filesError } = await supabase.storage.from("page-images").remove(paths);
    if (filesError) {
      console.error(`Nie udało się usunąć zdjęć: ${filesError.name}`);
      return Response.json({ error: "storage", removed }, { status: 500 });
    }
    removed += deleted.length;
    // Nothing was removed: the next batch would be the same one
    if (!deleted.length || paths.length < BATCH_SIZE) break;
  }

  // Avatars and icons: replaced photos and files of accounts that no longer exist
  const { data: orphans, error: orphansError } = await supabase.rpc("stale_account_files", { p_limit: 1000 });
  // An old database does not have the function yet
  if (orphansError && orphansError.code !== "PGRST202") {
    console.error(`Nie udało się odczytać plików po kontach: ${orphansError.code ?? "błąd"}`);
    return Response.json({ error: "database", removed }, { status: 500 });
  }
  for (const bucket of ["avatars", "page-icons"]) {
    const paths = (orphans ?? []).filter((o) => o.bucket === bucket).map((o) => o.path);
    if (paths.length === 0) continue;
    const { data: deleted, error: filesError } = await supabase.storage.from(bucket).remove(paths);
    if (filesError) {
      console.error(`Nie udało się usunąć plików po kontach: ${filesError.name}`);
      return Response.json({ error: "storage", removed }, { status: 500 });
    }
    removed += deleted.length;
  }
  return Response.json({ removed });
}
