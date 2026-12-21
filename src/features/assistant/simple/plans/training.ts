// Four weeks of running or gym as the agent drafted them. Code checks the load against the last four weeks and counts
// the weights; problems go back to the agent as texts.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { SportData } from "@/features/sport/load-sport";
import { firstReps, formatPace, kindOf, plPlural, sportStatus, type RunKind, type SportItem } from "@/features/sport/model";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { clean } from "../../context/facts";
import { TRAINING_DAYS, type TrainingForm, type TrainingItem } from "../../changes/plan";
import { minuteOf, quoted } from "../../changes/planned-change";
import type { Busy, TargetList } from "../../changes/targets";
import { lastWeights, weeklyWeights } from "./gym-weights";
import { withOthers } from "./other-slot";
import { horizonProblems, overlapProblems, readSlot, slotProblems, startSchema, type Built } from "./week";

export const trainingSchema = z.object({
  sport: z.enum(["run", "gym"]),
  from: isoDateSchema.describe("Pierwszy dzień z 28, RRRR-MM-DD"),
  pain: z.enum(["none", "some", "unknown"]).describe("Czy coś boli: none tylko po jasnej odpowiedzi, że nie"),
  weeks: z
    .array(
      z.object({
        workouts: z
          .array(
            z.object({
              date: isoDateSchema,
              start: startSchema,
              km: z.number().min(1).max(100).nullish().describe("Tylko bieg"),
              kind: z.enum(["easy", "tempo", "intervals", "long"]).nullish().describe("Tylko bieg"),
              template: z.string().max(10).nullish().describe("Tylko siłownia: numer szablonu z odczytu, np. G1"),
              note: z.string().max(80).nullish().describe("Tylko bieg: krótko, jak biec"),
            }),
          )
          .min(1)
          .max(5),
      }),
    )
    .length(4),
});
export type TrainingInput = z.infer<typeof trainingSchema>;

type RunItem = Extract<TrainingItem, { run: unknown }>;
type GymItem = Extract<TrainingItem, { gym: unknown }>;
// weekOf: 0–3. recent: done in the last 28 days. sessions: all of this sport but the missed ones, which are no load.
type History = { weekOf: (date: IsoDate) => number | undefined; recent: SportItem[]; sessions: SportItem[] };
// The checks also set the texts and the load of the items
type Checked = Pick<TrainingForm, "unit" | "fixed" | "weights"> & { problems: string[]; lines: string[] };

const RUN_NAME: Record<Exclude<RunKind, "race">, string> = { easy: "Bieg spokojny", tempo: "Bieg tempowy", intervals: "Interwały", long: "Długi bieg" };
const DEFAULT_PACE_S = 420;
// Below this many runs in 28 days there is nothing to grow from
const MIN_RUNS = 3;
// Everybody may plan this many gym workouts a week
const MIN_WORKOUTS = 3;
const FIRST_WEEK = { sum: 10, longest: 4 };
const WEEKS = [0, 1, 2, 3];

const round = (n: number) => Math.round(n * 10) / 10;
const total = (list: number[]) => round(list.reduce((a, b) => a + b, 0));
const most = (list: number[]) => Math.max(0, ...list);
const kmText = (n: number) => `${formatNumber(n)} km`;
// Weights have up to two decimals
const kgText = (n: number) => String(n).replace(".", ",");
const workoutsText = (n: number) => plPlural(n, "trening", "treningi", "treningów");
// Down to what the texts show
const limit = (n: number) => Math.floor(n * 10 + 1e-6) / 10;
const grown = (before: number, extra: number) => Math.max(before * 1.1, before + extra);

const templateIdOf = (item: TrainingItem) => ("gym" in item ? item.gym.templateId : null);
// Busy key of the template's own day, which the plan replaces
const ownDay = (item: TrainingItem) => `t:${templateIdOf(item)}:${item.slots[0].date}`;
// Planned for that day and moved away counts too: a template has one place per day
const isThere = (sessions: SportItem[], templateId: string, date: IsoDate) => sessions.some((i) => i.templateId === templateId && (i.date === date || i.templateDate === date));

function medianPace(runs: SportItem[]): number {
  const paces = runs.flatMap((i) => (i.durationS ? [i.durationS / i.distanceKm!] : [])).sort((a, b) => a - b);
  const middle = paces.length / 2;
  return paces.length === 0 ? DEFAULT_PACE_S : (paces[Math.ceil(middle - 0.5)] + paces[Math.floor(middle - 0.5)]) / 2;
}

function compared(now: number, longest: number, what: string): string {
  const before = round(longest);
  return now === before ? `tyle, ile ${what}` : `${kmText(Math.abs(now - before))} ${now > before ? "dalej" : "krócej"} niż ${what}`;
}

function checkRuns(items: RunItem[], pastRuns: SportItem[], { weekOf, sessions }: History): Checked {
  const problems: string[] = [];
  const pastKm = pastRuns.map((i) => i.distanceKm!);
  const weeks = WEEKS.map((n) => {
    const old = sessions.filter((i) => weekOf(i.date) === n);
    const there = old.map((i) => i.distanceKm ?? 0);
    const added = items.filter((i) => i.week === n + 1).map((i) => i.load);
    return { old, fixed: total(there), added: most(added), sum: total([...there, ...added]), longest: most([...there, ...added]) };
  });
  const tooLong: string[] = [];
  // The next week grows from what was allowed, not from a planned run that is too long
  let base = most(pastKm);
  weeks.forEach(({ old, fixed, added, sum, longest }, n) => {
    const before = n === 0 ? { sum: pastKm.reduce((a, b) => a + b, 0) / 4, longest: base } : weeks[n - 1];
    const isStart = n === 0 && pastKm.length < MIN_RUNS;
    const maxSum = limit(isStart ? FIRST_WEEK.sum : n === 3 ? before.sum * 0.85 : grown(before.sum, 2));
    const maxLongest = limit(isStart ? FIRST_WEEK.longest : grown(base, 1));
    base = Math.min(longest, maxLongest);
    tooLong.push(...old.filter((i) => i.planned && (i.distanceKm ?? 0) > maxLongest).map((i) => `Bieg ${shortDay(i.date)}, który już jest w planie, ma ${kmText(i.distanceKm!)}: jest dłuższy, niż radzimy (najwyżej ${kmText(maxLongest)}). Wspomnij o tym.`));
    if (fixed >= maxSum) problems.push(`Tydzień ${n + 1}: już zaplanowane biegi mają razem ${kmText(fixed)}, a może być najwyżej ${kmText(maxSum)}, więc nie ma miejsca na nowe. Skracanie nowych nie pomoże: powiedz to i zaproponuj zmianę tamtych biegów.`);
    else if (sum > maxSum) problems.push(`Tydzień ${n + 1}: razem ${kmText(sum)}, a może być najwyżej ${kmText(maxSum)}${fixed > 0 ? `, z czego ${kmText(fixed)} to biegi, które już są w planie` : ""}.`);
    if (added > maxLongest) problems.push(`Tydzień ${n + 1}: bieg ${kmText(added)} jest za długi, może mieć najwyżej ${kmText(maxLongest)}.`);
    for (const item of items.filter((i) => i.week === n + 1 && i.run.runKind === "long")) {
      if (n === 3) item.detail = "lżejszy tydzień, żeby odpocząć";
      else if (before.longest > 0) item.detail = compared(item.load, before.longest, n === 0 ? "Twój najdłuższy bieg" : "tydzień wcześniej");
    }
  });
  const hurt = pastRuns.filter((i) => i.feeling === "pain").map((i) => shortDay(i.date));
  return {
    problems,
    unit: "km",
    fixed: weeks.map((w) => w.fixed),
    lines: [
      ...weeks.map((w, n) => `Tydzień ${n + 1}: razem ${kmText(w.sum)}, najdłuższy bieg ${kmText(w.longest)}${w.fixed > 0 ? `, w tym ${kmText(w.fixed)} było już w planie` : ""}.`),
      `Czas biegów policzony z tempa ${formatPace(medianPace(pastRuns))} min/km.`,
      ...tooLong,
      ...(hurt.length > 0 ? [`Przy niedawnym biegu (${hurt.join(", ")}) zapisano, że coś bolało. Wspomnij o tym.`] : []),
    ],
  };
}

function checkGym(items: GymItem[], sport: SportData, busy: Busy[], { weekOf, recent, sessions }: History): Checked {
  const problems: string[] = [];
  const weeklyKg = new Map([...lastWeights(sport)].map(([id, kg]) => [id, weeklyWeights(kg)]));
  // The added weight of a bodyweight exercise
  const added = new Set(sport.exercises.filter((e) => kindOf(e) === "wbw").map((e) => e.id));
  const templateOf = (id: string) => sport.templates.find((t) => t.id === id);
  // An exercise repeated in a template is saved once
  const exercisesOf = (id: string) => (templateOf(id)?.items ?? []).filter((x, i, all) => all.findIndex((y) => y.exercise_id === x.exercise_id) === i);
  const volume = (id: string, n: number) => Math.round(exercisesOf(id).reduce((sum, x) => sum + (weeklyKg.get(x.exercise_id)?.[n] ?? 0) * x.sets_count * (firstReps(x.reps_text) ?? 0), 0));

  const seen = new Set<string>();
  for (const item of items) {
    const { date } = item.slots[0];
    const weekdays = templateOf(item.gym.templateId)?.weekdays ?? [];
    const label = `${quoted(item.name)}, ${shortDay(date)}`;
    if (weekdays.length > 0 && !weekdays.includes(weekdayOf(date))) problems.push(`${label}: ten szablon ma stałe dni (${weekdays.map((x) => WEEKDAYS_SHORT[x]).join(", ")}). Zostaw go w tych dniach.`);
    if (isThere(sessions, item.gym.templateId, date)) problems.push(`${label}: ten trening ma już na ten dzień swój wpis albo został z niego przeniesiony. Pomiń ten dzień.`);
    if (seen.has(ownDay(item))) problems.push(`${label}: ten szablon jest tego dnia dwa razy.`);
    seen.add(ownDay(item));
  }

  // The template days of SportData end with the shown month, the busy time goes to the horizon
  const occurrences = busy.filter((b) => b.key.startsWith("t:") && !seen.has(b.key)).map((b) => ({ date: b.date, templateId: b.key.split(":")[1] }));
  const others = WEEKS.map((n) => [...sessions, ...occurrences].filter((i) => weekOf(i.date) === n));
  const counts = WEEKS.map((n) => others[n].length + items.filter((i) => i.week === n + 1).length);
  const maxCount = Math.max(Math.ceil(recent.length / 4), sport.templates.flatMap((t) => t.weekdays).length, MIN_WORKOUTS - 1) + 1;
  counts.forEach((count, n) => {
    if (count > maxCount) problems.push(`Tydzień ${n + 1}: razem ${workoutsText(count)}, a może być najwyżej ${maxCount}${others[n].length > 0 ? `, z czego ${others[n].length} już jest w planie` : ""}.`);
  });

  const unit = items.some((i) => volume(i.gym.templateId, i.week - 1) > 0) ? "kg" : "sets";
  const load = (id: string, n: number) => (unit === "kg" ? volume(id, n) : exercisesOf(id).reduce((sum, x) => sum + x.sets_count, 0));
  for (const item of items) {
    const n = item.week - 1;
    const exercises = exercisesOf(item.gym.templateId);
    const weighted = exercises.filter((x) => weeklyKg.has(x.exercise_id));
    item.load = load(item.gym.templateId, n);
    item.detail = (weighted.length > 0 ? weighted : exercises)
      .slice(0, 3)
      .map(({ exercise_id: id, exerciseName }) => [clean(exerciseName), ...(weeklyKg.has(id) ? [`${added.has(id) ? "+" : ""}${kgText(weeklyKg.get(id)![n])} kg`] : [])].join(" "))
      .join(", ");
  }
  const used = [...new Set(items.map((i) => i.gym.templateId))];
  const names = new Map(used.flatMap(exercisesOf).map((x) => [x.exercise_id, clean(x.exerciseName)]));
  return {
    problems,
    unit,
    // What the plan leaves alone is counted with the last weights
    fixed: others.map((list) => list.reduce((sum, i) => sum + (i.templateId ? load(i.templateId, 0) : 0), 0)),
    weights: Object.fromEntries(used.map((id) => [id, Object.fromEntries(exercisesOf(id).flatMap(({ exercise_id: x }) => (weeklyKg.has(x) ? [[x, weeklyKg.get(x)!]] : [])))])),
    lines: [
      ...counts.map((count, n) => `Tydzień ${n + 1}: ${workoutsText(count)}${others[n].length > 0 ? `, w tym ${others[n].length} już w planie` : ""}.`),
      ...[...names].map(([id, name]) => `${name}: ${weeklyKg.has(id) ? `${weeklyKg.get(id)!.map(kgText).join(", ")} kg w kolejnych tygodniach` : "bez ciężaru, bo nie ma go w historii"}.`),
    ],
  };
}

export function buildTraining(input: TrainingInput, sport: SportData, list: TargetList): Built<TrainingForm> {
  if (input.pain === "some") return { problems: ["Coś boli, więc nie ma planu treningu. Powiedz to i odeślij do lekarza albo fizjoterapeuty."] };
  if (input.pain === "unknown") return { problems: ["Najpierw zapytaj, czy coś boli. Bez jasnej odpowiedzi nie ma planu."] };
  const { clock, busy } = list;
  const templates = list.targets.filter((t) => t.type === "template");
  if (input.sport === "gym" && templates.length === 0) return { problems: ["Nie ma żadnego szablonu siłowni. Powiedz to i zaproponuj, że najpierw ułożysz szablon."] };

  const { from } = input;
  const daysOf = (n: number) => Array.from({ length: 7 }, (_, i) => addDays(from, 7 * n + i));
  const ofSport = sport.items.filter((i) => i.sessionId !== null && i.kind === input.sport);
  const history: History = {
    weekOf: (date) => WEEKS.find((n) => daysOf(n).includes(date)),
    recent: ofSport.filter((i) => !i.planned && i.date > addDays(clock.today, -TRAINING_DAYS) && i.date <= clock.today),
    sessions: ofSport.filter((i) => sportStatus(i, clock) !== "missed"),
  };
  const pastRuns = history.recent.filter((i) => i.distanceKm);
  const paceS = medianPace(pastRuns);
  const problems = horizonProblems(addDays(from, TRAINING_DAYS - 1), clock);

  const items = input.weeks.flatMap(({ workouts }, n) =>
    workouts.flatMap((w): TrainingItem[] => {
      const where = `Tydzień ${n + 1}, ${shortDay(w.date)}`;
      const week = n + 1;
      if (history.weekOf(w.date) !== n) problems.push(`${where}: ${w.date} jest poza tygodniem ${week} (${daysOf(n)[0]}–${daysOf(n)[6]}).`);
      if (input.sport === "gym") {
        const template = templates.find((t) => t.id === w.template);
        if (template) return [{ name: template.name, detail: "", slots: [readSlot(w.date, w.start, template.durationMin)], week, load: 0, gym: { templateId: template.templateId } }];
        problems.push(`${where}: nie ma szablonu o numerze ${w.template ?? "(brak)"}. Numery są w wyniku read.`);
        return [];
      }
      if (!w.km) {
        problems.push(`${where}: podaj, ile kilometrów ma bieg.`);
        return [];
      }
      const [km, runKind] = [round(w.km), w.kind ?? "easy"];
      const durationMin = Math.ceil(round((km * paceS) / 60) / 5) * 5;
      return [{ name: RUN_NAME[runKind], detail: w.note ? clean(w.note) : "", slots: [readSlot(w.date, w.start, durationMin)], week, load: km, run: { km, runKind } }];
    }),
  );
  for (const item of items) problems.push(...slotProblems(`${quoted(item.name)}, ${shortDay(item.slots[0].date)}`, item.slots[0], list, new Set([ownDay(item)])));
  problems.push(...overlapProblems(items));
  const { problems: loadProblems, lines, ...load } =
    input.sport === "run" ? checkRuns(items.filter((i) => "run" in i), pastRuns, history) : checkGym(items.filter((i) => "gym" in i), sport, busy, history);
  problems.push(...loadProblems);
  if (problems.length > 0) return { problems: [...new Set(problems)] };

  const sorted = [...items].sort((a, b) => minuteOf(a.slots[0]) - minuteOf(b.slots[0]));
  const workoutDays = new Set([...busy.filter((b) => b.source === "sport"), ...items.map((i) => i.slots[0])].map((s) => s.date));
  const form: TrainingForm = {
    kind: "training",
    sport: input.sport,
    from,
    ...load,
    items: withOthers(sorted, busy, (item, seconds) => {
      const id = templateIdOf(item);
      // A template with days of its own stays on its day
      const hasDays = id !== null && sport.templates.some((t) => t.id === id && t.weekdays.length > 0);
      const isFree = (date: IsoDate) => !workoutDays.has(date) && seconds.every((s) => s.date !== date) && (id === null || !isThere(history.sessions, id, date));
      return { now: clock, own: busy.find((b) => b.key === ownDay(item)), days: hasDays ? [] : daysOf(item.week - 1).filter(isFree) };
    }),
  };
  const single = form.items.filter((i) => i.slots.length < 2).map((i) => `${quoted(i.name)} ${shortDay(i.slots[0].date)}`);
  return { form, text: [...lines, single.length > 0 ? `Bez drugiego terminu: ${single.join(", ")}.` : "Każdy trening ma drugi termin do zamiany."].join("\n") };
}
