// Zmiana projektu → dane dla save_project: stan, pola, kamienie, bloki i dziennik — czyste funkcje.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, viewRange, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { firstSeriesDay, seriesLabel, seriesLength } from "./blocks-model";
import { dm, milestoneLabel, PROJECT_STATUS, type BlockItem, type Project, type ProjectsData, type ProjectStatus, type SeriesPlan } from "./model";

type Wiersz<T extends "projects" | "project_tasks"> = Omit<Database["public"]["Tables"][T]["Update"], "id" | "user_id">;
export type BlockOp =
  | { op: "end"; now: string; origins: BlockItem["origin"][]; keep_foreign: boolean; after?: IsoDate | null }
  | {
      op: "series";
      start_local: string;
      duration_min: number;
      days: number[];
      until: IsoDate | null;
      timezone: string;
      skip: IsoDate[];
      // stara seria zakończona w tym samym zapisie: nowa przejmuje jej zadania i ustawienia
      from: string | null;
    }
  | { op: "until"; block: string; until: IsoDate | null }
  | { op: "add"; task_id: string | null; start_local: string; duration_min: number; timezone: string }
  | { op: "move"; block: string; start_local: string; duration_min: number }
  | { op: "delete"; block: string }
  | { op: "detach"; task_row: string };
// Kształt p_change z migracji 20261223100000_projekty.sql
export type SaveChange = {
  project?: Wiersz<"projects">;
  milestones?: { id: string | null; name: string; start_on: IsoDate; end_on: IsoDate; position: number }[];
  tasks?: (Wiersz<"project_tasks"> & { id: string | null })[];
  delete_tasks?: string[];
  close_open?: true;
  blocks?: BlockOp[];
  log?: string[];
};

// closeOpen: otwarte zadania zrobione dziś, tylko przy zakończeniu; removeCalendar: usuń też przypięte w Kalendarzu
export type LeaveChoice = { closeOpen: boolean; removeCalendar: boolean };
export type ProjectInput = Pick<Project, "title" | "areaId" | "status" | "start" | "due" | "repo" | "description" | "planHours"> & {
  series: SeriesPlan | null;
  milestones: { id: string | null; name: string; from: IsoDate; to: IsoDate }[];
};
export type ProjectChange =
  | { kind: "status"; to: ProjectStatus; leave?: LeaveChoice }
  | { kind: "edit"; values: ProjectInput; leave?: LeaveChoice }
  | { kind: "delete"; leave?: LeaveChoice };
export type ChangeTime = Pick<ProjectsData, "today" | "nowMin" | "timezone" | "weekStart">;

const chwila = (date: IsoDate, min: number) => `${date}T${formatClockTime(Math.floor(min / 60), min % 60, "24")}`;
const poKolei = (days: number[]) => [...days].sort((a, b) => a - b);
const pamiec = (s: SeriesPlan | null) => s && { days: poKolei(s.days), startMin: s.startMin };
const kolumny = (v: ProjectInput) => ({
  title: v.title,
  area_id: v.areaId,
  start_on: v.start,
  due_on: v.due,
  repo: v.repo,
  description: v.description,
  plan_hours: v.planHours,
});
const kamienie = (v: ProjectInput) => v.milestones.map((m, position) => ({ id: m.id, name: m.name, start_on: m.from, end_on: m.to, position }));

// Czy zmiana stanu zwalnia przyszłe bloki. Planowany może je mieć, a wstrzymany i zakończony mają już tylko zostawione.
const zwalnia = (p: Project, to: ProjectStatus | "delete") =>
  to === "delete" || (to !== p.status && (to === "done" || p.status === "wip" || (p.status === "plan" && to === "hold")));

const koniec = (t: ChangeTime, origins: BlockItem["origin"][], keep_foreign: boolean): BlockOp => ({ op: "end", now: chwila(t.today, t.nowMin), origins, keep_foreign });
const wyjscie = (t: ChangeTime, leave: LeaveChoice | undefined) =>
  leave?.removeCalendar ? koniec(t, ["series", "project", "calendar"], false) : koniec(t, ["series", "project"], true);

// Seria od najbliższego wolnego dnia do terminu; null, gdy nie ma już na nią miejsca
function nowaSeria(s: SeriesPlan, v: Pick<Project, "start" | "due" | "planHours">, skip: IsoDate[], from: string | null, t: ChangeTime) {
  let dzien = firstSeriesDay(s, v.start, t.today, t.nowMin);
  while (skip.includes(dzien)) dzien = firstSeriesDay(s, addDays(dzien, 1), t.today, t.nowMin);
  if (v.due !== null && v.due < dzien) return null;
  return {
    op: "series" as const,
    start_local: chwila(dzien, s.startMin),
    duration_min: seriesLength(v.planHours, s.days.length),
    days: poKolei(s.days),
    until: v.due,
    timezone: t.timezone,
    skip,
    from,
  };
}

// O co zapytać przed wyjściem: otwarte zadania (tylko przy zakończeniu) i przyszłe bloki z Kalendarza, też te z obcym
// zadaniem. own i series znikają bez pytania. null = bez okna.
export function leaveQuestion(p: Project, to: "done" | "hold" | "plan" | "delete"): { open: number; calendar: number; own: number; series: boolean } | null {
  if (!zwalnia(p, to)) return null;
  const open = to === "done" ? p.tasks.filter((t) => t.status !== "done").length : 0;
  const calendar = p.future.filter((b) => b.origin === "calendar" || b.foreign).length;
  if (open === 0 && calendar === 0) return null;
  return { open, calendar, own: p.future.filter((b) => b.origin === "project" && !b.foreign).length, series: p.series !== null && !p.series.ended };
}

// lostTasks: zadania spoza projektu, które przepadną; notice: przed terminem nie ma już miejsca na stały blok
export function projectChange(p: Project, ch: ProjectChange, t: ChangeTime): { change: SaveChange; lostTasks: number; notice: "termin-minal" | null } {
  // "now" Postgres zamienia na chwilę zapisu
  if (ch.kind === "delete") return { change: { project: { deleted_at: "now" }, blocks: [wyjscie(t, ch.leave)] }, lostTasks: 0, notice: null };

  const v = ch.kind === "edit" ? ch.values : null;
  const to = ch.kind === "edit" ? ch.values.status : ch.to;
  if (!v && to === p.status) return { change: {}, lostTasks: 0, notice: null };

  const zaczyna = to === "wip" && p.status !== "wip";
  const konczy = to === "done" && p.status !== "done";
  // Przy „W toku” liczy się to, co jest w Kalendarzu; przywrócony projekt nie odtwarza bloków
  const stara = p.status === "wip" ? p.series : p.status === "done" ? null : p.plan;
  const series = v ? v.series : stara;
  const { due, planHours } = v ?? p;
  const start = !v && zaczyna && p.start !== null && p.start > t.today ? t.today : (v ?? p).start;

  const blocks: BlockOp[] = [];
  let lostTasks = 0;
  let notice: "termin-minal" | null = null;
  const zywa = p.series?.ended ? null : p.series;
  if (zwalnia(p, to)) {
    blocks.push(wyjscie(t, ch.leave));
  } else if (to === "wip") {
    // Długość porównujemy z planu, nie z Kalendarza: tam mogła zostać zmieniona ręcznie
    const bezZmian =
      p.series !== null &&
      series !== null &&
      seriesLabel(p.series) === seriesLabel(series) &&
      seriesLength(p.planHours, p.series.days.length) === seriesLength(planHours, series.days.length);
    const dluzej = p.due !== null && (due === null || due > p.due);
    // Samo `until` dopisałoby zakończonej serii niewykonane bloki wstecz, więc dłuższy termin zakłada nową
    if (bezZmian && !(p.series?.ended && dluzej)) {
      if (zywa && due !== p.due && (zywa.until === p.due || (due !== null && (zywa.until === null || zywa.until > due)))) {
        blocks.push({ op: "until", block: zywa.blockId, until: due });
        for (const d of p.seriesDays) if (d.blockId === zywa.blockId && !d.settled && due !== null && d.day > due) lostTasks += d.foreign;
        // Cała seria leży po nowym terminie, więc zapis ją usunie
        if (due !== null && due < zywa.firstDay && !p.seriesDays.some((d) => d.blockId === zywa.blockId && d.settled)) notice = "termin-minal";
      }
    } else {
      // Wyłączenie zostawia wystąpienia z cudzymi zadaniami, zamiana przenosi zadania do nowej serii
      if (zywa) blocks.push(koniec(t, ["series"], series === null));
      if (series) {
        const zostaja = p.seriesDays.filter((d) => !zywa || d.settled);
        const skip = [...new Set(zostaja.flatMap((d) => [d.day, d.date]))].sort();
        const nowa = nowaSeria(series, { start, due, planHours }, skip, zywa?.blockId ?? null, t);
        if (nowa) blocks.push(nowa);
        else notice = "termin-minal";
        for (const d of p.seriesDays) {
          const przechodzi =
            nowa &&
            d.blockId === nowa.from &&
            nowa.days.includes(weekdayOf(d.day)) &&
            d.day >= nowa.start_local.slice(0, 10) &&
            (due === null || d.day <= due) &&
            !skip.includes(d.day);
          if (zywa && !d.settled && !przechodzi) lostTasks += d.foreign;
        }
      }
    }
  }

  // Przy „W toku” zapamiętany plan znaczy „włączony”, także gdy zabrakło miejsca przed terminem. Serii usuniętej
  // w Kalendarzu zapis innych pól nie wyłącza.
  const zmienPlan = (zaczyna || series !== null || p.series !== null) && (series && seriesLabel(series)) !== (p.plan && seriesLabel(p.plan));

  const log: string[] = [];
  if (due !== p.due) log.push(`termin projektu → ${due ? dm(due) : "brak"}`);
  if (start !== p.start) log.push(`start projektu → ${start ? dm(start) : "brak"}`);
  if (v && v.title !== p.title) log.push(`nazwa → ${v.title}`);
  if (to !== p.status && !konczy) log.push(`stan → ${PROJECT_STATUS[to].toLowerCase()}`);
  if (planHours !== p.planHours) log.push(`plan czasu → ${planHours} h/tydz.`);
  if (!notice && to !== "done" && (series && seriesLabel(series)) !== (stara && seriesLabel(stara))) log.push(series ? `stałe bloki → ${seriesLabel(series)}` : "stałe bloki wyłączone");
  if (v) {
    const dawne = new Map(p.milestones.map((m) => [m.id as string | null, m]));
    log.push(...v.milestones.filter((m) => !dawne.has(m.id)).map((m) => `nowy kamień: ${m.name}`));
    log.push(...p.milestones.filter((o) => !v.milestones.some((m) => m.id === o.id)).map((o) => `usunięto kamień: ${o.name}`));
    for (const m of v.milestones) {
      const o = dawne.get(m.id);
      if (o && (o.from !== m.from || o.to !== m.to)) log.push(`kamień ${milestoneLabel(m, v.milestones)} → ${dm(m.from)}–${dm(m.to)}`);
    }
  }
  const zamknij = konczy && ch.leave?.closeOpen === true;
  if (konczy) {
    const total = p.tasks.length;
    const pominiete = zamknij ? 0 : p.tasks.filter((x) => x.status !== "done").length;
    log.push(`projekt zakończony${total > 0 ? ` · ${total - pominiete}/${total}` : ""}${pominiete > 0 ? ` · pominięto ${pominiete}` : ""}`);
  }
  if (log.length === 0) log.push("zapisano dane projektu");

  const tydzien = viewRange("tydzien", t.today, t.weekStart).from;
  return {
    change: {
      project: {
        ...(v && kolumny(v)),
        ...(start !== p.start && { start_on: start }),
        ...(planHours !== p.planHours && { plan_history: [...p.planHistory.filter((x) => x.from < tydzien), { from: tydzien, h: planHours }] }),
        ...(to !== p.status && { status: to, finished_on: konczy ? t.today : null }),
        ...(zaczyna && { resumed_on: t.today }),
        ...((to !== "wip" || zmienPlan) && { block_plan: to === "done" ? null : pamiec(series) }),
      },
      ...(v && { milestones: kamienie(v) }),
      ...(zamknij && { close_open: true as const }),
      blocks,
      log,
    },
    lostTasks,
    notice,
  };
}

export function newProjectChange(i: ProjectInput, t: ChangeTime): { change: SaveChange; notice: "termin-minal" | null } {
  const zSeria = i.status === "wip" && i.series !== null;
  const seria = zSeria ? nowaSeria(i.series!, i, [], null, t) : null;
  return {
    change: {
      project: {
        ...kolumny(i),
        status: i.status,
        plan_history: [{ from: viewRange("tydzien", t.today, t.weekStart).from, h: i.planHours }],
        ...(i.status === "wip" && { resumed_on: t.today }),
        ...(i.status === "done" ? { finished_on: t.today } : { block_plan: pamiec(i.series) }),
      },
      milestones: kamienie(i),
      blocks: seria ? [seria] : [],
    },
    notice: zSeria && !seria ? "termin-minal" : null,
  };
}

// W „Dodaj projekt” kamień ma tylko koniec: zaczyna się dzień po poprzednim, pierwszy w dniu startu
export function milestoneStarts(ends: { name: string; to: IsoDate }[], start: IsoDate | null): { name: string; from: IsoDate; to: IsoDate }[] {
  return ends.map((m, i) => {
    const from = i > 0 ? addDays(ends[i - 1].to, 1) : (start ?? m.to);
    return { name: m.name, from: from > m.to ? m.to : from, to: m.to };
  });
}
