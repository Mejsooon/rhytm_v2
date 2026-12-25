import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences, isUpcoming, startMinutes, recurrenceDays, type BlockRow, type Occurrence, type Recurrence } from "@/features/calendar/occurrences";
import { idSchema } from "@/features/calendar/schemas";
import { addDays, viewRange } from "@/features/calendar/view-range";
import { readAllPages } from "@/features/learn/load-learn";
import type { TaskRow } from "@/features/tasks/model";
import { buildTodayBlocks, type BlockStatusRow } from "@/features/today/status-model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { ensureProjects } from "./ensure-projects";
import type { BlockItem, Priority, Project, ProjectsData, ProjectStatus, SeriesDay, SeriesPlan, Task, TaskStatus } from "./model";

// How far ahead to look for a day left in a series
const SERIES_HORIZON_DAYS = 730;

export type ProjectOption = { id: string; title: string; status: ProjectStatus; color: number };

export async function loadProjectCount(supabase: SupabaseClient<Database>, userId: string): Promise<number> {
  // The sidebar counts in parallel with the first setup of the module: without waiting it would miss the imported
  // projects
  if (!(await ensureProjects())) throw new Error("Projekty nie są założone");
  const { count, error } = await supabase.from("projects").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function loadProjectOptions(supabase: SupabaseClient<Database>, userId: string): Promise<ProjectOption[]> {
  // Only waiting: without the module the list is empty, and the calendar has to work
  await ensureProjects();
  const projectRows = await readAllPages((first, last) =>
    supabase
      .from("projects")
      .select("id, title, status, color")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("status", ["wip", "plan"])
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(first, last),
  );
  return projectRows.map((p) => ({ ...p, status: p.status as ProjectStatus })).sort((a, b) => Number(a.status === "plan") - Number(b.status === "plan"));
}

// With projectId one project with its log and 6 weeks, without it all of them with the current week. A missing project
// gives an empty list, a read error throws.
export async function loadProjects(supabase: SupabaseClient<Database>, userId: string, projectId?: string, logRowCount = 6): Promise<ProjectsData> {
  if (!(await ensureProjects())) throw new Error("Projekty nie są założone");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, block_status_since")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  const timezone = safeTimezone(profile?.timezone);
  const today = todayIso(timezone);
  const nowMin = minutesNow(timezone);
  const empty: ProjectsData = {
    today,
    nowMin,
    timezone,
    clock: profile?.clock === "12" ? "12" : "24",
    weekStart: profile?.week_start === "sun" ? "sun" : "mon",
    areas: [],
    projects: [],
    lastAreaId: null,
  };
  // Any text from the address; in the query it would be a database error
  if (projectId !== undefined && !idSchema.safeParse(projectId).success) return empty;

  const weekFrom = viewRange("tydzien", today, empty.weekStart).from;
  const windowFrom = projectId ? addDays(weekFrom, -35) : weekFrom;

  const [areas, projectRows, taskRows, links, exceptions, decisions, listRows, logRows] = await Promise.all([
    supabase.from("project_areas").select("id, name").eq("user_id", userId).order("position", { ascending: true }).order("id", { ascending: true }),
    readAllPages((first, last) => {
      const query = supabase.from("projects").select("*, project_milestones(id, name, start_on, end_on)").eq("user_id", userId).is("deleted_at", null);
      return (projectId ? query.eq("id", projectId) : query)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .order("position", { referencedTable: "project_milestones", ascending: true })
        .order("id", { referencedTable: "project_milestones", ascending: true })
        .range(first, last);
    }),
    readAllPages((first, last) => {
      const query = supabase
        .from("project_tasks")
        .select("id, project_id, milestone_id, title, status, priority, due_on, done_on, note, updated_at")
        .eq("user_id", userId)
        .is("deleted_at", null);
      return (projectId ? query.eq("project_id", projectId) : query)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last);
    }),
    readAllPages((first, last) => {
      const query = supabase.from("project_blocks").select("project_id, origin, blocks(*)").eq("user_id", userId);
      return (projectId ? query.eq("project_id", projectId) : query).order("block_id", { ascending: true }).range(first, last);
    }),
    // From the start of the window without an end: tasks and moves in a series may lie arbitrarily far
    readAllPages((first, last) =>
      supabase
        .from("block_exceptions")
        .select("*")
        .eq("user_id", userId)
        .or(`occurrence_date.gte.${windowFrom},new_start_local.gte.${windowFrom}T00:00:00`)
        .order("block_id", { ascending: true })
        .order("occurrence_date", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .from("block_statuses")
        .select("block_id, occurrence_date, status")
        .eq("user_id", userId)
        .gte("occurrence_date", windowFrom)
        .not("status", "is", null)
        .order("occurrence_date", { ascending: true })
        .order("block_id", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .from("tasks")
        .select("*")
        .eq("user_id", userId)
        .gte("occurrence_date", windowFrom)
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    ),
    projectId
      ? supabase
          .from("project_log")
          .select("day, text", { count: "exact" })
          .eq("user_id", userId)
          .eq("project_id", projectId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(logRowCount)
      : { data: [], count: 0, error: null },
  ]);
  for (const result of [areas, logRows]) {
    if (result.error) throw new Error(result.error.message);
  }

  // The decision and tasks of an occurrence moved into the window lie under its original date, before the window
  const beforeWindow = exceptions.filter((row) => row.occurrence_date < windowFrom);
  if (beforeWindow.length > 0) {
    const blockIds = [...new Set(beforeWindow.map((row) => row.block_id))];
    const days = [...new Set(beforeWindow.map((row) => row.occurrence_date))];
    const [earlierDecisions, earlierListRows] = await Promise.all([
      readAllPages((first, last) =>
        supabase
          .from("block_statuses")
          .select("block_id, occurrence_date, status")
          .eq("user_id", userId)
          .in("block_id", blockIds)
          .in("occurrence_date", days)
          .not("status", "is", null)
          .order("occurrence_date", { ascending: true })
          .order("block_id", { ascending: true })
          .range(first, last),
      ),
      readAllPages((first, last) =>
        supabase
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .in("block_id", blockIds)
          .in("occurrence_date", days)
          .order("position", { ascending: true })
          .order("id", { ascending: true })
          .range(first, last),
      ),
    ]);
    decisions.push(...earlierDecisions);
    listRows.push(...earlierListRows);
  }

  // A project task may lie in a block of another project or in one unpinned in the calendar
  const knownTasks = new Set(taskRows.map((row) => row.id));
  const blocks = new Map<string, BlockRow>(links.map((p) => [p.blocks.id, p.blocks]));
  const missing = [...new Set(listRows.filter((row) => row.project_task_id && knownTasks.has(row.project_task_id)).map((row) => row.block_id))].filter((id) => !blocks.has(id));
  if (missing.length > 0) {
    const otherBlocks = await readAllPages((first, last) =>
      supabase.from("blocks").select("*").eq("user_id", userId).in("id", missing).order("id", { ascending: true }).range(first, last),
    );
    for (const b of otherBlocks) blocks.set(b.id, b);
  }

  const decided = new Set(decisions.map((s) => `${s.block_id}:${s.occurrence_date}`));
  const statuses = decisions.map((s): BlockStatusRow => ({
    blockId: s.block_id,
    date: s.occurrence_date,
    status: s.status as BlockStatusRow["status"],
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
  }));
  const isFuture = (o: Occurrence) => isUpcoming(o, today, nowMin, decided);
  const exceptionOn = new Map(exceptions.map((row) => [`${row.block_id}:${row.occurrence_date}`, row]));
  const onList = new Map<string, TaskRow[]>();
  for (const row of listRows) onList.set(`${row.block_id}:${row.occurrence_date}`, [...(onList.get(`${row.block_id}:${row.occurrence_date}`) ?? []), row]);
  const foreignTasks = (o: Occurrence) => (onList.get(o.key) ?? []).filter((row) => row.project_task_id === null).length;
  // Days the calendar remembers something about: an exception, a decision or a task
  const recordedDays = new Map<string, Set<IsoDate>>();
  for (const row of [...exceptions, ...decisions, ...listRows]) recordedDays.set(row.block_id, (recordedDays.get(row.block_id) ?? new Set()).add(row.occurrence_date));
  // The occurrence of series day `day`, wherever it falls; undefined = cancelled or outside the series
  const occurrenceOn = (b: BlockRow, day: IsoDate) => {
    const exception = exceptionOn.get(`${b.id}:${day}`);
    const date = exception?.new_start_local?.slice(0, 10) ?? day;
    return expandOccurrences([b], exception ? [exception] : [], date, date).find((o) => o.key === `${b.id}:${day}`);
  };

  const projects = projectRows.map((r): Project => {
    const ownLinks = links.filter((p) => p.project_id === r.id);
    const originOf = new Map(ownLinks.map((p) => [p.blocks.id, p.origin as BlockItem["origin"]]));
    const seriesBlocks = ownLinks.filter((p) => p.origin === "series").map((p) => p.blocks);
    const recurringBlocks = ownLinks.filter((p) => p.blocks.recurrence !== null).map((p) => p.blocks);
    const oneOffBlocks = ownLinks.filter((p) => p.blocks.recurrence === null).map((p) => p.blocks);

    const tasks = taskRows
      .filter((row) => row.project_id === r.id)
      .map((row): Task => ({
        id: row.id,
        title: row.title,
        milestoneId: row.milestone_id,
        status: row.status as TaskStatus,
        priority: row.priority as Priority,
        due: row.due_on,
        doneOn: row.done_on,
        note: row.note,
        updatedAt: row.updated_at,
        block: null,
        future: [],
      }));
    const taskById = new Map(tasks.map((t) => [t.id, t]));
    for (const row of listRows) {
      const t = row.project_task_id === null ? undefined : taskById.get(row.project_task_id);
      const b = blocks.get(row.block_id);
      const o = t && b && occurrenceOn(b, row.occurrence_date);
      if (!t || !o || !isFuture(o)) continue;
      t.future.push({
        blockId: o.blockId,
        rowId: row.id,
        date: o.date,
        startMin: o.startMin,
        endMin: o.startMin + o.durationMin,
        own: originOf.get(o.blockId) === "project" && !o.recurring && listRows.filter((x) => x.block_id === o.blockId).length === 1,
      });
    }
    for (const t of tasks) {
      t.future.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
      t.block = t.future[0] ?? null;
    }

    const future = [
      ...expandOccurrences(recurringBlocks, exceptions, today, addDays(today, 28)),
      ...expandOccurrences(oneOffBlocks, exceptions, today, "9999-12-31"),
    ]
      .filter(isFuture)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
      .map((o): BlockItem => ({
        blockId: o.blockId,
        day: o.key.slice(-10),
        title: o.title,
        taskTitle: (onList.get(o.key) ?? []).flatMap((row) => taskById.get(row.project_task_id ?? "")?.title ?? []).at(0) ?? null,
        date: o.date,
        startMin: o.startMin,
        endMin: o.startMin + o.durationMin,
        origin: originOf.get(o.blockId)!,
        foreign: foreignTasks(o) > 0,
      }));

    const seriesDays = seriesBlocks.flatMap((b) =>
      [...new Set([today, ...(recordedDays.get(b.id) ?? [])])].sort().flatMap((day): SeriesDay[] => {
        const o = occurrenceOn(b, day);
        if (!o || (day < today && o.date < today)) return [];
        const seriesDay = { blockId: b.id, day, date: o.date, settled: !isFuture(o), foreign: foreignTasks(o) };
        return seriesDay.settled || seriesDay.foreign > 0 ? [seriesDay] : [];
      }),
    );

    // The newest live series, and without one the newest that reached the project due date. Without a remembered plan
    // it is switched off, even if occurrences with foreign tasks remain in the calendar.
    const seriesList = (r.status === "wip" && r.block_plan !== null ? seriesBlocks.filter((b) => b.recurrence !== null) : [])
      .sort((a, b) => b.start_local.localeCompare(a.start_local))
      .map((b) => {
        const until = (b.recurrence as Recurrence).until ?? null;
        const ownExceptions = exceptions.filter((row) => row.block_id === b.id);
        // A week past the last recorded day is enough: further on the series has only regular occurrences
        const last = [today, b.start_local, ...(recordedDays.get(b.id) ?? []), ...ownExceptions.map((row) => row.new_start_local ?? "")].sort().at(-1)!.slice(0, 10);
        const horizon = addDays(today, SERIES_HORIZON_DAYS);
        const remaining = expandOccurrences([b], ownExceptions, today, last < horizon ? addDays(last, 7) : horizon).filter(isFuture);
        const hasEnded = until !== null && until < today;
        // Cancelled days are still ahead of the series too: they have to stay cancelled after it is extended
        const alive = !hasEnded && (remaining.length > 0 || ownExceptions.some((row) => row.kind === "cancelled" && row.occurrence_date >= today));
        return { b, until, alive, ended: !alive && until !== null && until === r.due_on };
      });
    const current = seriesList.find((s) => s.alive) ?? seriesList.find((s) => s.ended);

    const doneBlocks = buildTodayBlocks({
      occurrences: expandOccurrences(
        ownLinks.map((p) => p.blocks),
        exceptions,
        windowFrom,
        today,
      ),
      tasks: listRows,
      statuses,
      today,
      nowMin,
      since: profile?.block_status_since ?? today,
    }).filter((b) => b.status === "done" || b.status === "partial");

    return {
      id: r.id,
      title: r.title,
      areaId: r.area_id,
      status: r.status as ProjectStatus,
      start: r.start_on,
      due: r.due_on,
      finishedOn: r.finished_on,
      resumedOn: r.resumed_on,
      repo: r.repo,
      description: r.description,
      planHours: r.plan_hours,
      planHistory: r.plan_history as Project["planHistory"],
      series: current
        ? {
            blockId: current.b.id,
            days: recurrenceDays(current.b.recurrence as Recurrence, current.b.start_local),
            startMin: startMinutes(current.b.start_local),
            durationMin: current.b.duration_min,
            until: current.until,
            ended: !current.alive,
            firstDay: current.b.start_local.slice(0, 10),
          }
        : null,
      plan: r.block_plan as SeriesPlan | null,
      color: r.color,
      // Raw text from the database: save_project compares microseconds, and Date would cut them off
      updatedAt: r.updated_at,
      // The app always writes both dates; the database allows empty ones
      milestones: r.project_milestones.map((m) => ({ id: m.id, name: m.name, from: m.start_on ?? m.end_on ?? today, to: m.end_on ?? m.start_on ?? today })),
      tasks,
      future,
      seriesDays,
      doneWeek: doneBlocks.filter((b) => b.day >= weekFrom).map((b) => ({ key: b.key, title: b.title, date: b.day, startMin: b.startMin, endMin: b.startMin + b.durationMin })),
      weeks: Array.from({ length: projectId ? 6 : 1 }, (_, i) => {
        const from = addDays(windowFrom, i * 7);
        return { from, done: doneBlocks.filter((b) => b.day >= from && b.day < addDays(from, 7)).reduce((sum, b) => sum + b.durationMin, 0) };
      }),
      log: logRows.data ?? [],
      logCount: logRows.count ?? 0,
    };
  });

  return { ...empty, areas: areas.data ?? [], projects, lastAreaId: projects.at(-1)?.areaId ?? null };
}
