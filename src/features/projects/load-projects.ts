// Dane portfela i strony projektu: projekty z zadaniami, czasem i blokami z Kalendarza.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences, isUpcoming, minutyZStartu, recurrenceDays, type BlockRow, type Occurrence, type Recurrence } from "@/features/calendar/occurrences";
import { idSchema } from "@/features/calendar/schemas";
import { addDays, viewRange } from "@/features/calendar/view-range";
import { readAllPages } from "@/features/learn/load-learn";
import type { TaskRow } from "@/features/tasks/model";
import { buildTodayBlocks, type BlockStatusRow } from "@/features/today/status-model";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { ensureProjects } from "./ensure-projects";
import type { BlockItem, Priority, Project, ProjectsData, ProjectStatus, SeriesDay, SeriesPlan, Task, TaskStatus } from "./model";

export type ProjectOption = { id: string; title: string; status: ProjectStatus; color: number };

// Licznik „Projekty” w pasku: wszystkie spoza Kosza; błąd odczytu rzuca
export async function loadProjectCount(supabase: SupabaseClient<Database>, userId: string): Promise<number> {
  // Pasek liczy równolegle z pierwszym założeniem modułu: bez czekania nie policzyłby przejętych projektów
  if (!(await ensureProjects())) throw new Error("Projekty nie są założone");
  const { count, error } = await supabase.from("projects").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Projekty do przypięcia bloku: w toku, potem planowane
export async function loadProjectOptions(supabase: SupabaseClient<Database>, userId: string): Promise<ProjectOption[]> {
  // Tylko czekamy: bez modułu lista jest pusta, a Kalendarz ma działać
  await ensureProjects();
  const projekty = await readAllPages((pierwszy, ostatni) =>
    supabase
      .from("projects")
      .select("id, title, status, color")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in("status", ["wip", "plan"])
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(pierwszy, ostatni),
  );
  return projekty.map((p) => ({ ...p, status: p.status as ProjectStatus })).sort((a, b) => Number(a.status === "plan") - Number(b.status === "plan"));
}

// Z projectId jeden projekt z dziennikiem i 6 tygodniami, bez niego wszystkie z bieżącym tygodniem.
// Nieistniejący projekt daje pustą listę, błąd odczytu rzuca.
export async function loadProjects(supabase: SupabaseClient<Database>, userId: string, projectId?: string): Promise<ProjectsData> {
  if (!(await ensureProjects())) throw new Error("Projekty nie są założone");

  const { data: profil, error: bladProfilu } = await supabase
    .from("profiles")
    .select("timezone, week_start, clock, block_status_since")
    .eq("user_id", userId)
    .maybeSingle();
  if (bladProfilu) throw new Error(bladProfilu.message);
  const timezone = safeTimezone(profil?.timezone);
  const today = todayIso(timezone);
  const nowMin = minutesNow(timezone);
  const puste: ProjectsData = {
    today,
    nowMin,
    timezone,
    clock: profil?.clock === "12" ? "12" : "24",
    weekStart: profil?.week_start === "sun" ? "sun" : "mon",
    areas: [],
    projects: [],
    lastAreaId: null,
  };
  // Dowolny tekst z adresu; w zapytaniu byłby błędem bazy
  if (projectId !== undefined && !idSchema.safeParse(projectId).success) return puste;

  const tydzien = viewRange("tydzien", today, puste.weekStart).from;
  const od = projectId ? addDays(tydzien, -35) : tydzien;

  const [obszary, projekty, zadania, powiazania, wyjatki, decyzje, listy, dziennik] = await Promise.all([
    supabase.from("project_areas").select("id, name").eq("user_id", userId).order("position", { ascending: true }).order("id", { ascending: true }),
    readAllPages((pierwszy, ostatni) => {
      const zapytanie = supabase.from("projects").select("*, project_milestones(id, name, start_on, end_on)").eq("user_id", userId).is("deleted_at", null);
      return (projectId ? zapytanie.eq("id", projectId) : zapytanie)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .order("position", { referencedTable: "project_milestones", ascending: true })
        .order("id", { referencedTable: "project_milestones", ascending: true })
        .range(pierwszy, ostatni);
    }),
    readAllPages((pierwszy, ostatni) => {
      const zapytanie = supabase
        .from("project_tasks")
        .select("id, project_id, milestone_id, title, status, priority, due_on, done_on, note, updated_at")
        .eq("user_id", userId)
        .is("deleted_at", null);
      return (projectId ? zapytanie.eq("project_id", projectId) : zapytanie)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni);
    }),
    readAllPages((pierwszy, ostatni) => {
      const zapytanie = supabase.from("project_blocks").select("project_id, origin, blocks(*)").eq("user_id", userId);
      return (projectId ? zapytanie.eq("project_id", projectId) : zapytanie).order("block_id", { ascending: true }).range(pierwszy, ostatni);
    }),
    // Od początku okna bez końca: zadania i przeniesienia w stałym bloku mogą leżeć dowolnie daleko
    readAllPages((pierwszy, ostatni) =>
      supabase
        .from("block_exceptions")
        .select("*")
        .eq("user_id", userId)
        .or(`occurrence_date.gte.${od},new_start_local.gte.${od}T00:00:00`)
        .order("block_id", { ascending: true })
        .order("occurrence_date", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    readAllPages((pierwszy, ostatni) =>
      supabase
        .from("block_statuses")
        .select("block_id, occurrence_date, status")
        .eq("user_id", userId)
        .gte("occurrence_date", od)
        .not("status", "is", null)
        .order("occurrence_date", { ascending: true })
        .order("block_id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    readAllPages((pierwszy, ostatni) =>
      supabase
        .from("tasks")
        .select("*")
        .eq("user_id", userId)
        .gte("occurrence_date", od)
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(pierwszy, ostatni),
    ),
    // Karta pokazuje 6 ostatnich wpisów, resztę liczy baza
    projectId
      ? supabase
          .from("project_log")
          .select("day, text", { count: "exact" })
          .eq("user_id", userId)
          .eq("project_id", projectId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(6)
      : { data: [], count: 0, error: null },
  ]);
  for (const wynik of [obszary, dziennik]) {
    if (wynik.error) throw new Error(wynik.error.message);
  }

  // Decyzja i zadania wystąpienia przeniesionego do okna leżą pod jego oryginalną datą, sprzed okna
  const sprzed = wyjatki.filter((w) => w.occurrence_date < od);
  if (sprzed.length > 0) {
    const ich = [...new Set(sprzed.map((w) => w.block_id))];
    const dni = [...new Set(sprzed.map((w) => w.occurrence_date))];
    const [dawneDecyzje, dawneListy] = await Promise.all([
      readAllPages((pierwszy, ostatni) =>
        supabase
          .from("block_statuses")
          .select("block_id, occurrence_date, status")
          .eq("user_id", userId)
          .in("block_id", ich)
          .in("occurrence_date", dni)
          .not("status", "is", null)
          .order("occurrence_date", { ascending: true })
          .order("block_id", { ascending: true })
          .range(pierwszy, ostatni),
      ),
      readAllPages((pierwszy, ostatni) =>
        supabase
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .in("block_id", ich)
          .in("occurrence_date", dni)
          .order("position", { ascending: true })
          .order("id", { ascending: true })
          .range(pierwszy, ostatni),
      ),
    ]);
    decyzje.push(...dawneDecyzje);
    listy.push(...dawneListy);
  }

  // Zadanie projektu może leżeć w bloku innego projektu albo odpiętym w Kalendarzu
  const znaneZadania = new Set(zadania.map((z) => z.id));
  const bloki = new Map<string, BlockRow>(powiazania.map((p) => [p.blocks.id, p.blocks]));
  const brakujace = [...new Set(listy.filter((w) => w.project_task_id && znaneZadania.has(w.project_task_id)).map((w) => w.block_id))].filter((id) => !bloki.has(id));
  if (brakujace.length > 0) {
    const inne = await readAllPages((pierwszy, ostatni) =>
      supabase.from("blocks").select("*").eq("user_id", userId).in("id", brakujace).order("id", { ascending: true }).range(pierwszy, ostatni),
    );
    for (const b of inne) bloki.set(b.id, b);
  }

  const zDecyzja = new Set(decyzje.map((s) => `${s.block_id}:${s.occurrence_date}`));
  const statusy = decyzje.map((s): BlockStatusRow => ({
    blockId: s.block_id,
    date: s.occurrence_date,
    status: s.status as BlockStatusRow["status"],
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
  }));
  const przyszle = (o: Occurrence) => isUpcoming(o, today, nowMin, zDecyzja);
  const wyjatekDnia = new Map(wyjatki.map((w) => [`${w.block_id}:${w.occurrence_date}`, w]));
  const naLiscie = new Map<string, TaskRow[]>();
  for (const w of listy) naLiscie.set(`${w.block_id}:${w.occurrence_date}`, [...(naLiscie.get(`${w.block_id}:${w.occurrence_date}`) ?? []), w]);
  const obce = (o: Occurrence) => (naLiscie.get(o.key) ?? []).filter((w) => w.project_task_id === null).length;
  // Dni, o których Kalendarz coś pamięta: wyjątek, decyzja albo zadanie
  const zapisane = new Map<string, Set<IsoDate>>();
  for (const w of [...wyjatki, ...decyzje, ...listy]) zapisane.set(w.block_id, (zapisane.get(w.block_id) ?? new Set()).add(w.occurrence_date));
  // Wystąpienie z dnia `day` serii, gdziekolwiek wypada; undefined = odwołane albo spoza serii
  const wystapienie = (b: BlockRow, day: IsoDate) => {
    const wyjatek = wyjatekDnia.get(`${b.id}:${day}`);
    const date = wyjatek?.new_start_local?.slice(0, 10) ?? day;
    return expandOccurrences([b], wyjatek ? [wyjatek] : [], date, date).find((o) => o.key === `${b.id}:${day}`);
  };

  const projects = projekty.map((r): Project => {
    const moje = powiazania.filter((p) => p.project_id === r.id);
    const pochodzenie = new Map(moje.map((p) => [p.blocks.id, p.origin as BlockItem["origin"]]));
    const stale = moje.filter((p) => p.origin === "series").map((p) => p.blocks);
    const cykliczne = moje.filter((p) => p.blocks.recurrence !== null).map((p) => p.blocks);
    const jednorazowe = moje.filter((p) => p.blocks.recurrence === null).map((p) => p.blocks);

    const tasks = zadania
      .filter((z) => z.project_id === r.id)
      .map((z): Task => ({
        id: z.id,
        title: z.title,
        milestoneId: z.milestone_id,
        status: z.status as TaskStatus,
        priority: z.priority as Priority,
        due: z.due_on,
        doneOn: z.done_on,
        note: z.note,
        updatedAt: z.updated_at,
        block: null,
        future: [],
      }));
    const mojeZadania = new Map(tasks.map((t) => [t.id, t]));
    for (const w of listy) {
      const t = w.project_task_id === null ? undefined : mojeZadania.get(w.project_task_id);
      const b = bloki.get(w.block_id);
      const o = t && b && wystapienie(b, w.occurrence_date);
      if (!t || !o || !przyszle(o)) continue;
      t.future.push({
        blockId: o.blockId,
        rowId: w.id,
        date: o.date,
        startMin: o.startMin,
        endMin: o.startMin + o.durationMin,
        own: pochodzenie.get(o.blockId) === "project" && !o.recurring && listy.filter((x) => x.block_id === o.blockId).length === 1,
      });
    }
    for (const t of tasks) {
      t.future.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
      t.block = t.future[0] ?? null;
    }

    const future = [
      ...expandOccurrences(cykliczne, wyjatki, today, addDays(today, 28)),
      ...expandOccurrences(jednorazowe, wyjatki, today, "9999-12-31"),
    ]
      .filter(przyszle)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
      .map((o): BlockItem => ({
        blockId: o.blockId,
        title: o.title,
        taskTitle: (naLiscie.get(o.key) ?? []).flatMap((w) => mojeZadania.get(w.project_task_id ?? "")?.title ?? []).at(0) ?? null,
        date: o.date,
        startMin: o.startMin,
        endMin: o.startMin + o.durationMin,
        origin: pochodzenie.get(o.blockId)!,
        foreign: obce(o) > 0,
      }));

    const seriesDays = stale.flatMap((b) =>
      [...new Set([today, ...(zapisane.get(b.id) ?? [])])].sort().flatMap((day): SeriesDay[] => {
        const o = wystapienie(b, day);
        if (!o || (day < today && o.date < today)) return [];
        const dzien = { blockId: b.id, day, date: o.date, settled: !przyszle(o), foreign: obce(o) };
        return dzien.settled || dzien.foreign > 0 ? [dzien] : [];
      }),
    );

    // Stały blok: najnowsza żywa seria, a bez niej najnowsza, która dobiegła do terminu projektu. Bez zapamiętanego planu
    // jest wyłączony, choćby w Kalendarzu zostały wystąpienia z cudzymi zadaniami.
    const serie = (r.status === "wip" && r.block_plan !== null ? stale.filter((b) => b.recurrence !== null) : [])
      .sort((a, b) => b.start_local.localeCompare(a.start_local))
      .map((b) => {
        const until = (b.recurrence as Recurrence).until ?? null;
        const swoje = wyjatki.filter((w) => w.block_id === b.id);
        // Tydzień za ostatnim zapisanym dniem wystarczy: dalej seria ma już tylko zwykłe wystąpienia
        const ostatni = [today, b.start_local, ...(zapisane.get(b.id) ?? []), ...swoje.map((w) => w.new_start_local ?? "")].sort().at(-1)!.slice(0, 10);
        const reszta = expandOccurrences([b], swoje, today, addDays(ostatni, 7)).filter(przyszle);
        const minela = until !== null && until < today;
        // Odwołane dni też są przed serią: po przedłużeniu mają zostać odwołane
        const zywa = !minela && (reszta.length > 0 || swoje.some((w) => w.kind === "cancelled" && w.occurrence_date >= today));
        return { b, until, zywa, ended: !zywa && until !== null && until === r.due_on };
      });
    const stala = serie.find((s) => s.zywa) ?? serie.find((s) => s.ended);

    const zrobione = buildTodayBlocks({
      occurrences: expandOccurrences(
        moje.map((p) => p.blocks),
        wyjatki,
        od,
        today,
      ),
      tasks: listy,
      statuses: statusy,
      today,
      nowMin,
      since: profil?.block_status_since ?? today,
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
      series: stala
        ? {
            blockId: stala.b.id,
            days: recurrenceDays(stala.b.recurrence as Recurrence, stala.b.start_local),
            startMin: minutyZStartu(stala.b.start_local),
            durationMin: stala.b.duration_min,
            until: stala.until,
            ended: !stala.zywa,
            firstDay: stala.b.start_local.slice(0, 10),
          }
        : null,
      plan: r.block_plan as SeriesPlan | null,
      color: r.color,
      // Surowy tekst z bazy: save_project porównuje mikrosekundy, a Date by je uciął
      updatedAt: r.updated_at,
      // Aplikacja zapisuje zawsze obie daty; baza dopuszcza puste
      milestones: r.project_milestones.map((m) => ({ id: m.id, name: m.name, from: m.start_on ?? m.end_on ?? today, to: m.end_on ?? m.start_on ?? today })),
      tasks,
      future,
      seriesDays,
      doneWeek: zrobione.filter((b) => b.day >= tydzien).map((b) => ({ key: b.key, title: b.title, date: b.day, startMin: b.startMin, endMin: b.startMin + b.durationMin })),
      weeks: Array.from({ length: projectId ? 6 : 1 }, (_, i) => {
        const from = addDays(od, i * 7);
        return { from, done: zrobione.filter((b) => b.day >= from && b.day < addDays(from, 7)).reduce((suma, b) => suma + b.durationMin, 0) };
      }),
      log: dziennik.data ?? [],
      logCount: dziennik.count ?? 0,
    };
  });

  return { ...puste, areas: obszary.data ?? [], projects, lastAreaId: projects.at(-1)?.areaId ?? null };
}
