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
  | ({ kind: "estimate"; proposal: number | null; reason: "fits" | "asks" | "floor" | "fast" | null } & Estimate);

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
  const isFastLoss = lossPerWeek > (food.weightKg ?? 100) * MAX_LOSS_PER_WEEK;
  const estimate: Estimate = { intake: Math.round(intake), total: do10(total), training: Math.round(training), base, currentBase: saved.baseKcal, goal: saved.goal, isFastLoss, fullDays: full.length };
  if (total < PLAUSIBLE.min || total > PLAUSIBLE.max) return { kind: "implausible", ...estimate };
  const stays = (reason: "fits" | "asks" | "floor" | "fast") => ({ kind: "estimate" as const, proposal: null, reason, ...estimate });
  const diff = base - saved.baseKcal;
  if (Math.abs(diff) < UNCERTAIN_KCAL) return stays("fits");
  if (diff > 0) return { kind: "estimate", proposal: Math.min(MAX_BASE_KCAL, saved.baseKcal + Math.min(diff, MAX_STEP_KCAL)), reason: null, ...estimate };
  if (isFastLoss) return stays("fast");
  // Food that was not written down looks exactly like a lower need
  if (!logsEverything) return stays("asks");
  const proposal = saved.baseKcal + Math.max(diff, -MAX_STEP_KCAL);
  return goalKcal({ baseKcal: proposal, goal: saved.goal }) < MIN_GOAL_KCAL ? stays("floor") : { kind: "estimate", proposal, reason: null, ...estimate };
}

const LOSS = /\b(?:schud|spad|zjech|stracil|ubyl|zrzuc|w dol|mniej|lzej|minus)/;
const GAIN = /\b(?:przyty|przybr|przybyl|wzrosl|urosl|w gore|wiecej|ciezej|plus)/;
const STABLE = /\b(?:bez zmian|stoi|stala|stabiln\w*|nie zmieni\w*|nic sie nie|tyle samo|tak samo|taka sama|ta sama|trzyma)/;
// A change the person has told: the number itself, the difference of two weights, or so much a week. The direction must
// not go against the words.
export function isSaidWeightChange(talk: readonly HistoryMessage[], kg: number, days: number): boolean {
  const text = plain(talk.filter((m) => m.role === "user").map((m) => m.text).join("\n"));
  if (kg === 0) return STABLE.test(text) || /\b0 ?kg\b/.test(text);
  if (kg < 0 ? GAIN.test(text) && !LOSS.test(text) : LOSS.test(text) && !GAIN.test(text)) return false;
  const numbers = [
    ...[...text.matchAll(/\d+(?:[.,]\d+)?/g)].map(([n]) => Number(n.replace(",", "."))),
    ...(/\bpol (?:kg|kilo)/.test(text) ? [0.5] : []),
    ...(/\bpoltora\b/.test(text) ? [1.5] : []),
    ...(/(?<!\d |pol |poltora )\b(?:kilogram|kilo|kg)\b/.test(text) ? [1] : []),
  ];
  const size = Math.abs(kg);
  const same = (n: number) => Math.abs(n - size) < 0.051;
  return numbers.some((n, i) => same(n) || same((n * days) / 7) || numbers.some((m, j) => i !== j && n > 30 && m > 30 && same(Math.abs(n - m))));
}

// "Tak" counts only right after the question about it
export const saysLogsAll = (talk: readonly HistoryMessage[]): boolean =>
  talk.some(({ role, text }, i) => {
    if (role !== "user") return false;
    const words = plain(text);
    if (/\b(?:zapisuje|wpisuje)\s+(?:\w+\s+)?wszystko|\bwszystko\s+(?:\w+\s+)?(?:zapisuje|wpisuje)/.test(words) && !/\bnie\s+(?:zapisuje|wpisuje|wszystko)/.test(words)) return true;
    const before = talk[i - 1];
    return before?.role === "assistant" && /(?:zapis|wpis)\w*[^.?!]*\?/.test(plain(before.text)) && /(?:^|[\s,.])(?:tak|wszystko|zawsze)\b/.test(words) && !/\bnie\b/.test(words);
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
