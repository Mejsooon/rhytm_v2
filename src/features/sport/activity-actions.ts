"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { isFutureDay } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { activityKinds } from "./activities";
import { metKcal } from "./kcal";
import { loadSportAll } from "./load-sport";
import { BLAD_PRZYSZLOSCI, formatDuration } from "./model";
import { runRecords } from "./overview-model";
import { idSchema, isoDateSchema } from "./schemas";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

const kolorSchemat = z.object({
  kind: z.string().trim().min(1, "Wybierz rodzaj aktywności.").max(40, "Nazwa może mieć maksymalnie 40 znaków."),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
});

const schemat = kolorSchemat
  .extend({
    id: idSchema.optional(),
    hasDistance: z.boolean(),
    done: z.boolean(),
    date: isoDateSchema,
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Podaj godzinę w formacie GG:MM."),
    durationS: z.number().int().min(60, "Podaj czas trwania.").max(86400, "Czas musi być krótszy niż 24 h.").nullable(),
    distanceKm: z.number().positive("Dystans musi być większy od 0.").max(1000, "Za duży dystans.").nullable(),
    difficulty: z.number().int().min(1).max(10).nullable(),
    note: z
      .string()
      .max(1000, "Notatka może mieć maksymalnie 1000 znaków.")
      .transform((n) => (n.trim() === "" ? null : n)),
    showInCalendar: z.boolean(),
  })
  .refine((a) => !a.done || a.durationS !== null, { message: "Podaj czas trwania.", path: ["durationS"] });

// „Zmień kolory” i „Dodaj sport”: rodzaj bez zapisywania treningu. `hasDistance` tylko przy dodawaniu; bez niego
// nieznany rodzaj jest błędem
export async function saveKindColor(kind: string, color: string, hasDistance?: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = kolorSchemat.safeParse({ kind, color });
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const wlasne = await supabase.from("activity_kinds").select("id, name, color, has_distance").eq("user_id", user.id);
  const znany = activityKinds(wlasne.data ?? []).find((k) => k.name.toLowerCase() === parsed.data.kind.toLowerCase());
  const dystans = znany?.hasDistance ?? hasDistance;
  if (wlasne.error || typeof dystans !== "boolean") return { ok: false, message: BLAD_ZAPISU };
  const nazwa = znany?.name ?? parsed.data.kind;
  const wiersz = wlasne.data.find((k) => k.name.toLowerCase() === nazwa.toLowerCase());
  const { error } = wiersz
    ? await supabase.from("activity_kinds").update({ color: parsed.data.color }).eq("id", wiersz.id).eq("user_id", user.id)
    : await supabase.from("activity_kinds").insert({ user_id: user.id, name: nazwa, color: parsed.data.color, has_distance: dystans });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  return { ok: true };
}

export type ActivityInput = z.input<typeof schemat>;

// Zapis innej aktywności: sesja typu 'other' + wiersz activities; własny rodzaj albo zmieniony kolor
// trafia do activity_kinds.
// `field` wskazuje pole okna, przy którym pokazać błąd.
export async function saveActivity(input: ActivityInput): Promise<ActionResult & { field?: "date" }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = schemat.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const a = parsed.data;

  const [profil, rodzajeRes] = await Promise.all([
    supabase.from("profiles").select("timezone, weight_kg").eq("user_id", user.id).maybeSingle(),
    supabase.from("activity_kinds").select("id, name, color, has_distance").eq("user_id", user.id),
  ]);
  if (profil.error || rodzajeRes.error) return { ok: false, message: BLAD_ZAPISU };
  if (a.done && (await isFutureDay(supabase, user.id, a.date, safeTimezone(profil.data?.timezone)))) return { ok: false, message: BLAD_PRZYSZLOSCI, field: "date" };

  const wlasne = rodzajeRes.data ?? [];
  const znany = activityKinds(wlasne).find((k) => k.name.toLowerCase() === a.kind.toLowerCase());
  // Nazwa jak w istniejącym rodzaju (bez rozróżniania wielkości liter)
  const nazwa = znany?.name ?? a.kind;
  if (!znany || znany.color !== a.color) {
    const wiersz = wlasne.find((k) => k.name.toLowerCase() === nazwa.toLowerCase());
    const { error } = wiersz
      ? await supabase.from("activity_kinds").update({ color: a.color }).eq("id", wiersz.id)
      : await supabase
          .from("activity_kinds")
          .insert({ user_id: user.id, name: nazwa, color: a.color, has_distance: a.hasDistance });
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }

  // Sesja sprzed edycji: wraca, gdy zapis danych aktywności się nie uda
  let przedEdycja = null;
  // Stan sprzed edycji: powiadomienie o rekordzie tylko, gdy edycja go poprawia
  let poprzedni: { completed: boolean; kind: string; distance_km: number | null; duration_s: number | null; kcal: number | null } | null = null;
  if (a.id) {
    const [staraSesja, staraAktywnosc] = await Promise.all([
      supabase
        .from("sport_sessions")
        .select("title, start_local, end_local, note, completed, show_in_calendar, skipped_at, skip_reason")
        .eq("id", a.id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("activities").select("kind, distance_km, duration_s, kcal").eq("session_id", a.id).eq("user_id", user.id).maybeSingle(),
    ]);
    if (staraSesja.error || staraAktywnosc.error) return { ok: false, message: BLAD_ZAPISU };
    przedEdycja = staraSesja.data;
    if (staraSesja.data && staraAktywnosc.data) poprzedni = { completed: staraSesja.data.completed, ...staraAktywnosc.data };
  }

  const start = `${a.date}T${a.start}:00`;
  let dlugoscS = a.durationS;
  // Edycja planu bez podanego czasu zachowuje długość bloku, liczoną od nowego startu
  if (dlugoscS === null && przedEdycja?.end_local && !przedEdycja.completed)
    dlugoscS = (Date.parse(`${przedEdycja.end_local}Z`) - Date.parse(`${przedEdycja.start_local}Z`)) / 1000;
  const sesja = {
    title: nazwa,
    start_local: start,
    end_local:
      dlugoscS !== null ? new Date(Date.parse(`${start}Z`) + dlugoscS * 1000).toISOString().slice(0, 19) : null,
    note: a.note,
    completed: a.done,
    show_in_calendar: a.showInCalendar,
    // Wynik albo nowy dzień zdejmuje wcześniejsze „niezrobiony”
    ...((a.done || (przedEdycja && przedEdycja.start_local.slice(0, 10) !== a.date)) && { skipped_at: null, skip_reason: null }),
  };

  let sessionId = a.id;
  if (sessionId) {
    const { data, error } = await supabase
      .from("sport_sessions")
      .update(sesja)
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .eq("type", "other")
      .select("id");
    if (error || !data?.length) return { ok: false, message: BLAD_ZAPISU };
  } else {
    const { data, error } = await supabase
      .from("sport_sessions")
      .insert({ ...sesja, user_id: user.id, type: "other" })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: BLAD_ZAPISU };
    sessionId = data.id;
  }

  const dystans = (znany?.hasDistance ?? a.hasDistance) ? a.distanceKm : null;
  // Edycja samej notatki albo trudności nie przelicza kcal dawnego treningu z dzisiejszej wagi
  const teSameKcal = poprzedni?.completed && poprzedni.kcal !== null && poprzedni.kind === nazwa && poprzedni.duration_s === a.durationS;
  const { error } = await supabase.from("activities").upsert(
    {
      session_id: sessionId,
      user_id: user.id,
      kind: nazwa,
      distance_km: dystans,
      duration_s: a.durationS,
      difficulty: a.difficulty,
      kcal: !a.done ? null : teSameKcal ? poprzedni!.kcal : metKcal(znany?.met ?? 5, a.durationS, profil.data?.weight_kg ?? null),
    },
    { onConflict: "session_id" },
  );
  if (error) {
    // Nowa sesja bez danych aktywności nie zostaje
    if (!a.id) await supabase.from("sport_sessions").delete().eq("id", sessionId);
    else if (przedEdycja)
      await supabase.from("sport_sessions").update(przedEdycja).eq("id", sessionId).eq("user_id", user.id);
    return { ok: false, message: BLAD_ZAPISU };
  }

  // Najdłuższa trasa rodzaju jako powiadomienie — jak saveRun (runRecords, klucz o:<rodzaj>, pierwszy wynik
  // nie jest rekordem, edycja bez poprawy też nie). Best-effort w after(): stara baza bez funkcji nie psuje zapisu.
  if (a.done && dystans !== null) {
    const id = sessionId;
    after(async () => {
      try {
        const wpisy = await loadSportAll(supabase, user.id);
        const ten = wpisy.find((i) => i.key === `s:${id}`);
        if (!ten) return;
        // Ta sesja na końcu: przy remisie rekord zostaje przy starszym wyniku
        const reszta = wpisy.filter((i) => i !== ten);
        const przed = new Set(runRecords(reszta, formatDuration).map((r) => r.key));
        // Wersja sprzed edycji jako osobny wpis: remis z nią (edycja bez poprawy) zostawia rekord przy niej
        const stary = poprzedni && {
          ...ten,
          key: "poprzedni",
          title: poprzedni.kind,
          distanceKm: poprzedni.distance_km,
          planned: !poprzedni.completed,
        };
        for (const r of runRecords([...reszta, ...(stary ? [stary] : []), ten], formatDuration)) {
          if (r.itemKey !== ten.key || !przed.has(r.key)) continue;
          // „BJJ”, „CrossFit” — skrót albo wielka litera w pierwszym słowie zostaje
          const nazwa = /\p{Lu}/u.test(r.label.split(" ")[0].slice(1)) ? r.label : r.label.charAt(0).toLocaleLowerCase("pl") + r.label.slice(1);
          const { error: bladRpc } = await supabase.rpc("add_event_notification", {
            p_kind: "record",
            p_ref: `${id}:${r.key}`,
            p_title: `Nowy rekord: ${nazwa}`,
            p_body: `Sport · ${r.value}`,
            p_url: "/sport",
          });
          if (bladRpc) console.error("add_event_notification (rekord aktywności):", bladRpc.message);
        }
      } catch (e) {
        console.error("Powiadomienie o rekordzie aktywności:", e);
      }
    });
  }

  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  return { ok: true, id: sessionId };
}
