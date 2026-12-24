import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { readAllPages } from "@/lib/read-all-pages";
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
  // a symbol, such as "zł"
  currency: string;
};

export type CalendarData = {
  blocks: BlockRow[];
  exceptions: ExceptionRow[];
  tasks: TaskRow[];
  categories: CategoryRow[];
  profile: CalendarProfile;
  // Without drafts: sessions with show_in_calendar and template occurrences from plan_since, past ones too (sportStatus
  // computes the status), ascending
  sport: SportItem[];
  // Under the original date; occurrences older than statusSince have a derived status
  statuses: BlockStatusRow[];
  statusSince: IsoDate;
  // Only on /kalendarz: loadCalendar does not load them, loadRenewals adds them
  renewals?: RenewalsData;
  // Only on /kalendarz: added by loadBlockHabits
  habits?: BlockHabits;
  // Only on /kalendarz: added by loadTripEvents
  trips?: Pick<TripCalendar, "context" | "trips" | "skips">;
  // Without the Trash. loadCalendar does not have them: /kalendarz and /dzis add them (loadCalendarProjects)
  projects: ProjectOption[];
  blockProjects: Map<string, BlockProject>;
  // The category for which the block dialog shows the project field; null = recognized by its name
  projectCategoryId?: string | null;
  // Where a task on the block list comes from (by project_task_id), without the Trash
  projectTasks?: Map<string, { milestone: string | null; project: ProjectOption }>;
};

export type BlockProject = ProjectOption & { origin: "series" | "project" | "calendar" };

// A source is a renewal date field
export type RenewalSource = {
  fieldId: string;
  pageId: string;
  config: FieldConfig;
  // The page title; with several renewal fields on a page "Title · Field name"
  name: string;
  // config.show_in_calendar !== false
  shown: boolean;
};

export type RenewalItem = {
  // `${fieldId}:${rowId}:${date}`
  key: string;
  fieldId: string;
  pageId: string;
  pageTitle: string;
  rowId: string;
  // `next` is the date plus one cycle
  date: IsoDate;
  next: IsoDate;
  // The row title (empty → the empty_label of the title field)
  title: string;
  amount: number | null;
  cycle: Cycle;
  // The name of the table's first Select/Status field or "Kategoria", and the label of the selected option
  categoryName: string;
  categoryLabel: string | null;
};

export type TermItem = {
  // `term:${id}`
  key: string;
  id: string;
  courseId: string;
  courseTitle: string;
  name: string;
  date: IsoDate;
  // Minutes from midnight; null = all day
  startMin: number | null;
  done: boolean;
};

export type PageDate = {
  // `page:${fieldId}:${rowId}`
  key: string;
  rowId: string;
  pageId: string;
  pageTitle: string;
  fieldId: string;
  fieldName: string;
  // The row name (empty → the empty_label of the title field)
  title: string;
  date: IsoDate;
};

export type RenewalsData = { items: RenewalItem[]; sources: RenewalSource[] };

// Blocks that can have occurrences in the range: one-off ones with a day in the range, and series that started by its
// end and whose `until` is not before its start
export function pickBlocksForRange(
  blocks: BlockRow[],
  from: IsoDate,
  to: IsoDate,
): BlockRow[] {
  return blocks.filter((block) => {
    const startDate = block.start_local.slice(0, 10);
    if (startDate > to) return false;
    const rec = block.recurrence as Recurrence | null;
    if (!rec) return startDate >= from;
    return rec.until === undefined || rec.until >= from;
  });
}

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

// Computed on the server to avoid a hydration mismatch
export function minutesNow(timeZone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export async function loadCalendar(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
  profile?: CalendarProfile,
  // "Today" for template occurrences; from the profile by default
  today?: IsoDate,
  // allWorkouts: Today counts every workout, also those hidden in the calendar. withStatuses: occurrence statuses and
  // the history limit (Today reads them itself).
  options: { allWorkouts?: boolean; withStatuses?: boolean } = {},
): Promise<Omit<CalendarData, "projects" | "blockProjects">> {
  const { from, to } = range;
  const nextDay = addDays(to, 1);

  const [
    blocksResult,
    exceptionRows,
    taskRows,
    categoriesResult,
    sessionsResult,
    templatesResult,
    templateItemsResult,
    skipsResult,
    ownStatusRows,
    statusSinceResult,
    loadedProfile,
  ] = await Promise.all([
    supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .lte("start_local", `${to}T23:59:59`)
      // One-off blocks only from the start of the range; a series can start at any earlier time
      .or(`recurrence.not.is.null,start_local.gte.${from}T00:00:00`),
    // Exceptions with the original date in the range AND those that move an occurrence into it from outside
    readAllPages((first, last) =>
      supabase
        .from("block_exceptions")
        .select("*")
        .eq("user_id", userId)
        .or(
          `and(occurrence_date.gte.${from},occurrence_date.lte.${to}),and(new_start_local.gte.${from}T00:00:00,new_start_local.lt.${nextDay}T00:00:00)`,
        )
        .order("block_id", { ascending: true })
        .order("occurrence_date", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .from("tasks")
        .select("*")
        .eq("user_id", userId)
        .or(
          `and(due_date.gte.${from},due_date.lte.${to}),and(occurrence_date.gte.${from},occurrence_date.lte.${to})`,
        )
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    ),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    // Sessions that start in the range and template sessions for a day in the range (the latter only replace the
    // template occurrence, even when the workout was moved to another day)
    supabase
      .from("sport_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("draft", false)
      .or(
        `and(start_local.gte.${from}T00:00:00,start_local.lt.${nextDay}T00:00:00),and(template_date.gte.${from},template_date.lte.${to})`,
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
    options.withStatuses
      ? readAllPages((first, last) =>
          supabase
            .from("block_statuses")
            .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
            .eq("user_id", userId)
            .gte("occurrence_date", from)
            .lte("occurrence_date", to)
            .order("block_id", { ascending: true })
            .order("occurrence_date", { ascending: true })
            .range(first, last),
        )
      : [],
    options.withStatuses
      ? supabase
          .from("profiles")
          .select("block_status_since")
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    profile ? Promise.resolve(profile) : loadCalendarProfile(supabase, userId),
  ]);

  // A query error must reach the route's error boundary instead of showing an empty calendar
  for (const result of [
    blocksResult,
    categoriesResult,
    sessionsResult,
    templatesResult,
    templateItemsResult,
    skipsResult,
    statusSinceResult,
  ]) {
    if (result.error) throw new Error(result.error.message);
  }

  const exceptions = exceptionRows as ExceptionRow[];
  const blocks = pickBlocksForRange(
    (blocksResult.data ?? []) as BlockRow[],
    from,
    to,
  );

  // An exception that moves an occurrence into the range can belong to a block that was not picked
  const knownIds = new Set(blocks.map((b) => b.id));
  const missingIds = [
    ...new Set(
      exceptions.map((e) => e.block_id).filter((id) => !knownIds.has(id)),
    ),
  ];
  if (missingIds.length > 0) {
    const { data, error } = await supabase
      .from("blocks")
      .select("*")
      .eq("user_id", userId)
      .in("id", missingIds);
    if (error) throw new Error(error.message);
    blocks.push(...((data ?? []) as BlockRow[]));
  }

  // Tasks of occurrences moved into the range from a day outside it. New moves change the due_date of tasks, but older
  // data keeps the original day, so they are loaded by the (block, original date) pair.
  const tasks = taskRows as TaskRow[];
  const movedIn = exceptions.filter(
    (e) =>
      e.kind === "modified" &&
      (e.occurrence_date < from || e.occurrence_date > to),
  );
  if (movedIn.length > 0) {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .in("block_id", [...new Set(movedIn.map((e) => e.block_id))])
      .in("occurrence_date", [
        ...new Set(movedIn.map((e) => e.occurrence_date)),
      ]);
    if (error) throw new Error(error.message);
    const pairs = new Set(
      movedIn.map((e) => `${e.block_id}:${e.occurrence_date}`),
    );
    const knownTaskIds = new Set(tasks.map((t) => t.id));
    for (const task of (data ?? []) as TaskRow[]) {
      if (knownTaskIds.has(task.id)) continue;
      if (!pairs.has(`${task.block_id}:${task.occurrence_date}`)) continue;
      tasks.push(task);
    }
    tasks.sort((a, b) => a.position - b.position);
  }

  // The status of a moved occurrence is under its original date, so it is loaded by the same pair as the tasks above
  const statusRows = [...ownStatusRows];
  if (options.withStatuses && movedIn.length > 0) {
    const { data, error } = await supabase
      .from("block_statuses")
      .select("block_id, occurrence_date, status, reason, moves, moved_at, decided_at")
      .eq("user_id", userId)
      .in("block_id", [...new Set(movedIn.map((e) => e.block_id))])
      .in("occurrence_date", [
        ...new Set(movedIn.map((e) => e.occurrence_date)),
      ]);
    if (error) throw new Error(error.message);
    const pairs = new Set(
      movedIn.map((e) => `${e.block_id}:${e.occurrence_date}`),
    );
    statusRows.push(
      ...(data ?? []).filter((s) =>
        pairs.has(`${s.block_id}:${s.occurrence_date}`),
      ),
    );
  }

  const sessions = (sessionsResult.data ?? []) as SessionRow[];
  const shown = sessions.filter(
    (s) =>
      (options.allWorkouts || s.show_in_calendar) &&
      s.start_local >= `${from}T00:00:00` &&
      s.start_local < `${nextDay}T00:00:00`,
  );
  const runIds = shown.filter((s) => s.type === "run").map((s) => s.id);
  let runs: RunRow[] = [];
  if (runIds.length > 0) {
    const { data, error } = await supabase
      .from("runs")
      .select("*")
      .eq("user_id", userId)
      .in("session_id", runIds);
    if (error) throw new Error(error.message);
    runs = (data ?? []) as RunRow[];
  }
  const activities = await loadActivities(supabase, userId, shown);
  const sport = [
    ...sessionItems(shown, runs, activities),
    ...templateOccurrences(
      (templatesResult.data ?? []) as TemplateRow[],
      templateItemsResult.data ?? [],
      (skipsResult.data ?? []) as SkipRow[],
      sessions,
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
    categories: (categoriesResult.data ?? []) as CategoryRow[],
    profile: loadedProfile,
    sport,
    statuses: statusRows.map((s) => ({
      blockId: s.block_id,
      date: s.occurrence_date,
      // The values are guarded by checks in the database
      status: s.status as BlockStatusRow["status"],
      reason: s.reason as MissReason | null,
      moves: s.moves,
      movedAt: s.moved_at,
      decidedAt: s.decided_at,
    })),
    // No profile → everything up to today is derived (as on Today)
    statusSince:
      statusSinceResult.data?.block_status_since ??
      today ??
      todayIso(loadedProfile.timezone),
  };
}

// PostgREST returns at most 1000 rows per query, so rows are read in pages
async function loadAllRows(
  supabase: SupabaseClient<Database>,
  blockIds: string[],
  // The .or() condition for Pages dates; without it, renewal rows
  dateFilter?: string,
) {
  const data: { id: string; block_id: string; values: unknown }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const liveRowsQuery = supabase
      .from("page_rows")
      .select("id, block_id, values")
      .in("block_id", blockIds)
      .is("deleted_at", null);
    // remind = false: the calendar switch of the subscription is off
    const page = await (dateFilter ? liveRowsQuery.or(dateFilter) : liveRowsQuery.eq("remind", true))
      .order("id")
      .range(offset, offset + 999);
    if (page.error) return { data: null, error: page.error };
    data.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < 1000) return { data, error: null };
  }
}

// Occurrences are computed for hidden sources too, so that toggling one needs no reload
export async function loadRenewals(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<RenewalsData> {
  const renewalFieldsResult = await supabase
    .from("page_fields")
    .select(
      "id, block_id, name, config, page_blocks!inner(id, page_id, deleted_at, pages!inner(id, title, deleted_at, template_key))",
    )
    .eq("user_id", userId)
    .eq("type", "renewal")
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.pages.deleted_at", null)
    .or(NOT_MOVED, { referencedTable: "page_blocks.pages" });
  if (renewalFieldsResult.error) throw new Error(renewalFieldsResult.error.message);

  type RenewalField = {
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
  const renewalFields = (renewalFieldsResult.data ?? []) as unknown as RenewalField[];
  if (renewalFields.length === 0) return { items: [], sources: [] };

  const blockIds = [...new Set(renewalFields.map((p) => p.block_id))];
  const [fieldsResult, rowsResult] = await Promise.all([
    supabase
      .from("page_fields")
      .select("id, block_id, name, type, config, position, is_title")
      .in("block_id", blockIds),
    loadAllRows(supabase, blockIds),
  ]);
  if (fieldsResult.error) throw new Error(fieldsResult.error.message);
  if (rowsResult.error) throw new Error(rowsResult.error.message);

  const fieldsByBlock = new Map<string, PageField[]>();
  for (const f of fieldsResult.data ?? []) {
    const fields = fieldsByBlock.get(f.block_id) ?? [];
    fields.push({
      id: f.id,
      name: f.name,
      type: f.type as FieldType,
      config: (f.config ?? {}) as FieldConfig,
      position: f.position,
      isTitle: f.is_title,
    });
    fieldsByBlock.set(f.block_id, fields);
  }
  for (const fields of fieldsByBlock.values()) {
    fields.sort((a, b) => a.position - b.position);
  }

  // With several renewal fields on a page the source name includes the field name
  const countByPage = new Map<string, number>();
  for (const p of renewalFields) {
    const id = p.page_blocks.page_id;
    countByPage.set(id, (countByPage.get(id) ?? 0) + 1);
  }

  const sources: RenewalSource[] = [];
  const items: RenewalItem[] = [];
  for (const p of renewalFields) {
    const pageId = p.page_blocks.page_id;
    const pageTitle = p.page_blocks.pages.title.trim() || "Nowa strona";
    const config = (p.config ?? {}) as FieldConfig;
    sources.push({
      fieldId: p.id,
      pageId,
      config,
      name:
        (countByPage.get(pageId) ?? 0) > 1
          ? `${pageTitle} · ${p.name}`
          : pageTitle,
      shown: config.show_in_calendar !== false,
    });

    const fields = fieldsByBlock.get(p.block_id) ?? [];
    const field = fields.find((f) => f.id === p.id) ?? {
      id: p.id,
      name: p.name,
      type: "renewal" as const,
      config,
      position: 0,
      isTitle: false,
    };
    const titleField = fields.find((f) => f.isTitle);
    const amountField = config.cycle_field_id
      ? fields.find((f) => f.id === config.cycle_field_id && f.type === "recurring")
      : undefined;
    const categoryField = fields.find(
      (f) => f.type === "select" || f.type === "status",
    );

    for (const row of rowsResult.data ?? []) {
      if (row.block_id !== p.block_id) continue;
      const values = (row.values ?? {}) as Record<string, unknown>;
      if (!rowActive(field, fields, values)) continue;
      const anchorDate = normalizeValue(field, values[field.id]);
      if (typeof anchorDate !== "string") continue;
      const cycle = rowCycle(field, fields, values);
      const amount = amountField ? normalizeValue(amountField, values[amountField.id]) : null;
      const rawTitle = titleField ? values[titleField.id] : undefined;
      const title =
        typeof rawTitle === "string" && rawTitle.trim() !== ""
          ? rawTitle.trim()
          : (titleField?.config.empty_label ?? "Bez nazwy");
      const option = categoryField
        ? categoryField.config.options?.find((o) => o.id === values[categoryField.id])
        : undefined;
      for (const date of renewalDates(anchorDate, cycle, range.from, range.to)) {
        items.push({
          key: `${p.id}:${row.id}:${date}`,
          fieldId: p.id,
          pageId,
          pageTitle,
          rowId: row.id,
          date,
          next: nextRenewal(anchorDate, cycle, addDays(date, 1)),
          title,
          amount: isRecurringValue(amount) ? amount.amount : null,
          cycle,
          categoryName: categoryField?.name ?? "Kategoria",
          categoryLabel: option?.label ?? null,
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

// A read error does not break the calendar: an empty list and a log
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

// Date columns with "Pokaż w Kalendarzu" on, on regular pages outside the Trash. Subrows too; a subrow of a row in the
// Trash is in the Trash itself (the page_rows_parent_guard and _children_follow triggers). A read error does not break
// the calendar: an empty list and a log.
export async function loadPageDates(
  supabase: SupabaseClient<Database>,
  userId: string,
  range: { from: IsoDate; to: IsoDate },
): Promise<PageDate[]> {
  // Date columns together with the title ones (the row name)
  const { data: fields, error } = await supabase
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
  const dateFields = (fields ?? []).filter(
    (p) => p.type === "date" && (p.config as FieldConfig | null)?.show_in_calendar === true,
  );
  if (dateFields.length === 0) return [];

  const rowsResult = await loadAllRows(
    supabase,
    [...new Set(dateFields.map((p) => p.block_id))],
    dateFields
      .map((p) => `and(values->>${p.id}.gte.${range.from},values->>${p.id}.lte.${range.to})`)
      .join(","),
  );
  if (rowsResult.error) {
    console.error("loadPageDates", rowsResult.error);
    return [];
  }

  const items: PageDate[] = [];
  for (const p of dateFields) {
    const page = p.page_blocks.pages;
    const titleField = fields.find((f) => f.is_title && f.block_id === p.block_id);
    const field: PageField = {
      id: p.id,
      name: p.name,
      type: "date",
      config: {},
      position: 0,
      isTitle: false,
    };
    for (const row of rowsResult.data) {
      if (row.block_id !== p.block_id) continue;
      const values = (row.values ?? {}) as Record<string, unknown>;
      const date = normalizeValue(field, values[p.id]);
      // A row with two date columns comes when at least one of them is in the range
      if (typeof date !== "string" || date < range.from || date > range.to) continue;
      const rowName = titleField && values[titleField.id];
      items.push({
        key: `page:${p.id}:${row.id}`,
        rowId: row.id,
        pageId: page.id,
        pageTitle: page.title.trim() || "Nowa strona",
        fieldId: p.id,
        fieldName: p.name,
        title:
          typeof rowName === "string" && rowName.trim() !== ""
            ? rowName.trim()
            : ((titleField?.config as FieldConfig | null | undefined)?.empty_label ?? "Bez nazwy"),
        date,
      });
    }
  }
  return items.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "pl") || a.key.localeCompare(b.key),
  );
}
