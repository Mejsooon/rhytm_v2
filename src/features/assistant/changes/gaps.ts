// What is missing in the sources that were read: facts for the model, each with a ready card "Uzupełnij". The model only
// names a gap; which rows the card has and what they would change is decided here.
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
import { dateText, MAX_FILL_ROWS, type FillCard, type FillForm, type FillTemplate, type GapKind } from "./fill";
import { endTime } from "./targets";
import { minuteOf, type Link } from "./planned-change";
import { plain, wordsOf } from "./request";

const DAYS = 7;
const AFTERNOON = 720;
// Before it the last night may still be going on
const MORNING = 300;

// sentence: what code says over the card when the person asked for it
// isQuiet: a card only when the person asks for it
export type Gap = Fact & { kind: GapKind; module: ChangeModule; sentence: string; isQuiet: boolean; form: FillForm };

// null = the source was not read
export type GapInput = {
  clock: SportClock;
  question: string;
  calendar: Pick<CalendarData, "blocks" | "exceptions" | "tasks" | "statuses" | "statusSince"> & { asksToConfirm: boolean } | null;
  projects: ProjectsData | null;
  habits: Pick<HabitsPageData, "habits" | "checks"> | null;
  sleepLogs: SleepLog[] | null;
};

type Row = { row: FillCard["rows"][number]; op: FillTemplate; named: string };
type Found = { rows: Row[]; text: string; link: Link };

const HABITS_LINK: Link = { href: "/nawyki", label: "Pokaż w Nawykach" };
const KINDS: Record<GapKind, { module: ChangeModule; title: string; sentence: string }> = {
  due: { module: "projects", title: "Uzupełnij terminy", sentence: "Tu brakuje aktualnych terminów. Wybierz daty tam, gdzie je znasz." },
  blocks: { module: "calendar", title: "Potwierdź bloki", sentence: "Te bloki czekają na potwierdzenie. Zaznacz, jak poszło." },
  habits: { module: "habits", title: "Odhacz nawyki", sentence: "To jest jeszcze nieodhaczone. Zaznacz, co jest zrobione." },
  nights: { module: "habits", title: "Uzupełnij sen", sentence: "Te noce są bez wpisu. Wpisz godziny, które pamiętasz." },
};

const names = (rows: Row[]) => listed(rows.map((r) => r.named), MAX_FILL_ROWS);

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
      named: o.isProject ? `projekt „${clean(o.name, 40)}”` : `„${clean(o.name, 40)}” (${where})`,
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
  const part = (label: string, list: typeof rows) => {
    const count = list.filter((r) => r.isProject).length;
    const counts = [...(list.length > count ? [plPlural(list.length - count, "zadanie", "zadania", "zadań")] : []), ...(count > 0 ? [plPlural(count, "projekt", "projekty", "projektów")] : [])];
    return list.length > 0 ? [`${label}: ${counts.join(" i ")}: ${names(list)}.`] : [];
  };
  const ids = [...new Set(rows.slice(0, MAX_FILL_ROWS).map((r) => (r.op as { projectId: string }).projectId))];
  return {
    rows,
    text: [...part("Po terminie", rows.filter((r) => r.due !== null)), ...part("Bez terminu", rows.filter((r) => r.due === null))].join(" "),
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
        named: `„${clean(b.title, 40)}” ${dateText(b.day, clock.today)}, ${hours}`,
        row: { label: clean(b.title), date: b.day, detail: `${hours}${b.tasksTotal > 0 ? ` · zadania ${b.tasksDone} z ${b.tasksTotal}` : ""}` },
        op: { kind: "confirm_block", name: clean(b.title), block: b.blockId, date: b.origDate, at: { date: b.day, startMin: b.startMin, durationMin: b.durationMin } },
      };
    });
  return { rows, text: `Bloki z ostatnich ${DAYS} dni bez potwierdzenia (${rows.length}): ${names(rows)}.`, link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } };
}

// Today's habits only from the afternoon on, unless the question is about them
function habitGaps(d: NonNullable<GapInput["habits"]>, { today, nowMin }: SportClock, question: string): Found {
  const checks = checksOf(d);
  const days = [...(nowMin >= AFTERNOON || /\b(?:nawyk|odhacz|nieodhacz)/.test(plain(question)) ? [today] : []), addDays(today, -1)];
  const rows = days.flatMap((date) =>
    d.habits
      .filter((h) => isPlanned(h, date) && canCheck(h, date, today) && archivedSince(h, today) === null && !checks.get(h.id)?.has(date))
      .map((h): Row => ({
        named: `„${clean(h.name, 40)}” (${date === today ? "dziś" : "wczoraj"})`,
        row: { label: clean(h.name), date, detail: "" },
        op: { kind: "check_habit", name: clean(h.name), habitId: h.id, date },
      })),
  );
  return { rows, text: `Nawyki zaplanowane i jeszcze nieodhaczone: ${names(rows)}.`, link: HABITS_LINK };
}

function nightGaps(logs: SleepLog[], { today, nowMin }: SportClock): Found {
  const rows = Array.from({ length: DAYS }, (_, i) => addDays(today, -i))
    .filter((date) => nightLog(logs, date) === null && (date !== today || nowMin >= MORNING))
    .map((date): Row => ({ named: nightDates(date), row: { label: nightTitle(date), detail: nightDates(date) }, op: { kind: "log_sleep", name: `Noc ${nightDates(date)}`, date } }));
  return { rows, text: `Noce z ostatnich ${DAYS} bez wpisu (${rows.length}): ${names(rows)}.`, link: HABITS_LINK };
}

// For every source that was read, also when the assistant may not change its module: then the answer can still name the
// gap, and the caller gives a link instead of the card.
export function buildGaps({ clock, question, calendar, projects, habits, sleepLogs }: GapInput): Gap[] {
  const found: [GapKind, Found | null][] = [
    ["due", projects && dueGaps(projects)],
    ["blocks", calendar && blockGaps(calendar, clock)],
    ["habits", habits && habitGaps(habits, clock, question)],
    ["nights", sleepLogs && nightGaps(sleepLogs, clock)],
  ];
  return found
    .flatMap(([kind, gap]) => (gap && gap.rows.length > 0 ? [{ kind, ...gap }] : []))
    .map(({ kind, rows, text, link }, i) => {
      const { module, title, sentence } = KINDS[kind];
      const shown = rows.slice(0, MAX_FILL_ROWS);
      return { id: `U${i + 1}`, text, kind, module, sentence, isQuiet: kind === "blocks" && calendar?.asksToConfirm === false, form: { card: { type: "fill", gap: kind, modules: [module], title, rows: shown.map((r) => r.row), total: rows.length }, ops: shown.map((r) => r.op), link } };
    });
}

const MAX_WISH_WORDS = 10;
const WISHES: Record<GapKind, RegExp> = {
  due: /\b(?:uzupeln|wypeln|ustaw|ustal|nadaj|wpisz)\w*\b.*\b(?:terminy|terminow|daty|dat)\b/,
  blocks: /\b(?:potwierdz|rozlicz|uzupeln)\w*\b.*\bblok(?:i|ow)\b/,
  habits: /\b(?:odhacz|uzupeln|zaznacz)\w*\b.*\bnawyk(?:i|ow)\b/,
  nights: /\b(?:uzupeln|wypeln|wpisz)\w*\b.*\b(?:sen|snu|noc|noce|nocy)\b/,
};
// A question, a refusal, a value, the name of a new thing
const NOT_A_WISH = /[\d:„"]|\b(?:nie|jak|czemu|dlaczego|ile|kiedy|co|ktor\w*)\b|\b(?:dodaj|dopisz|zapisz|zapisac|wstaw|wrzuc|zaplanuj|zarezerwuj|utworz|stworz|przesun|now(?:y|e|a|ego))\w*\b|\bkalendarz/;
// "Uzupełnij braki", "tak, uzupełnijmy", "wypełnij to"
const FILL_ANY = /^(?:(?:tak|ok|okej|dobrze|dobra|jasne|prosze|chcee?|to|je|mi) )*(?:uzupeln|wypeln)\w*(?: (?:to|je|te|wszystko|braki|brakujace|dane|rzeczy|teraz|prosze|razem))*$/;

export const isFillAny = (question: string) => FILL_ANY.test(wordsOf(question).join(" "));

// "Uzupełnijmy terminy", "potwierdź wczorajsze bloki": a plain wish to fill in, without any value of its own. Without the
// name of a kind it is about the first one that was not put off.
export function wishedGap<T extends Pick<Gap, "kind">>(question: string, gaps: T[], declined: GapKind[] = []): T | null {
  const text = plain(question);
  if (NOT_A_WISH.test(text) || wordsOf(text).length > MAX_WISH_WORDS) return null;
  return gaps.find(({ kind }) => (isFillAny(question) ? !declined.includes(kind) : WISHES[kind].test(text))) ?? null;
}

// The one gap that an answer gets a card for. cited: what the model named, in the order of its text. A wish wins also
// over "Nie teraz", which holds for the kinds in declined.
export function gapOfAnswer(gaps: Gap[], { cited, wished, declined }: { cited: string[]; wished: Gap | null; declined: GapKind[] }): Gap | null {
  return wished ?? cited.flatMap((id) => gaps.filter((g) => g.id === id)).find((g) => !g.isQuiet && !declined.includes(g.kind)) ?? null;
}
