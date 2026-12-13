// Dane obu ekranów Nauki: książki, kursy z terminami i blokami z Kalendarza, tydzień nauki.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, minutesNow, type CalendarData, type CalendarProfile } from "@/features/calendar/load-calendar";
import { expandOccurrences, isUpcoming, minutyZStartu, recurrenceDays, type BlockRow, type Recurrence } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince } from "@/features/habits/model";
import { SYMBOLE } from "@/features/money/model";
import { sportStatus } from "@/features/sport/model";
import { buildTodayBlocks } from "@/features/today/status-model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { BusySlot } from "./course-model";
import { ensureLearn } from "./ensure-learn";
import { studyWeek, type BlockPlan, type Book, type Course, type LearnData } from "./model";

// PostgREST obcina odpowiedź do 1000 wierszy: czytamy stronami, zawsze w ustalonej kolejności
export async function stronami<T>(strona: (pierwszy: number, ostatni: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const wiersze: T[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await strona(od, od + 999);
    if (error) throw new Error(error.message);
    wiersze.push(...(data ?? []));
    if ((data ?? []).length < 1000) return wiersze;
  }
}

// Zajęte terminy na `dni` dni (planHits): bloki i treningi. Od wczoraj, bo trening może przechodzić przez północ.
export async function loadBusy(
  supabase: SupabaseClient<Database>,
  userId: string,
  { today, nowMin }: { today: IsoDate; nowMin: number },
  dni: number,
  pominiete: string[],
): Promise<BusySlot[]> {
  const od = addDays(today, -1);
  const koniec = addDays(today, dni - 1);
  const dane = await loadCalendar(supabase, userId, { from: od, to: koniec }, undefined, today, { wszystkieTreningi: true });
  return [
    ...expandOccurrences(dane.blocks, dane.exceptions, od, koniec)
      .filter((o) => !pominiete.includes(o.blockId))
      .map((o) => ({ title: o.title, day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    // Niezrobiony trening nie zajmuje terminu
    ...dane.sport
      .filter((i) => sportStatus(i, { today, nowMin }) !== "missed")
      .map((i) => ({ title: i.title, day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
  ];
}

// Żywy termin bloków i najbliższy blok kursów, prosto z Kalendarza (razem ze zmianami zrobionymi tam).
// Kursu bez żadnego powiązanego bloku nie ma w wyniku; bez courseIds wszystkie kursy.
export async function loadCoursePlans(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  nowMin: number,
  courseIds?: string[],
): Promise<Map<string, Pick<Course, "plan" | "nextBlock">>> {
  const koniec = addDays(today, 28);
  const [powiazania, wyjatki, decyzje] = await Promise.all([
    stronami((pierwszy, ostatni) => {
      const zapytanie = supabase.from("learn_course_blocks").select("course_id, blocks(*)").eq("user_id", userId);
      return (courseIds ? zapytanie.in("course_id", courseIds) : zapytanie).order("block_id", { ascending: true }).range(pierwszy, ostatni);
    }),
    // Także wystąpienia z minionych dni przeniesione na później
    stronami((pierwszy, ostatni) =>
      supabase
        .from("block_exceptions")
        .select("*")
        .eq("user_id", userId)
        .or(`occurrence_date.gte.${today},new_start_local.gte.${today}T00:00:00`)
        .order("block_id", { ascending: true })
        .order("occurrence_date", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    stronami((pierwszy, ostatni) =>
      supabase
        .from("block_statuses")
        .select("block_id, occurrence_date")
        .eq("user_id", userId)
        .gte("occurrence_date", today)
        .not("status", "is", null)
        .order("occurrence_date", { ascending: true })
        .order("block_id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
  ]);
  // Decyzja przeniesionego wystąpienia leży pod jego oryginalną, minioną datą
  const przeniesione = wyjatki.filter((w) => w.occurrence_date < today && powiazania.some((p) => p.blocks.id === w.block_id));
  if (przeniesione.length > 0) {
    decyzje.push(
      ...(await stronami((pierwszy, ostatni) =>
        supabase
          .from("block_statuses")
          .select("block_id, occurrence_date")
          .eq("user_id", userId)
          .in("block_id", [...new Set(przeniesione.map((w) => w.block_id))])
          .in("occurrence_date", [...new Set(przeniesione.map((w) => w.occurrence_date))])
          .not("status", "is", null)
          .order("occurrence_date", { ascending: true })
          .order("block_id", { ascending: true })
          .range(pierwszy, ostatni),
      )),
    );
  }
  const zDecyzja = new Set(decyzje.map((s) => `${s.block_id}:${s.occurrence_date}`));

  const bloki = new Map<string, BlockRow[]>();
  for (const p of powiazania) bloki.set(p.course_id, [...(bloki.get(p.course_id) ?? []), p.blocks]);

  return new Map(
    [...bloki].map(([courseId, kursu]) => {
      const przyszle = expandOccurrences(kursu, wyjatki, today, koniec).filter((o) => isUpcoming(o, today, nowMin, zDecyzja));
      // Sama data until nie wystarcza: zakończona dziś seria ma until = dziś, choć jej ostatni blok już był
      const seria = kursu
        .filter((b) => {
          const rec = b.recurrence as Recurrence | null;
          return rec !== null && (rec.until === undefined || rec.until > koniec || przyszle.some((o) => o.blockId === b.id));
        })
        .sort((a, b) => b.start_local.localeCompare(a.start_local))
        .at(0);
      const rec = seria?.recurrence as Recurrence | undefined;
      const nastepny = przyszle.at(0);
      return [
        courseId,
        {
          plan:
            seria && rec
              ? {
                  days: recurrenceDays(rec, seria.start_local),
                  startMin: minutyZStartu(seria.start_local),
                  durationMin: seria.duration_min,
                }
              : null,
          nextBlock: nastepny ? { date: nastepny.date, startMin: nastepny.startMin } : null,
        },
      ];
    }),
  );
}

// Licznik „Nauka” w pasku i Ctrl K (jak inProgress): książki „Czytam” i kursy „W trakcie”; błąd odczytu rzuca
export async function loadLearnCount(supabase: SupabaseClient<Database>, userId: string): Promise<number> {
  // Pasek liczy równolegle z pierwszym założeniem modułu: bez czekania nie policzyłby przejętych książek
  if (!(await ensureLearn())) throw new Error("Nauka nie jest założona");
  const wyniki = await Promise.all([
    supabase.from("learn_books").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "now").is("deleted_at", null),
    supabase.from("learn_courses").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "active").is("deleted_at", null),
  ]);
  return wyniki.reduce((suma, { count, error }) => {
    if (error) throw new Error(error.message);
    return suma + (count ?? 0);
  }, 0);
}

// Zrobione bloki kursów, a bez powiązania tylko te z kategorii „Kursy”; pełną długością, jak „Czas w blokach” na Dziś
export function doneStudyBlocks(
  kalendarz: Pick<CalendarData, "blocks" | "exceptions" | "tasks" | "statuses" | "statusSince">,
  powiazania: { block_id: string; course_id: string }[],
  kategoria: string | null,
  od: IsoDate,
  today: IsoDate,
  nowMin: number,
): { courseId: string | null; date: IsoDate; minutes: number }[] {
  const kursBloku = new Map(powiazania.map((x) => [x.block_id, x.course_id]));
  return buildTodayBlocks({
    occurrences: expandOccurrences(kalendarz.blocks, kalendarz.exceptions, od, today),
    tasks: kalendarz.tasks,
    statuses: kalendarz.statuses,
    today,
    nowMin,
    since: kalendarz.statusSince,
  })
    .filter((b) => b.status === "done" || b.status === "partial")
    .filter((b) => kursBloku.has(b.blockId) || (kategoria !== null && b.categoryId === kategoria))
    .map((b) => ({ courseId: kursBloku.get(b.blockId) ?? null, date: b.day, minutes: b.durationMin }));
}

type Tabele = Database["public"]["Tables"];
// zKalendarza z loadCoursePlans; liczy się tylko kurs W trakcie, inne mają termin czekający na start
export function courseFromRow(
  k: Omit<Tabele["learn_courses"]["Row"], "user_id" | "created_at" | "deleted_at"> & {
    learn_terms: Pick<Tabele["learn_terms"]["Row"], "id" | "name" | "date" | "start_min" | "done_at">[];
  },
  zKalendarza: Pick<Course, "plan" | "nextBlock"> | undefined,
): Course {
  return {
    id: k.id,
    title: k.title,
    platform: k.platform as Course["platform"],
    lessons: k.lessons,
    done: k.done,
    lessonMin: k.lesson_min,
    due: k.due,
    status: k.status as Course["status"],
    finishedOn: k.finished_on,
    plan: k.status === "active" ? (zKalendarza?.plan ?? null) : (k.block_plan as BlockPlan | null),
    nextBlock: zKalendarza?.nextBlock ?? null,
    terms: k.learn_terms.map((t) => ({ id: t.id, courseId: k.id, name: t.name, date: t.date, startMin: t.start_min, done: t.done_at !== null })),
    // Surowy tekst z bazy: save_learn_course porównuje mikrosekundy, a Date by je uciął
    updatedAt: k.updated_at,
  };
}

// Błąd odczytu rzuca, zamiast pokazać puste półki
export async function loadLearn(supabase: SupabaseClient<Database>, userId: string): Promise<LearnData> {
  if (!(await ensureLearn())) throw new Error("Nauka nie jest założona");

  const { data: p, error: bladProfilu } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, currency, learn_goal_hours")
    .eq("user_id", userId)
    .maybeSingle();
  if (bladProfilu) throw new Error(bladProfilu.message);
  const profil: CalendarProfile = {
    timezone: safeTimezone(p?.timezone),
    weekStart: p?.week_start === "sun" ? "sun" : "mon",
    clock: p?.clock === "12" ? "12" : "24",
    currency: SYMBOLE[p?.currency ?? "PLN"] ?? "zł",
  };
  const today = todayIso(profil.timezone);
  const nowMin = minutesNow(profil.timezone);
  const od = addDays(today, -6);

  const [ustawienia, gatunki, ksiazki, kursy, dziennik, powiazania, plany, kalendarz, nawyki] = await Promise.all([
    supabase.from("learn_settings").select("book_goal, category_id").eq("user_id", userId).maybeSingle(),
    supabase
      .from("learn_genres")
      .select("id, name, color")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
    stronami((pierwszy, ostatni) =>
      supabase
        .from("learn_books")
        .select("id, title, author, status, pages, page, progress_pct, rating, finished_on, genre_id, note, created_at")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    supabase
      .from("learn_courses")
      .select("id, title, platform, lessons, done, lesson_min, due, status, finished_on, block_plan, updated_at, learn_terms(id, name, date, start_min, done_at)")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .is("learn_terms.deleted_at", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .order("date", { referencedTable: "learn_terms", ascending: true })
      .order("start_min", { referencedTable: "learn_terms", ascending: true }),
    // Razem z kursami z Kosza: ten czas już się odbył
    stronami((pierwszy, ostatni) =>
      supabase
        .from("learn_lesson_log")
        .select("course_id, date, minutes")
        .eq("user_id", userId)
        .gte("date", od)
        .lte("date", today)
        .order("date", { ascending: true })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    stronami((pierwszy, ostatni) =>
      supabase.from("learn_course_blocks").select("block_id, course_id").eq("user_id", userId).order("block_id", { ascending: true }).range(pierwszy, ostatni),
    ),
    loadCoursePlans(supabase, userId, today, nowMin),
    loadCalendar(supabase, userId, { from: od, to: today }, profil, today, { zeStatusami: true }),
    // Także z archiwum: ich minuty z tego tygodnia się odbyły
    supabase
      .from("habits")
      .select("*, habit_schedules(*), habit_checks(date, minutes), habit_progress(date, qty)")
      .eq("user_id", userId)
      .eq("counts_reading", true)
      .gte("habit_checks.date", od)
      .lte("habit_checks.date", today)
      .gte("habit_progress.date", od)
      .lte("habit_progress.date", today)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
  ]);
  for (const wynik of [ustawienia, gatunki, kursy, nawyki]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const czytania = nawyki.data ?? [];
  const lekcje = new Map<IsoDate, number>();
  for (const l of dziennik) lekcje.set(l.date, (lekcje.get(l.date) ?? 0) + 1);
  const genres = gatunki.data ?? [];
  // Przed pierwszym terminem bloków ta sama kategoria, którą wybrałoby start_learn_blocks: po nazwie, najpierw widoczna
  const kategoria =
    ustawienia.data?.category_id ??
    kalendarz.categories
      .filter((k) => k.name.trim().toLowerCase() === "kursy")
      .sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.position - b.position)
      .at(0)?.id ??
    null;

  return {
    today,
    nowMin,
    timezone: profil.timezone,
    clock: profil.clock,
    weekStart: profil.weekStart,
    goalHours: p?.learn_goal_hours ?? 5,
    bookGoal: ustawienia.data?.book_goal ?? 12,
    books: ksiazki.map((k) => ({
      id: k.id,
      title: k.title,
      author: k.author,
      status: k.status as Book["status"],
      pages: k.pages,
      page: k.page,
      pct: k.progress_pct,
      rating: k.rating,
      finishedOn: k.finished_on,
      // Książka pamięta usunięty gatunek, żeby „Cofnij” przywróciło go razem z nią
      genreId: genres.some((g) => g.id === k.genre_id) ? k.genre_id : null,
      note: k.note,
      createdAt: k.created_at,
    })),
    genres,
    courses: (kursy.data ?? []).map((k) => courseFromRow(k, plany.get(k.id))),
    week: studyWeek({
      today,
      log: dziennik.map((l) => ({ courseId: l.course_id, date: l.date, minutes: l.minutes })),
      blocks: doneStudyBlocks(kalendarz, powiazania, kategoria, od, today, nowMin),
      reading: czytania.flatMap((h) => [
        // Odhaczenie sprzed zapisywania minut liczy się jako bieżący cel
        ...h.habit_checks.map((c) => ({ date: c.date, minutes: Number(c.minutes ?? h.goal_qty ?? 0) })),
        ...h.habit_progress.map((x) => ({ date: x.date, minutes: Number(x.qty) })),
      ]),
    }),
    weekLessons: [...lekcje].map(([date, n]) => ({ date, n })),
    readingHabits: mapHabits(czytania, czytania.flatMap((h) => h.habit_schedules))
      .filter((h) => archivedSince(h, today) === null)
      .map((h) => h.name),
  };
}
