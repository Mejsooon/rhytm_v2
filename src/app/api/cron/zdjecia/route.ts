import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

const PACZKA = 100;
const NAJWYZEJ_PACZEK = 50;

// Sprzątanie zdjęć, do których od doby nie prowadzi żaden wiersz (r. 22). Raz na dobę woła ją pg_net
// (dispatch_image_cleanup) z pustym body i nagłówkiem Authorization: Bearer <CRON_SECRET>. Odpowiedź { removed }.
// Pliki usuwa API Storage, bo samo usunięcie wiersza w storage.objects zostawiłoby plik.
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  // Porównanie w stałym czasie, jak w /api/cron/powiadomienia
  const token = Buffer.from(request.headers.get("authorization") ?? "");
  const sekret = Buffer.from(`Bearer ${cronSecret ?? ""}`);
  if (!cronSecret || token.length !== sekret.length || !timingSafeEqual(token, sekret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const klucz = process.env.SUPABASE_SECRET_KEY;
  if (!url || !klucz) {
    console.error("Zdjęcia nie są sprzątane: brak SUPABASE_SECRET_KEY");
    return Response.json({ error: "supabase not configured" }, { status: 503 });
  }
  const supabase = createClient<Database>(url, klucz, { auth: { persistSession: false, autoRefreshToken: false } });

  let removed = 0;
  for (let i = 0; i < NAJWYZEJ_PACZEK; i++) {
    const { data: sciezki, error } = await supabase.rpc("stale_page_images", { p_limit: PACZKA });
    if (error) {
      console.error(`Nie udało się odczytać nieużywanych zdjęć: ${error.code ?? "błąd"}`);
      return Response.json({ error: "database", removed }, { status: 500 });
    }
    if (!sciezki?.length) break;
    const { data: usuniete, error: bladPlikow } = await supabase.storage.from("page-images").remove(sciezki);
    if (bladPlikow) {
      console.error(`Nie udało się usunąć zdjęć: ${bladPlikow.name}`);
      return Response.json({ error: "storage", removed }, { status: 500 });
    }
    removed += usuniete.length;
    // Nic nie ubyło: następna paczka byłaby tą samą
    if (!usuniete.length || sciezki.length < PACZKA) break;
  }
  return Response.json({ removed });
}
