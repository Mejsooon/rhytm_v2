import { MONTHS, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { formatKm, formatVolume, plPlural, sessionVolume, sportStatus, type SportClock, type SportItem, type SportStatus } from "./model";
import { stats, itemsInRange, type SportDetails } from "./overview-model";
import { isOwn } from "./week-model";

export type HistoryFilter = {
  // "own:<name>": one own sport when the settings have neither running nor gym
  tab: "all" | "run" | "gym" | "other" | `own:${string}`;
  // Statuses to show (empty = all)
  statuses: SportStatus[];
  minEffort: 0 | 5 | 7 | 9;
  onlyRecords: boolean;
  onlyNotes: boolean;
  query: string;
  sort: { by: "date" | "distance" | "duration" | "effort" | "title"; dir: 1 | -1 };
};

export const NO_FILTER: HistoryFilter = {
  tab: "all",
  statuses: [],
  minEffort: 0,
  onlyRecords: false,
  onlyNotes: false,
  query: "",
  sort: { by: "date", dir: -1 },
};

// Lowercase without diacritics ("ł" does not decompose in NFD)
export const plainText = (t: string) =>
  t.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function matchesTabAndQuery(i: SportItem, f: Pick<HistoryFilter, "tab" | "query">): boolean {
  const q = plainText(f.query.trim());
  return (f.tab === "all" || (f.tab.startsWith("own:") ? isOwn(i, f.tab.slice(4)) : i.kind === f.tab)) && (!q || plainText(i.title).includes(q) || plainText(i.note ?? "").includes(q));
}

// One month, and the whole history while searching; without planned ones
export function historyRows(items: SportItem[], f: HistoryFilter, month: string, recordKeys: Set<string>, c: SportClock): SportItem[] {
  const everywhere = f.query.trim() !== "";
  const list = items.filter((i) => {
    if (!everywhere && i.date.slice(0, 7) !== month) return false;
    const s = sportStatus(i, c);
    if (s === "planned" || !matchesTabAndQuery(i, f)) return false;
    // "Zrobione" covers live ones
    if (f.statuses.length > 0 && !f.statuses.includes(s) && !(s === "live" && f.statuses.includes("done"))) return false;
    if (f.minEffort > 0 && (i.difficulty ?? 0) < f.minEffort) return false;
    if (f.onlyRecords && !recordKeys.has(i.key)) return false;
    return !f.onlyNotes || Boolean(i.note?.trim());
  });

  // Value to compare; null (no data) always goes last
  const valueOf = (i: SportItem): number | string | null => {
    switch (f.sort.by) {
      case "title":
        return i.title;
      case "distance":
        return i.distanceKm;
      case "duration":
        return i.planned ? null : (i.durationS ?? i.durationMin * 60);
      case "effort":
        return i.difficulty;
      default:
        return null;
    }
  };
  const byDate = (a: SportItem, b: SportItem) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin);
  return list.sort((a, b) => {
    if (f.sort.by === "date") return byDate(a, b) * f.sort.dir;
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === null || y === null) return x === y ? byDate(b, a) : x === null ? 1 : -1;
    const difference = typeof x === "string" ? x.localeCompare(String(y), "pl") : x - Number(y);
    return difference * f.sort.dir || byDate(b, a);
  });
}

export const activeFilterCount = (f: HistoryFilter) =>
  [f.statuses.length > 0, f.minEffort > 0, f.onlyRecords, f.onlyNotes].filter(Boolean).length;

// "13 serii" (without saved sets the number from the template) and "4 322,5 kg" of a completed workout
export function gymResult(i: SportItem, details: SportDetails): { sets: string | null; volume: string | null } {
  const sets = details.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
  const setCount = sets.length || (details.templates.find((t) => t.id === i.templateId)?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0);
  const withBodyweight = new Set(details.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  return {
    sets: setCount > 0 ? plPlural(setCount, "seria", "serie", "serii") : null,
    volume: !i.planned && sets.length > 0 ? `${formatVolume(sessionVolume(sets, withBodyweight, details.profile.weightKg))} kg` : null,
  };
}

// Km of runs on days of this month (with own sports the number of their sessions: `own`, with the goal of the first
// one); the bar (in % of the goal) only with the goal on and not in the future
export function calendarWeek(items: SportItem[], from: IsoDate, month: string, goalKm: number | null, c: SportClock, own?: { names: string[]; goal: number | null }) {
  const entries = itemsInRange(items, from, addDays(from, 6)).filter((i) => i.date.slice(0, 7) === month && (!own || isOwn(i, own.names)));
  const doneItems = entries.filter((i) => sportStatus(i, c) === "done");
  const plannedItems = entries.filter((i) => ["planned", "live", "toConfirm"].includes(sportStatus(i, c)));
  const km = (list: SportItem[]) => list.reduce((a, i) => a + (i.kind === "run" ? (i.distanceKm ?? 0) : 0), 0);
  // The bar compares only the first sport with the goal (its own one); "N ses." and the description count all tracked
  // ones
  const countOf = (list: SportItem[]) => (own ? list.filter((i) => isOwn(i, own.names[0])).length : km(list));
  const goal = own ? own.goal : goalKm;
  const state = from > c.today ? "future" : addDays(from, 6) < c.today ? "past" : "current";
  const n = doneItems.length;
  const m = plannedItems.length;
  const done = goal ? Math.min(100, (countOf(doneItems) / goal) * 100) : 0;
  return {
    // ISO number from the middle of the week (a week from Sunday starts in the previous one)
    label: `tydz. ${isoWeekNumber(addDays(from, 3))}`,
    state,
    value: state === "future" && n + m === 0 ? "—" : own ? `${n} ses.` : `${formatKm(km(doneItems))} km`,
    bar: goal && state !== "future" ? { done, planned: Math.min(100 - done, (countOf(plannedItems) / goal) * 100) } : null,
    caption:
      n && m
        ? `${n} zrob. · ${m} w planie`
        : n
          ? plPlural(n, "trening", "treningi", "treningów")
          : m
            ? `${m} w planie`
            : state === "future"
              ? "nic w planie"
              : "bez treningów",
  };
}

// "Listopad: 42,4 km biegu · 4 treningi na siłowni · 2 inne sporty · 3 rekordy"
export function sportSubline(items: SportItem[], today: IsoDate, recordCount: number): string {
  const monthStart = `${today.slice(0, 7)}-01`;
  const s = stats(itemsInRange(items, monthStart, `${today.slice(0, 7)}-31`));
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1];
  return [
    `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)}: ${formatKm(s.km)} km biegu`,
    plPlural(s.gym, "trening na siłowni", "treningi na siłowni", "treningów na siłowni"),
    ...(s.other ? [plPlural(s.other, "inny sport", "inne sporty", "innych sportów")] : []),
    ...(recordCount ? [plPlural(recordCount, "rekord", "rekordy", "rekordów")] : []),
  ].join(" · ");
}
