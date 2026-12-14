// Plan tygodnia: dni siatki, odczyt, makro tygodnia z podpowiedziami i krok ilości (CMNutritionPlan)
import type { IsoDate } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import type { Readout } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { dec, fmt, MAKRO } from "./food-ui";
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

// [skrót, kiedy, „… pusty”], indeks = weekdayOf
const DNI = [
  ["", "", ""],
  ["pn", "w poniedziałek", "pusty"],
  ["wt", "we wtorek", "pusty"],
  ["śr", "w środę", "pusta"],
  ["czw", "w czwartek", "pusty"],
  ["pt", "w piątek", "pusty"],
  ["sob", "w sobotę", "pusta"],
  ["nd", "w niedzielę", "pusta"],
] as const;
export const dayShort = (d: IsoDate) => DNI[weekdayOf(d)][0];
// 17.11
export const dm = (d: IsoDate) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;
// wt 17.11
export const dayDate = (d: IsoDate) => `${dayShort(d)} ${dm(d)}`;
// Ostatni dzień tygodnia: niedziela, a przy tygodniu od niedzieli sobota
export const lastDay = (weekStart: "mon" | "sun") => (weekStart === "mon" ? { name: "Niedziela", gen: "niedzieli" } : { name: "Sobota", gen: "soboty" });
// 16–22.11, na przełomie miesięcy 30.11–6.12
export const weekRange = (d: Pick<FoodData, "today" | "weekStart">, week: number): string => {
  const dni = weekDays(d.today, d.weekStart, week);
  return `${dni[0].slice(0, 7) === dni[6].slice(0, 7) ? Number(dni[0].slice(8)) : dm(dni[0])}–${dm(dni[6])}`;
};
const slowo = (n: number, a: string, b: string, c: string) => plPlural(n, a, b, c).slice(String(n).length + 1);

// W normie ±10% zapotrzebowania; kolor pełny i dwa do kreskowania planu
export type Tone = "ok" | "lo" | "hi";
export const toneOf = (kcal: number, need: number): Tone => (kcal > need * 1.1 ? "hi" : kcal < need * 0.9 ? "lo" : "ok");
export const TONES: Record<Tone | "wait", [pelny: string, kreska: string, tlo: string]> = {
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

// Średnie z dni z planem; dzień z niepotwierdzonym posiłkiem czeka poza średnią. Bez takich dni zapotrzebowanie jest z całego tygodnia.
export type WeekAverage = { days: number; kcal: number; p: number; f: number; c: number; need: number; base: number; training: number; goal: { p: number; f: number; c: number; baseC: number } | null };
export function weekAverage(days: PlanDay[]): WeekAverage {
  const licza = days.filter((x) => x.totals.count > 0 && !x.totals.pending.length);
  const zCelem = licza.length ? licza : days;
  const srednia = (lista: PlanDay[], v: (x: PlanDay) => number) => lista.reduce((a, x) => a + v(x), 0) / (lista.length || 1);
  return {
    days: licza.length,
    kcal: srednia(licza, (x) => x.totals.total.kcal),
    p: srednia(licza, (x) => x.totals.total.p),
    f: srednia(licza, (x) => x.totals.total.f),
    c: srednia(licza, (x) => x.totals.total.c),
    need: srednia(zCelem, (x) => x.target.kcal),
    base: srednia(zCelem, (x) => x.target.base),
    training: srednia(zCelem, (x) => x.target.training),
    goal: zCelem.some((x) => x.target.p === null)
      ? null
      : { p: srednia(zCelem, (x) => x.target.p!), f: srednia(zCelem, (x) => x.target.f!), c: srednia(zCelem, (x) => x.target.c!), baseC: srednia(zCelem, (x) => x.target.baseC!) },
  };
}

const procent = (v: number, cel: number) => (cel > 0 ? Math.round((v / cel) * 100) : 0);
const zDni = (n: number) => plPlural(n, "dnia", "dni", "dni");
export const items = (n: number) => plPlural(n, "pozycja", "pozycje", "pozycji");

// Sześć liczb nad siatką
export function planReadout(d: FoodData, index: FoodIndex, days: PlanDay[], rows: ShoppingRow[], periodText: string): Readout[] {
  const sr = weekAverage(days);
  const niepelne = days.filter((x) => !x.totals.full);
  const czekaja = days.filter((x) => x.totals.pending.length).length;
  const treningi = days.flatMap((x) => x.trainings);
  const zrobione = treningi.filter((t) => t.status === "done").length;
  const wDomu = rows.filter((r) => r.atHome).length;
  const kupione = rows.filter((r) => !r.atHome && r.done).length;
  const ile = new Map<string, number>();
  const daty = new Set(days.map((x) => x.date));
  for (const e of d.entries) {
    if (!e.recipeId || !daty.has(e.date) || e.status === "skipped" || (d.week >= 0 && (e.status === "eaten" || e.date < d.today))) continue;
    ile.set(e.recipeId, (ile.get(e.recipeId) ?? 0) + 1);
  }
  const najczestszy = [...ile].sort((a, b) => b[1] - a[1])[0];
  const pusty = days.every((x) => x.empty);
  const kcal = procent(sr.kcal, sr.need);
  const bialko = sr.goal && procent(sr.p, sr.goal.p);
  return [
    {
      k: "Dni zaplanowane", v: String(7 - niepelne.length), u: "/ 7", bar: null, tone: null,
      d: pusty ? "tydzień jest pusty" : niepelne.length ? `${plPlural(niepelne.length, "niepełny", "niepełne", "niepełnych")}: ${niepelne.map((x) => dayShort(x.date)).join(", ")}` : "cały tydzień pełny",
      sub: "dzień = 4 posiłki",
      rows: niepelne.map((x) => ({ k: dayShort(x.date), v: x.empty ? DNI[weekdayOf(x.date)][2] : `bez ${x.missingMeals.map((m) => MEALS.find((y) => y.key === m)!.gen).join(", ")}` })),
      note: "Dzień jest zaplanowany, gdy ma śniadanie, obiad, przekąskę i kolację.",
    },
    {
      k: "Średnio kcal / dzień", v: fmt(sr.kcal), u: `/ ${fmt(sr.need)}`, bar: Math.min(100, kcal), tone: null, d: `${kcal}% zapotrzebowania`,
      sub: `z ${zDni(sr.days)}${czekaja ? `, ${czekaja} ${czekaja === 1 ? "czeka" : "czekają"}` : " z planem"}`,
      rows: [{ k: "Dni z planem", v: String(sr.days) }, { k: "Zapotrzebowanie", v: `${fmt(sr.base)} kcal + trening` }],
      note: "Plan (z zjedzonym) podzielony przez dni z planem. Kcal z treningu liczone dla danego dnia.",
    },
    sr.goal
      ? {
          k: "Białko średnio", v: fmt(sr.p), u: `/ ${fmt(sr.goal.p)} g`, bar: Math.min(100, bialko!), tone: null, d: `${bialko}% celu`, sub: "cel stały",
          rows: [{ k: "Cel", v: `${fmt(sr.goal.p)} g na dzień` }, { k: "Profil", v: GOALS[goalOn(d.goals, days[6].date, d.weightKg).goal].label.toLowerCase() }],
          note: "Średnie białko z dni z planem.",
        }
      : { k: "Białko średnio", v: fmt(sr.p), u: "g", bar: null, tone: null, d: "podaj wagę w Profilu", sub: "cel liczy się z wagi", rows: [], note: "Średnie białko z dni z planem." },
    {
      k: "Treningi w tygodniu", v: String(treningi.length), u: `· +${fmt(treningi.reduce((a, t) => a + t.kcal, 0))} kcal`, bar: null, tone: null,
      d: treningi.length ? `${plPlural(zrobione, "zrobiony", "zrobione", "zrobionych")} · ${treningi.length - zrobione} w planie` : "brak w Sporcie",
      sub: "z modułu Sport",
      rows: [{ k: "Źródło kcal", v: "Sport" }, { k: "Dodatkowe kcal", v: "węgle, +1 g na 4 kcal" }],
      note: "Trening liczy się z planu, dopóki nie zapiszesz go w Sporcie.",
    },
    {
      k: "Lista zakupów", v: String(rows.length), u: slowo(rows.length, "pozycja", "pozycje", "pozycji"), bar: null, tone: null, d: `z czego ${wDomu} w domu`,
      sub: kupione ? `kupione ${kupione} z ${rows.length - wDomu}` : `do kupienia ${rows.length - wDomu}`,
      rows: [{ k: "Zakres", v: periodText }],
      note: "Składniki zaplanowanych, jeszcze niezjedzonych posiłków.",
    },
    {
      k: "Przepisy w planie", v: String([...ile.values()].reduce((a, n) => a + n, 0)), u: d.week ? "w tygodniu" : "od dziś", bar: null, tone: null, d: `${ile.size} ${slowo(ile.size, "różny", "różne", "różnych")}`,
      // Liczba z przodu, bo długa nazwa się ucina
      sub: najczestszy ? `×${najczestszy[1]} ${index.recipes.get(najczestszy[0])?.name ?? "Usunięty przepis"}` : "",
      rows: [{ k: "Zakres", v: d.week ? weekRange(d, d.week) : `od dziś do ${lastDay(d.weekStart).gen}` }],
      note: d.week < 0 ? "Karty przepisów z tego tygodnia, bez pominiętych." : "Karty przepisów w planie, bez zjedzonych. Produkty (np. ryż w gramach) nie są liczone.",
    },
  ];
}

// Wiersze karty „Makro tygodnia”; goal null = cel czeka na wagę
export function macroRows(sr: WeekAverage): { label: string; value: string; goal: string | null; unit: string; pct: number; color: string; square: string; note: string }[] {
  const wiersz = (label: string, v: number, cel: number | undefined, color: string, dopisek = "% celu") => {
    const pct = cel === undefined ? 0 : procent(v, cel);
    return { label, value: fmt(v), goal: cel === undefined ? null : fmt(cel), unit: "g", pct, color, square: color, note: cel === undefined ? "podaj wagę w Profilu, a policzymy cel" : `${pct}${dopisek}` };
  };
  const g = sr.goal;
  return [
    { ...wiersz("Kcal", sr.kcal, sr.need, TONES[toneOf(sr.kcal, sr.need)][0], `% · podstawa ${fmt(sr.base)} + średnio ${fmt(sr.training)} z treningów`), unit: "kcal", square: "#18181b" },
    wiersz("Białko", sr.p, g?.p, MAKRO.p),
    wiersz("Tłuszcz", sr.f, g?.f, MAKRO.f),
    wiersz("Węglowodany", sr.c, g?.c, MAKRO.c, `% · cel ${fmt(g?.baseC ?? 0)} g + 1 g na 4 kcal z treningu`),
  ];
}

// Podpowiedzi pod makrem; warn = pomarańczowy kwadracik
export function weekComments(d: Pick<FoodData, "today" | "week">, days: PlanDay[]): { warn: boolean; text: string }[] {
  const sr = weekAverage(days);
  if (!sr.days) return [{ warn: false, text: d.week < 0 ? "W tym tygodniu nie było planu." : "Zaplanuj posiłki, a policzymy makro tygodnia." }];
  const przed = days.filter((x) => x.date >= d.today && x.totals.count > 0);
  const wynik: { warn: boolean; text: string }[] = [];
  if (sr.goal) {
    const pct = procent(sr.p, sr.goal.p);
    const najmniej = [...przed].sort((a, b) => a.totals.total.p - b.totals.total.p)[0];
    const malo = najmniej && najmniej.totals.total.p < (najmniej.target.p ?? 0);
    wynik.push({ warn: pct < 95, text: `Białko ${pct}% celu.${malo ? ` Najmniej ${DNI[weekdayOf(najmniej.date)][1]} (${fmt(najmniej.totals.total.p)} g) — dodaj skyr albo shake.` : ""}` });
  }
  const brakuje = przed.filter((x) => x.target.training > 0 && toneOf(x.totals.total.kcal, x.target.kcal) === "lo");
  if (brakuje.length)
    wynik.push({ warn: true, text: `W dni treningowe brakuje kcal (${brakuje.map((x) => `${dayShort(x.date)} −${fmt(x.target.kcal - x.totals.total.kcal)}`).join(", ")}). Dołóż węgle: ryż, płatki albo banana.` });
  const czekaja = days.filter((x) => x.totals.pending.length);
  if (czekaja.length) {
    const jeden = czekaja.reduce((a, x) => a + x.totals.pending.length, 0) === 1;
    wynik.push({ warn: false, text: `Bez ${czekaja.map((x) => dayDate(x.date)).join(", ")} w średnich, bo ${jeden ? "jeden posiłek czeka" : "są posiłki"} na potwierdzenie.` });
  }
  return wynik;
}

// Ilość po kliknięciu − albo +: pół porcji, pół miary albo 10 g; null = poza zakresem
export function stepAmount(e: Pick<Entry, "recipeId" | "qty" | "measureQty">, p: Product | undefined, kierunek: 1 | -1): { qty: number; measureQty: number | null } | null {
  if (e.recipeId) {
    const qty = e.qty + 0.5 * kierunek;
    return qty >= 0.5 && qty <= 10 ? { qty, measureQty: null } : null;
  }
  const wMierze = e.measureQty !== null && p?.weight ? p.weight : null;
  const measureQty = wMierze ? Math.round((e.measureQty! + 0.5 * kierunek) * 100) / 100 : null;
  const qty = wMierze ? measureQty! * wMierze : e.qty + 10 * kierunek;
  return qty >= 1 && qty <= 2000 ? { qty, measureQty } : null;
}

export const times = (qty: number) => `×${dec(qty)}`;
