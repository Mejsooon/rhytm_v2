// Everything the agent may read, as the loaders give it. A module that is missing is switched off in Settings.
import type { IsoDate } from "@/components/controls/calendar-math";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { MONTHS_GENITIVE, WEEKDAYS } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { FoodData } from "@/features/food/model";
import { dayTarget, entryValue, foodIndex, GOALS, goalOn, itemGrams, mealOf, recipeMacro } from "@/features/food/model";
import { plain, words } from "@/features/food/library";
import type { HabitsPageData } from "@/features/habits/load-habits";
import { nightDates, sleepMinutes } from "@/features/habits/sleep";
import type { LearnData } from "@/features/learn/model";
import type { MoneyData } from "@/features/money/model";
import type { ProjectsData } from "@/features/projects/model";
import type { SportData } from "@/features/sport/load-sport";
import { formatDuration, formatKm, formatPace, sportStatus, SPORT_STATUS_LABEL } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { buildTodayBlocks, type TodayBlock } from "@/features/today/status-model";
import type { TravelData } from "@/features/travel/model";
import { calendarBlocks, calendarContext, type CalendarInput } from "../context/calendar";
import { clean, hours, time } from "../context/facts";
import { foodContext } from "../context/food";
import { habitsContext } from "../context/habits";
import { learnContext } from "../context/learn";
import { moneyContext } from "../context/money";
import { projectsContext } from "../context/projects";
import { sleepContext } from "../context/sleep";
import { sportContext } from "../context/sport";
import { travelContext } from "../context/travel";
import { SOURCES, type SourceKey } from "../sources";
import { macroText } from "./nutrition";

export type Account = {
  today: IsoDate;
  nowMin: number;
  calendar?: CalendarInput;
  projects?: { data: ProjectsData; projectOf: Map<string, string> };
  sport?: SportData;
  sleep?: HabitsPageData;
  habits?: HabitsPageData;
  money?: MoneyData;
  learn?: LearnData;
  travel?: TravelData;
  food?: FoodData;
};
export type ReadInput = { module: SourceKey; from?: string; to?: string; name?: string };
type Row = { date: IsoDate | null; text: string };

const MAX_CHARS = 6000;
const MAX_DAYS = 62;
const BLOCK_STATUS: Record<TodayBlock["status"], string> = { done: "zrobione", partial: "częściowo", missed: "niezrobione", pending: "bez potwierdzenia", planned: "w planie", running: "trwa" };

export const isAllowed = (a: Account, module: SourceKey) => a[module] !== undefined;

// The facts the assistant has today, plus what they leave out
function overview(a: Account, module: SourceKey): string[] {
  const budget = { deep: false };
  const clock = { today: a.today, nowMin: a.nowMin };
  const facts = {
    calendar: () => calendarContext(a.calendar!, { ...clock, ...budget }),
    projects: () => projectsContext(a.projects!.data, { blocks: a.calendar ? calendarBlocks(a.calendar, clock, false) : [], projectOf: a.projects!.projectOf, ...budget }),
    sport: () => sportContext(a.sport!, budget),
    sleep: () => sleepContext(a.sleep!, budget),
    habits: () => habitsContext(a.habits!, budget),
    money: () => moneyContext(a.money!, budget),
    learn: () => learnContext(a.learn!, budget),
    travel: () => travelContext(a.travel!, budget),
    food: () => foodContext(a.food!, budget),
  }[module]().facts.map((f) => f.text);
  if (module === "sport") {
    const later = rowsOf(a, "sport", a.today, addDays(a.today, 90)).filter((r) => r.date! > a.today).map((r) => r.text);
    return [...facts, `Cały plan od jutra: ${later.join("; ") || "brak treningów"}.`];
  }
  if (module !== "food") return facts;
  const d = a.food!;
  const goal = goalOn(d.goals, a.today, d.weightKg);
  const target = dayTarget(d, a.today);
  const { products } = foodIndex(d);
  return [
    `Cel w aplikacji: ${GOALS[goal.goal].label.toLowerCase()}, ${target.base} kcal bez treningów${target.p === null ? "" : `, białko ${target.p} g, tłuszcz ${target.f} g`}. Kalorie treningu z planu dochodzą do celu dnia. Waga: ${d.weightKg === null ? "brak" : `${d.weightKg} kg`}.`,
    ...facts,
    `Własne przepisy (jedna porcja): ${d.recipes.map((r) => { const { grams, ...macro } = recipeMacro(r, products); return `„${clean(r.name)}” ${Math.round(grams)} g, ${Math.round(macro.kcal)} kcal, białko ${Math.round(macro.p)} g`; }).join("; ") || "brak"}.`,
  ];
}

function rowsOf(a: Account, module: SourceKey, from: IsoDate, to: IsoDate): Row[] {
  const clock = { today: a.today, nowMin: a.nowMin };
  switch (module) {
    case "calendar": {
      const c = a.calendar!;
      const names = new Map(c.categories.map((row) => [row.id, clean(row.name)]));
      const blocks = buildTodayBlocks({ occurrences: expandOccurrences(c.blocks, c.exceptions, from, to), tasks: c.tasks, statuses: c.statuses, ...clock, since: "0000-01-01" })
        .map((b) => ({ date: b.day, startMin: b.startMin, text: `${shortDay(b.day)} ${time(b.startMin)}–${time(b.startMin + b.durationMin)} ${clean(b.title)} (${names.get(b.categoryId ?? "") ?? "bez kategorii"}): ${BLOCK_STATUS[b.status]}` }));
      // Workouts are not blocks, and a day without them looks free
      const workouts = (a.sport?.items ?? []).map((i) => ({ date: i.date, startMin: i.startMin, text: `${shortDay(i.date)} ${time(i.startMin)}–${time(i.startMin + i.durationMin)} trening „${clean(i.title)}”: ${SPORT_STATUS_LABEL[sportStatus(i, clock)].toLowerCase()}` }));
      return [...blocks, ...workouts].sort((x, y) => x.date.localeCompare(y.date) || x.startMin - y.startMin);
    }
    case "projects":
      return a.projects!.data.projects.flatMap((p) =>
        p.tasks.map((t) => ({ date: t.due ?? t.doneOn, text: `Zadanie „${clean(t.title)}” (${clean(p.title)}): ${t.status === "done" ? `zrobione${t.doneOn ? ` ${shortDay(t.doneOn)}` : ""}` : t.status === "doing" ? "w trakcie" : "do zrobienia"}${t.due ? `, termin ${shortDay(t.due)}` : t.status === "done" ? "" : ", bez terminu"}` })),
      );
    case "sport": {
      const d = a.sport!;
      const exercises = new Map(d.exercises.map((e) => [e.id, clean(e.name)]));
      return d.items.map((i) => {
        const sets = d.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.filter((s) => s.done) ?? [];
        const byExercise = [...new Set(sets.map((s) => s.exercise_id))].map((id) => `${exercises.get(id) ?? "ćwiczenie"}: ${sets.filter((s) => s.exercise_id === id).map((s) => `${s.weight_kg === null ? "" : `${formatKm(s.weight_kg)} kg × `}${s.reps ?? "?"}`).join(", ")}`);
        const details = [
          ...(i.distanceKm === null ? [] : [`${formatKm(i.distanceKm)} km`]),
          ...(i.durationS ? [`czas ${formatDuration(i.durationS)}`] : []),
          ...(i.kind === "run" && i.distanceKm && i.durationS ? [`tempo ${formatPace(i.durationS / i.distanceKm)} min/km`] : []),
          ...(i.kcal === null ? [] : [`${i.kcal} kcal`]),
          ...byExercise,
        ];
        return { date: i.date, text: `${shortDay(i.date)} ${time(i.startMin)} ${i.kind === "run" ? "bieg" : i.kind === "gym" ? "siłownia" : "aktywność"} „${clean(i.title)}” (${SPORT_STATUS_LABEL[sportStatus(i, clock)]})${details.length > 0 ? `: ${details.join("; ")}` : ""}` };
      });
    }
    case "sleep":
      return a.sleep!.sleepLogs.map((n) => ({ date: n.date, text: `Noc ${nightDates(n.date)} (pobudka ${shortDay(n.date)}): ${n.sleptAt}–${n.wokeAt}${sleepMinutes(n.sleptAt, n.wokeAt) === null ? "" : `, ${hours(sleepMinutes(n.sleptAt, n.wokeAt)!)}`}${n.note?.trim() ? `. Notatka: „${clean(n.note, 200)}”` : ""}` }));
    case "habits": {
      const d = a.habits!;
      return [...new Set(d.checks.map((c) => c.date))].sort().map((date) => ({ date, text: `${shortDay(date)}, odhaczone: ${d.habits.filter((h) => d.checks.some((c) => c.date === date && c.habitId === h.id)).map((h) => clean(h.name)).join(", ")}` }));
    }
    case "learn":
      return [
        ...a.learn!.courses.flatMap((c) => c.lessons.map((lesson, i): Row => ({ date: null, text: `Kurs „${clean(c.title)}”, lekcja ${i + 1} z ${c.lessons.length}${lesson ? ` „${clean(lesson)}”` : ""}: ${i < c.done ? "zrobiona" : "przed Tobą"}` }))),
        ...a.learn!.courses.flatMap((c) => c.terms.map((t): Row => ({ date: t.date, text: `Termin „${clean(t.name)}” (${clean(c.title)}): ${shortDay(t.date)}${t.done ? ", zrobiony" : ""}` }))),
        ...a.learn!.books.map((b): Row => ({ date: b.finishedOn, text: `Książka „${clean(b.title)}”: ${b.status === "read" ? `przeczytana${b.rating ? `, ocena ${b.rating} z 5` : ""}` : b.status === "now" ? `strona ${b.page} z ${b.pages ?? "?"}` : b.status === "drop" ? "porzucona" : "do przeczytania"}` })),
      ];
    case "food": {
      const d = a.food!;
      const index = foodIndex(d);
      return [
        ...d.entries.map((e) => { const v = entryValue(e, index); return { date: e.date, text: `${shortDay(e.date)} ${mealOf(e.meal).label.toLowerCase()}: ${clean(v.name)}, ${macroText(v)} (${e.status === "eaten" ? "zjedzone" : e.status === "plan" ? "w planie" : "pominięte"})` }; }),
        ...d.recipes.map((r): Row => ({ date: null, text: `Przepis „${clean(r.name)}”, porcja: ${macroText(recipeMacro(r, index.products))}. Składniki na ${r.servings === 1 ? "porcję" : `${r.servings} porcje`}: ${r.items.map((i) => `${clean(index.products.get(i.productId)?.name ?? "?")} ${Math.round(itemGrams(i, index.products))} g`).join(", ")}` })),
        ...d.products.map((p): Row => ({ date: null, text: `Produkt „${clean(p.name)}”, 100 ${p.unit}: ${macroText(p.per100)}` })),
      ];
    }
    // The consent covers only sums and the plan of days
    case "money":
    case "travel":
      return overview(a, module).map((text) => ({ date: null, text }));
  }
}

const isDate = (s: string | undefined): s is IsoDate => s !== undefined && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));
// Rows without a day stay only when no days were asked for
const hasName = (text: string, name: string) => {
  const parts = plain(name).split(/[^a-z0-9]+/).filter(Boolean);
  const line = plain(text);
  return parts.every((p) => line.includes(p)) || (words(name).length > 0 && words(name).every((w) => line.includes(w.slice(0, Math.max(4, w.length - 2)))));
};

// Without filters a summary; with days or a name single rows. A cut always says how to ask for less.
export function readModule(a: Account, { module, from, to, name }: ReadInput): string {
  if (!isAllowed(a, module)) return `${SOURCES[module].short}: źródło jest wyłączone w Ustawieniach. Powiedz to, jeśli jest potrzebne do odpowiedzi.`;
  const notes: string[] = [];
  let lines: string[];
  if (!from && !to && !name) lines = overview(a, module);
  else {
    if ((from && !isDate(from)) || (to && !isDate(to))) return "Zła data. Podaj dni jako RRRR-MM-DD.";
    const hasDays = Boolean(from || to);
    const start = isDate(from) ? from : addDays(isDate(to) ? to : a.today, -30);
    let end = isDate(to) ? to : addDays(isDate(from) ? from : a.today, 30);
    if (end < start) return "Koniec okresu jest przed początkiem.";
    if (end > addDays(start, MAX_DAYS)) {
      end = addDays(start, MAX_DAYS);
      notes.push(`Okres skrócony do ${MAX_DAYS} dni, do ${end}. O dalsze dni zapytaj osobno.`);
    }
    lines = rowsOf(a, module, start, end)
      .filter((r) => (module === "money" || module === "travel" ? true : r.date === null ? !hasDays : r.date >= start && r.date <= end))
      .filter((r) => !name || hasName(r.text, name))
      .sort((x, y) => (x.date ?? "9999").localeCompare(y.date ?? "9999"))
      .map((r) => r.text);
    if (lines.length === 0) return `Nic nie pasuje${hasDays ? ` w dniach ${start}–${end}` : ""}${name ? ` do nazwy „${clean(name)}”` : ""}. ${notes.join(" ")}`.trim();
    notes.push(`Pasujących pozycji: ${lines.length}.`);
  }
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length > MAX_CHARS) {
      notes.push(`Pokazane ${kept.length} z ${lines.length}. Resztę dostaniesz, gdy podasz krótszy okres albo nazwę.`);
      break;
    }
    kept.push(line);
    size += line.length;
  }
  return [...kept, ...notes].join("\n");
}

// The few things worth knowing before any reading
export function accountCard(a: Account): string {
  const [year, month, day] = a.today.split("-").map(Number);
  const keys = Object.keys(SOURCES) as SourceKey[];
  const off = keys.filter((k) => !isAllowed(a, k));
  return [
    `Dziś jest ${WEEKDAYS[weekdayOf(a.today)].toLowerCase()}, ${day} ${MONTHS_GENITIVE[month - 1]} ${year} (${a.today}), godzina ${time(a.nowMin)}.`,
    `Możesz czytać: ${keys.filter((k) => isAllowed(a, k)).map((k) => `${k} (${SOURCES[k].short})`).join(", ")}.`,
    ...(off.length > 0 ? [`Wyłączone w Ustawieniach: ${off.map((k) => SOURCES[k].short).join(", ")}.`] : []),
  ].join("\n");
}
