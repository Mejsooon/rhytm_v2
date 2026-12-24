import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { PhoneFunctions, PhoneSport } from "@/features/phone/contract";
import { isUnlimited, LIMIT_INFO } from "@/features/plan/limits";
import type { TemplateWithItems } from "@/features/sport/load-sport";
import type { CatalogItem } from "@/features/sport/library";
import { DEFAULT_REST_S, estimateMinutes, type ExerciseKind, EXERCISE_KINDS, hhmm, kindOf, parseHour, plPlural, sportStatus } from "@/features/sport/model";

import { type Clock, clockText, joined, weekdayShortOf } from "~/screens/today/words";

import { plain } from "./exercise-model";
import { type PlanDraft, planDraft } from "./form-model";
import { timer } from "./gym-model";
import { dayWord, type Sport } from "./model";

export const TEMPLATE_LIMIT = LIMIT_INFO.templates.limit;
export const MOST_SETS = 10;
const MOST_EXERCISES = 50;
const START = 1020;

export type TemplateExercise = { key: string; id: string | null; name: string; kind: ExerciseKind; setsCount: number; repsText: string; restS: number };
// `id` null: not saved yet. `key`: the same draft before and after it gets an id.
export type TemplateDraft = { key: string; id: string | null; name: string; weekdays: number[]; startMin: number; exercises: TemplateExercise[] };

let nextKey = 1;
const newKey = () => `k${nextKey++}`;

const hasLimit = ({ plan }: Pick<PhoneSport, "plan">) => plan !== null && !isUnlimited(plan);
export const isFull = (data: Pick<PhoneSport, "plan" | "templates">) => hasLimit(data) && data.templates.length >= TEMPLATE_LIMIT;

export const newTemplate = (): TemplateDraft => ({ key: newKey(), id: null, name: "", weekdays: [], startMin: START, exercises: [] });
export const templateDraft = ({ id, name, weekdays, start_time, items }: TemplateWithItems, data: PhoneSport): TemplateDraft => ({
  key: newKey(),
  id,
  name,
  weekdays,
  startMin: parseHour(start_time.slice(0, 5)) ?? START,
  exercises: items.map(({ exercise_id, exerciseName, sets_count, reps_text, rest_s }) => {
    const row = data.exercises.find((exercise) => exercise.id === exercise_id);
    return { key: newKey(), id: exercise_id, name: exerciseName, kind: row ? kindOf(row) : "wr", setsCount: sets_count, repsText: reps_text, restS: rest_s };
  }),
});

const contentOf = ({ name, weekdays, startMin, exercises }: TemplateDraft) => JSON.stringify([name.trim(), weekdays, startMin, exercises.map(({ name: exercise, setsCount, repsText, restS }) => [exercise, setsCount, repsText, restS])]);
export const isSameTemplate = (a: TemplateDraft, b: TemplateDraft) => contentOf(a) === contentOf(b);
// What is missing before it can be saved
export const missingIn = ({ name, exercises }: TemplateDraft) => (name.trim() === "" ? "Wpisz nazwę szablonu." : exercises.length === 0 ? "Dodaj przynajmniej jedno ćwiczenie." : exercises.length > MOST_EXERCISES ? `Szablon mieści ${MOST_EXERCISES} ćwiczeń.` : null);

// The server finds exercises by name, so one renamed since goes under its new name
export const templateInput = ({ id, name, weekdays, startMin, exercises }: TemplateDraft, data: PhoneSport): Parameters<PhoneFunctions["saveTemplate"]>[0] => ({
  ...(id && { id }),
  name: name.trim(),
  weekdays,
  startTime: hhmm(startMin),
  items: exercises.map(({ id: exerciseId, name: exerciseName, setsCount, repsText, restS }) => ({ exerciseName: data.exercises.find((one) => one.id === exerciseId)?.name ?? exerciseName, setsCount, repsText: repsText.trim(), restS })),
});
export const copyOf = (template: TemplateDraft): TemplateDraft => ({ ...template, id: null, name: `${template.name.slice(0, 52)} (kopia)`, weekdays: [] });

const isSame = (one: { id: string | null; name: string }, other: { id: string | null; name: string }) => (one.id !== null && one.id === other.id) || one.name.toLowerCase() === other.name.toLowerCase();
export const isInTemplate = (draft: TemplateDraft, exercise: CatalogItem) => draft.exercises.some((one) => isSame(one, exercise));
export const toggleInTemplate = (draft: TemplateDraft, exercise: CatalogItem): TemplateDraft => ({
  ...draft,
  exercises: isInTemplate(draft, exercise)
    ? draft.exercises.filter((one) => !isSame(one, exercise))
    : [...draft.exercises, { key: newKey(), id: exercise.id, name: exercise.name, kind: exercise.kind, setsCount: exercise.kind === "dist" ? 1 : 3, repsText: EXERCISE_KINDS[exercise.kind].targetStart, restS: exercise.restS ?? DEFAULT_REST_S }],
});
export const changeInTemplate = (draft: TemplateDraft, key: string, change: Partial<TemplateExercise>): TemplateDraft => ({ ...draft, exercises: draft.exercises.map((one) => (one.key === key ? { ...one, ...change } : one)) });
export function moveInTemplate(draft: TemplateDraft, key: string, to: number): TemplateDraft {
  const moved = draft.exercises.find((one) => one.key === key);
  if (!moved) return draft;
  const rest = draft.exercises.filter((one) => one !== moved);
  return { ...draft, exercises: [...rest.slice(0, to), moved, ...rest.slice(to)] };
}
// "8-10" as typed on a phone keyboard
export const targetText = (text: string) => text.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
export const goalOf = ({ repsText, kind }: Pick<TemplateExercise, "repsText" | "kind">) => repsText.trim() || EXERCISE_KINDS[kind].targetStart;

// ——— Words ———
export const setsAndTime = ({ items }: TemplateWithItems) => (items.length === 0 ? plPlural(0, "seria", "serie", "serii") : `${plPlural(items.reduce((sum, { sets_count }) => sum + sets_count, 0), "seria", "serie", "serii")}, ok. ${estimateMinutes(items)} min`);
export const templateLead = (template: TemplateWithItems, clock: Clock) =>
  joined(setsAndTime(template), template.weekdays.length > 0 && `${template.weekdays.map(weekdayShortOf).join(", ")} o ${clockText(parseHour(template.start_time.slice(0, 5)) ?? START, clock)}`);
export const itemLead = ({ sets_count, reps_text, rest_s }: TemplateWithItems["items"][number], kind: ExerciseKind) => `${sets_count} × ${goalOf({ repsText: reps_text, kind })}, przerwa ${timer(rest_s)}`;
export const countText = (data: PhoneSport) =>
  data.templates.length === 0 ? "Szablon to lista ćwiczeń, od której zaczynasz trening." : `${plPlural(data.templates.length, "szablon", "szablony", "szablonów")}${isFull(data) ? ", tyle mieści plan Free" : ""}`;

// When it is planned next, or when it was done
export function whenOf({ id }: TemplateWithItems, { visible, clock }: Sport): { text: string; isAhead: boolean } {
  const own = visible.filter(({ templateId }) => templateId === id);
  const next = own.find((item) => item.date >= clock.today && sportStatus(item, clock) === "planned");
  if (next) return { text: dayWord(next.date, clock.today), isAhead: true };
  const last = own.findLast((item) => sportStatus(item, clock) === "done");
  return { text: last ? `ostatnio ${dayWord(last.date, clock.today)}` : "nieużywany", isAhead: false };
}

export type TemplateFilter = "all" | "day" | "none";
export const findTemplates = (templates: TemplateWithItems[], text: string, filter: TemplateFilter) =>
  templates.filter(({ name, items, weekdays }) => (filter === "all" || (filter === "day") === weekdays.length > 0) && [name, ...items.map(({ exerciseName }) => exerciseName)].some((part) => plain(part).includes(plain(text))));

export const weekPlan = (templates: TemplateWithItems[], clock: Clock) =>
  Array.from({ length: 7 }, (_, i) => ({
    day: WEEKDAYS[i + 1],
    text: templates
      .filter(({ weekdays }) => weekdays.includes(i + 1))
      .map(({ name, start_time }) => `${name}, ${clockText(parseHour(start_time.slice(0, 5)) ?? START, clock)}`)
      .join(" i "),
  }));

// The nearest day of this template without it in the plan; its own time comes with its days
export function planOf(template: TemplateWithItems, sport: Sport): PlanDraft {
  const { today } = sport.clock;
  const { id, weekdays, start_time } = template;
  const isTaken = (day: IsoDate) => sport.visible.some((item) => item.templateId === id && item.date === day);
  const day = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1)).find((date) => weekdays.includes(weekdayOf(date)) && !isTaken(date)) ?? addDays(today, 1);
  const startMin = weekdays.length > 0 ? parseHour(start_time.slice(0, 5)) : null;
  return { ...planDraft(sport, { day }), step: 2, kind: "gym", templateId: id, startMin, isOwnTime: startMin !== null };
}
