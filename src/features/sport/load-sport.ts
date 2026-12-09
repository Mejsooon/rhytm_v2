// Wczytywanie danych sportu dla stron /sport, /sport/trening/[id], /sport/szablony i /sport/cwiczenia/[id].
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { trackedWithDefaults, type TrackedSports } from "@/features/today/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import {
  historyOrder,
  monthGrid,
  sessionItems,
  type ActivityRow,
  templateOccurrences,
  type ExerciseRow,
  type GymSetRow,
  type RunRow,
  type SessionRow,
  type SkipRow,
  type SportItem,
  type TemplateItemRow,
  type TemplateRow,
} from "./model";
import type { ActivityKindRow } from "./activities";
import { idSchema } from "./schemas";

export type SportProfile = {
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  weightKg: number | null;
  workoutsGoalOn: boolean;
  weeklyWorkoutsGoal: number;
  kmGoalOn: boolean;
  weeklyKmGoal: number;
  // „Twój sport” z ustawień (brak = bieg i siłownia włączone)
  tracked?: TrackedSports;
};

// Jedna sesja siłowa z jej seriami — wejście dla recordSetIds, „+2,5 kg vs ostatnio”,
// karty rekordu i historii ćwiczenia. Lista zawsze rosnąco wg historyOrder (startLocal, potem id).
// Zawiera też niezakończone sesje (dymek planu pokazuje ich serie); historia liczy tylko completed.
export type SessionSets = {
  sessionId: string;
  startLocal: string;
  title: string;
  completed: boolean;
  sets: GymSetRow[];
};

// Pozycja szablonu z nazwą ćwiczenia (pozycje rosnąco po position)
export type TemplateItemWithName = TemplateItemRow & { exerciseName: string };
export type TemplateWithItems = TemplateRow & { items: TemplateItemWithName[] };

export type SportMonthData = {
  today: IsoDate;
  month: string; // 'YYYY-MM' faktycznie pokazany (zły parametr → bieżący miesiąc)
  profile: SportProfile;
  items: SportItem[]; // siatka miesiąca (6 tyg.) ∪ 12 ostatnich tygodni, z wystąpieniami szablonów
  recent: SportItem[]; // do 10 ostatnich wykonanych biegów + do 10 treningów siłowych, malejąco
  exercises: ExerciseRow[];
  setsHistory: SessionSets[]; // wszystkie sesje siłowe użytkownika z seriami
  templates: TemplateWithItems[];
  // Własne rodzaje innych aktywności i zmienione kolory
  activityKinds?: ActivityKindRow[];
  // false, gdy baza nie ma jeszcze kolumny runs.feeling (migracja przed wdrożeniem kodu)
  feelingAvailable: boolean;
};

export type WorkoutData = {
  today: IsoDate;
  profile: SportProfile;
  session: SessionRow;
  templateName: string | null; // „z szablonu „…”” — szablon mógł zmienić nazwę albo zniknąć
  sets: GymSetRow[]; // rosnąco po exercise_position, set_no
  exercises: ExerciseRow[]; // wszystkie ćwiczenia użytkownika (nazwy + dymek wyszukiwania)
  history: SessionSets[]; // wszystkie sesje z seriami (także „ostatnio” w oknie dodawania ćwiczeń)
  templateItems: TemplateItemRow[]; // plan z szablonu tego treningu (puste bez szablonu)
};

export type TemplatesData = {
  today: IsoDate;
  profile: SportProfile;
  templates: TemplateWithItems[];
  exercises: ExerciseRow[];
};

export type TemplateData = {
  today: IsoDate;
  profile: SportProfile;
  template: TemplateWithItems;
  exercises: ExerciseRow[];
};

export type ExerciseData = {
  today: IsoDate;
  profile: SportProfile;
  exercise: ExerciseRow;
  history: SessionSets[]; // tylko serie tego ćwiczenia
  templateName: string | null; // szablon z tym ćwiczeniem (przy kilku — ostatnio używany); null, gdy żadnego
  repsText: string | null; // zakres powtórzeń z tego szablonu (cel na następny trening)
  // Najbliższy zaplanowany trening z tym ćwiczeniem (14 dni): sesja albo wystąpienie szablonu
  next: SportItem | null;
};

const DOMYSLNY_CEL_TRENINGOW = 3;
const DOMYSLNY_CEL_KM = 25;
const ROZMIAR_STRONY = 1000;

// Profil z bezpiecznymi wartościami domyślnymi (jak loadCalendarProfile + waga i cele)
export async function loadSportProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SportProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "timezone, week_start, clock, weight_kg, workouts_goal_on, weekly_workouts_goal, km_goal_on, weekly_km_goal, tracked_sports",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return {
    timezone: safeTimezone(data?.timezone),
    weekStart: data?.week_start === "sun" ? "sun" : "mon",
    clock: data?.clock === "12" ? "12" : "24",
    weightKg: data?.weight_kg ?? null,
    workoutsGoalOn: data?.workouts_goal_on ?? true,
    weeklyWorkoutsGoal: data?.weekly_workouts_goal ?? DOMYSLNY_CEL_TRENINGOW,
    kmGoalOn: data?.km_goal_on ?? true,
    weeklyKmGoal: data?.weekly_km_goal ?? DOMYSLNY_CEL_KM,
    tracked: trackedWithDefaults(data?.tracked_sports),
  };
}

// Sesje siłowe z seriami. Serie i sesje czytamy stronami (PostgREST obcina odpowiedź do 1000 wierszy).
// Z exerciseIds — tylko serie tych ćwiczeń; bez — wszystkie serie użytkownika.
export async function loadSetsHistory(
  supabase: SupabaseClient<Database>,
  userId: string,
  exerciseIds?: string[],
): Promise<SessionSets[]> {
  if (exerciseIds && exerciseIds.length === 0) return [];

  const serie: GymSetRow[] = [];
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    let zapytanie = supabase.from("gym_sets").select("*").eq("user_id", userId);
    if (exerciseIds) zapytanie = zapytanie.in("exercise_id", exerciseIds);
    const { data, error } = await zapytanie
      .order("id", { ascending: true })
      .range(od, od + ROZMIAR_STRONY - 1);
    if (error) throw new Error(error.message);
    serie.push(...((data ?? []) as GymSetRow[]));
    if ((data ?? []).length < ROZMIAR_STRONY) break;
  }
  if (serie.length === 0) return [];

  const sesje: Pick<
    SessionRow,
    "id" | "start_local" | "title" | "completed"
  >[] = [];
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    const { data, error } = await supabase
      .from("sport_sessions")
      .select("id, start_local, title, completed")
      .eq("user_id", userId)
      .eq("type", "gym")
      .order("id", { ascending: true })
      .range(od, od + ROZMIAR_STRONY - 1);
    if (error) throw new Error(error.message);
    sesje.push(...(data ?? []));
    if ((data ?? []).length < ROZMIAR_STRONY) break;
  }

  const wynik: SessionSets[] = [];
  for (const s of sesje) {
    const jej = serie
      .filter((z) => z.session_id === s.id)
      .sort((a, b) =>
        a.exercise_position !== b.exercise_position
          ? a.exercise_position - b.exercise_position
          : a.set_no - b.set_no,
      );
    if (jej.length === 0) continue;
    wynik.push({
      sessionId: s.id,
      startLocal: s.start_local,
      title: s.title,
      completed: s.completed,
      sets: jej,
    });
  }
  return wynik.sort(historyOrder);
}

// Szablony z pozycjami (rosnąco po position) i nazwami ćwiczeń
function joinTemplates(
  templates: TemplateRow[],
  items: TemplateItemRow[],
  exercises: ExerciseRow[],
): TemplateWithItems[] {
  const nazwy = new Map(exercises.map((e) => [e.id, e.name]));
  return templates.map((t) => ({
    ...t,
    items: items
      .filter((i) => i.template_id === t.id)
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ ...i, exerciseName: nazwy.get(i.exercise_id) ?? "" })),
  }));
}

// Dane innych aktywności dla sesji typu „other” z podanej listy
export async function loadActivities(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessions: Pick<SessionRow, "id" | "type">[],
): Promise<ActivityRow[]> {
  const ids = [...new Set(sessions.filter((s) => s.type === "other").map((s) => s.id))];
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("activities").select("*").eq("user_id", userId).in("session_id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityRow[];
}

// Wszystkie sesje użytkownika jako wpisy (przegląd: wykres roku i rekordy), czytane stronami
export async function loadSportAll(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SportItem[]> {
  async function strony<T>(tabela: "sport_sessions" | "runs" | "activities", klucz: string): Promise<T[]> {
    const wynik: T[] = [];
    for (let od = 0; ; od += ROZMIAR_STRONY) {
      const { data, error } = await supabase
        .from(tabela)
        .select("*")
        .eq("user_id", userId)
        .order(klucz, { ascending: true })
        .range(od, od + ROZMIAR_STRONY - 1);
      if (error) throw new Error(error.message);
      wynik.push(...((data ?? []) as T[]));
      if ((data ?? []).length < ROZMIAR_STRONY) return wynik;
    }
  }
  const [sesje, biegi, aktywnosci, rodzaje] = await Promise.all([
    strony<SessionRow>("sport_sessions", "id"),
    strony<RunRow>("runs", "session_id"),
    strony<ActivityRow>("activities", "session_id"),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId),
  ]);
  if (rodzaje.error) throw new Error(rodzaje.error.message);
  return sessionItems(sesje, biegi, aktywnosci, (rodzaje.data ?? []) as ActivityKindRow[]);
}

// Strona /sport: miesiąc (siatka 6 tygodni) i 12 ostatnich tygodni (kafelki i wykres).
// Sesje czytamy tylko z tych dwóch zakresów; serie — całą historię użytkownika (karta rekordu,
// REKORD i dymki potrzebują wcześniejszych sesji, a przy tej skali to setki wierszy).
export async function loadSportMonth(
  supabase: SupabaseClient<Database>,
  userId: string,
  month: string,
): Promise<SportMonthData> {
  const profile = await loadSportProfile(supabase, userId);
  const today = todayIso(profile.timezone);
  const miesiac = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? month
    : today.slice(0, 7);

  // Siatka miesiąca
  const siatka = monthGrid(miesiac, profile.weekStart);
  const siatkaOd = siatka[0][0];
  const siatkaDo = siatka[5][6];
  // 12 tygodni, ostatni = bieżący (tydzień od profiles.week_start)
  const dzien = weekdayOf(today);
  const biezacyTydzien = addDays(
    today,
    -(profile.weekStart === "mon" ? dzien - 1 : dzien % 7),
  );
  const wykresOd = addDays(biezacyTydzien, -77);
  const wykresDo = addDays(biezacyTydzien, 6);

  const [
    sesjeRes,
    ostatnieBiegiRes,
    ostatnieSilowniaRes,
    szablonyRes,
    pozycjeRes,
    pominieciaRes,
    cwiczeniaRes,
    setsHistory,
    ostatnieInneRes,
    rodzajeRes,
  ] = await Promise.all([
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .or(
        `and(start_local.gte.${siatkaOd}T00:00:00,start_local.lt.${addDays(siatkaDo, 1)}T00:00:00),and(start_local.gte.${wykresOd}T00:00:00,start_local.lt.${addDays(wykresDo, 1)}T00:00:00)`,
      )
      .order("start_local", { ascending: true }),
    // Osobno biegi i siłownia, żeby filtr Bieg / Siłownia w „Ostatnich treningach” miał po 10 pozycji
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("type", "run")
      .eq("completed", true)
      .order("start_local", { ascending: false })
      .limit(10),
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("type", "gym")
      .eq("completed", true)
      .order("start_local", { ascending: false })
      .limit(10),
    supabase
      .from("workout_templates")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    // Pominięcia mają znaczenie tylko od dziś (wystąpienia liczymy od dziś w przód)
    supabase
      .from("template_skips")
      .select("*")
      .eq("user_id", userId)
      .gte("date", today),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    loadSetsHistory(supabase, userId),
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("type", "other")
      .eq("completed", true)
      .order("start_local", { ascending: false })
      .limit(10),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId).order("name"),
  ]);
  // Błąd zapytania ma trafić do granicy błędu trasy, a nie pokazać pusty ekran
  for (const wynik of [
    sesjeRes,
    ostatnieBiegiRes,
    ostatnieSilowniaRes,
    szablonyRes,
    pozycjeRes,
    pominieciaRes,
    cwiczeniaRes,
    ostatnieInneRes,
    rodzajeRes,
  ]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const sesje = (sesjeRes.data ?? []) as SessionRow[];
  const ostatnie = [
    ...((ostatnieBiegiRes.data ?? []) as SessionRow[]),
    ...((ostatnieSilowniaRes.data ?? []) as SessionRow[]),
    ...((ostatnieInneRes.data ?? []) as SessionRow[]),
  ];

  // Dane biegów dla sesji z obu list
  const idBiegow = [
    ...new Set(
      [...sesje, ...ostatnie].filter((s) => s.type === "run").map((s) => s.id),
    ),
  ];
  // Zapytanie idzie też bez biegów (puste in), żeby wykryć brak kolumny feeling na starej bazie
  const kolumnyBiegu = "session_id, user_id, kind, distance_km, duration_s, difficulty, weight_kg_snapshot, kcal";
  let feelingAvailable = true;
  let wynikBiegow: { data: unknown; error: { code?: string; message: string } | null } = await supabase
    .from("runs")
    .select(`${kolumnyBiegu}, feeling`)
    .eq("user_id", userId)
    .in("session_id", idBiegow);
  if (wynikBiegow.error?.code === "42703") {
    // Brak kolumny feeling: powtarzamy zapytanie bez niej
    feelingAvailable = false;
    wynikBiegow = await supabase.from("runs").select(kolumnyBiegu).eq("user_id", userId).in("session_id", idBiegow);
  }
  if (wynikBiegow.error) throw new Error(wynikBiegow.error.message);
  const biegi = (wynikBiegow.data ?? []) as unknown as RunRow[];

  const aktywnosci = await loadActivities(supabase, userId, [...sesje, ...ostatnie]);
  const rodzaje = (rodzajeRes.data ?? []) as ActivityKindRow[];

  const szablony = (szablonyRes.data ?? []) as TemplateRow[];
  const pominiecia = (pominieciaRes.data ?? []) as SkipRow[];
  // Wystąpienia szablonów osobno dla obu zakresów (bez dni pomiędzy nimi), bez powtórzeń przy nakładaniu
  const wystapienia = new Map<string, SportItem>();
  for (const [od, doDnia] of [
    [siatkaOd, siatkaDo],
    [wykresOd, wykresDo],
  ]) {
    for (const w of templateOccurrences(
      szablony,
      pominiecia,
      sesje,
      od,
      doDnia,
      today,
    )) {
      wystapienia.set(w.key, w);
    }
  }

  const items = [...sessionItems(sesje, biegi, aktywnosci, rodzaje), ...wystapienia.values()].sort(
    (a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
  );
  // Ta sama sesja mogła wpaść z dwóch zapytań
  const recent = sessionItems([...new Map(ostatnie.map((s) => [s.id, s])).values()], biegi, aktywnosci, rodzaje).sort((a, b) =>
    a.date !== b.date ? (a.date > b.date ? -1 : 1) : b.startMin - a.startMin,
  );
  const exercises = (cwiczeniaRes.data ?? []) as ExerciseRow[];

  return {
    today,
    month: miesiac,
    profile,
    items,
    recent,
    exercises,
    setsHistory,
    activityKinds: rodzaje,
    feelingAvailable,
    templates: joinTemplates(
      szablony,
      (pozycjeRes.data ?? []) as TemplateItemRow[],
      exercises,
    ),
  };
}

// Trening siłowy z seriami; null, gdy sesji nie ma, jest cudza albo to bieg
export async function loadWorkout(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<WorkoutData | null> {
  // Nie-uuid dałby błąd bazy zamiast 404
  if (!idSchema.safeParse(sessionId).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("id", sessionId)
    .eq("type", "gym")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!sesja) return null;

  const [serieRes, cwiczeniaRes] = await Promise.all([
    supabase
      .from("gym_sets")
      .select("*")
      .eq("user_id", userId)
      .eq("session_id", sessionId)
      .order("exercise_position", { ascending: true })
      .order("set_no", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const wynik of [serieRes, cwiczeniaRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  const sets = (serieRes.data ?? []) as GymSetRow[];
  const history = await loadSetsHistory(supabase, userId);

  let templateName: string | null = null;
  if (sesja.template_id) {
    const { data: szablon, error: bladSzablonu } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("user_id", userId)
      .eq("id", sesja.template_id)
      .maybeSingle();
    if (bladSzablonu) throw new Error(bladSzablonu.message);
    templateName = szablon?.name ?? null;
  }
  let templateItems: TemplateItemRow[] = [];
  if (sesja.template_id) {
    const { data: pozycje, error: bladPozycji } = await supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", sesja.template_id)
      .order("position", { ascending: true });
    if (bladPozycji) throw new Error(bladPozycji.message);
    templateItems = (pozycje ?? []) as TemplateItemRow[];
  }

  return {
    today: todayIso(profile.timezone),
    profile,
    session: sesja as SessionRow,
    templateName,
    sets,
    exercises: (cwiczeniaRes.data ?? []) as ExerciseRow[],
    history,
    templateItems,
  };
}

// Pojedynczy bieg do okna biegu (?bieg={id}), gdy sesji nie ma w wczytanym miesiącu; null, gdy jej nie ma,
// jest cudza albo to trening siłowy
export async function loadSportRun(
  supabase: SupabaseClient<Database>,
  userId: string,
  sessionId: string,
): Promise<SportItem | null> {
  if (!idSchema.safeParse(sessionId).success) return null;

  const { data: sesja, error } = await supabase
    .from("sport_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("id", sessionId)
    .eq("type", "run")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!sesja) return null;

  const { data: bieg, error: blad } = await supabase
    .from("runs")
    .select("*")
    .eq("user_id", userId)
    .eq("session_id", sessionId);
  if (blad) throw new Error(blad.message);

  return (
    sessionItems([sesja as SessionRow], (bieg ?? []) as RunRow[])[0] ?? null
  );
}

// Lista szablonów (/sport/szablony)
export async function loadTemplates(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<TemplatesData> {
  const profile = await loadSportProfile(supabase, userId);
  const [szablonyRes, pozycjeRes, cwiczeniaRes] = await Promise.all([
    supabase
      .from("workout_templates")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const wynik of [szablonyRes, pozycjeRes, cwiczeniaRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  const exercises = (cwiczeniaRes.data ?? []) as ExerciseRow[];
  return {
    today: todayIso(profile.timezone),
    profile,
    templates: joinTemplates(
      (szablonyRes.data ?? []) as TemplateRow[],
      (pozycjeRes.data ?? []) as TemplateItemRow[],
      exercises,
    ),
    exercises,
  };
}

// Jeden szablon do edycji (/sport/szablony/[id]); null, gdy go nie ma albo jest cudzy
export async function loadTemplate(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<TemplateData | null> {
  if (!idSchema.safeParse(id).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: szablon, error } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!szablon) return null;

  const [pozycjeRes, cwiczeniaRes] = await Promise.all([
    supabase
      .from("workout_template_items")
      .select("*")
      .eq("user_id", userId)
      .eq("template_id", id)
      .order("position", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);
  for (const wynik of [pozycjeRes, cwiczeniaRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }
  const exercises = (cwiczeniaRes.data ?? []) as ExerciseRow[];
  const [template] = joinTemplates(
    [szablon as TemplateRow],
    (pozycjeRes.data ?? []) as TemplateItemRow[],
    exercises,
  );
  return { today: todayIso(profile.timezone), profile, template, exercises };
}

// Szczegóły ćwiczenia (/sport/cwiczenia/[id]); null, gdy go nie ma albo jest cudze
export async function loadExercise(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<ExerciseData | null> {
  if (!idSchema.safeParse(id).success) return null;

  const profile = await loadSportProfile(supabase, userId);
  const { data: cwiczenie, error } = await supabase
    .from("exercises")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!cwiczenie) return null;

  // Szablon z tym ćwiczeniem: przy kilku wygrywa ostatnio używany (bez użycia — najniżej), potem nazwa
  const { data: pozycje, error: bladPozycji } = await supabase
    .from("workout_template_items")
    .select("template_id, reps_text")
    .eq("user_id", userId)
    .eq("exercise_id", id);
  if (bladPozycji) throw new Error(bladPozycji.message);
  let templateName: string | null = null;
  let repsText: string | null = null;
  let szablonyZCwiczeniem: TemplateRow[] = [];
  const idSzablonow = [...new Set((pozycje ?? []).map((p) => p.template_id))];
  if (idSzablonow.length > 0) {
    const { data: szablony, error: bladSzablonow } = await supabase
      .from("workout_templates")
      .select("*")
      .eq("user_id", userId)
      .in("id", idSzablonow);
    if (bladSzablonow) throw new Error(bladSzablonow.message);
    szablonyZCwiczeniem = (szablony ?? []) as TemplateRow[];
    let najlepszy: TemplateRow | null = null;
    for (const t of szablonyZCwiczeniem) {
      const nowszy =
        najlepszy === null ||
        (t.last_used_at ?? "") > (najlepszy.last_used_at ?? "") ||
        ((t.last_used_at ?? "") === (najlepszy.last_used_at ?? "") &&
          t.name < najlepszy.name);
      if (nowszy) najlepszy = t;
    }
    templateName = najlepszy?.name ?? null;
    repsText = (pozycje ?? []).find((p) => p.template_id === najlepszy?.id)?.reps_text ?? null;
  }

  const today = todayIso(profile.timezone);
  const history = await loadSetsHistory(supabase, userId, [id]);

  // Następny trening: zaplanowana sesja z tym ćwiczeniem albo wystąpienie szablonu w ciągu 14 dni
  const doDnia = addDays(today, 13);
  const zaplanowane: SportItem[] = history
    .filter((h) => !h.completed && h.startLocal.slice(0, 10) >= today && h.startLocal.slice(0, 10) <= doDnia)
    .map((h) =>
      sessionItems(
        [{ id: h.sessionId, type: "gym", title: h.title, start_local: h.startLocal, end_local: null, completed: false } as SessionRow],
        [],
      )[0],
    );
  if (szablonyZCwiczeniem.length > 0) {
    const ids = szablonyZCwiczeniem.map((t) => t.id);
    const [pominiete, sesje] = await Promise.all([
      supabase.from("template_skips").select("*").eq("user_id", userId).in("template_id", ids).gte("date", today),
      supabase.from("sport_sessions").select("*").eq("user_id", userId).in("template_id", ids).gte("template_date", today),
    ]);
    if (pominiete.error) throw new Error(pominiete.error.message);
    if (sesje.error) throw new Error(sesje.error.message);
    zaplanowane.push(
      ...templateOccurrences(
        szablonyZCwiczeniem,
        (pominiete.data ?? []) as SkipRow[],
        (sesje.data ?? []) as SessionRow[],
        today,
        doDnia,
        today,
      ),
    );
  }
  zaplanowane.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));

  return {
    today,
    profile,
    exercise: cwiczenie as ExerciseRow,
    history,
    templateName,
    repsText,
    next: zaplanowane[0] ?? null,
  };
}
