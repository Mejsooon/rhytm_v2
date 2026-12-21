// Week plan: grid days, readout, week macro with hints and the amount step (CMNutritionPlan)
import type { IsoDate } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import type { Kpi } from "@/components/kpi-row";
import { plPlural } from "@/features/sport/model";
import { dec, fmt, MACRO_COLORS } from "./food-ui";
import {
  dayTarget,
  dayTotals,
  GOALS,
  goalOn,
  mealEntries,
  MEALS,
  weekDays,
  type DayTarget,
  type DayTotals,
  type Entry,
  type FoodData,
  type FoodIndex,
  type Meal,
  type Product,
  type Training,
} from "./model";
import type { ShoppingRow } from "./shopping";

// [short name, when, "… pusty"], index = weekdayOf
const DAYS = [
  ["", "", ""],
  ["pn", "w poniedziałek", "pusty"],
  ["wt", "we wtorek", "pusty"],
  ["śr", "w środę", "pusta"],
  ["czw", "w czwartek", "pusty"],
  ["pt", "w piątek", "pusty"],
  ["sob", "w sobotę", "pusta"],
  ["nd", "w niedzielę", "pusta"],
] as const;
export const dayShort = (d: IsoDate) => DAYS[weekdayOf(d)][0];
// 17.11
export const dm = (d: IsoDate) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;
// wt 17.11
export const dayDate = (d: IsoDate) => `${dayShort(d)} ${dm(d)}`;
// Last day of the week: Sunday, or Saturday when the week starts on Sunday
export const lastDay = (weekStart: "mon" | "sun") => (weekStart === "mon" ? { name: "Niedziela", gen: "niedzieli" } : { name: "Sobota", gen: "soboty" });
// 16–22.11, across months 30.11–6.12
export const weekRange = (d: Pick<FoodData, "today" | "weekStart">, week: number): string => {
  const days = weekDays(d.today, d.weekStart, week);
  return `${days[0].slice(0, 7) === days[6].slice(0, 7) ? Number(days[0].slice(8)) : dm(days[0])}–${dm(days[6])}`;
};

// Within ±10% of the need; a solid color and two for striping the plan
export type Tone = "ok" | "lo" | "hi";
export const toneOf = (kcal: number, need: number): Tone => (kcal > need * 1.1 ? "hi" : kcal < need * 0.9 ? "lo" : "ok");
export const TONES: Record<Tone | "wait", [solid: string, stripe: string, background: string]> = {
  ok: ["#3f7350", "#9fc1a8", "#dbe8de"],
  lo: ["#c2410c", "#eca57c", "#fbe3d3"],
  hi: ["#b42318", "#e98f86", "#fadad6"],
  wait: ["#71717a", "#a1a1aa", "#e4e4e7"],
};

export type PlanDay = { date: IsoDate; totals: DayTotals; target: DayTarget; trainings: Training[]; missingMeals: Meal[]; empty: boolean };
export function planDays(d: FoodData, index: FoodIndex): PlanDay[] {
  return weekDays(d.today, d.weekStart, d.week).map((date) => {
    const missingMeals = MEALS.filter((m) => !mealEntries(d.entries, date, m.key).length).map((m) => m.key);
    return { date, totals: dayTotals(d.entries, date, d.today, index), target: dayTarget(d, date), trainings: d.trainings[date] ?? [], missingMeals, empty: missingMeals.length === MEALS.length };
  });
}

// Averages over days with a plan; a day with an unconfirmed meal waits outside the average. Without such days the need
// is from the whole week.
export type WeekAverage = { days: number; kcal: number; p: number; f: number; c: number; need: number; base: number; training: number; goal: { p: number; f: number; c: number; baseC: number } | null };
export function weekAverage(days: PlanDay[]): WeekAverage {
  const counted = days.filter((x) => x.totals.count > 0 && !x.totals.pending.length);
  const forTarget = counted.length ? counted : days;
  const average = (list: PlanDay[], v: (x: PlanDay) => number) => list.reduce((a, x) => a + v(x), 0) / (list.length || 1);
  return {
    days: counted.length,
    kcal: average(counted, (x) => x.totals.total.kcal),
    p: average(counted, (x) => x.totals.total.p),
    f: average(counted, (x) => x.totals.total.f),
    c: average(counted, (x) => x.totals.total.c),
    need: average(forTarget, (x) => x.target.kcal),
    base: average(forTarget, (x) => x.target.base),
    training: average(forTarget, (x) => x.target.training),
    goal: forTarget.some((x) => x.target.p === null)
      ? null
      : { p: average(forTarget, (x) => x.target.p!), f: average(forTarget, (x) => x.target.f!), c: average(forTarget, (x) => x.target.c!), baseC: average(forTarget, (x) => x.target.baseC!) },
  };
}

const percent = (v: number, goal: number) => (goal > 0 ? Math.round((v / goal) * 100) : 0);
export const items = (n: number) => plPlural(n, "pozycja", "pozycje", "pozycji");

// Four numbers above the grid
export function planReadout(d: FoodData, days: PlanDay[], rows: ShoppingRow[], periodText: string): Kpi[] {
  const avg = weekAverage(days);
  const incomplete = days.filter((x) => !x.totals.full);
  const waiting = days.filter((x) => x.totals.pending.length).length;
  const atHomeCount = rows.filter((r) => r.atHome).length;
  const toBuy = rows.length - atHomeCount;
  const bought = rows.filter((r) => !r.atHome && r.done).length;
  const isEmpty = days.every((x) => x.empty);
  return [
    {
      name: "Zaplanowane dni",
      value: `${7 - incomplete.length} z 7`,
      text: isEmpty ? "tydzień jest pusty" : incomplete.length ? `${incomplete.length === 1 ? "niepełny" : "niepełne"}: ${incomplete.map((x) => dayShort(x.date)).join(", ")}` : "cały tydzień pełny",
      tip: {
        rows: incomplete.map((x) => [dayShort(x.date), x.empty ? DAYS[weekdayOf(x.date)][2] : `bez ${x.missingMeals.map((m) => MEALS.find((y) => y.key === m)!.gen).join(", ")}`]),
        note: "Dzień jest zaplanowany, gdy ma śniadanie, obiad, przekąskę i kolację.",
      },
    },
    {
      name: "Średnio kalorii dziennie",
      value: avg.days ? `${fmt(avg.kcal)} kcal` : "—",
      text: avg.days ? `${percent(avg.kcal, avg.need)}% zapotrzebowania` : "brak dni z planem",
      tip: {
        rows: [["Dni z planem", String(avg.days)], ["Zapotrzebowanie", `${fmt(avg.need)} kcal`], ...(waiting ? [["Czeka na potwierdzenie", String(waiting)] as [string, string]] : [])],
        note: `Plan ze zjedzonym podzielony przez dni z planem. Zapotrzebowanie to ${fmt(avg.base)} kcal i trening danego dnia.`,
      },
    },
    {
      name: "Średnio białka dziennie",
      value: avg.days ? `${fmt(avg.p)} g` : "—",
      text: avg.goal ? `cel ${fmt(avg.goal.p)} g` : "podaj wagę w Profilu",
      tip: { rows: [["Profil", GOALS[goalOn(d.goals, days[6].date, d.weightKg).goal].label.toLowerCase()]], note: "Średnie białko z dni z planem." },
    },
    {
      name: "Lista zakupów",
      value: plPlural(rows.length, "pozycja", "pozycje", "pozycji"),
      text: !rows.length ? "nic do kupienia" : bought ? `kupione ${bought} z ${toBuy}` : atHomeCount ? `${atHomeCount} masz już w domu` : `do kupienia ${toBuy}`,
      tip: {
        rows: [
          ["Zakres", periodText],
          ["Do kupienia", String(toBuy)],
        ],
        note: "Składniki zaplanowanych, jeszcze niezjedzonych posiłków.",
      },
    },
  ];
}

// Rows of the "Makro tygodnia" card; goal null = the goal waits for a weight
export function macroRows(avg: WeekAverage): { label: string; value: string; goal: string | null; unit: string; pct: number; color: string; square: string; note: string }[] {
  const row = (label: string, v: number, goal: number | undefined, color: string, suffix = "% celu") => {
    const pct = goal === undefined ? 0 : percent(v, goal);
    return { label, value: fmt(v), goal: goal === undefined ? null : fmt(goal), unit: "g", pct, color, square: color, note: goal === undefined ? "podaj wagę w Profilu, a policzymy cel" : `${pct}${suffix}` };
  };
  const g = avg.goal;
  return [
    { ...row("Kcal", avg.kcal, avg.need, TONES[toneOf(avg.kcal, avg.need)][0], `% · podstawa ${fmt(avg.base)} + średnio ${fmt(avg.training)} z treningów`), unit: "kcal", square: "#18181b" },
    row("Białko", avg.p, g?.p, MACRO_COLORS.p),
    row("Tłuszcz", avg.f, g?.f, MACRO_COLORS.f),
    row("Węglowodany", avg.c, g?.c, MACRO_COLORS.c, `% · cel ${fmt(g?.baseC ?? 0)} g + 1 g na 4 kcal z treningu`),
  ];
}

// Hints under the macro; warn = orange square
export function weekComments(d: Pick<FoodData, "today" | "week">, days: PlanDay[]): { warn: boolean; text: string }[] {
  const avg = weekAverage(days);
  if (!avg.days) return [{ warn: false, text: d.week < 0 ? "W tym tygodniu nie było planu." : "Zaplanuj posiłki, a policzymy makro tygodnia." }];
  const ahead = days.filter((x) => x.date >= d.today && x.totals.count > 0);
  const result: { warn: boolean; text: string }[] = [];
  if (avg.goal) {
    const pct = percent(avg.p, avg.goal.p);
    const lowest = [...ahead].sort((a, b) => a.totals.total.p - b.totals.total.p)[0];
    const tooLow = lowest && lowest.totals.total.p < (lowest.target.p ?? 0);
    result.push({ warn: pct < 95, text: `Białko ${pct}% celu.${tooLow ? ` Najmniej ${DAYS[weekdayOf(lowest.date)][1]} (${fmt(lowest.totals.total.p)} g) — dodaj skyr albo shake.` : ""}` });
  }
  const missing = ahead.filter((x) => x.target.training > 0 && toneOf(x.totals.total.kcal, x.target.kcal) === "lo");
  if (missing.length)
    result.push({ warn: true, text: `W dni treningowe brakuje kcal (${missing.map((x) => `${dayShort(x.date)} −${fmt(x.target.kcal - x.totals.total.kcal)}`).join(", ")}). Dołóż węgle: ryż, płatki albo banana.` });
  const waiting = days.filter((x) => x.totals.pending.length);
  if (waiting.length) {
    const single = waiting.reduce((a, x) => a + x.totals.pending.length, 0) === 1;
    result.push({ warn: false, text: `Bez ${waiting.map((x) => dayDate(x.date)).join(", ")} w średnich, bo ${single ? "jeden posiłek czeka" : "są posiłki"} na potwierdzenie.` });
  }
  return result;
}

// Amount after clicking − or +: half a serving, half a measure or 10 g; null = out of range
export function stepAmount(e: Pick<Entry, "recipeId" | "qty" | "measureQty">, p: Product | undefined, direction: 1 | -1): { qty: number; measureQty: number | null } | null {
  if (e.recipeId) {
    const qty = e.qty + 0.5 * direction;
    return qty >= 0.5 && qty <= 10 ? { qty, measureQty: null } : null;
  }
  const measureWeight = e.measureQty !== null && p?.weight ? p.weight : null;
  const measureQty = measureWeight ? Math.round((e.measureQty! + 0.5 * direction) * 100) / 100 : null;
  const qty = measureWeight ? measureQty! * measureWeight : e.qty + 10 * direction;
  return qty >= 1 && qty <= 2000 ? { qty, measureQty } : null;
}

export const times = (qty: number) => `×${dec(qty)}`;
