// Wczytywanie nawyków, odhaczeń i snu dla stron /nawyki oraz /nawyki/[id].
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow, type CategoryRow } from "@/features/calendar/load-calendar";
import type { BlockRow } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { idSchema } from "@/features/calendar/schemas";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { activeSeries, type BlockSeries } from "./block-items";
import {
  archivedSince,
  isMinutes,
  type Checks,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";
import type { SleepLog } from "./sleep";

type HabitRow = Database["public"]["Tables"]["habits"]["Row"];
type ScheduleRow = Database["public"]["Tables"]["habit_schedules"]["Row"];
type LinkRow = Pick<
  Database["public"]["Tables"]["habit_blocks"]["Row"],
  "habit_id" | "block_id" | "valid_from" | "valid_to"
>;
type SleepRow = Database["public"]["Tables"]["sleep_logs"]["Row"];

// Częściowa ilość nawyku ilościowego w danym dniu
export type HabitQty = { habitId: string; date: IsoDate; qty: number };

export type HabitsPageData = {
  today: IsoDate;
  // Minuta doby w strefie profilu (zegar na pulpicie startuje z niej) i sama strefa
  nowMin: number;
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  sleepGoalMin: number;
  habits: Habit[];
  checks: Array<{ habitId: string; date: IsoDate }>;
  sleepLogs: SleepLog[];
  // Pora snu 'HH:MM'
  sleepBedtime?: string;
  // Lista: ostatnie 7 dni; szczegóły: cała historia nawyku
  progress: HabitQty[];
  // Trwające serie bloków do wyboru w oknie nawyku
  series: BlockSeries[];
  // Włączone powiadomienia o nawykach (Ustawienia → Powiadomienia)
  habitPushOn: boolean;
  // Aktywne nawyki pokazywane na Dziś — wszystkie, także na ekranie szczegółów (limit TODAY_LIMIT)
  todayCount: number;
};

export type HabitDetailData = HabitsPageData & {
  notes: { id: string; date: IsoDate; text: string }[];
};

const DOMYSLNY_CEL_SNU_MIN = 480;

// Wiersze nawyków + wersji harmonogramu + powiązań z blokami → Habit; wersje i powiązania zawsze rosnąco
// po dacie (model na tym polega). Bez `linkRows` nawyki mają puste `links`.
export function mapHabits(
  habitRows: HabitRow[],
  scheduleRows: ScheduleRow[],
  linkRows: LinkRow[] = [],
): Habit[] {
  return habitRows.map((h) => {
    const schedules: ScheduleVersion[] = scheduleRows
      .filter((s) => s.habit_id === h.id)
      .map((s) => ({
        validFrom: s.valid_from,
        type: s.schedule_type as ScheduleType,
        weekdays: s.weekdays ?? [],
        timesPerWeek: s.times_per_week,
      }))
      .sort((a, b) =>
        a.validFrom < b.validFrom ? -1 : a.validFrom > b.validFrom ? 1 : 0,
      );
    return {
      id: h.id,
      name: h.name,
      // kolumna time wraca jako 'HH:MM:SS'
      remindAt: h.remind_at ? h.remind_at.slice(0, 5) : null,
      showOnToday: h.show_on_today,
      createdAt: h.created_at ?? "",
      schedules,
      goalQty: h.goal_qty == null ? null : Number(h.goal_qty),
      goalUnit: h.goal_unit ?? null,
      countsReading: h.counts_reading ?? false,
      pinned: h.pinned ?? false,
      // Wartości pilnują check-i w bazie
      icon: h.icon as HabitIconKey,
      color: h.color as HabitColorKey,
      links: linkRows
        .filter((l) => l.habit_id === h.id)
        .map((l) => ({
          blockId: l.block_id,
          from: l.valid_from,
          to: l.valid_to,
        }))
        .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)),
    };
  });
}

export function mapSleepLogs(rows: SleepRow[]): SleepLog[] {
  return rows.map((r) => ({
    date: r.date,
    sleptAt: r.slept_at.slice(0, 5),
    wokeAt: r.woke_at.slice(0, 5),
    feeling: r.feeling,
    tags: r.tags ?? [],
    note: r.note,
    wakeups: r.wakeups,
  }));
}

// Profil z bezpiecznymi wartościami domyślnymi (jak loadCalendarProfile + cel snu)
async function loadProfile(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, sleep_goal_min, sleep_bedtime")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const timezone = safeTimezone(data?.timezone);
  return {
    timezone,
    today: todayIso(timezone),
    nowMin: minutesNow(timezone),
    weekStart: (data?.week_start === "sun" ? "sun" : "mon") as "mon" | "sun",
    clock: (data?.clock === "12" ? "12" : "24") as "12" | "24",
    sleepGoalMin: data?.sleep_goal_min ?? DOMYSLNY_CEL_SNU_MIN,
    sleepBedtime: (data?.sleep_bedtime ?? "23:00").slice(0, 5),
  };
}

// Serie bloków do wyboru i przełącznik powiadomień — potrzebne na liście i w szczegółach
async function loadSeriesAndPush(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
): Promise<{ series: BlockSeries[]; habitPushOn: boolean }> {
  const [blokiRes, kategorieRes, powiadomieniaRes] = await Promise.all([
    supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .not("recurrence", "is", null),
    supabase.from("categories").select("*").eq("user_id", userId),
    supabase
      .from("notification_settings")
      .select("habits_enabled")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  for (const wynik of [blokiRes, kategorieRes, powiadomieniaRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  return {
    series: activeSeries(
      (blokiRes.data ?? []) as BlockRow[],
      (kategorieRes.data ?? []) as CategoryRow[],
      today,
    ),
    // Brak wiersza ustawień = wartość domyślna kolumny
    habitPushOn: powiadomieniaRes.data?.habits_enabled ?? false,
  };
}

const ROZMIAR_STRONY = 1000;

// Odhaczony dzień; `minutes` przy celu w minutach, bywa większe niż cel
export type CheckedDay = { habitId: string; date: IsoDate; minutes?: number };

// Odhaczenia, bez filtra cała historia (PostgREST obcina odpowiedź do 1000 wierszy, więc czytamy stronami)
export async function loadChecks(
  supabase: SupabaseClient<Database>,
  userId: string,
  filtr: { habitIds?: string[]; from?: IsoDate; to?: IsoDate },
): Promise<CheckedDay[]> {
  const wynik: CheckedDay[] = [];
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    let zapytanie = supabase
      .from("habit_checks")
      .select("habit_id, date, minutes")
      .eq("user_id", userId);
    if (filtr.habitIds) zapytanie = zapytanie.in("habit_id", filtr.habitIds);
    if (filtr.from) zapytanie = zapytanie.gte("date", filtr.from);
    if (filtr.to) zapytanie = zapytanie.lte("date", filtr.to);
    // Stabilna kolejność, żeby strony się nie zachodziły
    const { data, error } = await zapytanie
      .order("date", { ascending: true })
      .order("habit_id", { ascending: true })
      .range(od, od + ROZMIAR_STRONY - 1);
    if (error) throw new Error(error.message);
    for (const c of data ?? [])
      wynik.push({ habitId: c.habit_id, date: c.date, ...(c.minutes && { minutes: Number(c.minutes) }) });
    if ((data ?? []).length < ROZMIAR_STRONY) break;
  }
  return wynik;
}

// Minuty odhaczonych dni w postaci ilości: okienko pokazuje „45”, a nie cel „20”. Nawyk, który zmienił jednostkę, odpada.
// Stoją przed częściowymi, bo przerwany zapis może zostawić w bazie oba wiersze, a ekrany biorą pierwszy.
export function checkedQty(checks: CheckedDay[], habits: Habit[]): HabitQty[] {
  const minutowe = new Set(habits.filter((h) => isMinutes(h.goalUnit ?? null)).map((h) => h.id));
  return checks.flatMap((c) => (c.minutes && minutowe.has(c.habitId) ? [{ habitId: c.habitId, date: c.date, qty: c.minutes }] : []));
}

// Częściowe ilości: wszystkie nawyki z zakresu dni albo cała historia jednego (stronami jak loadChecks)
export async function loadProgress(
  supabase: SupabaseClient<Database>,
  userId: string,
  filtr: { from: IsoDate; to: IsoDate } | { habitId: string },
): Promise<HabitQty[]> {
  const wynik: HabitQty[] = [];
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    const zapytanie = supabase
      .from("habit_progress")
      .select("habit_id, date, qty")
      .eq("user_id", userId);
    const { data, error } = await (
      "habitId" in filtr
        ? zapytanie.eq("habit_id", filtr.habitId)
        : zapytanie.gte("date", filtr.from).lte("date", filtr.to)
    )
      .order("date", { ascending: true })
      .order("habit_id", { ascending: true })
      .range(od, od + ROZMIAR_STRONY - 1);
    if (error) throw new Error(error.message);
    for (const w of data ?? [])
      wynik.push({ habitId: w.habit_id, date: w.date, qty: Number(w.qty) });
    if ((data ?? []).length < ROZMIAR_STRONY) break;
  }
  return wynik;
}

export type BlockHabits = {
  habits: Habit[];
  checks: Checks;
  progress: HabitQty[];
};

// Nawyki z powiązaniem (do pozycji w blokach z zakresu), ich odhaczenia i ilości
export async function loadBlockHabits(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<BlockHabits> {
  const powiazaniaRes = await supabase
    .from("habit_blocks")
    .select("*")
    .eq("user_id", userId);
  if (powiazaniaRes.error) throw new Error(powiazaniaRes.error.message);
  const powiazania = powiazaniaRes.data ?? [];
  const ids = [...new Set(powiazania.map((l) => l.habit_id))];
  if (ids.length === 0) return { habits: [], checks: new Map(), progress: [] };

  const [nawykiRes, wersjeRes, odhaczenia, progress] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .in("id", ids)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .in("habit_id", ids),
    // Cel „X/tydz.” potrzebuje całych tygodni: zapas 6 dni wystarcza przy każdym początku tygodnia
    loadChecks(supabase, userId, {
      habitIds: ids,
      from: addDays(range.from, -6),
      to: addDays(range.to, 6),
    }),
    loadProgress(supabase, userId, range),
  ]);
  for (const wynik of [nawykiRes, wersjeRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const checks: Checks = new Map();
  for (const c of odhaczenia) {
    const daty = checks.get(c.habitId) ?? new Set<IsoDate>();
    daty.add(c.date);
    checks.set(c.habitId, daty);
  }
  const habits = mapHabits(nawykiRes.data ?? [], wersjeRes.data ?? [], powiazania);
  return {
    habits,
    checks,
    progress: [...checkedQty(odhaczenia, habits), ...progress],
  };
}

// Lista nawyków z odhaczeniami z całej historii i snem z 60 dni.
// Pełna historia odhaczeń jest potrzebna, żeby serie na liście zgadzały się ze stroną szczegółów.
export async function loadHabitsPage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<HabitsPageData> {
  const profil = await loadProfile(supabase, userId);
  const odSnu = addDays(profil.today, -60);
  // Tyle dni da się kliknąć w tabeli
  const odTygodnia = addDays(profil.today, -6);

  const [
    nawykiRes,
    wersjeRes,
    powiazaniaRes,
    odhaczenia,
    senRes,
    progress,
    serie,
  ] = await Promise.all([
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
    loadChecks(supabase, userId, {}),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", odSnu)
      .order("date", { ascending: true }),
    loadProgress(supabase, userId, { from: odTygodnia, to: profil.today }),
    loadSeriesAndPush(supabase, userId, profil.today),
  ]);
  // Błąd zapytania ma trafić do granicy błędu trasy, a nie pokazać pustą listę
  for (const wynik of [nawykiRes, wersjeRes, powiazaniaRes, senRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const habits = mapHabits(
    (nawykiRes.data ?? []) as HabitRow[],
    (wersjeRes.data ?? []) as ScheduleRow[],
    powiazaniaRes.data ?? [],
  );
  return {
    ...profil,
    ...serie,
    habits,
    todayCount: habits.filter(
      (h) => h.showOnToday && archivedSince(h, profil.today) === null,
    ).length,
    checks: odhaczenia.map(({ habitId, date }) => ({ habitId, date })),
    sleepLogs: mapSleepLogs((senRes.data ?? []) as SleepRow[]),
    progress: [...checkedQty(odhaczenia.filter((c) => c.date >= odTygodnia), habits), ...progress],
  };
}

// Szczegóły jednego nawyku: odhaczenia z całej historii i notatki; null, gdy nawyku nie ma albo jest cudzy
export async function loadHabitDetail(
  supabase: SupabaseClient<Database>,
  userId: string,
  habitId: string,
): Promise<HabitDetailData | null> {
  // Nie-uuid dałby błąd bazy zamiast 404
  if (!idSchema.safeParse(habitId).success) return null;

  const profil = await loadProfile(supabase, userId);
  const odSnu = addDays(profil.today, -60);

  const [nawykRes, naDzisRes] = await Promise.all([
    supabase
      .from("habits")
      .select("*")
      .eq("user_id", userId)
      .eq("id", habitId)
      .maybeSingle(),
    // Do todayCount: limit na Dziś liczy wszystkie nawyki
    supabase
      .from("habits")
      .select("id")
      .eq("user_id", userId)
      .eq("show_on_today", true),
  ]);
  for (const wynik of [nawykRes, naDzisRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  const nawyk = nawykRes.data;
  if (!nawyk) return null;
  const naDzis = (naDzisRes.data ?? []).map((h) => h.id);

  const [
    wersjeDzisRes,
    wersjeRes,
    powiazaniaRes,
    odhaczenia,
    notatkiRes,
    senRes,
    progress,
    serie,
  ] = await Promise.all([
    // Od najnowszej: obcięcie do 1000 wierszy zabiera tylko stare wersje
    supabase
      .from("habit_schedules")
      .select("habit_id, schedule_type")
      .eq("user_id", userId)
      .in("habit_id", naDzis)
      .lte("valid_from", profil.today)
      .order("valid_from", { ascending: false }),
    supabase
      .from("habit_schedules")
      .select("*")
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .order("valid_from", { ascending: true }),
    supabase
      .from("habit_blocks")
      .select("*")
      .eq("user_id", userId)
      .eq("habit_id", habitId),
    loadChecks(supabase, userId, { habitIds: [habitId] }),
    supabase
      .from("habit_notes")
      .select("id, date, text")
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("sleep_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", odSnu)
      .order("date", { ascending: true }),
    // Częściowy postęp ma tylko nawyk ilościowy
    nawyk.goal_qty ? loadProgress(supabase, userId, { habitId }) : [],
    loadSeriesAndPush(supabase, userId, profil.today),
  ]);
  for (const wynik of [wersjeDzisRes, wersjeRes, powiazaniaRes, notatkiRes, senRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const wersjeDzis = wersjeDzisRes.data ?? [];
  const szczegoly = mapHabits([nawyk], wersjeRes.data ?? [], powiazaniaRes.data ?? []);
  return {
    ...profil,
    ...serie,
    habits: szczegoly,
    // Aktywny = obowiązująca dziś (pierwsza z listy) wersja nie jest przerwą
    todayCount: naDzis.filter(
      (id) => wersjeDzis.find((w) => w.habit_id === id)?.schedule_type !== "paused",
    ).length,
    checks: odhaczenia,
    sleepLogs: mapSleepLogs((senRes.data ?? []) as SleepRow[]),
    notes: (notatkiRes.data ?? []).map((n) => ({
      id: n.id,
      date: n.date,
      text: n.text,
    })),
    progress: [...checkedQty(odhaczenia, szczegoly), ...progress],
  };
}
