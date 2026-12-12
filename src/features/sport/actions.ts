"use server";

import type { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { EXERCISE_LIBRARY } from "./library";
import { loadSetsHistory, loadSportAll } from "./load-sport";
import {
  effectiveKg,
  epley1rm,
  formatDuration,
  formatKg,
  isBodyweightKind,
  kindOf,
  recordSetIds,
  RUN_KIND_LABEL,
  runKcal,
  sessionBefore,
  templateOccurrences,
  type Feeling,
  type RunKind,
  type SessionBefore,
  type SessionRow,
  type SkipRow,
  type TemplateItemRow,
  type TemplateRow,
} from "./model";
import { runRecords } from "./overview-model";
import {
  exerciseInputSchema,
  exerciseMetaSchema,
  exerciseNameSchema,
  finishSchema,
  gymPlanSchema,
  gymSessionInputSchema,
  idSchema,
  isoDateSchema,
  runInputSchema,
  setPatchSchema,
  templateInputSchema,
  templateNameSchema,
} from "./schemas";
import { serieDoPlanu, serieZSzablonu, sesjeZWpisanymi } from "./template-sets";
import { limitResult } from "@/features/plan/limits";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_TRENINGU = "Nie znaleziono treningu.";
const BRAK_SZABLONU = "Nie znaleziono szablonu.";
const BRAK_CWICZENIA = "Nie znaleziono ćwiczenia.";
const BRAK_SERII = "Nie znaleziono serii.";
const BLAD_PRZYWROCENIA_POZYCJI =
  "Nie udało się zapisać ćwiczeń szablonu ani przywrócić poprzednich. Dodaj je ponownie.";
const ZAJETA_NAZWA = "Masz już ćwiczenie o tej nazwie.";
const DOMYSLNE_POWTORZENIA = "8–10";
const ZABRAKLO_SERII = "Odhacz przynajmniej jedną serię albo odrzuć trening.";

export type RunInput = {
  id?: string;
  kind: RunKind;
  date: IsoDate;
  start: string; // "HH:MM"
  distanceKm: number | null;
  durationS: number | null;
  difficulty: number | null;
  note: string;
  showInCalendar: boolean;
  plannedMin: number | null; // długość planu; przy biegu z czasem bez znaczenia
  feeling: Feeling | null;
};

// Jak ActionResult, ale błąd walidacji wskazuje pole formularza biegu
export type RunActionResult =
  | { ok: true; id?: string }
  | { ok: false; message: string; field?: keyof RunInput };

export type GymSessionInput = {
  date: IsoDate;
  start: string; // "HH:MM"; przy szablonie godzina pochodzi z szablonu
  templateId?: string;
};

// created = wiersz powstał teraz; false = dla tego szablonu i dnia już był
export type GymSessionResult = { ok: true; id: string; created: boolean } | { ok: false; message: string };
// before: null = sesja powstała teraz, inaczej jej stan sprzed zmiany terminu
export type GymPlanResult = { ok: true; id: string; before: SessionBefore } | { ok: false; message: string };

export type SetPatch = {
  weight_kg?: number | null;
  reps?: number | null;
  done?: boolean;
  set_type?: "N" | "W" | "D" | "F";
  duration_s?: number | null;
  distance_km?: number | null;
};

export type ExerciseInput = {
  id?: string;
  name: string;
  kind: "wr" | "bw" | "wbw" | "dur" | "dist";
  group: string;
  equipment: string;
};

export type TemplateInput = {
  id?: string;
  name: string;
  weekdays: number[];
  startTime: string; // "HH:MM"
  items: {
    exerciseName: string;
    setsCount: number;
    repsText: string;
    restS: number;
  }[];
};

const dwie = (n: number) => String(n).padStart(2, "0");

// Strefa i waga z profilu; null przy błędzie zapytania
// (akcja ma wtedy zwrócić błąd, a nie liczyć „dziś” w strefie serwera)
async function profileFor(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ timezone: string; weightKg: number | null } | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone, weight_kg")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return {
    timezone: safeTimezone(data?.timezone),
    weightKg: data?.weight_kg ?? null,
  };
}

// Id ćwiczeń użytkownika po nazwie bez wielkości liter (klucz: lower(nazwa)).
// Brakujące są tworzone (grupa mięśni i flaga masy ciała z biblioteki); null przy błędzie.
async function exerciseIdsByName(
  supabase: SupabaseClient<Database>,
  userId: string,
  names: string[],
): Promise<Map<string, string> | null> {
  const { data, error } = await supabase
    .from("exercises")
    .select("id, name")
    .eq("user_id", userId);
  if (error) return null;
  const wynik = new Map<string, string>();
  for (const e of data ?? []) wynik.set(e.name.toLowerCase(), e.id);

  for (const nazwa of names) {
    const klucz = nazwa.toLowerCase();
    if (wynik.has(klucz)) continue;
    const zBiblioteki = EXERCISE_LIBRARY.find(
      (l) => l.name.toLowerCase() === klucz,
    );
    const { data: nowe, error: bladWstawienia } = await supabase
      .from("exercises")
      .insert({
        user_id: userId,
        name: nazwa,
        muscle_group: zBiblioteki?.group ?? null,
        bodyweight: zBiblioteki?.bodyweight ?? false,
        kind: zBiblioteki?.kind ?? null,
        equipment: zBiblioteki?.equipment ?? null,
      })
      .select("id")
      .single();
    if (nowe) {
      wynik.set(klucz, nowe.id);
      continue;
    }
    // Równoległy zapis utworzył już to ćwiczenie (unikalne lower(name)) — czytamy je,
    // porównując nazwy w JS (bez wzorca ilike, w którym % _ * byłyby symbolami wieloznacznymi)
    if (bladWstawienia?.code !== "23505") return null;
    const { data: ponownie, error: bladPonownie } = await supabase
      .from("exercises")
      .select("id, name")
      .eq("user_id", userId);
    if (bladPonownie) return null;
    const istniejace = (ponownie ?? []).find(
      (e) => e.name.toLowerCase() === klucz,
    );
    if (!istniejace) return null;
    wynik.set(klucz, istniejace.id);
  }
  return wynik;
}

// Widoki, na które wpływa zmiana sesji (kalendarz główny pokazuje podgląd treningów)
function revalidateSport() {
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
}

export async function saveRun(input: RunInput): Promise<RunActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = runInputSchema.safeParse(input);
  if (!parsed.success) {
    const blad = parsed.error.issues[0];
    return {
      ok: false,
      message: blad?.message ?? BLAD_ZAPISU,
      field: blad?.path[0] as keyof RunInput | undefined,
    };
  }
  const dane = parsed.data;
  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };

  // Bieg z czasem jest wykonany (sesja completed = true, żeby listy „wykonanych” nie musiały czytać runs)
  const wykonany = dane.durationS !== null;
  // Waga z chwili biegu: przy edycji wykonanego biegu zostaje zapisana wcześniej
  let waga: number | null = null;
  // Wynik biegu sprzed edycji: powiadomienie o rekordzie tylko, gdy edycja go poprawia
  let poprzedni: { distance_km: number | null; duration_s: number | null } | null = null;
  // Sesja sprzed edycji: wraca, gdy zapis danych biegu się nie uda
  let staraSesja = null;
  if (dane.id) {
    const [sesjaRes, biegRes] = await Promise.all([
      supabase
        .from("sport_sessions")
        .select("title, start_local, end_local, note, completed, show_in_calendar, skipped_at, skip_reason")
        .eq("id", dane.id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("runs").select("weight_kg_snapshot, distance_km, duration_s").eq("session_id", dane.id).maybeSingle(),
    ]);
    if (sesjaRes.error || biegRes.error) return { ok: false, message: BLAD_ZAPISU };
    staraSesja = sesjaRes.data;
    waga = biegRes.data?.weight_kg_snapshot ?? null;
    poprzedni = biegRes.data;
  }

  const start = `${dane.date}T${dane.start}:00`;
  let dlugoscS = dane.durationS ?? (dane.plannedMin !== null ? dane.plannedMin * 60 : null);
  // Edycja planu bez podanej długości zachowuje długość bloku, liczoną od nowego startu
  if (dlugoscS === null && staraSesja?.end_local && !staraSesja.completed)
    dlugoscS = (Date.parse(`${staraSesja.end_local}Z`) - Date.parse(`${staraSesja.start_local}Z`)) / 1000;
  const sesja = {
    title: RUN_KIND_LABEL[dane.kind],
    start_local: start,
    end_local:
      dlugoscS !== null ? new Date(Date.parse(`${start}Z`) + dlugoscS * 1000).toISOString().slice(0, 19) : null,
    note: dane.note,
    completed: wykonany,
    show_in_calendar: dane.showInCalendar,
    // Wynik albo nowy dzień zdejmuje wcześniejsze „niezrobiony”
    ...((wykonany || (staraSesja && staraSesja.start_local.slice(0, 10) !== dane.date)) && { skipped_at: null, skip_reason: null }),
  };

  let sessionId: string;
  if (dane.id) {
    const { data: zmienione, error } = await supabase
      .from("sport_sessions")
      .update(sesja)
      .eq("id", dane.id)
      .eq("user_id", user.id)
      .eq("type", "run")
      .select("id");
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!zmienione || zmienione.length === 0)
      return { ok: false, message: BRAK_TRENINGU };
    sessionId = dane.id;
  } else {
    const { data: nowa, error } = await supabase
      .from("sport_sessions")
      .insert({ ...sesja, user_id: user.id, type: "run" })
      .select("id")
      .single();
    if (error || !nowa) return { ok: false, message: BLAD_ZAPISU };
    sessionId = nowa.id;
  }

  if (wykonany && waga === null) waga = profil.weightKg;
  if (!wykonany) waga = null;
  const bieg = {
    session_id: sessionId,
    user_id: user.id,
    kind: dane.kind,
    distance_km: dane.distanceKm,
    duration_s: dane.durationS,
    difficulty: dane.difficulty,
    feeling: dane.feeling,
    weight_kg_snapshot: waga,
    // Dystans jest wymagany przy czasie (walidacja), więc tu oba są liczbami
    kcal:
      dane.durationS !== null && dane.distanceKm !== null
        ? runKcal(dane.distanceKm, dane.durationS, waga)
        : null,
  };

  if (dane.id) {
    const { error } = await supabase
      .from("runs")
      .upsert(bieg, { onConflict: "session_id" });
    if (error) {
      if (staraSesja)
        await supabase.from("sport_sessions").update(staraSesja).eq("id", sessionId).eq("user_id", user.id);
      return { ok: false, message: BLAD_ZAPISU };
    }
  } else {
    const { error } = await supabase.from("runs").insert(bieg);
    if (error) {
      // Nie zostawiamy sesji biegu bez danych biegu
      await supabase.from("sport_sessions").delete().eq("id", sessionId);
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  // Rekordy biegu jako powiadomienia — jak karta rekordów (runRecords); rekordem jest klucz, którego wynik należy
  // do tej sesji, bije inne biegi i własny wynik sprzed edycji, a klucz miał wcześniejszy wynik innego biegu.
  // Ref sesja:klucz — baza nie powtórzy go tego samego dnia. Best-effort w after(): stara baza bez funkcji albo
  // błąd odczytu nie psują zapisu.
  if (wykonany) {
    after(async () => {
      try {
        const wpisy = await loadSportAll(supabase, user.id);
        const ten = wpisy.find((i) => i.key === `s:${sessionId}`);
        if (!ten) return;
        // Ta sesja na końcu: przy remisie rekord zostaje przy starszym wyniku
        const reszta = wpisy.filter((i) => i !== ten);
        const przed = new Set(runRecords(reszta, formatDuration).map((r) => r.key));
        // Wersja sprzed edycji jako osobny wpis: remis z nią (edycja bez poprawy) zostawia rekord przy niej
        const stary = poprzedni && {
          ...ten,
          key: "poprzedni",
          distanceKm: poprzedni.distance_km,
          durationS: poprzedni.duration_s,
          planned: poprzedni.duration_s === null,
        };
        for (const r of runRecords([...reszta, ...(stary ? [stary] : []), ten], formatDuration)) {
          if (r.itemKey !== ten.key || !przed.has(r.key)) continue;
          // „BJJ”, „CrossFit” — skrót albo wielka litera w pierwszym słowie zostaje
          const nazwa = /\p{Lu}/u.test(r.label.split(" ")[0].slice(1)) ? r.label : r.label.charAt(0).toLocaleLowerCase("pl") + r.label.slice(1);
          const { error: bladRpc } = await supabase.rpc("add_event_notification", {
            p_kind: "record",
            p_ref: `${sessionId}:${r.key}`,
            p_title: `Nowy rekord: ${nazwa}`,
            p_body: `Sport · ${r.value}`,
            p_url: "/sport",
          });
          if (bladRpc) console.error("add_event_notification (rekord biegu):", bladRpc.message);
        }
      } catch (e) {
        console.error("Powiadomienie o rekordzie biegu:", e);
      }
    });
  }

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id: sessionId };
}

export async function deleteSession(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  // Bieg i serie usuwa kaskada w bazie
  const { data: usuniete, error } = await supabase
    .from("sport_sessions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, template_id, template_date");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_TRENINGU };

  // Sesja z szablonu: pominięcie dnia, żeby wystąpienie szablonu nie wróciło jako plan
  const usunieta = usuniete[0];
  if (usunieta.template_id && usunieta.template_date) {
    const { error: bladPominiecia } = await supabase
      .from("template_skips")
      .upsert(
        {
          template_id: usunieta.template_id,
          user_id: user.id,
          date: usunieta.template_date,
        },
        { onConflict: "template_id,date", ignoreDuplicates: true },
      );
    if (bladPominiecia) {
      revalidateSport();
      revalidatePath("/dzis");
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  // Bez /sport/trening/[id]: odświeżona trasa usuniętej sesji dałaby mignięcie 404
  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true };
}

export async function skipTemplateOccurrence(
  templateId: string,
  date: IsoDate,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(templateId).success ||
    !isoDateSchema.safeParse(date).success
  )
    return { ok: false, message: BLAD_ZAPISU };

  // Ponowne pominięcie tego samego dnia jest po cichu ignorowane; cudzy szablon odrzuca RLS
  const { error } = await supabase
    .from("template_skips")
    .upsert(
      { template_id: templateId, user_id: user.id, date },
      { onConflict: "template_id,date", ignoreDuplicates: true },
    );
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidateSport();
  return { ok: true };
}

// Zmiana treningu w zaplanowanej sesji. Serii z wpisanymi wynikami nie kasujemy. null = w porządku.
async function zmienTrening(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  sessionId: string,
  templateId: string | null,
  date: string,
): Promise<string | null> {
  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("template_id, template_date, completed")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) return BLAD_ZAPISU;
  if (!sesja || sesja.completed) return "Tego treningu nie można już zmienić.";
  if (sesja.template_id === templateId) return null;

  const wpisane = await sesjeZWpisanymi(supabase, userId, [sessionId]);
  if (!wpisane) return BLAD_ZAPISU;
  if (wpisane.size > 0) {
    return "Trening ma już wpisane serie. Zmień sam termin albo usuń go i zaplanuj nowy.";
  }

  let tytul = "Trening siłowy";
  if (templateId) {
    const { data: szablon, error: bladSzablonu } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (bladSzablonu) return BLAD_ZAPISU;
    if (!szablon) return BRAK_SZABLONU;
    tytul = szablon.name;
  }

  // Dawne wystąpienie szablonu nie może wrócić do kalendarza po tej zmianie
  if (sesja.template_id && sesja.template_date) {
    const { error: bladPominiecia } = await supabase
      .from("template_skips")
      .upsert(
        { template_id: sesja.template_id, user_id: userId, date: sesja.template_date },
        { onConflict: "template_id,date", ignoreDuplicates: true },
      );
    if (bladPominiecia) return BLAD_ZAPISU;
  }

  const { error: bladZmiany } = await supabase
    .from("sport_sessions")
    .update({ title: tytul, template_id: templateId, template_date: templateId ? date : null })
    .eq("id", sessionId)
    .eq("user_id", userId);
  if (bladZmiany?.code === "23505") return "Ten szablon ma już trening tego dnia.";
  if (bladZmiany) return BLAD_ZAPISU;

  const { error: bladKasowania } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", sessionId)
    .eq("user_id", userId);
  if (bladKasowania) return BLAD_ZAPISU;
  if (templateId && !(await serieZSzablonu(supabase, userId, sessionId, templateId))) return BLAD_ZAPISU;
  return null;
}

// Planowanie treningu siłowego i zmiana terminu. Nowy plan to zwykła sesja z przyszłym terminem i końcem.
export async function planGymSession(input: z.input<typeof gymPlanSchema>): Promise<GymPlanResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = gymPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dane = parsed.data;

  let id = dane.sessionId;
  let utworzona = false;
  if (!id) {
    // Sesja (z seriami szablonu) powstaje jak przy starcie; `originalDate` trzyma template_date wystąpienia
    const nowa = await createGymSession({
      date: dane.originalDate ?? dane.date,
      start: dane.start,
      templateId: dane.templateId,
    });
    if (!nowa.ok) return nowa;
    id = nowa.id;
    utworzona = nowa.created;
  }
  // Po błędzie sesja utworzona przed chwilą nie zostaje w dniu oryginału; istniejącej nie ruszamy
  const przerwij = async (message: string) => {
    if (utworzona)
      await supabase.from("sport_sessions").delete().eq("id", id).eq("user_id", user.id).eq("completed", false);
    return { ok: false as const, message };
  };
  if (dane.newTemplateId !== undefined) {
    const blad = await zmienTrening(supabase, user.id, id, dane.newTemplateId, dane.date);
    if (blad) return przerwij(blad);
  }

  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("id, template_id, start_local, end_local, show_in_calendar, skipped_at, skip_reason, draft")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladSesji) return przerwij(BLAD_ZAPISU);
  if (!sesja) return przerwij(BRAK_TRENINGU);
  if (!(await serieDoPlanu(supabase, user.id, sesja))) return przerwij(BLAD_ZAPISU);

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({
      start_local: `${dane.date}T${dane.start}:00`,
      end_local: `${dane.endDate ?? dane.date}T${dane.end}:00`,
      show_in_calendar: dane.showInCalendar,
      // Nowy termin cofa wcześniejsze „Pomiń” i przejmuje niedokończony wpis tego dnia
      skipped_at: null,
      skip_reason: null,
      draft: false,
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .eq("completed", false)
    .select("id");
  if (error) return przerwij(BLAD_ZAPISU);
  if (!data?.length) return przerwij("Tego treningu nie można już przenieść.");

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id, before: utworzona ? null : sessionBefore(sesja) };
}

// Nowy trening siłowy: pusty albo z szablonu (wystąpienie szablonu w dniu `date`).
// Z szablonu jest idempotentny: druga próba dla tej samej pary (szablon, data) zwraca istniejącą sesję.
export async function createGymSession(
  input: GymSessionInput,
): Promise<GymSessionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = gymSessionInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;

  // Pusty trening
  if (!dane.templateId) {
    const { data: nowa, error } = await supabase
      .from("sport_sessions")
      .insert({
        user_id: user.id,
        type: "gym",
        title: "Trening siłowy",
        start_local: `${dane.date}T${dane.start}:00`,
        template_id: null,
        template_date: null,
      })
      .select("id")
      .single();
    if (error || !nowa) return { ok: false, message: BLAD_ZAPISU };
    revalidateSport();
    revalidatePath("/dzis");
    return { ok: true, id: nowa.id, created: true };
  }

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };

  const { data: szablon, error: bladSzablonu } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("id", dane.templateId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
  if (!szablon) return { ok: false, message: BRAK_SZABLONU };

  // Start = godzina szablonu; gdy startujemy dziś już po tej godzinie — teraz
  let start = szablon.start_time.slice(0, 5);
  const dzis = todayIso(profil.timezone);
  const teraz = minutesNow(profil.timezone);
  if (
    dane.date === dzis &&
    teraz > Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5))
  ) {
    start = `${dwie(Math.floor(teraz / 60))}:${dwie(teraz % 60)}`;
  }

  const { data: nowa, error: bladSesji } = await supabase
    .from("sport_sessions")
    .insert({
      user_id: user.id,
      type: "gym",
      title: szablon.name,
      start_local: `${dane.date}T${start}:00`,
      template_id: szablon.id,
      template_date: dane.date,
    })
    .select("id")
    .single();
  if (bladSesji?.code === "23505") {
    // Wystąpienie już rozpoczęte (drugie kliknięcie, druga karta) — zwracamy istniejącą sesję
    const { data: istniejaca, error: bladOdczytu } = await supabase
      .from("sport_sessions")
      .select("id")
      .eq("user_id", user.id)
      .eq("template_id", szablon.id)
      .eq("template_date", dane.date)
      .maybeSingle();
    if (bladOdczytu || !istniejaca) return { ok: false, message: BLAD_ZAPISU };
    return { ok: true, id: istniejaca.id, created: false };
  }
  if (bladSesji || !nowa) return { ok: false, message: BLAD_ZAPISU };

  if (!(await serieZSzablonu(supabase, user.id, nowa.id, szablon.id))) {
    // Bez serii sesja z szablonu byłaby pusta, a drugie „Rozpocznij” już by jej nie uzupełniło
    await supabase.from("sport_sessions").delete().eq("id", nowa.id);
    return { ok: false, message: BLAD_ZAPISU };
  }

  // „ostatnio” na karcie szablonu; błąd tutaj nie cofa treningu
  await supabase
    .from("workout_templates")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", szablon.id)
    .eq("user_id", user.id);

  revalidateSport();
  revalidatePath("/sport/szablony");
  revalidatePath("/dzis");
  return { ok: true, id: nowa.id, created: true };
}

// Ćwiczenie do treningu (istniejące po nazwie bez wielkości liter albo nowe) z 3 pustymi seriami.
// Zwraca id ćwiczenia; ćwiczenie już obecne w treningu nie jest dodawane drugi raz.
export async function addExercise(
  sessionId: string,
  name: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedName = exerciseNameSchema.safeParse(name);
  if (!idSchema.safeParse(sessionId).success)
    return { ok: false, message: BLAD_ZAPISU };
  if (!parsedName.success) {
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };

  const ids = await exerciseIdsByName(supabase, user.id, [parsedName.data]);
  const exerciseId = ids?.get(parsedName.data.toLowerCase());
  if (!exerciseId) return { ok: false, message: BLAD_ZAPISU };

  // Ćwiczenie na koniec treningu, serie 1–3. Gdy to samo ćwiczenie doda równolegle druga karta,
  // unikalność (session_id, exercise_id, set_no) odrzuci zapis (23505) — wtedy raz czytamy serie
  // ponownie: ćwiczenie już jest → gotowe, inaczej wstawiamy jeszcze raz z nową pozycją.
  for (let proba = 1; proba <= 2; proba++) {
    const { data: serie, error: bladSerii } = await supabase
      .from("gym_sets")
      .select("exercise_id, exercise_position")
      .eq("session_id", sessionId)
      .eq("user_id", user.id);
    if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
    if ((serie ?? []).some((s) => s.exercise_id === exerciseId))
      return { ok: true, id: exerciseId };

    const pozycja =
      Math.max(0, ...(serie ?? []).map((s) => s.exercise_position)) + 1;
    const { error } = await supabase.from("gym_sets").insert(
      [1, 2, 3].map((nr) => ({
        user_id: user.id,
        session_id: sessionId,
        exercise_id: exerciseId,
        exercise_position: pozycja,
        set_no: nr,
        weight_kg: null,
        reps: null,
        done: false,
      })),
    );
    if (error?.code === "23505" && proba === 1) continue;
    if (error) return { ok: false, message: BLAD_ZAPISU };
    break;
  }

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true, id: exerciseId };
}

export async function updateSet(
  id: string,
  patch: SetPatch,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = setPatchSchema.safeParse(patch);
  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  // Tylko pola podane w patch (undefined = bez zmiany)
  const zmiany: SetPatch = {};
  if (parsed.data.weight_kg !== undefined)
    zmiany.weight_kg = parsed.data.weight_kg;
  if (parsed.data.reps !== undefined) zmiany.reps = parsed.data.reps;
  if (parsed.data.done !== undefined) zmiany.done = parsed.data.done;
  if (parsed.data.set_type !== undefined) zmiany.set_type = parsed.data.set_type;
  if (parsed.data.duration_s !== undefined) zmiany.duration_s = parsed.data.duration_s;
  if (parsed.data.distance_km !== undefined) zmiany.distance_km = parsed.data.distance_km;
  if (Object.keys(zmiany).length === 0) return { ok: true };

  const { data: zmienione, error } = await supabase
    .from("gym_sets")
    .update(zmiany)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_SERII };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// Nowa seria na końcu ćwiczenia, z ciężarem i powtórzeniami poprzedniej
export async function addSet(
  sessionId: string,
  exerciseId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(sessionId).success ||
    !idSchema.safeParse(exerciseId).success
  )
    return { ok: false, message: BLAD_ZAPISU };

  // Numer serii = max + 1. Dwa szybkie „+ seria” (albo dwie karty) mogą policzyć ten sam numer —
  // unikalność (session_id, exercise_id, set_no) odrzuca drugi zapis (23505), więc raz czytamy serie
  // ponownie i wstawiamy z nowym numerem.
  let nowaId: string | null = null;
  for (let proba = 1; proba <= 2 && nowaId === null; proba++) {
    const { data: serie, error: bladSerii } = await supabase
      .from("gym_sets")
      .select("exercise_position, set_no")
      .eq("session_id", sessionId)
      .eq("exercise_id", exerciseId)
      .eq("user_id", user.id)
      .order("set_no", { ascending: true });
    if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
    const lista = serie ?? [];
    const poprzednia = lista[lista.length - 1];
    if (!poprzednia) return { ok: false, message: BRAK_CWICZENIA };

    const { data: nowa, error } = await supabase
      .from("gym_sets")
      .insert({
        user_id: user.id,
        session_id: sessionId,
        exercise_id: exerciseId,
        exercise_position: poprzednia.exercise_position,
        set_no: Math.max(...lista.map((s) => s.set_no)) + 1,
        weight_kg: null,
        reps: null,
        done: false,
      })
      .select("id")
      .single();
    if (error?.code === "23505" && proba === 1) continue;
    if (error || !nowa) return { ok: false, message: BLAD_ZAPISU };
    nowaId = nowa.id;
  }
  if (nowaId === null) return { ok: false, message: BLAD_ZAPISU };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true, id: nowaId };
}

export async function deleteSet(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  const { data: usuniete, error } = await supabase
    .from("gym_sets")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_SERII };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

export async function removeExercise(
  sessionId: string,
  exerciseId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(sessionId).success ||
    !idSchema.safeParse(exerciseId).success
  )
    return { ok: false, message: BLAD_ZAPISU };

  const { data: usuniete, error } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", sessionId)
    .eq("exercise_id", exerciseId)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_CWICZENIA };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// „Rozpocznij” albo pierwsza odhaczona seria: rusza licznik. Trening z dzisiaj zaczyna się teraz.
export async function startWorkout(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("start_local, started_at, completed")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  if (sesja.completed || sesja.started_at) return { ok: true };

  const dzis = todayIso(profil.timezone);
  const teraz = minutesNow(profil.timezone);
  const { error } = await supabase
    .from("sport_sessions")
    .update({
      started_at: new Date().toISOString(),
      ...(sesja.start_local.slice(0, 10) === dzis && {
        start_local: `${dzis}T${dwie(Math.floor(teraz / 60))}:${dwie(teraz % 60)}:00`,
        // Koniec z planu mógłby wypaść przed nowym startem (baza wymaga end_local > start_local)
        end_local: null,
      }),
    })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  revalidatePath("/dzis");
  return { ok: true };
}

// „Zapisz trening”: nieodhaczone serie znikają, trening jest wykonany.
export async function finishWorkout(
  id: string,
  dane: { difficulty?: number | null; note?: string } = {},
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };
  const parsed = finishSchema.safeParse(dane);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { difficulty, note } = parsed.data;

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("id, start_local, started_at, completed")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };

  // Bez ani jednej zrobionej serii usunęlibyśmy cały trening
  const { data: zrobione, error: bladZrobionych } = await supabase
    .from("gym_sets")
    .select("id")
    .eq("session_id", id)
    .eq("user_id", user.id)
    .eq("done", true)
    .limit(1);
  if (bladZrobionych) return { ok: false, message: BLAD_ZAPISU };
  if (!zrobione || zrobione.length === 0)
    return { ok: false, message: ZABRAKLO_SERII };

  // Koniec: start + czas z licznika (do 6 h — dłuższy to zapomniany licznik). Bez licznika: teraz,
  // a dla treningu nie z dziś albo „teraz” przed startem — start + 90 min.
  const start = sesja.start_local.slice(0, 19);
  const poMinutach = (min: number) =>
    new Date(Date.parse(`${start}Z`) + min * 60000).toISOString().slice(0, 19);
  const licznik = sesja.started_at
    ? Math.round((Date.now() - Date.parse(sesja.started_at)) / 60000)
    : null;
  let koniec: string;
  if (licznik !== null && licznik <= 360) {
    koniec = poMinutach(Math.max(1, licznik));
  } else {
    const dzis = todayIso(profil.timezone);
    const teraz = minutesNow(profil.timezone);
    koniec = `${dzis}T${dwie(Math.floor(teraz / 60))}:${dwie(teraz % 60)}:00`;
    if (start.slice(0, 10) !== dzis || koniec <= start) koniec = poMinutach(90);
  }

  const { error: bladUsuniecia } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", id)
    .eq("user_id", user.id)
    .eq("done", false);
  if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };

  const { data: zmienione, error } = await supabase
    .from("sport_sessions")
    .update({
      completed: true,
      end_local: koniec,
      ...(difficulty !== undefined ? { difficulty } : {}),
      ...(note !== undefined ? { note } : {}),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_TRENINGU };

  // Rekordy jako powiadomienia — jak plakietki w podsumowaniu (recordSetIds); pierwszy wynik ćwiczenia nie jest
  // rekordem. Ponowne zakończenie pomijamy (bez duplikatu innego dnia). Best-effort: stara baza bez funkcji
  // albo błąd odczytu nie psują zakończenia treningu; after() — zapis wraca, zanim zacznie się ta praca.
  if (!sesja.completed) {
    after(async () => {
      try {
        const { data: serieSesji, error: bladSerii } = await supabase
          .from("gym_sets")
          .select("exercise_id")
          .eq("session_id", id)
          .eq("user_id", user.id);
        if (bladSerii) throw new Error(bladSerii.message);
        const ids = [...new Set((serieSesji ?? []).map((s) => s.exercise_id))];
        const historia = await loadSetsHistory(supabase, user.id, ids);
        const tenTrening = historia.find((h) => h.sessionId === id)?.sets ?? [];
        const { data: cwiczenia, error: bladCwiczen } = ids.length
          ? await supabase.from("exercises").select("id, name, kind, bodyweight").eq("user_id", user.id).in("id", ids)
          : { data: [], error: null };
        if (bladCwiczen) throw new Error(bladCwiczen.message);
        for (const e of cwiczenia ?? []) {
          const bw = isBodyweightKind(kindOf(e));
          const rekordowe = recordSetIds(historia, e.id, bw, profil.weightKg);
          const rekord = tenTrening.find((s) => rekordowe.has(s.id));
          const kg = rekord ? effectiveKg(rekord.weight_kg, bw, profil.weightKg) : null;
          if (!rekord || kg === null) continue;
          // „przysiad”, ale „OHP” czy „CrossFit” — skrót albo wielka litera w pierwszym słowie zostaje
          const nazwa = /\p{Lu}/u.test(e.name.split(" ")[0].slice(1)) ? e.name : e.name.charAt(0).toLocaleLowerCase("pl") + e.name.slice(1);
          const { error: bladRpc } = await supabase.rpc("add_event_notification", {
            p_kind: "record",
            p_ref: `${id}:${e.id}`,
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
    });
  }

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  revalidatePath("/dzis");
  return { ok: true };
}

// „Odrzuć trening”: usuwa niezakończony trening bez pomijania dnia szablonu — plan wraca
export async function discardWorkout(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  const { data: usuniete, error } = await supabase
    .from("sport_sessions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .eq("completed", false)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_TRENINGU };

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true };
}

// „Powtórz trening” i „Duplikuj na inny dzień”: nowy trening z tymi samymi seriami, nieodhaczonymi.
// Bez date — dziś, teraz; z date — ten dzień o godzinie oryginału.
export async function copyWorkout(id: string, date?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (
    !idSchema.safeParse(id).success ||
    (date !== undefined && !isoDateSchema.safeParse(date).success)
  )
    return { ok: false, message: BLAD_ZAPISU };

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("title, start_local")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  const { data: serie, error: bladSerii } = await supabase
    .from("gym_sets")
    .select("exercise_id, exercise_position, set_no, weight_kg, reps, duration_s, distance_km, set_type")
    .eq("session_id", id)
    .eq("user_id", user.id);
  if (bladSerii) return { ok: false, message: BLAD_ZAPISU };

  const teraz = minutesNow(profil.timezone);
  const start = date
    ? `${date}T${sesja.start_local.slice(11, 19)}`
    : `${todayIso(profil.timezone)}T${dwie(Math.floor(teraz / 60))}:${dwie(teraz % 60)}:00`;
  const { data: nowa, error } = await supabase
    .from("sport_sessions")
    .insert({ user_id: user.id, type: "gym", title: sesja.title, start_local: start })
    .select("id")
    .single();
  if (error || !nowa) return { ok: false, message: BLAD_ZAPISU };
  if (serie && serie.length > 0) {
    const { error: bladKopii } = await supabase
      .from("gym_sets")
      .insert(serie.map((s) => ({ ...s, user_id: user.id, session_id: nowa.id, done: false })));
    if (bladKopii) {
      await supabase.from("sport_sessions").delete().eq("id", nowa.id);
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  revalidateSport();
  revalidatePath("/dzis");
  return { ok: true, id: nowa.id };
}

// Własne albo edytowane ćwiczenie. Zmiana rodzaju czyści serie tego ćwiczenia w treningu sessionId.
export async function saveExercise(
  input: ExerciseInput,
  sessionId?: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = exerciseInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  if (sessionId !== undefined && !idSchema.safeParse(sessionId).success)
    return { ok: false, message: BLAD_ZAPISU };
  const dane = parsed.data;
  const pola = {
    name: dane.name,
    kind: dane.kind,
    bodyweight: dane.kind === "bw" || dane.kind === "wbw",
    muscle_group: dane.group || null,
    equipment: dane.equipment || null,
  };

  let id = dane.id;
  let zmianaRodzaju = false;
  if (id) {
    const { data: stare, error: bladOdczytu } = await supabase
      .from("exercises")
      .select("kind, bodyweight")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
    if (!stare) return { ok: false, message: BRAK_CWICZENIA };
    zmianaRodzaju = kindOf(stare) !== dane.kind;
    const { error } = await supabase
      .from("exercises")
      .update(pola)
      .eq("id", id)
      .eq("user_id", user.id);
    if (error)
      return { ok: false, message: error.code === "23505" ? ZAJETA_NAZWA : BLAD_ZAPISU };
  } else {
    const { data: nowe, error } = await supabase
      .from("exercises")
      .insert({ ...pola, user_id: user.id })
      .select("id")
      .single();
    if (error || !nowe)
      return { ok: false, message: error?.code === "23505" ? ZAJETA_NAZWA : BLAD_ZAPISU };
    id = nowe.id;
  }

  if (zmianaRodzaju && sessionId) {
    const { error } = await supabase
      .from("gym_sets")
      .update({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false })
      .eq("session_id", sessionId)
      .eq("exercise_id", id)
      .eq("user_id", user.id);
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }

  revalidateSport();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true, id };
}

// Notatka i przerwa ćwiczenia (wspólne dla wszystkich treningów)
export async function updateExercise(
  id: string,
  meta: { note?: string; rest_s?: number },
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = exerciseMetaSchema.safeParse(meta);
  if (!idSchema.safeParse(id).success || !parsed.success)
    return { ok: false, message: BLAD_ZAPISU };
  const { note, rest_s } = parsed.data;

  const { error } = await supabase
    .from("exercises")
    .update({
      ...(note !== undefined ? { note: note.trim() || null } : {}),
      ...(rest_s !== undefined ? { rest_s } : {}),
    })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// Minione niezrobione wystąpienia szablonu (plan_since – wczoraj) jako sesje ze skipped_at. Wołane przed zmianą
// dni i usunięciem szablonu, bo potem nie da się ich już policzyć. Powtórka nic nie dubluje. false = nie udało się.
async function zapiszNiezrobione(
  supabase: SupabaseClient<Database>,
  userId: string,
  szablon: TemplateRow,
  dzis: IsoDate,
): Promise<boolean> {
  // shortcut: PostgREST oddaje do 1000 wierszy, czyli ok. 3 lata codziennego szablonu; potem czytać stronami
  const [pominieciaRes, sesjeRes] = await Promise.all([
    supabase
      .from("template_skips")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", szablon.id)
      .gte("date", szablon.plan_since)
      .lt("date", dzis),
    supabase
      .from("sport_sessions")
      .select("id, template_id, template_date, draft")
      .eq("user_id", userId)
      .eq("template_id", szablon.id)
      .gte("template_date", szablon.plan_since)
      .lt("template_date", dzis),
  ]);
  if (pominieciaRes.error || sesjeRes.error) return false;
  const sesje = (sesjeRes.data ?? []) as SessionRow[];

  // Szkic z wpisanymi seriami zostaje i trzyma swój dzień; pusty ustępuje niezrobionemu
  const wpisane = await sesjeZWpisanymi(supabase, userId, sesje.filter((s) => s.draft).map((s) => s.id));
  if (!wpisane) return false;
  const niezrobione = templateOccurrences(
    [szablon],
    (pominieciaRes.data ?? []) as SkipRow[],
    sesje.filter((s) => !s.draft || wpisane.has(s.id)).map((s) => ({ ...s, draft: false })),
    szablon.plan_since,
    addDays(dzis, -1),
  );
  if (niezrobione.length === 0) return true;

  const pusteSzkice = sesje.filter(
    (s) => s.draft && !wpisane.has(s.id) && niezrobione.some((i) => i.date === s.template_date),
  );
  if (pusteSzkice.length > 0) {
    // shortcut: seria wpisana między sprawdzeniem a usunięciem szkicu przepadnie; funkcja w bazie, gdy to się zdarzy
    const { error } = await supabase
      .from("sport_sessions")
      .delete()
      .in("id", pusteSzkice.map((s) => s.id))
      .eq("user_id", userId)
      .eq("draft", true);
    if (error) return false;
  }

  const { error } = await supabase.from("sport_sessions").upsert(
    niezrobione.map((i) => {
      const start = `${i.date}T${szablon.start_time.slice(0, 5)}:00`;
      return {
        user_id: userId,
        type: "gym",
        title: szablon.name,
        start_local: start,
        end_local: new Date(Date.parse(`${start}Z`) + i.durationMin * 60000).toISOString().slice(0, 19),
        template_id: szablon.id,
        template_date: i.date,
        skipped_at: new Date().toISOString(),
      };
    }),
    { onConflict: "template_id,template_date", ignoreDuplicates: true },
  );
  return !error;
}

export async function saveTemplate(
  input: TemplateInput,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = templateInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;
  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const dzis = todayIso(profil.timezone);

  const ids = await exerciseIdsByName(
    supabase,
    user.id,
    dane.items.map((i) => i.exerciseName),
  );
  if (!ids) return { ok: false, message: BLAD_ZAPISU };

  const pola = {
    name: dane.name,
    weekdays: dane.weekdays,
    start_time: dane.startTime,
  };
  let templateId: string;
  let starePozycje: TemplateItemRow[] = [];
  if (dane.id) {
    const { data: szablon, error: bladSzablonu } = await supabase
      .from("workout_templates")
      .select("*")
      .eq("id", dane.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
    if (!szablon) return { ok: false, message: BRAK_SZABLONU };
    // Nowe dni liczą się od dziś; minione niezrobione wg starych dni zapisujemy, zanim przepadną
    const noweDni = [...szablon.weekdays].sort().join() !== dane.weekdays.join();
    if (noweDni && !(await zapiszNiezrobione(supabase, user.id, szablon, dzis)))
      return { ok: false, message: BLAD_ZAPISU };

    const { data: zmienione, error } = await supabase
      .from("workout_templates")
      .update({ ...pola, ...(noweDni && { plan_since: dzis }) })
      .eq("id", dane.id)
      .eq("user_id", user.id)
      .select("id");
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!zmienione || zmienione.length === 0)
      return { ok: false, message: BRAK_SZABLONU };
    templateId = dane.id;

    // Dotychczasowe pozycje — do przywrócenia, gdyby zapis nowych się nie udał
    const { data: stare, error: bladStarych } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("template_id", templateId)
      .eq("user_id", user.id);
    if (bladStarych) return { ok: false, message: BLAD_ZAPISU };
    starePozycje = stare ?? [];

    // Pozycje zapisujemy od nowa w kolejności z formularza
    const { error: bladUsuniecia } = await supabase
      .from("workout_template_items")
      .delete()
      .eq("template_id", templateId)
      .eq("user_id", user.id);
    if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };
  } else {
    const { data: nowy, error } = await supabase
      .from("workout_templates")
      .insert({ ...pola, user_id: user.id, plan_since: dzis })
      .select("id")
      .single();
    if (error || !nowy) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
    templateId = nowy.id;
  }

  const { error: bladPozycji } = await supabase
    .from("workout_template_items")
    .insert(
      dane.items.map((i, nr) => ({
        user_id: user.id,
        template_id: templateId,
        exercise_id: ids.get(i.exerciseName.toLowerCase()) as string,
        position: nr + 1,
        sets_count: i.setsCount,
        reps_text: i.repsText,
        rest_s: i.restS,
      })),
    );
  if (bladPozycji) {
    // Nowy szablon bez pozycji nie ma sensu — cofamy go; przy edycji przywracamy stare pozycje
    if (!dane.id)
      await supabase.from("workout_templates").delete().eq("id", templateId);
    else if (starePozycje.length > 0) {
      const { error: bladPrzywrocenia } = await supabase
        .from("workout_template_items")
        .insert(starePozycje);
      // Szablon został bez ćwiczeń — mówimy to wprost, żeby użytkownik dodał je ponownie
      if (bladPrzywrocenia) {
        revalidateSport();
        revalidatePath("/sport/szablony");
        revalidatePath("/sport/szablony/[id]", "page");
        return { ok: false, message: BLAD_PRZYWROCENIA_POZYCJI };
      }
    }
    return { ok: false, message: BLAD_ZAPISU };
  }

  revalidateSport();
  revalidatePath("/sport/szablony");
  revalidatePath("/sport/szablony/[id]", "page");
  revalidatePath("/dzis");
  return { ok: true, id: templateId };
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data: szablon, error: bladSzablonu } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
  if (!szablon) return { ok: false, message: BRAK_SZABLONU };
  if (!(await zapiszNiezrobione(supabase, user.id, szablon, todayIso(profil.timezone))))
    return { ok: false, message: BLAD_ZAPISU };

  // Pozycje i pominięcia usuwa kaskada; utworzone sesje zostają (template_id → null)
  const { data: usuniete, error } = await supabase
    .from("workout_templates")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_SZABLONU };

  revalidateSport();
  revalidatePath("/sport/szablony");
  revalidatePath("/dzis");
  return { ok: true };
}

// „Zapisz jako szablon”: ćwiczenia w kolejności treningu, liczba serii jak w treningu,
// powtórzenia z pierwszej serii (bez nich „8–10”), przerwa 2:00, godzina startu treningu, bez dni
export async function saveSessionAsTemplate(
  sessionId: string,
  name: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedName = templateNameSchema.safeParse(name);
  if (!idSchema.safeParse(sessionId).success)
    return { ok: false, message: BLAD_ZAPISU };
  if (!parsedName.success) {
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  const profil = await profileFor(supabase, user.id);
  if (!profil) return { ok: false, message: BLAD_ZAPISU };
  const { data: sesja, error: bladSesji } = await supabase
    .from("sport_sessions")
    .select("id, start_local")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("type", "gym")
    .maybeSingle();
  if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };

  const { data: serie, error: bladSerii } = await supabase
    .from("gym_sets")
    .select("exercise_id, exercise_position, set_no, reps")
    .eq("session_id", sessionId)
    .eq("user_id", user.id)
    .order("exercise_position", { ascending: true })
    .order("set_no", { ascending: true });
  if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
  if (!serie || serie.length === 0)
    return { ok: false, message: "Dodaj przynajmniej jedno ćwiczenie." };

  // Ćwiczenia w kolejności pierwszego wystąpienia (serie są posortowane po pozycji i numerze)
  const pozycje: {
    exercise_id: string;
    sets_count: number;
    reps_text: string;
  }[] = [];
  for (const s of serie) {
    const istniejaca = pozycje.find((p) => p.exercise_id === s.exercise_id);
    if (istniejaca) {
      istniejaca.sets_count = Math.min(10, istniejaca.sets_count + 1);
      continue;
    }
    pozycje.push({
      exercise_id: s.exercise_id,
      sets_count: 1,
      reps_text: s.reps !== null ? String(s.reps) : DOMYSLNE_POWTORZENIA,
    });
  }

  const { data: nowy, error } = await supabase
    .from("workout_templates")
    .insert({
      user_id: user.id,
      name: parsedName.data,
      weekdays: [],
      start_time: sesja.start_local.slice(11, 16),
      plan_since: todayIso(profil.timezone),
    })
    .select("id")
    .single();
  if (error || !nowy) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };

  const { error: bladPozycji } = await supabase
    .from("workout_template_items")
    .insert(
      pozycje.map((p, nr) => ({
        ...p,
        user_id: user.id,
        template_id: nowy.id,
        position: nr + 1,
        rest_s: 120,
      })),
    );
  if (bladPozycji) {
    await supabase.from("workout_templates").delete().eq("id", nowy.id);
    return { ok: false, message: BLAD_ZAPISU };
  }

  revalidatePath("/sport");
  revalidatePath("/sport/szablony");
  return { ok: true, id: nowy.id };
}

export async function renameExercise(
  id: string,
  name: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedName = exerciseNameSchema.safeParse(name);
  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };
  if (!parsedName.success) {
    return {
      ok: false,
      message: parsedName.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  // Unikalność bez wielkości liter pilnuje indeks exercises_user_lower_name
  const { data: zmienione, error } = await supabase
    .from("exercises")
    .update({ name: parsedName.data })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error?.code === "23505") return { ok: false, message: ZAJETA_NAZWA };
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_CWICZENIA };

  revalidatePath("/sport");
  revalidatePath("/sport/cwiczenia/[id]", "page");
  revalidatePath("/sport/trening/[id]", "page");
  revalidatePath("/sport/szablony");
  return { ok: true };
}

// „Z masą ciała” w szczegółach ćwiczenia: kg serii to wtedy dociążenie (waga z profilu + kg)
export async function setExerciseBodyweight(
  id: string,
  bodyweight: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success || typeof bodyweight !== "boolean")
    return { ok: false, message: BLAD_ZAPISU };

  const { data: zmienione, error } = await supabase
    .from("exercises")
    .update({ bodyweight, kind: bodyweight ? "wbw" : "wr" })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_CWICZENIA };

  revalidatePath("/sport");
  revalidatePath("/sport/cwiczenia/[id]", "page");
  revalidatePath("/sport/trening/[id]", "page");
  revalidatePath("/sport/szablony");
  return { ok: true };
}
