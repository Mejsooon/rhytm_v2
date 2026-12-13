"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import { sportStatus } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database, Json } from "@/types/database";
import { courseChange, firstPlanDay, type BusySlot, type CourseChange } from "./course-model";
import { courseFromRow, doneStudyBlocks, loadCoursePlans } from "./load-learn";
import { studyWeek, type BlockPlan, type Course, type Platform, type Term } from "./model";
import {
  BLOCK_MINUTES,
  courseChangeSchema,
  courseInputSchema,
  courseUndoSchema,
  idSchema,
  learnGoalSchema,
  logIdsSchema,
  termInputSchema,
  ZLA_DLUGOSC,
} from "./schemas";

const BRAK_KURSU = "Nie znaleziono kursu.";
const BRAK_TERMINU = "Nie znaleziono terminu.";
const KURS_ZMIENIONY = "Kurs zmienił się w innym oknie. Odśwież stronę.";
const DATA_OD_DZIS = "Data nie może być wcześniejsza niż dziś.";

export type CourseInput = {
  title: string;
  platform: Platform;
  lessons: string[];
  lessonMin: number;
  due: IsoDate | null;
  status: "plan" | "active";
  plan: BlockPlan | null;
};
// updatedAt: wersja kursu po zapisie (surowy tekst), do następnej zmiany z tego samego ekranu.
// Bez `undo` nic się nie zmieniło. logIds: wpisy dodane przez zmianę (do „Nie licz czasu”). grew: o ile minut urósł dzisiejszy czas kursu,
// tylko przy kilku lekcjach naraz; puste także wtedy, gdy kurs się zapisał, a Kalendarza nie dało się odczytać.
export type CourseResult = ActionResult & { undo?: Json; updatedAt?: string; logIds?: string[]; grew?: number };

type Klient = SupabaseClient<Database>;
type Teraz = { timezone: string; today: IsoDate; nowMin: number };

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Chwila w strefie profilu; null przy błędzie odczytu (akcja zwraca wtedy błąd, zamiast liczyć w strefie serwera)
async function wczytajTeraz(supabase: Klient, userId: string): Promise<Teraz | null> {
  const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const timezone = safeTimezone(data?.timezone);
  return { timezone, today: todayIso(timezone), nowMin: minutesNow(timezone) };
}

function odswiez() {
  for (const adres of ["/nauka", "/nauka/kursy", "/kalendarz", "/dzis", "/ustawienia/kosz"]) revalidatePath(adres);
}

const bladKursu = (error: { message: string }) =>
  error.message === "course_changed" ? KURS_ZMIENIONY : error.message === "course_not_found" ? BRAK_KURSU : BLAD_ZAPISU;

// ---------- Kursy ----------

const chwilaLokalna = (date: IsoDate, min: number) =>
  `${date}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`;
const startBlokow = (plan: BlockPlan, title: string, t: Teraz) => ({
  start_local: chwilaLokalna(firstPlanDay(plan, t.today, t.nowMin), plan.startMin),
  duration_min: plan.durationMin,
  days: plan.days,
  timezone: t.timezone,
  title,
});

export async function addCourse(i: CourseInput): Promise<CourseResult & { id?: string }> {
  const { supabase, userId } = await zaloguj();
  const parsed = courseInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const k = parsed.data;
  const teraz = await wczytajTeraz(supabase, userId);
  if (!teraz) return { ok: false, message: BLAD_ZAPISU };
  if (k.due !== null && k.due < teraz.today) return { ok: false, message: DATA_OD_DZIS };

  const { data, error } = await supabase.rpc("save_learn_course", {
    p_id: null,
    p_expected: null,
    p_course: { title: k.title, platform: k.platform, lessons: k.lessons, lesson_min: k.lessonMin, due: k.due, status: k.status, block_plan: k.plan },
    p_log: null,
    p_blocks: k.status === "active" && k.plan ? { op: "start", ...startBlokow(k.plan, k.title, teraz) } : null,
  });
  if (error) return { ok: false, message: bladKursu(error) };
  odswiez();
  const zapisany = data as { id: string; saved_at: string };
  return { ok: true, id: zapisany.id, undo: data, updatedAt: zapisany.saved_at };
}

// Świeży kurs z terminem z Kalendarza; rzuca przy błędzie odczytu
async function wczytajKurs(supabase: Klient, userId: string, id: string): Promise<{ kurs: Course; teraz: Teraz } | null> {
  const [teraz, wiersz] = await Promise.all([
    wczytajTeraz(supabase, userId),
    supabase.from("learn_courses").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
  ]);
  if (wiersz.error || !teraz) throw new Error(wiersz.error?.message ?? "Brak profilu");
  if (!wiersz.data) return null;
  const plany = wiersz.data.status === "active" ? await loadCoursePlans(supabase, userId, teraz.today, teraz.nowMin, [id]) : null;
  return { kurs: courseFromRow({ ...wiersz.data, learn_terms: [] }, plany?.get(id)), teraz };
}

// Dzisiejsze minuty kursu po zmianie minus przed. `dziennik` to wpisy kursu sprzed zmiany (z danych „Cofnij”).
async function ileUroslo(
  supabase: Klient,
  userId: string,
  id: string,
  today: IsoDate,
  nowMin: number,
  dziennik: { date: string; minutes: number }[],
  dodane: number,
): Promise<number | undefined> {
  try {
    const [powiazania, kalendarz] = await Promise.all([
      supabase.from("learn_course_blocks").select("block_id, course_id").eq("user_id", userId).eq("course_id", id),
      loadCalendar(supabase, userId, { from: today, to: today }, undefined, today, { zeStatusami: true }),
    ]);
    if (powiazania.error) throw powiazania.error;
    const blocks = doneStudyBlocks(kalendarz, powiazania.data, null, today, today, nowMin);
    const log = dziennik.map((l) => ({ courseId: id, date: l.date, minutes: l.minutes }));
    const dzis = (wpisy: typeof log) => studyWeek({ today, log: wpisy, blocks, reading: [] })[6].courses;
    return dzis([...log, { courseId: id, date: today, minutes: dodane }]) - dzis(log);
  } catch (e) {
    // Kurs jest już zapisany, brakuje tylko liczby do toastu
    console.error("Nauka: nie udało się policzyć przyrostu czasu", e);
    return undefined;
  }
}

// Odczyt → courseChange → zapis. Gdy kurs zmienił się między odczytem a zapisem, jedna próba od nowa.
// `widziany` to wersja z ekranu: wartości policzone na starszej nie mogą nadpisać nowszego kursu.
async function zapiszKurs(id: string, zmiana: (kurs: Course) => CourseChange, widziany?: string): Promise<CourseResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KURSU };
  for (let proba = 1; ; proba++) {
    const wczytany = await wczytajKurs(supabase, userId, id).catch(() => "blad" as const);
    if (wczytany === "blad") return { ok: false, message: BLAD_ZAPISU };
    if (!wczytany) return { ok: false, message: BRAK_KURSU };
    const { kurs, teraz } = wczytany;
    if (widziany !== undefined && widziany !== kurs.updatedAt) return { ok: false, message: KURS_ZMIENIONY };
    const ch = zmiana(kurs);
    if (ch.kind === "details" && ch.due !== null && ch.due < teraz.today && ch.due !== kurs.due) return { ok: false, message: DATA_OD_DZIS };
    if (ch.kind === "plan" && ch.plan && !BLOCK_MINUTES.includes(ch.plan.durationMin) && ch.plan.durationMin !== kurs.plan?.durationMin)
      return { ok: false, message: ZLA_DLUGOSC };

    const { course, log, blocks } = courseChange(kurs, ch, teraz.today);
    // Np. „Ukończ lekcję” na ukończonym kursie
    if (Object.keys(course).length === 0 && !log && !blocks) return { ok: true, updatedAt: kurs.updatedAt };
    const plan = course.plan ?? kurs.plan;
    const { data, error } = await supabase.rpc("save_learn_course", {
      p_id: id,
      p_expected: kurs.updatedAt,
      // Pola undefined wypadają z JSON-a, więc zapisują się tylko zmienione kolumny
      p_course: {
        title: course.title,
        platform: course.platform,
        lessons: course.lessons,
        done: course.done,
        lesson_min: course.lessonMin,
        due: course.due,
        status: course.status,
        finished_on: course.finishedOn,
        block_plan: course.plan,
        deleted_at: course.deleted ? new Date().toISOString() : undefined,
      },
      p_log: log?.op === "add" ? { ...log, date: teraz.today, minutes: kurs.lessonMin } : log,
      p_blocks: blocks && {
        op: blocks,
        ...(blocks !== "start" && { now: chwilaLokalna(teraz.today, teraz.nowMin) }),
        ...(blocks !== "end" && plan && startBlokow(plan, kurs.title, teraz)),
      },
    });
    if (error?.message === "course_changed" && proba === 1) continue;
    if (error) return { ok: false, message: bladKursu(error) };
    odswiez();

    const undo = data as { saved_at: string; log: { date: string; minutes: number }[]; log_ids: string[] };
    const wynik: CourseResult = { ok: true, undo: data, updatedAt: undo.saved_at };
    if (undo.log_ids.length > 0) wynik.logIds = undo.log_ids;
    if (log?.op === "add" && log.to > log.from)
      wynik.grew = await ileUroslo(supabase, userId, id, teraz.today, teraz.nowMin, undo.log, undo.log_ids.length * kurs.lessonMin);
    return wynik;
  }
}

// „Cofnij” każdej zmiany, także nowego kursu i usunięcia = undoCourse.
// seenUpdatedAt: wersja kursu, którą widać na ekranie (updatedAt z danych albo z poprzedniego wyniku)
export async function changeCourse(id: string, ch: CourseChange, seenUpdatedAt?: string): Promise<CourseResult> {
  const parsed = courseChangeSchema.safeParse(ch);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  return zapiszKurs(id, () => parsed.data, seenUpdatedAt);
}

// Postęp + 1 liczony z bazy, więc każde kliknięcie to jedna lekcja
export async function completeNext(id: string): Promise<CourseResult> {
  return zapiszKurs(id, (kurs) => ({ kind: "progress", to: kurs.done + 1 }));
}

// updatedAt: przywrócona wersja; brak, gdy cofnięcie usunęło nowy kurs
export async function undoCourse(undo: Json): Promise<ActionResult & { updatedAt?: string }> {
  const { supabase } = await zaloguj();
  const parsed = courseUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.rpc("undo_learn_course", { p_undo: undo });
  if (error) return { ok: false, message: bladKursu(error) };
  odswiez();
  return { ok: true, updatedAt: parsed.data.before?.updated_at };
}

// „Nie licz czasu”: kasuje te wpisy, postęp zostaje. „Cofnij” zmiany kursu dalej działa.
export async function dropLessonTime(ids: string[]): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = logIdsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  // Porcjami, bo id idą w adresie zapytania; powtórka po błędzie niczego nie psuje
  for (let od = 0; od < parsed.data.length; od += 100) {
    const { error } = await supabase.from("learn_lesson_log").delete().eq("user_id", userId).in("id", parsed.data.slice(od, od + 100));
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  odswiez();
  return { ok: true };
}

// Z Kosza; bloków nie odtwarza, panel ma wtedy „Zaplanuj”
export async function restoreCourse(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KURSU };
  const { data, error } = await supabase.from("learn_courses").update({ deleted_at: null }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KURSU };
  odswiez();
  return { ok: true };
}

// Tylko z Kosza; czas lekcji zostaje w dzienniku
export async function deleteCourseForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KURSU };
  const { data, error } = await supabase
    .from("learn_courses")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KURSU };
  odswiez();
  return { ok: true };
}

export async function setLearnGoal(hours: number): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const cel = learnGoalSchema.safeParse(hours);
  if (!cel.success) return { ok: false, message: cel.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { data, error } = await supabase.from("profiles").update({ learn_goal_hours: cel.data }).eq("user_id", userId).select("user_id").maybeSingle();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// Zajęte terminy na 14 dni (planHits): bloki i treningi, bez bloków edytowanego kursu. Od wczoraj, bo trening może
// przechodzić przez północ.
export async function loadStudyBusy(excludeCourseId?: string): Promise<{ ok: true; busy: BusySlot[] } | { ok: false }> {
  const { supabase, userId } = await zaloguj();
  if (excludeCourseId !== undefined && !idSchema.safeParse(excludeCourseId).success) return { ok: false };
  try {
    const teraz = await wczytajTeraz(supabase, userId);
    if (!teraz) return { ok: false };
    const { today, nowMin } = teraz;
    const od = addDays(today, -1);
    const koniec = addDays(today, 13);
    const [dane, wlasne] = await Promise.all([
      loadCalendar(supabase, userId, { from: od, to: koniec }, undefined, today, { wszystkieTreningi: true }),
      excludeCourseId ? supabase.from("learn_course_blocks").select("block_id").eq("user_id", userId).eq("course_id", excludeCourseId) : null,
    ]);
    if (wlasne?.error) return { ok: false };
    const pominiete = new Set((wlasne?.data ?? []).map((x) => x.block_id));
    return {
      ok: true,
      busy: [
        ...expandOccurrences(dane.blocks, dane.exceptions, od, koniec)
          .filter((o) => !pominiete.has(o.blockId))
          .map((o) => ({ title: o.title, day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
        // Niezrobiony trening nie zajmuje terminu
        ...dane.sport
          .filter((i) => sportStatus(i, { today, nowMin }) !== "missed")
          .map((i) => ({ title: i.title, day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
      ],
    };
  } catch {
    return { ok: false };
  }
}

// ---------- Terminy ----------

// „Cofnij” zmiany = undoTerm z `before`, nowego = deleteTerm
export async function saveTerm(i: {
  id: string | null;
  courseId: string;
  name: string;
  date: IsoDate;
  startMin: number | null;
}): Promise<ActionResult & { id?: string; before?: Term }> {
  const { supabase, userId } = await zaloguj();
  const parsed = termInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const t = parsed.data;
  const [teraz, kurs, stary] = await Promise.all([
    wczytajTeraz(supabase, userId),
    supabase.from("learn_courses").select("id").eq("id", t.courseId).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    t.id === null
      ? null
      : supabase
          .from("learn_terms")
          .select("id, course_id, name, date, start_min, done_at")
          .eq("id", t.id)
          .eq("course_id", t.courseId)
          .eq("user_id", userId)
          .is("deleted_at", null)
          .maybeSingle(),
  ]);
  if (!teraz || kurs.error || stary?.error) return { ok: false, message: BLAD_ZAPISU };
  if (!kurs.data) return { ok: false, message: BRAK_KURSU };
  if (stary && !stary.data) return { ok: false, message: BRAK_TERMINU };
  // Przy edycji wolno zostawić minioną datę
  if (t.date < teraz.today && t.date !== stary?.data?.date) return { ok: false, message: DATA_OD_DZIS };

  if (stary?.data) {
    const s = stary.data;
    const wynik = await zmienTermin(supabase, userId, s.id, { name: t.name, date: t.date, start_min: t.startMin });
    if (!wynik.ok) return wynik;
    return { ok: true, id: s.id, before: { id: s.id, courseId: s.course_id, name: s.name, date: s.date, startMin: s.start_min, done: s.done_at !== null } };
  }
  const { data, error } = await supabase
    .from("learn_terms")
    .insert({ user_id: userId, course_id: t.courseId, name: t.name, date: t.date, start_min: t.startMin })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, id: data.id };
}

// Usunięty termin zmienia tylko przywrócenie
async function zmienTermin(
  supabase: Klient,
  userId: string,
  id: string,
  kolumny: Database["public"]["Tables"]["learn_terms"]["Update"],
): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_TERMINU };
  const zapytanie = supabase.from("learn_terms").update(kolumny).eq("id", id).eq("user_id", userId);
  const { data, error } = await (kolumny.deleted_at === null ? zapytanie.not("deleted_at", "is", null) : zapytanie.is("deleted_at", null))
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_TERMINU };
  odswiez();
  return { ok: true };
}

// „Cofnij” edycji: poprzednia data może być miniona, więc saveTerm by ją odrzucił
export async function undoTerm(before: Term): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = termInputSchema.safeParse(before);
  if (!parsed.success || parsed.data.id === null) return { ok: false, message: BLAD_ZAPISU };
  const t = parsed.data;
  return zmienTermin(supabase, userId, parsed.data.id, { name: t.name, date: t.date, start_min: t.startMin });
}

export async function setTermDone(id: string, done: boolean): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  return zmienTermin(supabase, userId, id, { done_at: done ? new Date().toISOString() : null });
}

// Miękko; terminy nie mają miejsca w Koszu, tylko „Cofnij” = restoreTerm
export async function deleteTerm(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  return zmienTermin(supabase, userId, id, { deleted_at: new Date().toISOString() });
}

export async function restoreTerm(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  return zmienTermin(supabase, userId, id, { deleted_at: null });
}
