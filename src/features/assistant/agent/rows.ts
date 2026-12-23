// Single entries of one module as texts, for a question about a day, a longer time or a name. What the consent does not
// cover stays out here too: notes of blocks and workouts, feelings and tags of nights, bookings, transactions, the weight.
import type { IsoDate } from "@/components/controls/calendar-math";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { plain, words } from "@/features/food/library";
import { dayTarget, entryValue, foodIndex, GOALS, goalOn, itemGrams, mealOf, recipeMacro, type FoodData } from "@/features/food/model";
import type { HabitsPageData } from "@/features/habits/load-habits";
import { nightDates, sleepMinutes } from "@/features/habits/sleep";
import type { LearnData } from "@/features/learn/model";
import type { ProjectsData } from "@/features/projects/model";
import type { SportData } from "@/features/sport/load-sport";
import { formatDuration, formatKm, formatPace, sportStatus, SPORT_STATUS_LABEL, type SportClock, type SportItem } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { buildTodayBlocks, type TodayBlock } from "@/features/today/status-model";
import type { CalendarInput } from "../context/calendar";
import { clean, hours, listed, time } from "../context/facts";
import type { SourceKey } from "../sources";
import { macroText } from "./nutrition";

// date: null = the row belongs to no day
export type Row = { date: IsoDate | null; text: string };
type Range = { from: IsoDate; to: IsoDate };
// showWorkouts: their names belong to Sport, and without it they only take up time
export type RowsData =
  | { source: "calendar"; data: CalendarInput; showWorkouts: boolean }
  | { source: "projects"; data: ProjectsData }
  | { source: "sport"; data: SportData }
  | { source: "sleep" | "habits"; data: HabitsPageData }
  | { source: "learn"; data: LearnData }
  | { source: "food"; data: FoodData };

const BLOCK_STATUS: Record<TodayBlock["status"], string> = { done: "zrobione", partial: "częściowo", missed: "niezrobione", pending: "bez potwierdzenia", planned: "w planie", running: "trwa" };
const statusText = (i: SportItem, clock: SportClock) => SPORT_STATUS_LABEL[sportStatus(i, clock)].toLowerCase();

// A year only when it is another one
const onDate = (date: IsoDate, today: IsoDate) => `${shortDay(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : `.${date.slice(0, 4)}`}`;

function workoutRow(d: SportData, clock: SportClock, i: SportItem): Row {
  const exercises = new Map(d.exercises.map((e) => [e.id, clean(e.name)]));
  const sets = d.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.filter((s) => s.done) ?? [];
  const details = [
    ...(i.distanceKm === null ? [] : [`${formatKm(i.distanceKm)} km`]),
    ...(i.durationS ? [`czas ${formatDuration(i.durationS)}`] : []),
    ...(i.kind === "run" && i.distanceKm && i.durationS ? [`tempo ${formatPace(i.durationS / i.distanceKm)} min/km`] : []),
    ...(i.kcal === null ? [] : [`${i.kcal} kcal`]),
    ...[...new Set(sets.map((s) => s.exercise_id))].map((id) => {
      const own = sets.filter((s) => s.exercise_id === id).map((s) => `${s.weight_kg === null ? "" : `${formatKm(s.weight_kg)} kg × `}${s.reps ?? "?"}`);
      return `${exercises.get(id) ?? "ćwiczenie"}: ${own.join(", ")}`;
    }),
  ];
  const kind = i.kind === "run" ? "bieg" : i.kind === "gym" ? "siłownia" : "aktywność";
  return { date: i.date, text: `${onDate(i.date, clock.today)} ${time(i.startMin)} ${kind} „${clean(i.title)}” (${statusText(i, clock)})${details.length > 0 ? `: ${details.join("; ")}` : ""}` };
}

export function rowsOf(input: RowsData, clock: SportClock, { from, to }: Range): Row[] {
  const on = (date: IsoDate) => onDate(date, clock.today);
  switch (input.source) {
    case "calendar": {
      const { data: c, showWorkouts } = input;
      const names = new Map(c.categories.map((row) => [row.id, clean(row.name)]));
      const span = (b: { startMin: number; durationMin: number }) => `${time(b.startMin)}–${time((b.startMin + b.durationMin) % 1440)}`;
      const blocks = buildTodayBlocks({ occurrences: expandOccurrences(c.blocks, c.exceptions, from, to), tasks: c.tasks, statuses: c.statuses, ...clock, since: "0000-01-01" })
        .map((b) => ({ date: b.day, startMin: b.startMin, text: `${on(b.day)} ${span(b)} ${clean(b.title)} (${names.get(b.categoryId ?? "") ?? "bez kategorii"}): ${BLOCK_STATUS[b.status]}` }));
      // Workouts are not blocks, and a day without them looks free
      const workouts = c.sport
        .filter((i) => showWorkouts || sportStatus(i, clock) !== "missed")
        .map((i) => ({ date: i.date, startMin: i.startMin, text: `${on(i.date)} ${span(i)} ${showWorkouts ? `trening „${clean(i.title)}”: ${statusText(i, clock)}` : "zajęte"}` }));
      return [...blocks, ...workouts].sort((x, y) => x.date.localeCompare(y.date) || x.startMin - y.startMin);
    }
    case "projects":
      return input.data.projects.flatMap((p) =>
        p.tasks.map((t) => {
          const state = t.status === "done" ? `zrobione${t.doneOn ? ` ${on(t.doneOn)}` : ""}` : t.status === "doing" ? "w trakcie" : "do zrobienia";
          return { date: t.due ?? t.doneOn, text: `Zadanie „${clean(t.title)}” (${clean(p.title)}): ${state}${t.due ? `, termin ${on(t.due)}` : t.status === "done" ? "" : ", bez terminu"}` };
        }),
      );
    case "sport":
      return input.data.items.map((i) => workoutRow(input.data, clock, i));
    case "sleep":
      return input.data.sleepLogs.map((n) => {
        const minutes = sleepMinutes(n.sleptAt, n.wokeAt);
        return { date: n.date, text: `Noc ${nightDates(n.date)} (pobudka ${on(n.date)}): ${n.sleptAt}–${n.wokeAt}${minutes === null ? "" : `, ${hours(minutes)}`}${n.note?.trim() ? `. Notatka: „${clean(n.note, 200)}”` : ""}` };
      });
    case "habits": {
      const { habits, checks } = input.data;
      return [...new Set(checks.map((c) => c.date))].sort().map((date) => ({ date, text: `${on(date)}, odhaczone: ${habits.filter((h) => checks.some((c) => c.date === date && c.habitId === h.id)).map((h) => clean(h.name)).join(", ")}` }));
    }
    case "learn": {
      const { courses, books } = input.data;
      return [
        ...courses.flatMap((c) => c.lessons.map((lesson, i): Row => ({ date: null, text: `Kurs „${clean(c.title)}”, lekcja ${i + 1} z ${c.lessons.length}${lesson ? ` „${clean(lesson)}”` : ""}: ${i < c.done ? "zrobiona" : "niezrobiona"}` }))),
        ...courses.flatMap((c) => c.terms.map((t): Row => ({ date: t.date, text: `Termin „${clean(t.name)}” (${clean(c.title)}): ${on(t.date)}${t.done ? ", zrobiony" : ""}` }))),
        ...books.map((b): Row => {
          const state = b.status === "read" ? `przeczytana${b.finishedOn ? ` ${on(b.finishedOn)}` : ""}${b.rating ? `, ocena ${b.rating} z 5` : ""}` : b.status === "now" ? `strona ${b.page} z ${b.pages ?? "?"}` : b.status === "drop" ? "porzucona" : "do przeczytania";
          return { date: b.finishedOn, text: `Książka „${clean(b.title)}”: ${state}` };
        }),
      ];
    }
    case "food": {
      const d = input.data;
      const index = foodIndex(d);
      return [
        ...d.entries.map((e) => {
          const value = entryValue(e, index);
          return { date: e.date, text: `${on(e.date)} ${mealOf(e.meal).label.toLowerCase()}: ${clean(value.name)}, ${macroText(value)} (${e.status === "eaten" ? "zjedzone" : e.status === "plan" ? "w planie" : "pominięte"})` };
        }),
        ...d.recipes.map((r): Row => ({ date: null, text: `Przepis „${clean(r.name)}”, porcja: ${macroText(recipeMacro(r, index.products))}. Składniki na ${r.servings === 1 ? "porcję" : `${r.servings} porcje`}: ${r.items.map((i) => `${clean(index.products.get(i.productId)?.name ?? "?")} ${Math.round(itemGrams(i, index.products))} g`).join(", ")}` })),
        ...d.products.map((p): Row => ({ date: null, text: `Produkt „${clean(p.name)}”, 100 ${p.unit}: ${macroText(p.per100)}` })),
      ];
    }
  }
}

// What the summary of a module leaves out and advice needs: the workouts after this week, the goal and own recipes
export function extraTexts(input: Extract<RowsData, { source: "sport" | "food" }>): string[] {
  if (input.source === "sport") {
    const { data: d } = input;
    const later = d.items.filter((i) => i.date > d.today && i.date <= addDays(d.today, 90)).map((i) => `${shortDay(i.date)} ${clean(i.title)}${i.distanceKm === null ? "" : `, ${formatKm(i.distanceKm)} km`}`);
    return later.length > 0 ? [`Treningi w planie od jutra: ${listed(later, 14, "; ")}.`] : [];
  }
  const { data: d } = input;
  const { goal } = goalOn(d.goals, d.today, d.weightKg);
  const { base, p, f } = dayTarget(d, d.today);
  const { products } = foodIndex(d);
  const recipes = d.recipes.map((r) => {
    const { grams, ...macro } = recipeMacro(r, products);
    return `„${clean(r.name)}” ${Math.round(grams)} g, ${Math.round(macro.kcal)} kcal, białko ${Math.round(macro.p)} g`;
  });
  return [
    `Cel w aplikacji: ${GOALS[goal].label.toLowerCase()}, ${base} kcal bez treningów${p === null ? "" : `, białko ${p} g, tłuszcz ${f} g`}. Kalorie treningu z planu dochodzą do celu dnia.`,
    // Nobody should conclude from the difference alone that this person eats badly
    `Skąd jest cel: ${d.goals.length === 0 ? "wartość domyślna aplikacji" : "wartość startowa aplikacji albo wpisana w Ustawieniach"}. Nie jest policzony z wagi ani z tego, jak się zmienia, więc może nie pasować do tej osoby.`,
    ...(recipes.length > 0 ? [`Własne przepisy (jedna porcja): ${listed(recipes, 20, "; ")}.`] : []),
  ];
}

export const ROW_SOURCES = ["calendar", "projects", "sport", "sleep", "habits", "learn", "food"] as const satisfies readonly SourceKey[];
export type RowSource = (typeof ROW_SOURCES)[number];

// Every part of the name, also in another grammatical form
function hasName(text: string, name: string): boolean {
  const line = plain(text);
  const parts = plain(name).split(/[^a-z0-9]+/).filter(Boolean);
  const stems = words(name).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  return parts.every((part) => line.includes(part)) || (stems.length > 0 && stems.every((stem) => line.includes(stem)));
}

export type Filter = { from?: IsoDate; to?: IsoDate; name?: string };
const MAX_DAYS = 62;
// Without one of the dates this many days around the other
const DEFAULT_DAYS = 30;
// loadHabitsPage reads no older nights
const NIGHTS_BACK = 60;

export function rangeOf({ from, to }: Filter, today: IsoDate): Range & { isCut: boolean } {
  const start = from ?? addDays(to ?? today, -DEFAULT_DAYS);
  const end = to ?? addDays(from ?? today, DEFAULT_DAYS);
  const last = addDays(start, MAX_DAYS);
  return end > last ? { from: start, to: last, isCut: true } : { from: start, to: end, isCut: false };
}

// rows: [] = nothing fits. notes: what the model has to know about the limits of this read
export function findRows(input: RowsData, clock: SportClock, filter: Filter): { rows: string[]; notes: string[] } {
  const { from, to, isCut } = rangeOf(filter, clock.today);
  const hasDays = Boolean(filter.from || filter.to);
  // A workout and a lesson are looked up by name in the whole history, a block only in the days that were read
  const isBounded = hasDays || input.source === "calendar";
  const nightsFrom = addDays(clock.today, -NIGHTS_BACK);
  return {
    rows: rowsOf(input, clock, { from, to })
      .filter((row) => (row.date === null ? !hasDays : !isBounded || (row.date >= from && row.date <= to)))
      .filter((row) => !filter.name || hasName(row.text, filter.name))
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))
      .map((row) => row.text),
    notes: [
      ...(isCut && hasDays ? [`Okres skrócony do ${MAX_DAYS} dni, do ${to}. O dalsze dni zapytaj osobno.`] : []),
      ...(!hasDays && isBounded ? [`Szukane tylko w dniach ${from}–${to}.`] : []),
      ...(input.source === "sleep" && (!hasDays || from < nightsFrom) ? [`Nocy sprzed ${nightsFrom} tu nie widać.`] : []),
      ...(input.source === "food" && !hasDays ? ["Posiłki szukane tylko w ostatnich tygodniach. Starsze pokaże zakres dat."] : []),
    ],
  };
}
