// Dane ekranu Dziś: wszystko, czego potrzebuje bieżący tydzień, w jednym wywołaniu serwera.
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import {
  loadCalendar,
  minutesNow,
  type CalendarData,
  type CategoryRow,
} from "@/features/calendar/load-calendar";
import {
  expandOccurrences,
  type BlockRow,
  type Occurrence,
} from "@/features/calendar/occurrences";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { addDays } from "@/features/calendar/view-range";
import { loadMealsToConfirm, type MealToConfirm } from "@/features/food/load-food";
import {
  checkedQty,
  loadChecks,
  loadProgress,
  mapHabits,
  mapSleepLogs,
  type HabitQty,
} from "@/features/habits/load-habits";
import type { Checks, Habit } from "@/features/habits/model";
import type { SleepLog } from "@/features/habits/sleep";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { MODULE_KEYS } from "@/features/modules/model";
import { loadSubscriptions, subsTotals, type Subscription } from "@/features/money/subscriptions";
import type { ActivityKindRow } from "@/features/sport/activities";
import type { SportItem } from "@/features/sport/model";
import type { TaskRow } from "@/features/tasks/model";
import { loadTodayTrip, type TodayTripData } from "@/features/travel/load-travel";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { firstStepsDone, type FirstStepsState } from "./first-steps-model";
import type { BlockStatusRow, MissReason } from "./status-model";
import {
  monthBounds,
  trackedWithDefaults,
  weekStart,
  type TrackedSports,
} from "./model";

type HabitRow = Database["public"]["Tables"]["habits"]["Row"];
type ScheduleRow = Database["public"]["Tables"]["habit_schedules"]["Row"];
type SleepRow = Database["public"]["Tables"]["sleep_logs"]["Row"];

const DOMYSLNY_CEL_SNU_MIN = 480;
const DOMYSLNY_CEL_KM = 25;
const DOMYSLNY_CEL_TRENINGOW = 3;

export type TodayData = {
  // Karta wyjazdu, jego dzisiejsze bloki i pominięte zajęcia; null = bez wyjazdu
  trip: TodayTripData | null;
  profile: {
    // Strefa tego ekranu: w trakcie wyjazdu strefa celu (Podróże, r. 30)
    timezone: string;
    weekStart: "mon" | "sun";
    clock: "24" | "12";
    // symbol, np. „zł”
    currency: string;
    displayName: string | null;
    avatarPath: string | null;
    sleepGoalMin: number;
    kmGoalOn: boolean;
    weeklyKmGoal: number;
    workoutsGoalOn: boolean;
    weeklyWorkoutsGoal: number;
    // Waga do liczenia kcal w oknach biegu i aktywności
    weightKg: number | null;
    // Pora snu 'HH:MM' (z profiles.sleep_bedtime)
    sleepBedtime: string;
    // Potwierdzanie bloków (Ustawienia → Kalendarz)
    confirmAsk: boolean;
    eveningSummary: boolean;
    eveningSummaryMin: number;
    autoRoutines: boolean;
  };
  // Szablony siłowni i własne rodzaje aktywności (menu dodawania i „Szybko dodaj”)
  templates: { id: string; name: string }[];
  activityKinds: ActivityKindRow[];
  // „Pierwsze kroki” i to, czy karta tygodnia ma już z czego liczyć (kiedykolwiek)
  firstSteps: { hidden: boolean; done: FirstStepsState };
  hasStats: boolean;
  today: IsoDate;
  nowMin: number;
  weekStartDate: IsoDate;
  // Bloki tygodnia (okno edycji potrzebuje daty startu serii)
  blocks: BlockRow[];
  occurrencesToday: Occurrence[];
  categories: CategoryRow[];
  // Projekty do wyboru w oknie bloku i projekt każdego przypiętego bloku (po id bloku), bez Kosza; dokłada je strona /dzis
  projects: CalendarData["projects"];
  blockProjects: CalendarData["blockProjects"];
  projectCategoryId?: CalendarData["projectCategoryId"];
  projectTasks?: CalendarData["projectTasks"];
  // Zadania okna danych (poprzedni i bieżący miesiąc oraz tydzień)
  tasks: TaskRow[];
  // Wystąpienia bloków okna danych; postęp zadań dokłada dayBlocksFrom z (optymistycznych) zadań
  occurrences: Occurrence[];
  // Statusy wystąpień okna danych (po oryginalnej dacie) i granica historii: starsze wystąpienia mają status pochodny
  statuses: BlockStatusRow[];
  statusSince: IsoDate;
  // „Twój sport”: co śledzi użytkownik (z domyślnymi)
  tracked: TrackedSports;
  habits: Habit[];
  checks: Checks;
  // Ilości nawyków: częściowe z dziś i wczoraj oraz minuty odhaczonych dni
  progress?: HabitQty[];
  // Ostatnie 60 dni
  sleepLogs: SleepLog[];
  // Treningi tygodnia — wszystkie, także ukryte w kalendarzu
  sportItems: SportItem[];
  // Kartka odnowienia: płatność dziś albo jutro z włączonym przypomnieniem
  renewal: Subscription | null;
  // Posiłki z dziś bez odhaczenia, do „Podsumuj dzień”; ekran pokazuje je dopiero wieczorem
  meals: MealToConfirm[];
};

export async function loadToday(
  supabase: SupabaseClient<Database>,
  userId: string,
  now: Date = new Date(),
): Promise<Omit<TodayData, "projects" | "blockProjects">> {
  // Profil najpierw: strefa i początek tygodnia wyznaczają zakresy pozostałych zapytań
  const profilRes = supabase
    .from("profiles")
    .select(
      "timezone, week_start, clock, currency, display_name, avatar_path, sleep_goal_min, km_goal_on, weekly_km_goal, workouts_goal_on, weekly_workouts_goal, weight_kg, first_steps, first_steps_hidden, tracked_sports, block_status_since, sleep_bedtime, today_show_renewals, modules",
    )
    .eq("user_id", userId)
    .maybeSingle();
  // Wyjazd razem z profilem: od niego zależy strefa ekranu. Jego błąd chowa tylko kartę
  const [{ data: p, error: blad }, wyjazd] = await Promise.all([
    profilRes,
    loadTodayTrip(supabase, userId, now).catch((e) => {
      console.error("Dziś: nie udało się wczytać wyjazdu", e);
      return null;
    }),
  ]);
  if (blad) throw new Error(blad.message);
  // Moduł usunięty z konta nie pokazuje się na Dziś
  const moduly = p?.modules ?? MODULE_KEYS;
  const trip = moduly.includes("podroze") ? wyjazd : null;

  const timezone = trip?.trip.away ? trip.trip.timezone : safeTimezone(p?.timezone);
  const startTygodnia: "mon" | "sun" = p?.week_start === "sun" ? "sun" : "mon";
  const profile = {
    timezone,
    weekStart: startTygodnia,
    clock: p?.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[p?.currency ?? "PLN"] ?? "zł",
    displayName: p?.display_name ?? null,
    avatarPath: p?.avatar_path ?? null,
    sleepGoalMin: p?.sleep_goal_min ?? DOMYSLNY_CEL_SNU_MIN,
    kmGoalOn: p?.km_goal_on ?? false,
    weeklyKmGoal: p?.weekly_km_goal ?? DOMYSLNY_CEL_KM,
    workoutsGoalOn: p?.workouts_goal_on ?? false,
    weeklyWorkoutsGoal: p?.weekly_workouts_goal ?? DOMYSLNY_CEL_TRENINGOW,
    weightKg: p?.weight_kg ?? null,
    sleepBedtime: (p?.sleep_bedtime ?? "23:00").slice(0, 5),
  } satisfies Omit<TodayData["profile"], "confirmAsk" | "eveningSummary" | "eveningSummaryMin" | "autoRoutines">;

  const today = todayIso(timezone, now);
  const nowMin = minutesNow(timezone, now);
  const weekStartDate = weekStart(today, startTygodnia);
  const koniecTygodnia = addDays(weekStartDate, 6);
  // Okno danych: od początku poprzedniego miesiąca (albo tygodnia, gdy wcześniejszy) do końca
  // bieżącego miesiąca (albo tygodnia) — podsumowanie „Tydzień”/„Miesiąc” porównuje z poprzednim okresem
  const miesiac = monthBounds(today);
  const poprzedniMiesiac = monthBounds(addDays(miesiac.from, -1));
  const tydzienPoprz = addDays(weekStartDate, -7);
  const odPoprzedniego = tydzienPoprz < poprzedniMiesiac.from ? tydzienPoprz : poprzedniMiesiac.from;
  const koniecOkna = koniecTygodnia > miesiac.to ? koniecTygodnia : miesiac.to;

  const [
    kalendarz,
    nawykiRes,
    wersjeRes,
    powiazaniaRes,
    odhaczenia,
    senRes,
    szablonyRes,
    rodzajeRes,
    progress,
    statusyRes,
    potwierdzanie,
    subskrypcje,
    meals,
  ] = await Promise.all([
    // Bloki, wyjątki, zadania tygodnia, kategorie i treningi tygodnia (wszystkie)
    loadCalendar(
      supabase,
      userId,
      { from: odPoprzedniego, to: koniecOkna },
      {
        timezone,
        weekStart: startTygodnia,
        clock: profile.clock,
        currency: profile.currency,
      },
      today,
      { allWorkouts: true },
    ),
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .order("valid_from", { ascending: true }),
    supabase.from("habit_blocks").select("*").eq("user_id", userId),
    // Cała historia odhaczeń (strony po 1000) — seria nawyku idzie wstecz bez limitu
    loadChecks(supabase, userId, {}),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      // 60 dni jak w Nawykach: okno snu z menu musi znaleźć starszy wpis, inaczej by go nadpisało
      .gte("date", addDays(today, -60))
      .lte("date", koniecTygodnia)
      .order("date", { ascending: true }),
    supabase
      .from("workout_templates")
      .select("id, name")
      .eq("user_id", userId)
      .order("name"),
    supabase
      .from("activity_kinds")
      .select("name, color, has_distance")
      .eq("user_id", userId)
      .order("name"),
    // Wczoraj też: nawyk z wczorajszego bloku odhacza się na wczoraj
    loadProgress(supabase, userId, { from: addDays(today, -1), to: today }),
    // Statusy wystąpień z okna danych; najnowsze najpierw, żeby przy limicie zostały ostatnie tygodnie.
    // shortcut: bez stronicowania — PostgREST odda najwyżej 1000 wierszy (≈13 decyzji dziennie przez 2,5 miesiąca),
    // przy takim użyciu czytać stronami jak loadChecks
    supabase
      .from("block_statuses")
      .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
      .eq("user_id", userId)
      .gte("occurrence_date", odPoprzedniego)
      .lte("occurrence_date", koniecOkna)
      .order("occurrence_date", { ascending: false }),
    // Osobno od profilu: bez migracji K2 (wdrożenie przed nią) daje domyślne zamiast błędu ekranu
    loadCalendarSettings(supabase, userId),
    // Błąd odczytu chowa tylko kartkę, nie cały ekran
    p?.today_show_renewals === false || !moduly.includes("pieniadze") ? null : loadSubscriptions(supabase, userId, today, timezone).catch(() => null),
    // Błąd Odżywiania chowa tylko posiłki
    moduly.includes("odzywianie")
      ? loadMealsToConfirm(supabase, userId, today).catch((e) => {
          console.error("Dziś: nie udało się wczytać posiłków", e);
          return [];
        })
      : [],
  ]);

  // Błąd zapytania ma trafić do granicy błędu trasy, a nie pokazać pusty ekran
  for (const wynik of [nawykiRes, wersjeRes, powiazaniaRes, senRes, szablonyRes, rodzajeRes, statusyRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  // Czy cokolwiek takiego istnieje (same liczniki, bez wierszy)
  const ile = (tabela: "blocks" | "sleep_logs" | "push_subscriptions") =>
    supabase.from(tabela).select("user_id", { count: "exact", head: true }).eq("user_id", userId);
  const liczniki = await Promise.all([
    ile("blocks"),
    // Niezapisany wpis siłowni to jeszcze nie trening
    supabase.from("sport_sessions").select("user_id", { count: "exact", head: true }).eq("user_id", userId).eq("draft", false),
    ile("sleep_logs"),
    ile("push_subscriptions"),
  ]);
  for (const wynik of liczniki) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  const [bloki, treningi, noce, push] = liczniki.map((w) => (w.count ?? 0) > 0);
  const maNawyki = (nawykiRes.data ?? []).length > 0;

  // Ukryty moduł nie pokazuje kartki
  const najblizsza =
    subskrypcje && !subskrypcje.hidden ? subsTotals(subskrypcje.subs.filter((s) => s.remind)).next : null;

  // Zadania tygodnia (kafelki i plan dnia)
  const tasks = kalendarz.tasks;

  // Odhaczenia z całej historii: habitId → zbiór dat
  const checks: Checks = new Map();
  for (const c of odhaczenia) {
    const daty = checks.get(c.habitId) ?? new Set<IsoDate>();
    daty.add(c.date);
    checks.set(c.habitId, daty);
  }

  const habits = mapHabits(
    (nawykiRes.data ?? []) as HabitRow[],
    (wersjeRes.data ?? []) as ScheduleRow[],
    powiazaniaRes.data ?? [],
  );
  const wczoraj = addDays(today, -1);

  return {
    trip,
    firstSteps: {
      hidden: p?.first_steps_hidden ?? false,
      done: firstStepsDone(p?.first_steps, {
        blok: bloki,
        nawyk: maNawyki,
        sen: noce,
        trening: treningi,
        push,
      }),
    },
    hasStats:
      treningi ||
      noce ||
      odhaczenia.length > 0 ||
      (statusyRes.data ?? []).some((w) => w.status !== null) ||
      // Bloki sprzed dziś: konto już działa, nawet jeśli nikt niczego nie potwierdził
      kalendarz.blocks.some((b) => b.start_local.slice(0, 10) < today),
    profile: {
      ...profile,
      confirmAsk: potwierdzanie.confirmAsk,
      eveningSummary: potwierdzanie.eveningSummary,
      eveningSummaryMin: potwierdzanie.eveningSummaryMin,
      autoRoutines: potwierdzanie.autoRoutines,
    },
    progress: [...checkedQty(odhaczenia.filter((c) => c.date >= wczoraj), habits), ...progress],
    templates: szablonyRes.data ?? [],
    activityKinds: rodzajeRes.data ?? [],
    today,
    nowMin,
    weekStartDate,
    blocks: kalendarz.blocks,
    occurrencesToday: expandOccurrences(
      kalendarz.blocks,
      kalendarz.exceptions,
      today,
      today,
    ),
    categories: kalendarz.categories,
    tasks,
    occurrences: expandOccurrences(
      kalendarz.blocks,
      kalendarz.exceptions,
      odPoprzedniego,
      koniecOkna,
    ),
    tracked: trackedWithDefaults(p?.tracked_sports),
    habits,
    checks,
    sleepLogs: mapSleepLogs((senRes.data ?? []) as SleepRow[]),
    sportItems: kalendarz.sport,
    meals,
    renewal: najblizsza && najblizsza.days !== null && najblizsza.days <= 1 ? najblizsza : null,
    statuses: (statusyRes.data ?? []).map((w) => ({
      blockId: w.block_id,
      date: w.occurrence_date,
      // Wartości pilnują check-i w bazie
      status: w.status as BlockStatusRow["status"],
      reason: w.reason as MissReason | null,
      moves: w.moves,
      movedAt: w.moved_at,
      decidedAt: w.decided_at,
    })),
    // Granica to data UTC z dnia migracji/założenia profilu; brak profilu → wszystko do dziś pochodne
    statusSince: p?.block_status_since ?? today,
  };
}
