// Powiadomienia o rekordach siłowni, wspólne dla zapisu wpisu i starego zakończenia treningu (bez "use server": to nie jest akcja).
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import { loadSetsHistory } from "./load-sport";
import { effectiveKg, epley1rm, formatKg, isBodyweightKind, kindOf, recordSetIds } from "./model";

// Rekordy jak plakietki w podsumowaniu (recordSetIds); pierwszy wynik ćwiczenia nie jest rekordem.
// Best-effort, wołane w after(): stara baza bez funkcji albo błąd odczytu nie psują zapisu treningu.
export async function powiadomORekordach(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<void> {
  try {
    const [serieRes, profilRes] = await Promise.all([
      supabase.from("gym_sets").select("exercise_id").eq("session_id", sessionId).eq("user_id", userId),
      supabase.from("profiles").select("weight_kg").eq("user_id", userId).maybeSingle(),
    ]);
    if (serieRes.error) throw new Error(serieRes.error.message);
    if (profilRes.error) throw new Error(profilRes.error.message);
    const waga = profilRes.data?.weight_kg ?? null;
    const ids = [...new Set((serieRes.data ?? []).map((s) => s.exercise_id))];
    const historia = await loadSetsHistory(supabase, userId, ids);
    const tenTrening = historia.find((h) => h.sessionId === sessionId)?.sets ?? [];
    const { data: cwiczenia, error: bladCwiczen } = ids.length
      ? await supabase.from("exercises").select("id, name, kind, bodyweight").eq("user_id", userId).in("id", ids)
      : { data: [], error: null };
    if (bladCwiczen) throw new Error(bladCwiczen.message);
    for (const e of cwiczenia ?? []) {
      const bw = isBodyweightKind(kindOf(e));
      const rekordowe = recordSetIds(historia, e.id, bw, waga);
      const rekord = tenTrening.find((s) => rekordowe.has(s.id));
      const kg = rekord ? effectiveKg(rekord.weight_kg, bw, waga) : null;
      if (!rekord || kg === null) continue;
      // „przysiad”, ale „OHP” czy „CrossFit” — skrót albo wielka litera w pierwszym słowie zostaje
      const nazwa = /\p{Lu}/u.test(e.name.split(" ")[0].slice(1)) ? e.name : e.name.charAt(0).toLocaleLowerCase("pl") + e.name.slice(1);
      const { error: bladRpc } = await supabase.rpc("add_event_notification", {
        p_kind: "record",
        p_ref: `${sessionId}:${e.id}`,
        p_title: `Nowy rekord: ${nazwa}`,
        // Jak w makiecie i podsumowaniu treningu: szacowany 1RM (Epley); bez powtórzeń sam ciężar
        p_body: rekord.reps
          ? `Sport · szacowany 1RM ${formatKg(epley1rm(kg, rekord.reps))} kg`
          : `Sport · ${formatKg(kg)} kg`,
        p_url: "/sport",
      });
      if (bladRpc) console.error("add_event_notification (rekord):", bladRpc.message);
    }
  } catch (e) {
    console.error("Powiadomienie o rekordzie:", e);
  }
}
