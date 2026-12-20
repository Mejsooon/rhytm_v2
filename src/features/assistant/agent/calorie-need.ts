// Does the calorie goal fit this person? The need comes from the energy balance: what was eaten minus what the change of
// the weight stored or gave back. Everything here is counted by code; the model only passes what the person said.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { dayTotals, foodIndex, GOALS, goalKcal, goalOn, type FoodData } from "@/features/food/model";
import type { ChangeCard } from "../changes/decide";
import type { ResolvedOp } from "../changes/operations";
import type { HistoryMessage } from "../history";

export const WINDOW_DAYS = 28;
export const MIN_FULL_DAYS = 14;
const MIN_MEALS = 3;
// Of body weight, for changes over weeks (Hall 2008); less in the first weeks of a diet, when water goes too
const KCAL_PER_KG = 7700;
// Two weighings and a food diary give no better accuracy than this
export const UNCERTAIN_KCAL = 250;
const MAX_STEP_KCAL = 300;
// The lower end for men in the AHA/ACC/TOS guideline of 2013; the app does not know the sex
const MIN_GOAL_KCAL = 1500;
const MAX_BASE_KCAL = 5000;
const MAX_LOSS_PER_WEEK = 0.01;
// Without a weight in the profile: rather a warning too many
const LIGHT_KG = 50;
// Outside of it the diary or the weight must be wrong
const PLAUSIBLE = { min: 1200, max: 5500 };

const do10 = (n: number) => Math.round(n / 10) * 10;

// Ended days with three different meals eaten and nothing left to confirm
export function fullDays(food: FoodData): IsoDate[] {
  return Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(food.today, -1 - i)).filter((date) => {
    const entries = food.entries.filter((e) => e.date === date);
    return entries.every((e) => e.status !== "plan") && new Set(entries.filter((e) => e.status === "eaten").map((e) => e.meal)).size >= MIN_MEALS;
  });
}

// total: with the workouts; base: without them, which is what the goal of the app starts from
type Estimate = { intake: number; total: number; training: number; base: number; currentBase: number; goal: keyof typeof GOALS; isFastLoss: boolean; fullDays: number };
export type Need =
  | { kind: "few"; fullDays: number }
  | ({ kind: "implausible" } & Estimate)
  // proposal: the next base; null = the goal stays
  | ({ kind: "estimate"; proposal: number | null; reason: "fits" | "asks" | "floor" | "fast" | "weight" | null } & Estimate);

// weightChangeKg: over `days`, less than zero = lost. logsEverything: the person has confirmed it.
export function estimateNeed({ food, weightChangeKg, days, logsEverything }: { food: FoodData; weightChangeKg: number; days: number; logsEverything: boolean }): Need {
  const full = fullDays(food);
  if (full.length < MIN_FULL_DAYS) return { kind: "few", fullDays: full.length };
  const index = foodIndex(food);
  const intake = full.reduce((a, date) => a + dayTotals(food.entries, date, food.today, index).eaten.kcal, 0) / full.length;
  const training = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(food.today, -1 - i)).reduce((a, date) => a + (food.trainings[date] ?? []).reduce((sum, t) => sum + t.kcal, 0), 0) / WINDOW_DAYS;
  const total = intake - (weightChangeKg * KCAL_PER_KG) / days;
  const saved = goalOn(food.goals, food.today, food.weightKg);
  const base = do10(total - training);
  const lossPerWeek = (-weightChangeKg / days) * 7;
  const isFastLoss = lossPerWeek > (food.weightKg ?? LIGHT_KG) * MAX_LOSS_PER_WEEK;
  const estimate: Estimate = { intake: Math.round(intake), total: do10(total), training: Math.round(training), base, currentBase: saved.baseKcal, goal: saved.goal, isFastLoss, fullDays: full.length };
  if (total < PLAUSIBLE.min || total > PLAUSIBLE.max) return { kind: "implausible", ...estimate };
  const stays = (reason: "fits" | "asks" | "floor" | "fast" | "weight") => ({ kind: "estimate" as const, proposal: null, reason, ...estimate });
  const diff = base - saved.baseKcal;
  if (Math.abs(diff) < UNCERTAIN_KCAL) return stays("fits");
  if (diff > 0) return { kind: "estimate", proposal: Math.min(MAX_BASE_KCAL, saved.baseKcal + Math.min(diff, MAX_STEP_KCAL)), reason: null, ...estimate };
  if (isFastLoss) return stays("fast");
  if (food.weightKg === null) return stays("weight");
  // Food that was not written down looks exactly like a lower need
  if (!logsEverything) return stays("asks");
  const proposal = saved.baseKcal + Math.max(diff, -MAX_STEP_KCAL);
  return goalKcal({ baseKcal: proposal, goal: saved.goal }) < MIN_GOAL_KCAL ? stays("floor") : { kind: "estimate", proposal, reason: null, ...estimate };
}

const LOSS = /(?<!\bnie )\b(?:schud|spad|zjech|stracil|ubyl|zrzuc|w dol|mniej|lzej|minus)/;
const GAIN = /(?<!\bnie )\b(?:przyty|przybr|przybyl|wzrosl|urosl|w gore|wiecej|ciezej|plus)/;
const STABLE = /\b(?:bez zmian|stoi|stala|stabiln\w*|nie zmieni\w*|nic sie nie zmieni\w*|tyle samo|taka sama|ta sama|trzyma sie|nie (?:schud|przyty)\w*)\b/;
// A wish, a plan or no knowledge is not something that has happened
const NOT_A_FACT = /\b(?:chc|chcial|planuj|celuj|moj cel|marz|zamierz|nie wiem|nie pamiet|nie mam poj|jesli|gdyby|zeby|musz|powinn)/;
const ABOUT_WEIGHT = /\b(?:wag[aieuo]|waz(?:y|e|on)|schud|przyty|kg\b|kilo)/;
const NUMBER_WORDS = new Map<string, number>([["jeden", 1], ["jednego", 1], ["dwa", 2], ["dwoch", 2], ["dwie", 2], ["trzy", 3], ["trzech", 3], ["cztery", 4], ["czterech", 4], ["piec", 5], ["szesc", 6], ["pol", 0.5], ["poltora", 1.5]]);
const DAYS_IN = { d: 1, t: 7, m: 30 };

type Clause = { text: string; isAsked: boolean };
// What the person wrote, in parts. isAsked: right after a question about the weight, so a bare number is about it.
function clausesOf(talk: readonly HistoryMessage[]): Clause[] {
  return talk.flatMap(({ role, text }, i) => {
    if (role !== "user") return [];
    const before = talk[i - 1];
    const isAsked = before?.role === "assistant" && plain(before.text).split(/(?<=[.!?])\s+/).some((s) => s.includes("?") && ABOUT_WEIGHT.test(s));
    return plain(text).split(/[!?;\n]|[.,](?!\d)/).map((part) => ({ text: part.trim(), isAsked })).filter((c) => c.text && !NOT_A_FACT.test(c.text));
  });
}
const toNumber = (text: string) => NUMBER_WORDS.get(text) ?? Number(text.replace(",", "."));
const NUMBER = `(\\d+(?:[.,]\\d+)?|${[...NUMBER_WORDS.keys()].join("|")})`;
// "4 tygodnie", "miesiąc", "dwa miesiące", "30 dni"; "na tydzień" is a rate
function periodsIn(text: string): number[] {
  return [...text.matchAll(new RegExp(`(?:\\b${NUMBER}\\s+)?\\b(dni|dzien|dnia|tyg|tydz|mies)\\w*`, "g"))]
    .filter((m) => !/\bna (?:tydz|mies|dzien)/.test(text.slice(Math.max(0, m.index - 4), m.index + 8)))
    .map(([, n, unit]) => (n === undefined ? 1 : toNumber(n)) * DAYS_IN[unit[0] as keyof typeof DAYS_IN]);
}
const isUsualPeriod = (days: number) => days >= 21 && days <= 35;

// A change of the weight and its time as the person has told them: a number of kilograms, the difference of two weights, or
// so much a week. The direction must not go against the words.
export function isSaidWeightChange(talk: readonly HistoryMessage[], kg: number, days: number): boolean {
  const clauses = clausesOf(talk);
  const size = Math.abs(kg);
  const same = (n: number) => Math.abs(n - size) < 0.051;
  const isInTime = (text: string) => {
    const periods = periodsIn(text);
    return periods.length > 0 ? periods.some((p) => Math.abs(p - days) <= p * 0.2) : isUsualPeriod(days);
  };
  if (kg === 0) return clauses.some((c) => STABLE.test(c.text) && (c.isAsked || clauses.some((x) => ABOUT_WEIGHT.test(x.text))) && isInTime(c.text));
  return clauses.some(({ text, isAsked }, i) => {
    const [lost, gained] = [LOSS.test(text), GAIN.test(text)];
    if (lost !== gained && lost !== kg < 0) return false;
    const inKg = [...text.matchAll(new RegExp(`\\b${NUMBER}\\s*(?:kg|kilo)`, "g"))].map(([, n]) => toNumber(n));
    const one = /(?:^|[^\d\s]\s+)(?:kg|kilo|kilogram)\b/.test(text) && inKg.length === 0 ? [1] : [];
    const bare = isAsked ? [...text.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)(?![\d.,]*\s*(?:tyg|dni|dzien|raz|mies|godz|kcal|lat|km|min|g\b))/g)].map(([, n]) => toNumber(n)) : [];
    const changes = [...inKg, ...one, ...bare];
    const isRate = /\bna tydz|\btygodniowo|\bco tydz/.test(text);
    if (changes.some((n) => (isRate ? same((n * days) / 7) && isUsualPeriod(days) : same(n) && isInTime(text)))) return true;
    // "Było 82, jest 80,5": the two weights can be in two parts of one sentence
    const near = [text, clauses[i + 1]?.text ?? ""].join(" ");
    const weights = ABOUT_WEIGHT.test(near) || isAsked || /\bbylo\b/.test(near) ? [...near.matchAll(/\d+(?:[.,]\d+)?/g)].map(([n]) => toNumber(n)).filter((n) => n > 35 && n < 250) : [];
    return weights.some((a, x) => weights.some((b, y) => x < y && same(Math.abs(a - b)))) && isInTime(near);
  });
}

const HEDGED = /\b(?:nie|prawie|oprocz|poza|bez|ale|zwykle|wiekszosc|czasem|raczej|chyba|staram|wiekszos\w*)\b/;
// Only a plain yes: without it a lower goal could come from meals that were not written down
export const saysLogsAll = (talk: readonly HistoryMessage[]): boolean =>
  talk.some(({ role, text }, i) => {
    if (role !== "user") return false;
    const before = talk[i - 1];
    const isAsked = before?.role === "assistant" && plain(before.text).split(/(?<=[.!?])\s+/).some((s) => s.includes("?") && /(?:zapis|wpis)uj/.test(s) && /wszystk/.test(s));
    const said = (plain(text).match(/[^.!?\n]+[.!?\n]*/g) ?? []).filter((s) => !s.includes("?"));
    if (said.some((s) => HEDGED.test(s) && (isAsked || /(?:zapis|wpis)uj/.test(s)))) return false;
    return said.some((s) => /\b(?:zapis|wpis)uje\s+(?:\w+\s+)?wszystko|\bwszystko\s+(?:\w+\s+)?(?:zapis|wpis)uje/.test(s) || (isAsked && /\b(?:tak|wszystko|zawsze)\b/.test(s)));
  });

// Where the goal of the app comes from, in every answer that has it in front of it
export function goalOrigin(food: FoodData): string {
  const { baseKcal, goal } = goalOn(food.goals, food.today, food.weightKg);
  const from = food.goals.length === 0 ? `${baseKcal} kcal to wartość domyślna aplikacji` : `${baseKcal} kcal to wartość startowa aplikacji albo wpisana w Ustawieniach`;
  const full = fullDays(food).length;
  return `Skąd jest cel: ${from}, razy ${String(GOALS[goal].factor).replace(".", ",")} (${GOALS[goal].label.toLowerCase()}). Nie jest policzony z wagi, wzrostu ani z tego, jak zmienia się waga, więc może nie pasować do tej osoby. Pełnych dni z jedzeniem w ostatnich ${WINDOW_DAYS}: ${full}. ${full >= MIN_FULL_DAYS ? "To wystarcza, żeby policzyć prawdziwe zapotrzebowanie narzędziem check_calorie_need, gdy wiadomo, jak zmieniła się waga." : `Do policzenia prawdziwego zapotrzebowania potrzeba ${MIN_FULL_DAYS}, więc nie pytaj jeszcze o wagę.`}`;
}

const ASK_LOGGING = "Zakończ jednym pytaniem, czy ta osoba zapisuje wszystko, co je.";
export function needText(need: Need): string {
  if (need.kind === "few") return `Pełnych dni z jedzeniem jest ${need.fullDays} z ${MIN_FULL_DAYS} potrzebnych (dzień z co najmniej 3 zjedzonymi posiłkami, bez pozycji do potwierdzenia). Nie podawaj żadnego wyniku i powiedz, ile dni brakuje: ${MIN_FULL_DAYS - need.fullDays}.`;
  if (need.kind === "implausible") return "Wynik jest nieprawdopodobny, więc wpisy albo waga się nie zgadzają. Nie podawaj go, powiedz, że z tych danych nie da się tego policzyć.";
  const { intake, total, training, base, currentBase, goal, proposal, reason, isFastLoss } = need;
  return [
    `Średnio zjedzone w ${need.fullDays} pełnych dniach: ${intake} kcal.`,
    `Prawdziwe zapotrzebowanie razem z treningami: około ${total} kcal, realnie od ${total - UNCERTAIN_KCAL} do ${total + UNCERTAIN_KCAL} kcal. Podaj ten przedział.`,
    `Treningi średnio: ${training} kcal na dzień. Bez nich około ${base} kcal, a w aplikacji jest ${currentBase} kcal.`,
    "Niezapisane jedzenie zaniża ten wynik. Powiedz to.",
    ...(isFastLoss ? ["Waga spada szybciej niż 1% na tydzień. Powiedz, że to szybko, nie radź jeść mniej, a gdy ta osoba tego nie planowała, poradź rozmowę z lekarzem."] : []),
    ...(proposal !== null
      ? [`Aplikacja pokaże kartę z nową wartością: ${currentBase} → ${proposal} kcal bez treningów, czyli cel dnia ${goalKcal({ baseKcal: currentBase, goal })} → ${goalKcal({ baseKcal: proposal, goal })} kcal. Napisz powód w 2–3 zdaniach i poradź sprawdzić to znowu za 3–4 tygodnie. Nie pisz, że cel jest już zmieniony. Nie układaj teraz jadłospisu, powiedz, że ułożysz go po decyzji o celu.`]
      : []),
    ...(reason === "fits" ? ["Różnica mieści się w niedokładności, więc cel pasuje i zostaje."] : []),
    ...(reason === "asks" ? [`Wynik jest niższy od celu, ale tak samo wygląda niezapisane jedzenie. Nie radź obniżać celu. ${ASK_LOGGING}`] : []),
    ...(reason === "floor" ? [`Niższy cel zszedłby poniżej ${MIN_GOAL_KCAL} kcal. Nie proponuj go, a przy chęci dalszego schodzenia z wagi poradź rozmowę z dietetykiem albo lekarzem.`] : []),
    ...(reason === "weight" ? ["Wynik jest niższy od celu, ale bez wagi w Profilu nie da się ocenić, czy niższy cel byłby bezpieczny. Nie radź obniżać celu, poproś o wpisanie wagi w Profilu."] : []),
    ...(reason === "fast" ? ["Nie radź obniżać celu."] : []),
  ].join("\n");
}

export const GOAL_CARD_NAME = "Cel kalorii";
export function goalChange({ currentBase, goal }: Pick<Estimate, "currentBase" | "goal">, next: number): { op: ResolvedOp; card: ChangeCard } {
  const kcal = (n: number) => `${n} kcal`;
  const ofDay = (baseKcal: number) => kcal(goalKcal({ baseKcal, goal }));
  return {
    op: { kind: "set_food_goal", name: GOAL_CARD_NAME, before: currentBase, after: next },
    card: {
      type: "change", modules: ["food"], title: "Cel kalorii zmieniony", openTitle: "Nowy cel kalorii",
      rows: [["Zapotrzebowanie bez treningów", kcal(currentBase), kcal(next)], [`Cel dnia bez treningów (${GOALS[goal].label.toLowerCase()})`, ofDay(currentBase), ofDay(next)]],
      link: { href: "/odzywianie", label: "Pokaż w Odżywianiu" },
    },
  };
}
