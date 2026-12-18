// Wczytywanie danych kalendarza dla zakresu dat (blok, wyjątki, zadania, kategorie, profil)
// oraz podglądu treningów (sesje i wystąpienia szablonów, tylko do odczytu).
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { BlockRow, ExceptionRow, Recurrence } from "./occurrences";
import { addDays } from "./view-range";
import type { TaskRow } from "@/features/tasks/model";
import type { ProjectOption } from "@/features/projects/load-projects";
import type { BlockHabits } from "@/features/habits/load-habits";
import type { BlockStatusRow, MissReason } from "@/features/today/status-model";
import { loadActivities } from "@/features/sport/load-sport";
import {
  sessionItems,
  templateOccurrences,
  type RunRow,
  type SessionRow,
  type SkipRow,
  type SportItem,
  type TemplateRow,
} from "@/features/sport/model";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import {
  nextRenewal,
  isRecurringValue,
  normalizeValue,
  renewalDates,
  rowActive,
  rowCycle,
  type Cycle,
  type FieldConfig,
  type FieldType,
  type PageField,
} from "@/features/pages/fields";
import { NOT_MOVED } from "@/features/pages/catalog";
import type { TripCalendar } from "@/features/travel/load-travel";

export type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];

export type CalendarProfile = {
  timezone: string;
  weekStart: "mon" | "sun";
  clock: "24" | "12";
  // symbol, np. „zł”
  currency: string;
};

export type CalendarData = {
  blocks: BlockRow[];
  exceptions: ExceptionRow[];
  tasks: TaskRow[];
  categories: CategoryRow[];
  profile: CalendarProfile;
  // Treningi do podglądu (bez szkiców): sesje z show_in_calendar i wystąpienia szablonów od plan_since,
  // także minione (status liczy sportStatus), rosnąco
  sport: SportItem[];
  // Statusy wystąpień zakresu (po oryginalnej dacie) i granica historii: starsze wystąpienia mają status pochodny
  statuses: BlockStatusRow[];
  statusSince: IsoDate;
  // Odnowienia subskrypcji (tylko web /kalendarz; loadCalendar ich nie wczytuje, dokłada je loadRenewals)
  renewals?: RenewalsData;
  // Nawyki powiązane z blokami (tylko strona /kalendarz; dokłada je loadBlockHabits)
  habits?: BlockHabits;
  // Wyjazdy z wpisami w zakresie i ich pominięte zajęcia (tylko strona /kalendarz; dokłada je loadTripEvents)
  trips?: Pick<TripCalendar, "context" | "trips" | "skips">;
  // Projekty do wyboru w oknie bloku i projekt każdego przypiętego bloku (po id bloku), oba bez Kosza.
  // Nie ma ich w loadCalendar: dokładają je strony /kalendarz i /dzis (loadCalendarProjects)
  projects: ProjectOption[];
  blockProjects: Map<string, BlockProject>;
  // Kategoria, przy której okno bloku pokazuje pole „Projekt”; null = rozpoznajemy ją po nazwie
  projectCategoryId?: string | null;
  // Skąd jest zadanie na liście bloku (po project_task_id): kamień i projekt, bez Kosza
  projectTasks?: Map<string, { milestone: string | null; project: ProjectOption }>;
};

export type BlockProject = ProjectOption & { origin: "series" | "project" | "calendar" };

// Źródło odnowień = pole Data odnowienia; przełącza je pozycja w menu „Kategorie” (show_in_calendar)
export type RenewalSource = {
  fieldId: string;
  pageId: string;
  config: FieldConfig;
  // Tytuł strony; przy kilku polach odnowienia na stronie „Tytuł · Nazwa pola”
  name: string;
  // config.show_in_calendar !== false
  shown: boolean;
};

// Jedno wystąpienie odnowienia w zakresie widoku (tylko podgląd)
export type RenewalItem = {
  // `${fieldId}:${rowId}:${date}`
  key: string;
  fieldId: string;
  pageId: string;
  pageTitle: string;
  rowId: string;
  // To wystąpienie i następne po nim (data + 1 cykl)
  date: IsoDate;
  next: IsoDate;
  // Tytuł wiersza (pusty → empty_label pola tytułowego)
  title: string;
  amount: number | null;
  cycle: Cycle;
  // Nazwa pierwszego pola Select/Status tabeli albo „Kategoria” i etykieta wybranej opcji
  categoryName: string;
  categoryLabel: string | null;
};

// Termin kursu z Nauki w zakresie widoku (tylko podgląd, bez czasu w planie)
export type TermItem = {
  // `term:${id}`
  key: string;
  id: string;
  courseId: string;
  courseTitle: string;
  name: string;
  date: IsoDate;
  // Minuty od północy; null = cały dzień
  startMin: number | null;
  done: boolean;
};

// Data z kolumny strony z włączonym „Pokaż w Kalendarzu” (tylko podgląd, cały dzień)
export type PageDate = {
  // `page:${fieldId}:${rowId}`
  key: string;
  rowId: string;
  pageId: string;
  pageTitle: string;
  fieldId: string;
  fieldName: string;
  // Nazwa wiersza (pusta → empty_label pola tytułowego)
  title: string;
  date: IsoDate;
};

export type RenewalsData = { items: RenewalItem[]; sources: RenewalSource[] };

// Bloki, które mogą mieć wystąpienia w zakresie: jednorazowe z dniem w zakresie
// oraz serie zaczęte do końca zakresu, których `until` nie wypada przed jego początkiem
export function pickBlocksForRange(
  blocks: BlockRow[],
  from: IsoDate,
  to: IsoDate,
): BlockRow[] {
  return blocks.filter((blok) => {
    const dataStartu = blok.start_local.slice(0, 10);
    if (dataStartu > to) return false;
    const rec = blok.recurrence as Recurrence | null;
    if (!rec) return dataStartu >= from;
    return rec.until === undefined || rec.until >= from;
  });
}

// Profil użytkownika z bezpiecznymi wartościami domyślnymi
export async function loadCalendarProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<CalendarProfile> {
  const { data } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, currency")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    timezone: safeTimezone(data?.timezone),
    weekStart: data?.week_start === "sun" ? "sun" : "mon",
    clock: data?.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[data?.currency ?? "PLN"] ?? "zł",
  };
}

// Minuty od północy w podanej strefie (liczone na serwerze, żeby nie rozjechać hydracji)
export function minutesNow(timeZone: string, now: Date = new Date()): number {
  const czesci = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const godzina = Number(czesci.find((c) => c.type === "hour")?.value ?? 0);
  const minuta = Number(czesci.find((c) => c.type === "minute")?.value ?? 0);
  return godzina * 60 + minuta;
}

export async function loadCalendar(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
  profile?: CalendarProfile,
  // „Dziś” do wystąpień szablonów; domyślnie z profilu (parametr dla testów)
  today?: IsoDate,
  // Dziś liczymy wszystkie treningi, także ukryte w kalendarzu (show_in_calendar = false)
  // zeStatusami: statusy wystąpień i granica historii (tylko /kalendarz; Dziś czyta je sam)
  opcje: { allWorkouts?: boolean; zeStatusami?: boolean } = {},
): Promise<Omit<CalendarData, "projects" | "blockProjects">> {
  const { from, to } = range;
  const nastepnyDzien = addDays(to, 1);

  const [
    blokiRes,
    wyjatkiRes,
    zadaniaRes,
    kategorieRes,
    sesjeRes,
    szablonyRes,
    pozycjeRes,
    pominieciaRes,
    statusyRes,
    granicaRes,
    profil,
  ] = await Promise.all([
    supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .lte("start_local", `${to}T23:59:59`)
      // Jednorazowe tylko od początku zakresu; serie mogą zaczynać się dowolnie wcześniej
      .or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`),
    // Wyjątki z oryginalną datą w zakresie ORAZ takie, które przenoszą wystąpienie do zakresu z zewnątrz
    supabase
      .from("block_exceptions")
      .select("*")
      .eq("user_id", userId)
      .or(
        `and(occurrence_date.gte.${from},occurrence_date.lte.${to}),and(new_start_local.gte.${from}T00:00:00,new_start_local.lt.${nastepnyDzien}T00:00:00)`,
      ),
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .or(
        `and(due_date.gte.${from},due_date.lte.${to}),and(occurrence_date.gte.${from},occurrence_date.lte.${to})`,
      )
      .order("position", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    // Sesje ze startem w zakresie oraz sesje z szablonu na dzień z zakresu (te tylko
    // zastępują wystąpienie szablonu, nawet gdy trening przeniesiono na inny dzień)
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("draft", false)
      .or(
        `and(start_local.gte.${from}T00:00:00,start_local.lt.${nastepnyDzien}T00:00:00),and(template_date.gte.${from},template_date.lte.${to})`,
      )
      .order("start_local", { ascending: true }),
    supabase.from("workout_templates").select("*").eq("user_id", userId),
    supabase.from("workout_template_items").select("template_id, sets_count, rest_s").eq("user_id", userId),
    supabase
      .from("template_skips")
      .select("*")
      .eq("user_id", userId)
      .gte("date", from)
      .lte("date", to),
    opcje.zeStatusami
      ? supabase
          .from("block_statuses")
          .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
          .eq("user_id", userId)
          .gte("occurrence_date", from)
          .lte("occurrence_date", to)
      : Promise.resolve({ data: [], error: null }),
    opcje.zeStatusami
      ? supabase
          .from("profiles")
          .select("block_status_since")
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    profile ? Promise.resolve(profile) : loadCalendarProfile(supabase, userId),
  ]);

  // Błąd zapytania ma trafić do granicy błędu trasy, a nie pokazać pusty kalendarz
  for (const wynik of [
    blokiRes,
    wyjatkiRes,
    zadaniaRes,
    kategorieRes,
    sesjeRes,
    szablonyRes,
    pozycjeRes,
    pominieciaRes,
    statusyRes,
    granicaRes,
  ]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  const exceptions = (wyjatkiRes.data ?? []) as ExceptionRow[];
  const blocks = pickBlocksForRange(
    (blokiRes.data ?? []) as BlockRow[],
    from,
    to,
  );

  // Wyjątek przenoszący wystąpienie do zakresu może należeć do bloku spoza wybranych
  const znane = new Set(blocks.map((b) => b.id));
  const brakujace = [
    ...new Set(
      exceptions.map((w) => w.block_id).filter((id) => !znane.has(id)),
    ),
  ];
  if (brakujace.length > 0) {
    const { data, error } = await supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .in("id", brakujace);
    if (error) throw new Error(error.message);
    blocks.push(...((data ?? []) as BlockRow[]));
  }

  // Zadania wystąpień przeniesionych do zakresu z dnia spoza niego. Nowe przeniesienia zmieniają
  // due_date zadań, ale starsze dane mają termin z oryginalnego dnia — dociągamy je po parze
  // (blok, oryginalna data).
  const tasks = (zadaniaRes.data ?? []) as TaskRow[];
  const spozaZakresu = exceptions.filter(
    (w) =>
      w.kind === "modified" &&
      (w.occurrence_date < from || w.occurrence_date > to),
  );
  if (spozaZakresu.length > 0) {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .in("block_id", [...new Set(spozaZakresu.map((w) => w.block_id))])
      .in("occurrence_date", [
        ...new Set(spozaZakresu.map((w) => w.occurrence_date)),
      ]);
    if (error) throw new Error(error.message);
    const pary = new Set(
      spozaZakresu.map((w) => `${w.block_id}:${w.occurrence_date}`),
    );
    const znaneZadania = new Set(tasks.map((t) => t.id));
    for (const zadanie of (data ?? []) as TaskRow[]) {
      if (znaneZadania.has(zadanie.id)) continue;
      if (!pary.has(`${zadanie.block_id}:${zadanie.occurrence_date}`)) continue;
      tasks.push(zadanie);
    }
    tasks.sort((a, b) => a.position - b.position);
  }

  // Statusy wystąpień przeniesionych do zakresu z dnia spoza niego (status leży pod oryginalną datą),
  // dociągane po parze (blok, oryginalna data) jak zadania wyżej
  const wierszeStatusow = [...(statusyRes.data ?? [])];
  if (opcje.zeStatusami && spozaZakresu.length > 0) {
    const { data, error } = await supabase
      .from("block_statuses")
      .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
      .eq("user_id", userId)
      .in("block_id", [...new Set(spozaZakresu.map((w) => w.block_id))])
      .in("occurrence_date", [
        ...new Set(spozaZakresu.map((w) => w.occurrence_date)),
      ]);
    if (error) throw new Error(error.message);
    const pary = new Set(
      spozaZakresu.map((w) => `${w.block_id}:${w.occurrence_date}`),
    );
    wierszeStatusow.push(
      ...(data ?? []).filter((w) =>
        pary.has(`${w.block_id}:${w.occurrence_date}`),
      ),
    );
  }

  // Podgląd treningów: sesje ze startem w zakresie i show_in_calendar (biegi z danymi biegu)
  // oraz wystąpienia szablonów od plan_since, także minione (Ruling „Wystąpienia z szablonów”)
  const sesje = (sesjeRes.data ?? []) as SessionRow[];
  const pokazane = sesje.filter(
    (s) =>
      (opcje.allWorkouts || s.show_in_calendar) &&
      s.start_local >= `${from}T00:00:00` &&
      s.start_local < `${nastepnyDzien}T00:00:00`,
  );
  const idBiegow = pokazane.filter((s) => s.type === "run").map((s) => s.id);
  let biegi: RunRow[] = [];
  if (idBiegow.length > 0) {
    const { data, error } = await supabase
      .from("runs")
      .select("*")
      .eq("user_id", userId)
      .in("session_id", idBiegow);
    if (error) throw new Error(error.message);
    biegi = (data ?? []) as RunRow[];
  }
  const aktywnosci = await loadActivities(supabase, userId, pokazane);
  const sport = [
    ...sessionItems(pokazane, biegi, aktywnosci),
    ...templateOccurrences(
      (szablonyRes.data ?? []) as TemplateRow[],
      pozycjeRes.data ?? [],
      (pominieciaRes.data ?? []) as SkipRow[],
      sesje,
      from,
      to,
    ),
  ].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
  );

  return {
    blocks,
    exceptions,
    tasks,
    categories: (kategorieRes.data ?? []) as CategoryRow[],
    profile: profil,
    sport,
    statuses: wierszeStatusow.map((w) => ({
      blockId: w.block_id,
      date: w.occurrence_date,
      // Wartości pilnują check-i w bazie
      status: w.status as BlockStatusRow["status"],
      reason: w.reason as MissReason | null,
      moves: w.moves,
      movedAt: w.moved_at,
      decidedAt: w.decided_at,
    })),
    // Brak profilu → wszystko do dziś pochodne (jak w Dziś)
    statusSince:
      granicaRes.data?.block_status_since ??
      today ??
      todayIso(profil.timezone),
  };
}

// Odnowienia subskrypcji w zakresie: wszystkie pola Data odnowienia użytkownika (strony i bloki
// nieusunięte, bez dawnych stron Książek i Projektów), ich tabele i wiersze. Wystąpienia liczone są dla wszystkich
// źródeł, także ukrytych, więc przełączenie widoczności nie wymaga ponownego wczytania.
// PostgREST oddaje najwyżej 1000 wierszy na zapytanie, więc czytamy stronami
async function wszystkieWiersze(
  supabase: SupabaseClient<Database>,
  idBlokow: string[],
  // Warunek .or() dat ze Stron; bez niego wiersze odnowień
  daty?: string,
) {
  const data: { id: string; block_id: string; values: unknown }[] = [];
  for (let od = 0; ; od += 1000) {
    const zywe = supabase
      .from("page_rows")
      .select("id, block_id, values")
      .in("block_id", idBlokow)
      .is("deleted_at", null);
    // remind = false: „w kalendarzu” wyłączone przy subskrypcji
    const strona = await (daty ? zywe.or(daty) : zywe.eq("remind", true))
      .order("id")
      .range(od, od + 999);
    if (strona.error) return { data: null, error: strona.error };
    data.push(...(strona.data ?? []));
    if ((strona.data?.length ?? 0) < 1000) return { data, error: null };
  }
}

export async function loadRenewals(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<RenewalsData> {
  const polaRes = await supabase
    .from("page_fields")
    .select(
      "id, block_id, name, config, page_blocks!inner(id, page_id, deleted_at, pages!inner(id, title, deleted_at, template_key))",
    )
    .eq("user_id", userId)
    .eq("type", "renewal")
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.pages.deleted_at", null)
    .or(NOT_MOVED, { referencedTable: "page_blocks.pages" });
  if (polaRes.error) throw new Error(polaRes.error.message);

  type PoleOdnowienia = {
    id: string;
    block_id: string;
    name: string;
    config: unknown;
    page_blocks: {
      id: string;
      page_id: string;
      pages: { id: string; title: string };
    };
  };
  const odnowienia = (polaRes.data ?? []) as unknown as PoleOdnowienia[];
  if (odnowienia.length === 0) return { items: [], sources: [] };

  const idBlokow = [...new Set(odnowienia.map((p) => p.block_id))];
  const [wszystkiePolaRes, wierszeRes] = await Promise.all([
    supabase
      .from("page_fields")
      .select("id, block_id, name, type, config, position, is_title")
      .in("block_id", idBlokow),
    wszystkieWiersze(supabase, idBlokow),
  ]);
  if (wszystkiePolaRes.error) throw new Error(wszystkiePolaRes.error.message);
  if (wierszeRes.error) throw new Error(wierszeRes.error.message);

  // Pola bloków w kształcie modelu stron (PageField), posortowane po pozycji
  const polaBloku = new Map<string, PageField[]>();
  for (const f of wszystkiePolaRes.data ?? []) {
    const lista = polaBloku.get(f.block_id) ?? [];
    lista.push({
      id: f.id,
      name: f.name,
      type: f.type as FieldType,
      config: (f.config ?? {}) as FieldConfig,
      position: f.position,
      isTitle: f.is_title,
    });
    polaBloku.set(f.block_id, lista);
  }
  for (const lista of polaBloku.values()) {
    lista.sort((a, b) => a.position - b.position);
  }

  // Ile pól odnowienia ma każda strona (przy kilku nazwa źródła dostaje nazwę pola)
  const naStronie = new Map<string, number>();
  for (const p of odnowienia) {
    const id = p.page_blocks.page_id;
    naStronie.set(id, (naStronie.get(id) ?? 0) + 1);
  }

  const sources: RenewalSource[] = [];
  const items: RenewalItem[] = [];
  for (const p of odnowienia) {
    const pageId = p.page_blocks.page_id;
    const pageTitle = p.page_blocks.pages.title.trim() || "Nowa strona";
    const config = (p.config ?? {}) as FieldConfig;
    sources.push({
      fieldId: p.id,
      pageId,
      config,
      name:
        (naStronie.get(pageId) ?? 0) > 1
          ? `${pageTitle} · ${p.name}`
          : pageTitle,
      shown: config.show_in_calendar !== false,
    });

    const pola = polaBloku.get(p.block_id) ?? [];
    const pole = pola.find((f) => f.id === p.id) ?? {
      id: p.id,
      name: p.name,
      type: "renewal" as const,
      config,
      position: 0,
      isTitle: false,
    };
    const tytulowe = pola.find((f) => f.isTitle);
    const kwotowe = config.cycle_field_id
      ? pola.find((f) => f.id === config.cycle_field_id && f.type === "recurring")
      : undefined;
    const kategorii = pola.find(
      (f) => f.type === "select" || f.type === "status",
    );

    for (const w of wierszeRes.data ?? []) {
      if (w.block_id !== p.block_id) continue;
      const values = (w.values ?? {}) as Record<string, unknown>;
      if (!rowActive(pole, pola, values)) continue;
      const kotwica = normalizeValue(pole, values[pole.id]);
      if (typeof kotwica !== "string") continue;
      const cykl = rowCycle(pole, pola, values);
      const kwota = kwotowe ? normalizeValue(kwotowe, values[kwotowe.id]) : null;
      const surowyTytul = tytulowe ? values[tytulowe.id] : undefined;
      const tytul =
        typeof surowyTytul === "string" && surowyTytul.trim() !== ""
          ? surowyTytul.trim()
          : (tytulowe?.config.empty_label ?? "Bez nazwy");
      const opcja = kategorii
        ? kategorii.config.options?.find((o) => o.id === values[kategorii.id])
        : undefined;
      for (const data of renewalDates(kotwica, cykl, range.from, range.to)) {
        items.push({
          key: `${p.id}:${w.id}:${data}`,
          fieldId: p.id,
          pageId,
          pageTitle,
          rowId: w.id,
          date: data,
          next: nextRenewal(kotwica, cykl, addDays(data, 1)),
          title: tytul,
          amount: isRecurringValue(kwota) ? kwota.amount : null,
          cycle: cykl,
          categoryName: kategorii?.name ?? "Kategoria",
          categoryLabel: opcja?.label ?? null,
        });
      }
    }
  }

  items.sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date
        ? -1
        : 1
      : a.title.localeCompare(b.title, "pl"),
  );
  sources.sort((a, b) => a.name.localeCompare(b.name, "pl"));
  return { items, sources };
}

// Terminy nieusuniętych kursów w zakresie widoku. Błąd odczytu nie psuje Kalendarza: pusta lista i log.
export async function loadTerms(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<TermItem[]> {
  const { data, error } = await supabase
    .from("learn_terms")
    .select("id, course_id, name, date, start_min, done_at, learn_courses!inner(title, deleted_at)")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .is("learn_courses.deleted_at", null)
    .gte("date", range.from)
    .lte("date", range.to)
    .order("date", { ascending: true })
    .order("start_min", { ascending: true, nullsFirst: true })
    .order("id", { ascending: true });
  if (error) {
    console.error("loadTerms", error);
    return [];
  }
  return (data ?? []).map((t) => ({
    key: `term:${t.id}`,
    id: t.id,
    courseId: t.course_id,
    courseTitle: t.learn_courses.title,
    name: t.name,
    date: t.date as IsoDate,
    startMin: t.start_min,
    done: t.done_at !== null,
  }));
}

// Daty ze Stron w zakresie widoku: kolumny „Data” z włączonym „Pokaż w Kalendarzu” na zwykłych stronach spoza Kosza.
// Podwiersze też; podwiersz pod wierszem z Kosza sam jest w Koszu (wyzwalacze page_rows_parent_guard i _children_follow).
// Błąd odczytu nie psuje Kalendarza: pusta lista i log.
export async function loadPageDates(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<PageDate[]> {
  // Kolumny dat razem z tytułowymi (nazwa wiersza)
  const { data: pola, error } = await supabase
    .from("page_fields")
    .select(
      "id, block_id, name, type, config, is_title, page_blocks!inner(deleted_at, pages!inner(id, title, deleted_at, is_system, template_key))",
    )
    .eq("user_id", userId)
    .or("type.eq.date,is_title.eq.true")
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.pages.deleted_at", null)
    .eq("page_blocks.pages.is_system", false)
    .or(NOT_MOVED, { referencedTable: "page_blocks.pages" });
  if (error) {
    console.error("loadPageDates", error);
    return [];
  }
  const daty = (pola ?? []).filter(
    (p) => p.type === "date" && (p.config as FieldConfig | null)?.show_in_calendar === true,
  );
  if (daty.length === 0) return [];

  const wiersze = await wszystkieWiersze(
    supabase,
    [...new Set(daty.map((p) => p.block_id))],
    daty
      .map((p) => `and(values->>${p.id}.gte.${range.from},values->>${p.id}.lte.${range.to})`)
      .join(","),
  );
  if (wiersze.error) {
    console.error("loadPageDates", wiersze.error);
    return [];
  }

  const items: PageDate[] = [];
  for (const p of daty) {
    const strona = p.page_blocks.pages;
    const tytulowe = pola.find((f) => f.is_title && f.block_id === p.block_id);
    const pole: PageField = {
      id: p.id,
      name: p.name,
      type: "date",
      config: {},
      position: 0,
      isTitle: false,
    };
    for (const w of wiersze.data) {
      if (w.block_id !== p.block_id) continue;
      const values = (w.values ?? {}) as Record<string, unknown>;
      const date = normalizeValue(pole, values[p.id]);
      // Wiersz z dwiema kolumnami dat przychodzi, gdy w zakresie jest choć jedna
      if (typeof date !== "string" || date < range.from || date > range.to) continue;
      const nazwa = tytulowe && values[tytulowe.id];
      items.push({
        key: `page:${p.id}:${w.id}`,
        rowId: w.id,
        pageId: strona.id,
        pageTitle: strona.title.trim() || "Nowa strona",
        fieldId: p.id,
        fieldName: p.name,
        title:
          typeof nazwa === "string" && nazwa.trim() !== ""
            ? nazwa.trim()
            : ((tytulowe?.config as FieldConfig | null | undefined)?.empty_label ?? "Bez nazwy"),
        date,
      });
    }
  }
  return items.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "pl") || a.key.localeCompare(b.key),
  );
}
