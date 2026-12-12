"use server";

// Akcje treningu dowolnego rodzaju: niezrobiony, przeniesienie, powrót do planu, wydłużenie biegu i „Cofnij”.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { planGymSession, startWorkout } from "./actions";
import { sessionBefore, type SessionBefore as StanSesji, type SkipReason } from "./model";
import {
  deleteItemsSchema,
  idSchema,
  moveSchema,
  rescheduleSchema,
  runDistanceSchema,
  sessionBeforeSchema,
  skipReasonSchema,
  sportTargetSchema,
} from "./schemas";
import { serieDoPlanu, sesjeZWpisanymi } from "./template-sets";
import type { z } from "zod";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_TRENINGU = "Nie znaleziono treningu.";
const ZAKONCZONY = "Ten trening jest już zapisany jako zrobiony.";

export type SportTarget = { sessionId: string } | { templateId: string; date: IsoDate };
export type SessionBefore = StanSesji;
export type ChangeResult = { ok: true; id: string; before: SessionBefore } | { ok: false; message: string };

type Klient = Awaited<ReturnType<typeof createClient>>;
type Sesja = Database["public"]["Tables"]["sport_sessions"];

const plusMinuty = (lokalnie: string, min: number) =>
  new Date(Date.parse(`${lokalnie}Z`) + min * 60000).toISOString().slice(0, 19);
const ileMinut = (od: string, doo: string) => (Date.parse(`${doo}Z`) - Date.parse(`${od}Z`)) / 60000;

async function zalogowany() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

function odswiez() {
  revalidatePath("/sport");
  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
}

// Sesja po id albo po parze (szablon, dzień)
async function znajdzSesje(supabase: Klient, userId: string, cel: SportTarget) {
  const zapytanie = supabase
    .from("sport_sessions")
    .select(
      "id, type, start_local, end_local, show_in_calendar, skipped_at, skip_reason, completed, draft, template_id, template_date",
    )
    .eq("user_id", userId);
  return "sessionId" in cel
    ? await zapytanie.eq("id", cel.sessionId).maybeSingle()
    : await zapytanie.eq("template_id", cel.templateId).eq("template_date", cel.date).maybeSingle();
}

// Zmiana niezakończonej sesji, opcjonalnie z dystansem planowanego biegu. Najpierw dystans, potem sesja:
// gdy sesja się nie zapisze, dystans wraca do poprzedniego.
async function zmienSesje(
  supabase: Klient,
  userId: string,
  id: string,
  zmiany: Sesja["Update"],
  distanceKm?: number | null,
): Promise<boolean> {
  let staryDystans: number | null | undefined;
  if (distanceKm !== undefined) {
    const { data: bieg, error } = await supabase
      .from("runs")
      .select("distance_km")
      .eq("session_id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !bieg) return false;
    const { data: zmienione, error: bladDystansu } = await supabase
      .from("runs")
      .update({ distance_km: distanceKm })
      .eq("session_id", id)
      .eq("user_id", userId)
      .is("duration_s", null)
      .select("session_id");
    if (bladDystansu || !zmienione?.length) return false;
    staryDystans = bieg.distance_km;
  }

  const { data, error } = await supabase
    .from("sport_sessions")
    .update(zmiany)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", false)
    .select("id");
  if (!error && data?.length) return true;
  if (staryDystans !== undefined) {
    await supabase
      .from("runs")
      .update({ distance_km: staryDystans })
      .eq("session_id", id)
      .eq("user_id", userId)
      .is("duration_s", null);
  }
  return false;
}

// „Zostaw niezrobiony” i „Pomiń”. Wystąpienie szablonu dostaje własną sesję, bez serii; pusty szkic ustępuje jej miejsca.
export async function markMissed(target: SportTarget, reason: SkipReason | null): Promise<ChangeResult> {
  const { supabase, userId } = await zalogowany();
  const cel = sportTargetSchema.safeParse(target);
  const powod = skipReasonSchema.nullable().safeParse(reason);
  if (!cel.success || !powod.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await znajdzSesje(supabase, userId, cel.data);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (sesja?.completed) return { ok: false, message: ZAKONCZONY };
  const niezrobiony = { skipped_at: new Date().toISOString(), skip_reason: powod.data };

  if (sesja && !sesja.draft) {
    if (!(await zmienSesje(supabase, userId, sesja.id, niezrobiony))) return { ok: false, message: BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: sesja.id, before: sessionBefore(sesja) };
  }

  // Wpis z marszu (bez dnia planu) nie może być niezrobiony
  const templateId = "templateId" in cel.data ? cel.data.templateId : sesja?.template_id;
  const dzien = "templateId" in cel.data ? cel.data.date : sesja?.template_date;
  if (!templateId || !dzien) return { ok: false, message: BRAK_TRENINGU };
  const { data: szablon, error: bladSzablonu } = await supabase
    .from("workout_templates")
    .select("name, start_time")
    .eq("id", templateId)
    .eq("user_id", userId)
    .maybeSingle();
  if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
  if (!szablon) return { ok: false, message: BRAK_TRENINGU };

  if (sesja) {
    const wpisane = await sesjeZWpisanymi(supabase, userId, [sesja.id]);
    if (!wpisane) return { ok: false, message: BLAD_ZAPISU };
    if (wpisane.size > 0) return { ok: false, message: "Masz niedokończony wpis tego treningu." };
    // shortcut: seria wpisana między sprawdzeniem a usunięciem szkicu przepadnie; funkcja w bazie, gdy to się zdarzy
    // Gdy wstawienie niżej padnie, zginie tylko pusty szkic, a wystąpienie dalej stoi w planie
    const { error: bladSzkicu } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", sesja.id)
      .eq("user_id", userId)
      .eq("draft", true);
    if (bladSzkicu) return { ok: false, message: BLAD_ZAPISU };
  }
  const start = `${dzien}T${szablon.start_time.slice(0, 5)}:00`;
  const { data: nowa, error: bladWstawienia } = await supabase
    .from("sport_sessions")
    .insert({
      user_id: userId,
      type: "gym",
      title: szablon.name,
      start_local: start,
      end_local: plusMinuty(start, 90),
      template_id: templateId,
      template_date: dzien,
      ...niezrobiony,
    })
    .select("id")
    .single();
  if (bladWstawienia?.code === "23505") {
    // Ktoś (druga karta) właśnie utworzył sesję tego dnia: zmieniamy ją, zamiast tworzyć drugą
    const { data: istniejaca } = await znajdzSesje(supabase, userId, { templateId, date: dzien });
    if (istniejaca?.completed) return { ok: false, message: ZAKONCZONY };
    if (!istniejaca || istniejaca.draft || !(await zmienSesje(supabase, userId, istniejaca.id, niezrobiony)))
      return { ok: false, message: BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: istniejaca.id, before: sessionBefore(istniejaca) };
  }
  if (bladWstawienia || !nowa) return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true, id: nowa.id, before: null };
}

// „Przenieś”: nowy dzień, bez podanych godzin te same co były (długość też, także przez północ)
export async function moveSession(
  target: SportTarget,
  date: IsoDate,
  start?: string,
  end?: string,
): Promise<ChangeResult> {
  const { supabase, userId } = await zalogowany();
  const cel = sportTargetSchema.safeParse(target);
  const termin = moveSchema.safeParse({ date, start, end });
  if (!cel.success) return { ok: false, message: BLAD_ZAPISU };
  if (!termin.success) return { ok: false, message: termin.error.issues[0]?.message ?? BLAD_ZAPISU };

  const { data: sesja, error } = await znajdzSesje(supabase, userId, cel.data);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (sesja?.completed) return { ok: false, message: ZAKONCZONY };

  let godzinaStartu = sesja?.start_local.slice(11, 16);
  let dlugosc = sesja?.end_local ? ileMinut(sesja.start_local, sesja.end_local) : null;
  // Wystąpienie ma w planie godzinę szablonu i 90 min, choćby otwarty szkic miał inne
  if ("templateId" in cel.data && (!sesja || sesja.draft)) {
    const { data: szablon, error: bladSzablonu } = await supabase
      .from("workout_templates")
      .select("start_time")
      .eq("id", cel.data.templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
    godzinaStartu = szablon?.start_time.slice(0, 5);
    dlugosc = 90;
  }
  if (!godzinaStartu) return { ok: false, message: BRAK_TRENINGU };

  const d = termin.data;
  const nowyStart = `${d.date}T${d.start ?? godzinaStartu}:00`;
  const nowyKoniec = d.end ? `${d.date}T${d.end}:00` : dlugosc !== null ? plusMinuty(nowyStart, dlugosc) : null;
  if (nowyKoniec !== null && nowyKoniec <= nowyStart) return { ok: false, message: "Koniec musi być po początku." };

  if (!sesja) {
    if (!("templateId" in cel.data) || nowyKoniec === null) return { ok: false, message: BRAK_TRENINGU };
    return planGymSession({
      templateId: cel.data.templateId,
      originalDate: cel.data.date,
      date: d.date,
      start: nowyStart.slice(11, 16),
      endDate: nowyKoniec.slice(0, 10),
      end: nowyKoniec.slice(11, 16),
      showInCalendar: true,
    });
  }

  if (!(await serieDoPlanu(supabase, userId, sesja))) return { ok: false, message: BLAD_ZAPISU };
  const zapisane = await zmienSesje(supabase, userId, sesja.id, {
    start_local: nowyStart,
    end_local: nowyKoniec,
    skipped_at: null,
    skip_reason: null,
    draft: false,
  });
  if (!zapisane) return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true, id: sesja.id, before: sessionBefore(sesja) };
}

// „Przywróć do planu”: trening przestaje być niezrobiony, termin bez zmian
export async function restoreToPlan(sessionId: string): Promise<ChangeResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(sessionId).success) return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await znajdzSesje(supabase, userId, { sessionId });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  if (sesja.completed) return { ok: false, message: ZAKONCZONY };
  if (
    !(await serieDoPlanu(supabase, userId, sesja)) ||
    !(await zmienSesje(supabase, userId, sesja.id, { skipped_at: null, skip_reason: null }))
  )
    return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true, id: sesja.id, before: sessionBefore(sesja) };
}

// „Wydłuż do X km”: dystans planowanego biegu i proporcjonalnie dłuższy blok (gdy ma koniec)
export async function extendRun(sessionId: string, distanceKm: number): Promise<ChangeResult> {
  const { supabase, userId } = await zalogowany();
  const dystans = runDistanceSchema.safeParse(distanceKm);
  if (!idSchema.safeParse(sessionId).success) return { ok: false, message: BLAD_ZAPISU };
  if (!dystans.success) return { ok: false, message: dystans.error.issues[0]?.message ?? BLAD_ZAPISU };

  const [{ data: sesja, error }, { data: bieg, error: bladBiegu }] = await Promise.all([
    znajdzSesje(supabase, userId, { sessionId }),
    supabase.from("runs").select("distance_km").eq("session_id", sessionId).eq("user_id", userId).maybeSingle(),
  ]);
  if (error || bladBiegu) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja || sesja.type !== "run" || !bieg) return { ok: false, message: BRAK_TRENINGU };
  if (sesja.completed) return { ok: false, message: ZAKONCZONY };

  const koniec =
    sesja.end_local && bieg.distance_km
      ? plusMinuty(
          sesja.start_local,
          Math.max(1, Math.round((ileMinut(sesja.start_local, sesja.end_local) * dystans.data) / bieg.distance_km)),
        )
      : sesja.end_local;
  if (!(await zmienSesje(supabase, userId, sesja.id, { end_local: koniec }, dystans.data)))
    return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true, id: sesja.id, before: { ...sessionBefore(sesja), distanceKm: bieg.distance_km } };
}

// „Cofnij” po każdej z akcji wyżej; zrobionego treningu nie rusza
export async function undoSession(id: string, before: SessionBefore): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  const stan = sessionBeforeSchema.safeParse(before);
  if (!idSchema.safeParse(id).success || !stan.success) return { ok: false, message: BLAD_ZAPISU };
  const przed = stan.data;

  if (przed === null) {
    const { data: sesja, error: bladSesji } = await znajdzSesje(supabase, userId, { sessionId: id });
    if (bladSesji) return { ok: false, message: BLAD_ZAPISU };
    if (!sesja) return { ok: false, message: BRAK_TRENINGU };
    if (sesja.completed) return { ok: false, message: ZAKONCZONY };
    // shortcut: seria wpisana między tym sprawdzeniem a usunięciem przepadnie; funkcja w bazie, gdy to się zdarzy
    const wpisane = await sesjeZWpisanymi(supabase, userId, [id]);
    if (!wpisane) return { ok: false, message: BLAD_ZAPISU };
    if (wpisane.size > 0) return { ok: false, message: "Ten trening ma już wpisane serie." };
    const { data, error } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("completed", false)
      .select("id");
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!data?.length) return { ok: false, message: BRAK_TRENINGU };
  } else {
    const zapisane = await zmienSesje(
      supabase,
      userId,
      id,
      {
        start_local: przed.startLocal,
        end_local: przed.endLocal,
        show_in_calendar: przed.showInCalendar,
        skipped_at: przed.skippedAt,
        skip_reason: przed.skipReason,
        ...(przed.draft && { draft: true }),
      },
      przed.distanceKm,
    );
    if (!zapisane) return { ok: false, message: BLAD_ZAPISU };
  }

  odswiez();
  return { ok: true };
}

// „Usuń”: bieg i serie sesji usuwa kaskada. Dni szablonów (podane i te z sesji) dostają pominięcie przed usunięciem:
// przerwanie w połowie zostawia najwyżej nieszkodliwe pominięcie, a nie wystąpienie, które wraca do planu.
// Sesja, której już nie ma, liczy się jako usunięta.
export async function deleteItems(input: {
  sessionIds: string[];
  occurrences: { templateId: string; date: IsoDate }[];
}): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  const dane = deleteItemsSchema.safeParse(input);
  if (!dane.success) return { ok: false, message: BLAD_ZAPISU };
  const { sessionIds, occurrences } = dane.data;

  const pominiecia = occurrences.map((o) => ({ template_id: o.templateId, user_id: userId, date: o.date }));
  // Po 100, bo identyfikatory idą w adresie zapytania
  const paczki = Array.from({ length: Math.ceil(sessionIds.length / 100) }, (_, n) => sessionIds.slice(n * 100, (n + 1) * 100));
  for (const ids of paczki) {
    const { data, error } = await supabase
      .from("sport_sessions")
      .select("template_id, template_date")
      .in("id", ids)
      .eq("user_id", userId);
    if (error) return { ok: false, message: BLAD_ZAPISU };
    for (const s of data ?? []) {
      if (s.template_id && s.template_date) pominiecia.push({ template_id: s.template_id, user_id: userId, date: s.template_date });
    }
  }
  // Cudzy szablon odrzuca RLS
  if (pominiecia.length > 0) {
    const { error } = await supabase
      .from("template_skips")
      .upsert(pominiecia, { onConflict: "template_id,date", ignoreDuplicates: true });
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }

  let blad = false;
  for (const ids of paczki) {
    const { error } = await supabase.from("sport_sessions").delete().in("id", ids).eq("user_id", userId);
    blad = Boolean(error);
    if (blad) break;
  }
  // Także po błędzie: część mogła się usunąć
  odswiez();
  return blad ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// „Rozpocznij”: plan dostaje started_at (status „W toku”); istniejącego znacznika nie nadpisujemy.
// Trening siłowy startuje przez startWorkout (przesuwa też godzinę startu).
export async function startSession(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("type, started_at, completed")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: "Nie znaleziono treningu." };
  if (sesja.type === "gym") return startWorkout(id);
  if (sesja.completed || sesja.started_at) return { ok: true };

  const { error: bladZapisu } = await supabase
    .from("sport_sessions")
    .update({ started_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("started_at", null);
  if (bladZapisu) return { ok: false, message: BLAD_ZAPISU };

  odswiez();
  return { ok: true };
}

// „Pomiń” starego ekranu: tylko niezakończony plan
export async function skipSession(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({ skipped_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", false)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Tego treningu nie można pominąć." };

  odswiez();
  return { ok: true };
}

// „Jak się czułeś?” z podsumowania siłowni: trudność zakończonego treningu (Ciężko 8, Dobrze 5, Lekko 3)
export async function setSessionDifficulty(id: string, difficulty: number): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 10)
    return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({ difficulty })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("completed", true)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Nie znaleziono treningu." };

  odswiez();
  revalidatePath("/sport/trening/[id]", "page");
  return { ok: true };
}

// „Zmień termin”: nowy termin przywraca też pominięty plan
export async function rescheduleSession(input: z.input<typeof rescheduleSchema>): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const d = parsed.data;

  const { data, error } = await supabase
    .from("sport_sessions")
    .update({
      start_local: `${d.date}T${d.start}:00`,
      end_local: `${d.date}T${d.end}:00`,
      show_in_calendar: d.showInCalendar,
      skipped_at: null,
      skip_reason: null,
    })
    .eq("id", d.id)
    .eq("user_id", userId)
    .eq("completed", false)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data?.length) return { ok: false, message: "Tego treningu nie można już przenieść." };

  odswiez();
  return { ok: true };
}
