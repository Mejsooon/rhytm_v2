"use server";

// Wpis siłowni po treningu: otwarcie szkicu, zmiana szablonu, zapis i anulowanie. Serie zapisują się na bieżąco (actions.ts).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { z } from "zod";

import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { isFutureDay } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { powiadomORekordach } from "./gym-records";
import { gymMet, metKcal } from "./kcal";
import { BLAD_PRZYSZLOSCI, DOMYSLNA_PRZERWA_S, estimateMinutes, PRZERWANA_ZMIANA, seriesTarget, templateOccurrences } from "./model";
import { gymLogInputSchema, gymLogSaveSchema, idSchema } from "./schemas";
import { serieDoPlanu, serieZSzablonu, sesjeZWpisanymi } from "./template-sets";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_TRENINGU = "Nie znaleziono treningu.";
const BRAK_SZABLONU = "Nie znaleziono szablonu.";
const ZAKONCZONY = "Ten trening jest już zapisany jako zrobiony.";
const PUSTY_TYTUL = "Trening siłowy";

// saved: trening jest już zapisany jako zrobiony, nie udało się tylko sprzątanie albo szablon
export type GymSaveResult = { ok: true; id: string } | { ok: false; message: string; field?: "date"; saved?: true };

const plusMinuty = (lokalnie: string, min: number) =>
  new Date(Date.parse(`${lokalnie}Z`) + min * 60000).toISOString().slice(0, 19);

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
  revalidatePath("/sport/trening/[id]", "page");
}

// Szkic wpisu: pusty, z szablonu albo z wystąpienia szablonu (occurrenceDate). Zwraca id sesji.
export async function openGymLog(input: z.input<typeof gymLogInputSchema>): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  const parsed = gymLogInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dane = parsed.data;

  let tytul = PUSTY_TYTUL;
  let dlugosc = estimateMinutes([]);
  if (dane.templateId) {
    const [szablonRes, pozycjeRes] = await Promise.all([
      supabase.from("workout_templates").select("name").eq("id", dane.templateId).eq("user_id", userId).maybeSingle(),
      supabase.from("workout_template_items").select("sets_count, rest_s").eq("template_id", dane.templateId).eq("user_id", userId),
    ]);
    if (szablonRes.error || pozycjeRes.error) return { ok: false, message: BLAD_ZAPISU };
    if (!szablonRes.data) return { ok: false, message: BRAK_SZABLONU };
    tytul = szablonRes.data.name;
    dlugosc = estimateMinutes(pozycjeRes.data ?? []);
  }

  // Bez godziny startu trening właśnie się skończył (tuż po północy zaczął się więc poprzedniego dnia)
  let start = `${dane.date}T${dane.start}:00`;
  if (!dane.start) {
    const { data: profil, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    start = plusMinuty(`${dane.date}T00:00:00`, minutesNow(safeTimezone(profil?.timezone)) - dlugosc);
  }
  const termin = { start_local: start, end_local: plusMinuty(start, dlugosc) };

  // Wpis bez wystąpienia: porzucony pusty szkic tego samego szablonu zamiast kolejnego (null = trzeba wstawić nowy)
  async function wolnyWpis(): Promise<ActionResult | null> {
    // shortcut: po edycji szablonu szkic ma jeszcze stare ćwiczenia; odtwarzać serie, gdy to zacznie przeszkadzać
    const szkice = supabase.from("sport_sessions").select("id, title").eq("user_id", userId).eq("type", "gym").eq("draft", true);
    const { data, error } = await (dane.templateId ? szkice.eq("template_id", dane.templateId) : szkice.is("template_id", null));
    if (error) return { ok: false, message: BLAD_ZAPISU };
    const wpisane = await sesjeZWpisanymi(supabase, userId, (data ?? []).map((s) => s.id));
    if (!wpisane) return { ok: false, message: BLAD_ZAPISU };
    const pusty = (data ?? []).find((s) => !wpisane.has(s.id));
    if (pusty) {
      const { data: zmienione, error: bladZmiany } = await supabase
        .from("sport_sessions")
        .update({ ...termin, title: tytul, template_date: null })
        .eq("id", pusty.id)
        .eq("user_id", userId)
        .eq("draft", true)
        .select("id");
      if (bladZmiany) return { ok: false, message: BLAD_ZAPISU };
      if (zmienione?.length) {
        // Szkic po usuniętym szablonie (ma jego tytuł) ma jeszcze jego ćwiczenia; dodane do pustego treningu zostają,
        // tak jak seria wpisana w tej chwili w drugiej karcie
        if (!dane.templateId && pusty.title !== PUSTY_TYTUL) {
          const { error: bladSerii } = await supabase
            .from("gym_sets")
            .delete()
            .eq("session_id", pusty.id)
            .eq("user_id", userId)
            .eq("done", false);
          if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
        }
        odswiez();
        return { ok: true, id: pusty.id };
      }
    }
    return null;
  }

  if (!dane.occurrenceDate) {
    if (dane.templateId) {
      // Niezakończony trening tego szablonu zamiast drugiego obok: inaczej plan zostałby niezrobiony. Najpierw ten,
      // który stoi tego dnia (też przeniesiony albo skopiowany), potem plan tego dnia przeniesiony gdzie indziej.
      const { data: otwarte, error: bladDnia } = await supabase
        .from("sport_sessions")
        .select("id, template_id, start_local, skipped_at, draft")
        .eq("user_id", userId)
        .eq("template_id", dane.templateId)
        .eq("completed", false)
        .or(`template_date.eq.${dane.date},and(start_local.gte.${dane.date},start_local.lt.${addDays(dane.date, 1)})`)
        .order("start_local", { ascending: true });
      if (bladDnia) return { ok: false, message: BLAD_ZAPISU };
      const wpisane = await sesjeZWpisanymi(supabase, userId, (otwarte ?? []).filter((s) => s.draft).map((s) => s.id));
      if (!wpisane) return { ok: false, message: BLAD_ZAPISU };
      // Porzucony pusty szkic tylko wtedy, gdy nie ma nic innego
      const zajete = (otwarte ?? []).filter((s) => !s.draft || wpisane.has(s.id));
      const doWyboru = zajete.length > 0 ? zajete : (otwarte ?? []);
      const tegoDnia = doWyboru.filter((s) => s.start_local.slice(0, 10) === dane.date);
      const zDnia = tegoDnia.find((s) => !s.skipped_at) ?? tegoDnia[0] ?? doWyboru[0];
      if (zDnia) {
        if (!(await serieDoPlanu(supabase, userId, zDnia))) return { ok: false, message: BLAD_ZAPISU };
        if (zDnia.draft && !wpisane.has(zDnia.id)) {
          // Pusty szkic sprzed kilku godzin dostaje nowy termin, a dzień planu zostaje
          const { error: bladTerminu } = await supabase.from("sport_sessions").update(termin).eq("id", zDnia.id).eq("user_id", userId).eq("draft", true);
          if (bladTerminu) return { ok: false, message: BLAD_ZAPISU };
          odswiez();
        }
        return { ok: true, id: zDnia.id };
      }
    }
    const wolny = await wolnyWpis();
    if (wolny) return wolny;
  }

  const wstaw = (dzienPlanu: string | null) =>
    supabase
      .from("sport_sessions")
      .insert({ user_id: userId, type: "gym", title: tytul, draft: true, template_id: dane.templateId ?? null, template_date: dzienPlanu, ...termin })
      .select("id")
      .single();
  let { data: nowa, error } = await wstaw(dane.occurrenceDate ?? null);
  if (error?.code === "23505" && dane.templateId && dane.occurrenceDate) {
    // To wystąpienie ma już sesję (szkic, plan albo zrobiony trening)
    const { data: istniejaca, error: bladOdczytu } = await supabase
      .from("sport_sessions")
      .select("id, template_id, skipped_at, draft, completed")
      .eq("user_id", userId)
      .eq("template_id", dane.templateId)
      .eq("template_date", dane.occurrenceDate)
      .maybeSingle();
    if (bladOdczytu || !istniejaca) return { ok: false, message: BLAD_ZAPISU };
    if (!istniejaca.draft && istniejaca.completed) {
      // Zrobiony trening z tego wystąpienia zostaje; drugi tego dnia to osobny wpis bez dnia planu
      const wolny = await wolnyWpis();
      if (wolny) return wolny;
      ({ data: nowa, error } = await wstaw(null));
    } else {
      if (!(await serieDoPlanu(supabase, userId, istniejaca))) return { ok: false, message: BLAD_ZAPISU };
      return { ok: true, id: istniejaca.id };
    }
  }
  if (error || !nowa) return { ok: false, message: BLAD_ZAPISU };

  if (dane.templateId && !(await serieZSzablonu(supabase, userId, nowa.id, dane.templateId))) {
    await supabase.from("sport_sessions").delete().eq("id", nowa.id).eq("user_id", userId).eq("draft", true);
    return { ok: false, message: BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true, id: nowa.id };
}

// „Zacznij od szablonu” w szkicu: nowy tytuł, szablon i puste serie. O wpisane serie pyta ekran.
export async function switchDraftTemplate(id: string, templateId: string | null): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success || !idSchema.nullable().safeParse(templateId).success)
    return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("template_id, draft, start_local")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  if (!sesja.draft) return { ok: false, message: "Szablon można zmienić tylko w niezapisanym wpisie." };
  const { data: pozycje, error: bladPozycji } = templateId
    ? await supabase.from("workout_template_items").select("exercise_id, sets_count, rest_s").eq("template_id", templateId).eq("user_id", userId)
    : { data: [], error: null };
  if (bladPozycji) return { ok: false, message: BLAD_ZAPISU };
  const tenSam = sesja.template_id === templateId;
  if (tenSam) {
    // Po przerwanej zmianie szkic ma stary szablon, a serie nowego: wtedy odtwarzamy je mimo tego samego wyboru
    const { data: serie, error: bladSerii } = await supabase.from("gym_sets").select("exercise_id").eq("session_id", id).eq("user_id", userId);
    if (bladSerii) return { ok: false, message: BLAD_ZAPISU };
    const wSzkicu = new Set((serie ?? []).map((s) => s.exercise_id));
    const wSzablonie = new Set((pozycje ?? []).map((p) => p.exercise_id));
    if (wSzkicu.size === wSzablonie.size && [...wSzkicu].every((e) => wSzablonie.has(e))) return { ok: true, id };
  }

  let tytul = PUSTY_TYTUL;
  if (templateId) {
    const { data: szablon, error: bladSzablonu } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .eq("user_id", userId)
      .maybeSingle();
    if (bladSzablonu) return { ok: false, message: BLAD_ZAPISU };
    if (!szablon) return { ok: false, message: BRAK_SZABLONU };
    tytul = szablon.name;
  }

  // Sesja na końcu: po błędzie szkic ma jeszcze stary szablon, więc ponowna próba robi wszystko od nowa
  // shortcut: zapis w drugiej karcie między sprawdzeniem a kasowaniem straci serie; funkcja w bazie, gdy to się zdarzy
  const { error: bladKasowania } = await supabase.from("gym_sets").delete().eq("session_id", id).eq("user_id", userId);
  if (bladKasowania) return { ok: false, message: BLAD_ZAPISU };
  if (templateId && !(await serieZSzablonu(supabase, userId, id, templateId))) {
    // Serie w bazie są już inne niż na ekranie
    odswiez();
    return { ok: false, message: PRZERWANA_ZMIANA };
  }
  const { data: zmienione, error: bladZmiany } = await supabase
    .from("sport_sessions")
    .update({
      title: tytul,
      template_id: templateId,
      end_local: plusMinuty(sesja.start_local.slice(0, 19), estimateMinutes(pozycje ?? [])),
      ...(!tenSam && { template_date: null }),
    })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("draft", true)
    .select("id");
  odswiez();
  if (bladZmiany || !zmienione?.length) return { ok: false, message: PRZERWANA_ZMIANA };
  return { ok: true, id };
}

// „Zapisz trening”. Kolejność: oznaczenie serii z wynikiem, sesja jednym zapisem (zrobiona od razu z końcem), potem puste serie, na końcu szablon.
// Błąd w środku nie rusza serii z wartościami, a ponowny zapis dokańcza resztę. Działa też na zrobionym treningu (edycja).
export async function saveGymLog(id: string, d: z.input<typeof gymLogSaveSchema>): Promise<GymSaveResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };
  const parsed = gymLogSaveSchema.safeParse(d);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dane = parsed.data;
  const { data: profil, error: bladProfilu } = await supabase.from("profiles").select("timezone, weight_kg").eq("user_id", userId).maybeSingle();
  if (bladProfilu) return { ok: false, message: BLAD_ZAPISU };
  if (await isFutureDay(supabase, userId, dane.date, safeTimezone(profil?.timezone))) return { ok: false, message: BLAD_PRZYSZLOSCI, field: "date" };

  // Seria z wynikiem, ale bez done (stare kopie, wyczyszczony sam czas przy dystansie), zginęłaby razem z pustymi
  const { error: bladOznaczenia } = await supabase
    .from("gym_sets")
    .update({ done: true })
    .eq("session_id", id)
    .eq("user_id", userId)
    .eq("done", false)
    .or("reps.gt.0,duration_s.gt.0,distance_km.gt.0");
  if (bladOznaczenia) return { ok: false, message: BLAD_ZAPISU };

  const [{ data: sesja, error }, { data: zrobione, error: bladSerii }] = await Promise.all([
    supabase
      .from("sport_sessions")
      .select("template_id, template_date, draft, completed, start_local, end_local, difficulty, kcal")
      .eq("id", id)
      .eq("user_id", userId)
      .eq("type", "gym")
      .maybeSingle(),
    supabase
      .from("gym_sets")
      .select("id, exercise_id, reps, duration_s, distance_km, set_type")
      .eq("session_id", id)
      .eq("user_id", userId)
      .eq("done", true)
      .order("exercise_position", { ascending: true })
      .order("set_no", { ascending: true }),
  ]);
  if (error || bladSerii) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  if (!zrobione?.length) return { ok: false, message: "Wpisz przynajmniej jedną serię." };

  // Szkic zamyka dzień planu, w którym trening się odbył, o ile szablon wtedy wypada i dzień jest wolny
  let dzienPlanu: string | undefined;
  if (sesja.draft && sesja.template_id && sesja.template_date !== dane.date) {
    const [szablonRes, pominieciaRes, inneRes] = await Promise.all([
      supabase.from("workout_templates").select("*").eq("id", sesja.template_id).eq("user_id", userId).maybeSingle(),
      supabase.from("template_skips").select("*").eq("template_id", sesja.template_id).eq("user_id", userId).eq("date", dane.date),
      supabase
        .from("sport_sessions")
        .select("*")
        .eq("template_id", sesja.template_id)
        .eq("user_id", userId)
        .eq("template_date", dane.date)
        .neq("id", id),
    ]);
    if (szablonRes.error || pominieciaRes.error || inneRes.error) return { ok: false, message: BLAD_ZAPISU };
    // Inny szkic tego dnia też go zajmuje (unikalna para szablon–dzień), a templateOccurrences szkice pomija
    const inne = (inneRes.data ?? []).map((s) => ({ ...s, draft: false }));
    if (szablonRes.data && templateOccurrences([szablonRes.data], [], pominieciaRes.data ?? [], inne, dane.date, dane.date).length > 0)
      dzienPlanu = dane.date;
  }

  const start = `${dane.date}T${dane.start}:00`;
  // Edycja samej notatki albo serii nie przelicza kcal dawnego treningu z dzisiejszej wagi
  const teSameKcal =
    sesja.completed &&
    sesja.kcal !== null &&
    sesja.difficulty === dane.difficulty &&
    sesja.end_local !== null &&
    Date.parse(`${sesja.end_local}Z`) - Date.parse(`${sesja.start_local}Z`) === dane.durationMin * 60000;
  const kcal = teSameKcal ? sesja.kcal : metKcal(gymMet(dane.difficulty), dane.durationMin * 60, profil?.weight_kg ?? null);
  const zapisz = (zakonczony: boolean, dzien?: string) =>
    supabase
      .from("sport_sessions")
      .update({
        completed: true,
        draft: false,
        start_local: start,
        end_local: plusMinuty(start, dane.durationMin),
        difficulty: dane.difficulty,
        kcal,
        note: dane.note,
        skipped_at: null,
        skip_reason: null,
        ...(dzien && { template_date: dzien }),
      })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("type", "gym")
      .eq("completed", zakonczony)
      .select("id");
  let wynik = await zapisz(sesja.completed, dzienPlanu);
  // Dzień planu zajęła w międzyczasie inna sesja: zostaje dotychczasowy
  if (wynik.error?.code === "23505") wynik = await zapisz(sesja.completed);
  // Tylko zapis, który sam zakończył trening, powiadamia o rekordach i zmienia „ostatnio używany”
  const zakonczylem = !sesja.completed && !wynik.error && Boolean(wynik.data?.length);
  // Drugie kliknięcie albo druga karta zakończyła trening przed nami: te same pola jeszcze raz
  if (!sesja.completed && !wynik.error && !zakonczylem) wynik = await zapisz(true);
  if (wynik.error) return { ok: false, message: BLAD_ZAPISU };
  if (!wynik.data?.length) return { ok: false, message: BRAK_TRENINGU };

  if (zakonczylem) {
    after(() => powiadomORekordach(supabase, userId, id));
    if (sesja.template_id) {
      // „ostatnio” na karcie szablonu; błąd tutaj nie cofa treningu
      await supabase
        .from("workout_templates")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", sesja.template_id)
        .eq("user_id", userId);
    }
  }
  odswiez();
  revalidatePath("/sport/szablony");

  // Warunek sprawdza baza w chwili kasowania: seria uzupełniona przed chwilą w drugiej karcie zostaje
  const { error: bladPustych } = await supabase
    .from("gym_sets")
    .delete()
    .eq("session_id", id)
    .eq("user_id", userId)
    .eq("done", false);
  if (bladPustych) return { ok: false, saved: true, message: "Trening jest zapisany, ale zostały puste serie. Spróbuj ponownie." };

  if (dane.updateTemplate && sesja.template_id) {
    const templateId = sesja.template_id;
    const { data: stare, error: bladStarych } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("template_id", templateId)
      .eq("user_id", userId)
      .order("position", { ascending: true });
    const pozycje = [...new Set(zrobione.map((s) => s.exercise_id))].map((exerciseId, i) => {
      const stara = stare?.find((p) => p.exercise_id === exerciseId);
      const serie = zrobione.filter((s) => s.exercise_id === exerciseId);
      const robocze = serie.filter((s) => s.set_type !== "W");
      return {
        // Nowa pozycja bierze id pierwszej serii, więc równoległy albo ponowny zapis jej nie zdubluje
        id: stara?.id ?? serie[0].id,
        user_id: userId,
        template_id: templateId,
        exercise_id: exerciseId,
        position: i + 1,
        // Ćwiczenie z samą rozgrzewką zostaje z jedną serią (baza przyjmuje 1–10)
        sets_count: Math.min(10, Math.max(1, robocze.length)),
        reps_text: stara?.reps_text ?? seriesTarget(robocze[0] ?? serie[0]),
        rest_s: stara?.rest_s ?? DOMYSLNA_PRZERWA_S,
      };
    });
    let bladSzablonu = bladStarych;
    if (!bladSzablonu) ({ error: bladSzablonu } = await supabase.from("workout_template_items").upsert(pozycje));
    // Zbędne pozycje dopiero po zapisaniu nowych: po błędzie szablon nie zostaje pusty
    if (!bladSzablonu)
      ({ error: bladSzablonu } = await supabase
        .from("workout_template_items")
        .delete()
        .eq("template_id", templateId)
        .eq("user_id", userId)
        .not("id", "in", `(${pozycje.map((p) => p.id).join(",")})`));
    revalidatePath("/sport/szablony/[id]", "page");
    if (bladSzablonu) return { ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." };
  }
  return { ok: true, id };
}

// „Anuluj”: szkic znika, a trening z planu zostaje z terminem i pustymi seriami
export async function cancelGymLog(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zalogowany();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("template_id, draft, completed")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!sesja) return { ok: false, message: BRAK_TRENINGU };
  if (sesja.completed) {
    odswiez();
    return { ok: false, message: ZAKONCZONY };
  }

  if (sesja.draft) {
    const { data: usuniete, error: bladUsuniecia } = await supabase
      .from("sport_sessions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("draft", true)
      .select("id");
    if (bladUsuniecia || !usuniete?.length) return { ok: false, message: BLAD_ZAPISU };
  } else if (sesja.template_id) {
    // shortcut: zapis w drugiej karcie między sprawdzeniem a kasowaniem straci serie; funkcja w bazie, gdy to się zdarzy
    const { error: bladKasowania } = await supabase.from("gym_sets").delete().eq("session_id", id).eq("user_id", userId);
    if (bladKasowania) return { ok: false, message: BLAD_ZAPISU };
    if (!(await serieZSzablonu(supabase, userId, id, sesja.template_id))) {
      odswiez();
      return { ok: false, message: "Trening został w planie, ale bez serii. Spróbuj ponownie." };
    }
  } else {
    // Bez szablonu nie ma z czego odtworzyć ćwiczeń, więc czyścimy same wartości
    const { error: bladCzyszczenia } = await supabase
      .from("gym_sets")
      .update({ weight_kg: null, reps: null, duration_s: null, distance_km: null, done: false })
      .eq("session_id", id)
      .eq("user_id", userId);
    if (bladCzyszczenia) return { ok: false, message: BLAD_ZAPISU };
  }

  odswiez();
  return { ok: true };
}
