// The card "Uzupełnij" as it was made for answers before the simple agent. People still have such cards, so the tests
// store them the same way.
import { addDays } from "@/features/calendar/view-range";
import { expandOccurrences } from "@/features/calendar/occurrences";
import type { CalendarData } from "@/features/calendar/load-calendar";
import type { HabitsPageData } from "@/features/habits/load-habits";
import { archivedSince, canCheck, isPlanned } from "@/features/habits/model";
import { nightDates, nightLog, nightTitle, type SleepLog } from "@/features/habits/sleep";
import type { Project, ProjectsData } from "@/features/projects/model";
import { plPlural, type SportClock } from "@/features/sport/model";
import { buildTodayBlocks } from "@/features/today/status-model";
import { checksOf } from "../context/habits";
import { clean, listed, time, type Fact } from "../context/facts";
import type { ChangeModule } from "../sources";
import { insertRow, type Db, type StoredOp } from "./change-store";
import { dateText, MAX_FILL_ROWS, savedCard, type FillCard, type FillForm, type FillTemplate, type GapKind } from "./fill";
import { endTime } from "./targets";
import { minuteOf, type Link } from "./planned-change";

const DAYS = 7;
const AFTERNOON = 720;
// Before it the last night may still be going on
const MORNING = 300;

export type Gap = { kind: GapKind; form: FillForm };

// null = the source was not read
export type GapInput = {
  clock: SportClock;
  calendar: Pick<CalendarData, "blocks" | "exceptions" | "tasks" | "statuses" | "statusSince"> | null;
  projects: ProjectsData | null;
  habits: Pick<HabitsPageData, "habits" | "checks"> | null;
  sleepLogs: SleepLog[] | null;
};

type Row = { row: FillCard["rows"][number]; op: FillTemplate };
type Found = { rows: Row[]; link: Link };

const HABITS_LINK: Link = { href: "/nawyki", label: "Pokaż w Nawykach" };
const KINDS: Record<GapKind, { module: ChangeModule; title: string }> = {
  due: { module: "projects", title: "Uzupełnij terminy" },
  blocks: { module: "calendar", title: "Potwierdź bloki" },
  habits: { module: "habits", title: "Odhacz nawyki" },
  nights: { module: "habits", title: "Uzupełnij sen" },
};

// Overdue first, the oldest at the top; then without a date, started tasks first
function dueGaps({ projects, today }: ProjectsData): Found {
  const isOpen = (due: string | null): due is null => due === null || due < today;
  const rowOf = (p: Project, o: { name: string; due: string | null; milestoneTo?: string; isProject: boolean; hasSeries?: boolean }, op: FillTemplate, weight: number) => {
    const min = p.start && p.start > today ? p.start : today;
    const suggested = [
      ...(o.milestoneTo ? [{ value: o.milestoneTo, label: "koniec kamienia" }] : []),
      ...(!o.isProject && p.due ? [{ value: p.due, label: "termin projektu" }] : []),
    ].find((x) => x.value >= min);
    const where = o.isProject ? "cały projekt" : clean(p.title, 40);
    return {
      due: o.due,
      weight,
      isProject: o.isProject,
      op,
      row: {
        label: clean(o.name),
        detail: `${where} · ${o.due ? `po terminie, ${dateText(o.due, today)}` : "bez terminu"}${o.due && o.hasSeries ? " · w Kalendarzu wrócą jego stałe bloki" : ""}`,
        min,
        ...(suggested && { suggested: { ...suggested, label: `${suggested.label}: ${dateText(suggested.value, today)}` } }),
      },
    };
  };
  const rows = projects
    .filter((p) => p.status === "wip")
    .flatMap((p) => [
      ...p.tasks
        .filter((t) => t.status !== "done" && isOpen(t.due))
        .map((t) =>
          rowOf(p, { name: t.title, due: t.due, milestoneTo: p.milestones.find((m) => m.id === t.milestoneId)?.to, isProject: false }, { kind: "change_task_due", name: clean(t.title), projectId: p.id, taskId: t.id, before: t.due }, t.status === "doing" ? 0 : 1),
        ),
      ...(isOpen(p.due) ? [rowOf(p, { name: p.title, due: p.due, isProject: true, hasSeries: p.series !== null }, { kind: "change_project_due", name: clean(p.title), projectId: p.id, before: p.due }, 2)] : []),
    ])
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.weight - b.weight);
  const ids = [...new Set(rows.slice(0, MAX_FILL_ROWS).map((r) => (r.op as { projectId: string }).projectId))];
  return {
    rows,
    link: { href: ids.length === 1 ? `/projekty/${ids[0]}` : "/projekty", label: "Pokaż w Projektach" },
  };
}

// The same as "do potwierdzenia" on Today: ended, undecided, and not from before the account began to confirm blocks
function blockGaps(c: NonNullable<GapInput["calendar"]>, clock: SportClock): Found {
  const occurrences = expandOccurrences(c.blocks, c.exceptions, addDays(clock.today, 1 - DAYS), clock.today);
  const now = minuteOf({ date: clock.today, startMin: clock.nowMin });
  const rows = buildTodayBlocks({ occurrences, tasks: c.tasks, statuses: c.statuses, ...clock, since: c.statusSince })
    // Yesterday's block can last past midnight
    .filter((b) => b.status === "pending" && minuteOf({ date: b.day, startMin: b.startMin }) + b.durationMin <= now)
    .sort((a, b) => b.day.localeCompare(a.day) || b.startMin - a.startMin)
    .map((b): Row => {
      const hours = `${time(b.startMin)}–${endTime(b.startMin + b.durationMin)}`;
      return {
        row: { label: clean(b.title), date: b.day, detail: `${hours}${b.tasksTotal > 0 ? ` · zadania ${b.tasksDone} z ${b.tasksTotal}` : ""}` },
        op: { kind: "confirm_block", name: clean(b.title), block: b.blockId, date: b.origDate, at: { date: b.day, startMin: b.startMin, durationMin: b.durationMin } },
      };
    });
  return { rows, link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } };
}

// Today's habits only from the afternoon on
function habitGaps(d: NonNullable<GapInput["habits"]>, { today, nowMin }: SportClock): Found {
  const checks = checksOf(d);
  const days = [...(nowMin >= AFTERNOON ? [today] : []), addDays(today, -1)];
  const rows = days.flatMap((date) =>
    d.habits
      .filter((h) => isPlanned(h, date) && canCheck(h, date, today) && archivedSince(h, today) === null && !checks.get(h.id)?.has(date))
      .map((h): Row => ({
        row: { label: clean(h.name), date, detail: "" },
        op: { kind: "check_habit", name: clean(h.name), habitId: h.id, date },
      })),
  );
  return { rows, link: HABITS_LINK };
}

function nightGaps(logs: SleepLog[], { today, nowMin }: SportClock): Found {
  const rows = Array.from({ length: DAYS }, (_, i) => addDays(today, -i))
    .filter((date) => nightLog(logs, date) === null && (date !== today || nowMin >= MORNING))
    .map((date): Row => ({ row: { label: nightTitle(date), detail: nightDates(date) }, op: { kind: "log_sleep", name: `Noc ${nightDates(date)}`, date } }));
  return { rows, link: HABITS_LINK };
}

export function buildGaps({ clock, calendar, projects, habits, sleepLogs }: GapInput): Gap[] {
  const found: [GapKind, Found | null][] = [
    ["due", projects && dueGaps(projects)],
    ["blocks", calendar && blockGaps(calendar, clock)],
    ["habits", habits && habitGaps(habits, clock)],
    ["nights", sleepLogs && nightGaps(sleepLogs, clock)],
  ];
  return found
    .flatMap(([kind, gap]) => (gap && gap.rows.length > 0 ? [{ kind, ...gap }] : []))
    .map(({ kind, rows, link }) => {
      const { module, title } = KINDS[kind];
      const shown = rows.slice(0, MAX_FILL_ROWS);
      return { kind, form: { card: { type: "fill", gap: kind, modules: [module], title, rows: shown.map((r) => r.row), total: rows.length }, ops: shown.map((r) => r.op), link } };
    });
}

export const storeFill = (supabase: Db, userId: string, form: FillForm, at: { id: string; conversationId: string; messageId: string }) =>
  insertRow(supabase, userId, { id: at.id, kind: "proposal", card: { ...savedCard(form, []), text: "", fill: form }, ops: form.ops as StoredOp[], conversation_id: at.conversationId, message_id: at.messageId });
