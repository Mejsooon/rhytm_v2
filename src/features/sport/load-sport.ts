// Wczytywanie danych sportu dla stron /sport, /sport/trening/[id], /sport/szablony i /sport/cwiczenia.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { trackedWithDefaults, type TrackedSports } from "@/features/today/model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import {
  historyOrder,
  monthGrid,
  sessionItems,
  sportStatus,
  type ActivityRow,
  templateOccurrences,
  type ExerciseRow,
  type GymSetRow,
  type SessionRow,
  type SkipRow,
  type SportItem,
  type TemplateItemRow,
  type TemplateRow,
} from "./model";
import type { ActivityKindRow } from "./activities";
import { isLibrary } from "./library";
import { idSchema } from "./schemas";
import { sesjeZWpisanymi } from "./template-sets";
import { MIESIACE_W_PRZOD } from "./week-model";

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
  // Szablon treningu (porównanie „poprzedni Push”); brak = nieznany
  templateId?: string | null;
  completed: boolean;
  // Notatka sesji (historia ćwiczenia)
  note?: string | null;
  sets: GymSetRow[];
};

// Pozycja szablonu z nazwą ćwiczenia (pozycje rosnąco po position)
export type TemplateItemWithName = TemplateItemRow & { exerciseName: string };
export type TemplateWithItems = TemplateRow & { items: TemplateItemWithName[] };

export type SportData = {
  today: IsoDate;
  nowMin: number; // minuty od północy w strefie profilu
  month: string; // 'YYYY-MM' faktycznie pokazany (zły parametr → bieżący miesiąc)
  profile: SportProfile;
  items: SportItem[]; // wszystkie sesje bez szkiców i wystąpienia szablonów, rosnąco po czasie
  exercises: ExerciseRow[];
  setsHistory: SessionSets[]; // wszystkie sesje siłowe użytkownika z seriami, bez szkiców
  templates: TemplateWithItems[];
  // Własne rodzaje innych aktywności i zmienione kolory
  activityKinds: ActivityKindRow[];
  // Najnowszy niedokończony wpis siłowni z co najmniej jedną wpisaną wartością (także samym ciężarem)
  draft: { id: string; title: string; date: IsoDate } | null;
};

export type WorkoutData = {
  today: IsoDate;
  profile: SportProfile;
  session: SessionRow;
  templateName: string | null; // „z szablonu „…”” — szablon mógł zmienić nazwę albo zniknąć
  templates: { id: string; name: string }[]; // „Zacznij od szablonu”
  sets: GymSetRow[]; // rosnąco po exercise_position, set_no
  exercises: ExerciseRow[]; // wszystkie ćwiczenia użytkownika (nazwy + dymek wyszukiwania)
  history: SessionSets[]; // wszystkie sesje z seriami i ten trening, także jako szkic (także „ostatnio” w oknie dodawania ćwiczeń)
  templateItems: TemplateItemRow[]; // plan z szablonu tego treningu (puste bez szablonu)
  // Najbliższy zaplanowany trening z tego szablonu (14 dni), tylko przy zakończonym treningu: „Następny Push”
  next: SportItem | null;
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
  used: string[]; // własne ćwiczenia z zapisanymi seriami
};

// draftSets: serie niedokończonych wpisów, których nie ma w historii
export type ExercisesData = TemplatesData & { setsHistory: SessionSets[]; draftSets: Pick<GymSetRow, "exercise_id" | "done">[] };

export type ExerciseData = {
  today: IsoDate;
  profile: SportProfile;
  exercise: ExerciseRow;
  history: SessionSets[]; // tylko serie tego ćwiczenia
  templateName: string | null; // szablon z tym ćwiczeniem (przy kilku — ostatnio używany); null, gdy żadnego
  templateId: string | null; // ten szablon: z niego otwiera się wpis z nagłówka
  nextLive: boolean; // następny trening już trwa (status live)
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
// Z exerciseIds — tylko serie tych ćwiczeń; bez — wszystkie serie użytkownika. Szkice wpisów nie są historią.
export async function loadSetsHistory(
  supabase: SupabaseClient<Database>,
  userId: string,
  exerciseIds?: string[],
): Promise<SessionSets[]> {
  if (exerciseIds && exerciseIds.length === 0) return [];

  const serie = await wszystkieWiersze((od, doo) => {
    const zapytanie = supabase.from("gym_sets").select("*").eq("user_id", userId);
    return (exerciseIds ? zapytanie.in("exercise_id", exerciseIds) : zapytanie).order("id", { ascending: true }).range(od, doo);
  });
  if (serie.length === 0) return [];

  const sesje = await wszystkieWiersze((od, doo) =>
    supabase
      .from("sport_sessions")
      .select("id, start_local, title, completed, template_id, note")
      .eq("user_id", userId)
      .eq("type", "gym")
      .eq("draft", false)
      .order("id", { ascending: true })
      .range(od, doo),
  );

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
      templateId: s.template_id,
      completed: s.completed,
      note: s.note,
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

// Wszystkie wiersze zapytania, stronami (PostgREST obcina odpowiedź do 1000 wierszy)
async function wszystkieWiersze<T>(
  strona: (od: number, doo: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const wynik: T[] = [];
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    const { data, error } = await strona(od, od + ROZMIAR_STRONY - 1);
    if (error) throw new Error(error.message);
    wynik.push(...(data ?? []));
    if ((data ?? []).length < ROZMIAR_STRONY) return wynik;
  }
}

// Wszystkie sesje użytkownika bez szkiców, z danymi biegów i innych aktywności
async function wczytajSesje(supabase: SupabaseClient<Database>, userId: string) {
  const [sesje, biegi, aktywnosci, rodzaje] = await Promise.all([
    wszystkieWiersze((od, doo) =>
      supabase.from("sport_sessions").select("*").eq("user_id", userId).eq("draft", false).order("id").range(od, doo),
    ),
    wszystkieWiersze((od, doo) => supabase.from("runs").select("*").eq("user_id", userId).order("session_id").range(od, doo)),
    wszystkieWiersze((od, doo) => supabase.from("activities").select("*").eq("user_id", userId).order("session_id").range(od, doo)),
    supabase.from("activity_kinds").select("name, color, has_distance").eq("user_id", userId).order("name"),
  ]);
  if (rodzaje.error) throw new Error(rodzaje.error.message);
  const activityKinds = (rodzaje.data ?? []) as ActivityKindRow[];
  return { sesje, items: sessionItems(sesje, biegi, aktywnosci, activityKinds), activityKinds };
}

// Wszystkie sesje użytkownika jako wpisy (rekordy przy zapisie biegu i aktywności)
export async function loadSportAll(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SportItem[]> {
  return (await wczytajSesje(supabase, userId)).items;
}

// Jedno źródło ekranu Sport: cała historia, wystąpienia szablonów od plan_since (minione bez sesji
// to niezrobione treningi) i niedokończony wpis. `month` wybiera tylko pokazywany miesiąc.
export async function loadSport(
  supabase: SupabaseClient<Database>,
  userId: string,
  month: string,
  // Statystyki biegu nie używają serii siłowni: setsHistory jest wtedy puste
  { bezSerii = false }: { bezSerii?: boolean } = {},
): Promise<SportData> {
  const profile = await loadSportProfile(supabase, userId);
  const teraz = new Date();
  const today = todayIso(profile.timezone, teraz);
  // Zły miesiąc albo przyszłość dalej niż MIESIACE_W_PRZOD (każdy dzień do końca siatki liczy wystąpienia szablonów) → bieżący
  const nrMiesiaca = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const miesiac =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "2000-01" && nrMiesiaca(month) - nrMiesiaca(today) <= MIESIACE_W_PRZOD
      ? month
      : today.slice(0, 7);

  const [{ sesje, items, activityKinds }, pominiecia, setsHistory, szablonyRes, pozycjeRes, cwiczeniaRes, szkiceRes] =
    await Promise.all([
      wczytajSesje(supabase, userId),
      wszystkieWiersze((od, doo) =>
        supabase.from("template_skips").select("*").eq("user_id", userId).order("template_id").order("date").range(od, doo),
      ),
      bezSerii ? [] : loadSetsHistory(supabase, userId),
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
      supabase
        .from("sport_sessions")
        .select("id, title, start_local")
        .eq("user_id", userId)
        .eq("draft", true)
        .order("created_at", { ascending: false }),
    ]);
  // Błąd zapytania ma trafić do granicy błędu trasy, a nie pokazać pusty ekran
  for (const wynik of [szablonyRes, pozycjeRes, cwiczeniaRes, szkiceRes]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const szablony = (szablonyRes.data ?? []) as TemplateRow[];
  const exercises = (cwiczeniaRes.data ?? []) as ExerciseRow[];
  const szkice = szkiceRes.data ?? [];
  const wpisane = await sesjeZWpisanymi(supabase, userId, szkice.map((s) => s.id));
  if (!wpisane) throw new Error("Nie udało się wczytać niedokończonego wpisu.");
  const szkic = szkice.find((s) => wpisane.has(s.id));
  const koniecSiatki = monthGrid(miesiac, profile.weekStart)[5][6];
  const zaDwaTygodnie = addDays(today, 14);
  const najstarszyPlan = szablony.map((t) => t.plan_since).sort()[0] ?? today;

  return {
    today,
    nowMin: minutesNow(profile.timezone, teraz),
    month: miesiac,
    profile,
    items: [
      ...items,
      ...templateOccurrences(
        szablony,
        pozycjeRes.data ?? [],
        pominiecia,
        sesje,
        najstarszyPlan,
        koniecSiatki > zaDwaTygodnie ? koniecSiatki : zaDwaTygodnie,
      ),
    ].sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
    ),
    exercises,
    setsHistory,
    templates: joinTemplates(
      szablony,
      (pozycjeRes.data ?? []) as TemplateItemRow[],
      exercises,
    ),
    activityKinds,
    draft: szkic ? { id: szkic.id, title: szkic.title, date: szkic.start_local.slice(0, 10) } : null,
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
  // Otwarty szkic dokładamy do historii, żeby „Poprzednio” i rekordy liczyły się w trakcie wpisu
  if (sesja.draft && sets.length > 0) {
    history.push({
      sessionId: sesja.id,
      startLocal: sesja.start_local,
      title: sesja.title,
      templateId: sesja.template_id,
      completed: sesja.completed,
      sets,
    });
    history.sort(historyOrder);
  }

  const { data: szablony, error: bladSzablonow } = await supabase
    .from("workout_templates")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (bladSzablonow) throw new Error(bladSzablonow.message);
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

  // „Następny Push”: sesja albo wystąpienie szablonu w ciągu 14 dni. Status z sportStatus, więc niezrobione się pomija.
  const today = todayIso(profile.timezone);
  const szablon = (szablony ?? []).find((t) => t.id === sesja.template_id) as TemplateRow | undefined;
  let next: SportItem | null = null;
  if (sesja.completed && szablon) {
    const [pominieteRes, sesjeRes] = await Promise.all([
      supabase.from("template_skips").select("*").eq("user_id", userId).eq("template_id", szablon.id).gte("date", today),
      // Zaplanowane od dziś albo z dniem planu od dziś (przeniesiona sesja zajmuje swój dzień planu)
      wszystkieWiersze((od, doo) =>
        supabase
          .from("sport_sessions")
          .select("*")
          .eq("user_id", userId)
          .eq("template_id", szablon.id)
          .eq("draft", false)
          .or(`template_date.gte.${today},start_local.gte.${today}T00:00:00`)
          .order("id", { ascending: true })
          .range(od, doo),
      ),
    ]);
    if (pominieteRes.error) throw new Error(pominieteRes.error.message);
    const sesjeSzablonu = sesjeRes as SessionRow[];
    const zegar = { today, nowMin: minutesNow(profile.timezone) };
    next =
      [
        ...sessionItems(
          sesjeSzablonu.filter((s) => !s.completed && !s.draft),
          [],
        ),
        ...templateOccurrences([szablon], templateItems, (pominieteRes.data ?? []) as SkipRow[], sesjeSzablonu, today, addDays(today, 13)),
      ]
        .filter((i) => i.date <= addDays(today, 13) && sportStatus(i, zegar) === "planned")
        .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin))[0] ?? null;
  }

  return {
    today,
    profile,
    session: sesja as SessionRow,
    templateName: szablon?.name ?? null,
    templates: (szablony ?? []).map((t) => ({ id: t.id, name: t.name })),
    sets,
    exercises: (cwiczeniaRes.data ?? []) as ExerciseRow[],
    history,
    templateItems,
    next,
  };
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
  return { today: todayIso(profile.timezone), profile, template, exercises, used: await loadUsedExercises(supabase, userId, exercises) };
}

// Własne ćwiczenia z choć jedną zrobioną serią: ich sposobu mierzenia nie da się już zmienić (gotowych nigdy)
export async function loadUsedExercises(supabase: SupabaseClient<Database>, userId: string, exercises: ExerciseRow[]): Promise<string[]> {
  const wlasne = exercises.filter((e) => !isLibrary(e)).map((e) => e.id);
  if (wlasne.length === 0) return [];
  const serie = await wszystkieWiersze((od, doo) =>
    supabase.from("gym_sets").select("exercise_id").eq("user_id", userId).eq("done", true).in("exercise_id", wlasne).order("id").range(od, doo),
  );
  return [...new Set(serie.map((s) => s.exercise_id))];
}

// Strona „Ćwiczenia” (/sport/cwiczenia): szablony i cała historia serii do kolumn „Ostatnio” i „Rekord”
export async function loadExercises(supabase: SupabaseClient<Database>, userId: string): Promise<ExercisesData> {
  const [dane, setsHistory, szkiceRes] = await Promise.all([
    loadTemplates(supabase, userId),
    loadSetsHistory(supabase, userId),
    supabase.from("sport_sessions").select("id").eq("user_id", userId).eq("draft", true),
  ]);
  if (szkiceRes.error) throw new Error(szkiceRes.error.message);
  const szkice = (szkiceRes.data ?? []).map((s) => s.id);
  const draftSets = szkice.length
    ? await wszystkieWiersze((od, doo) => supabase.from("gym_sets").select("exercise_id, done").eq("user_id", userId).in("session_id", szkice).order("id").range(od, doo))
    : [];
  return { ...dane, setsHistory, draftSets };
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
  let templateId: string | null = null;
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
    templateId = najlepszy?.id ?? null;
    repsText = (pozycje ?? []).find((p) => p.template_id === najlepszy?.id)?.reps_text ?? null;
  }

  const today = todayIso(profile.timezone);
  const history = await loadSetsHistory(supabase, userId, [id]);

  // Następny trening: sesja z tym ćwiczeniem albo wystąpienie szablonu w ciągu 14 dni. Status z sportStatus,
  // więc niezrobione, pominięte i „do potwierdzenia” odpadają; historia nie zawiera szkiców.
  const doDnia = addDays(today, 13);
  const zegar = { today, nowMin: minutesNow(profile.timezone) };
  const idPlanowanych = history.filter((h) => !h.completed && h.startLocal.slice(0, 10) >= today).map((h) => h.sessionId);
  let wierszePlanowanych: SessionRow[] = [];
  if (idPlanowanych.length > 0) {
    const { data, error: bladSesji } = await supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("draft", false)
      .in("id", idPlanowanych);
    if (bladSesji) throw new Error(bladSesji.message);
    wierszePlanowanych = (data ?? []) as SessionRow[];
  }
  const zaplanowane: SportItem[] = sessionItems(
    wierszePlanowanych.filter((s) => !s.completed && !s.draft),
    [],
  );
  if (szablonyZCwiczeniem.length > 0) {
    const ids = szablonyZCwiczeniem.map((t) => t.id);
    const [pominiete, sesje, wszystkiePozycje] = await Promise.all([
      supabase.from("template_skips").select("*").eq("user_id", userId).in("template_id", ids).gte("date", today),
      supabase.from("sport_sessions").select("*").eq("user_id", userId).in("template_id", ids).gte("template_date", today),
      supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId).in("template_id", ids),
    ]);
    if (pominiete.error) throw new Error(pominiete.error.message);
    if (sesje.error) throw new Error(sesje.error.message);
    if (wszystkiePozycje.error) throw new Error(wszystkiePozycje.error.message);
    zaplanowane.push(
      ...templateOccurrences(
        szablonyZCwiczeniem,
        wszystkiePozycje.data ?? [],
        (pominiete.data ?? []) as SkipRow[],
        (sesje.data ?? []) as SessionRow[],
        today,
        doDnia,
      ),
    );
  }
  const kolejne = zaplanowane
    .filter((i) => i.date <= doDnia && ["planned", "live"].includes(sportStatus(i, zegar)))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));

  return {
    today,
    profile,
    exercise: cwiczenie as ExerciseRow,
    history,
    templateName,
    templateId,
    repsText,
    next: kolejne[0] ?? null,
    nextLive: kolejne[0] ? sportStatus(kolejne[0], zegar) === "live" : false,
  };
}
