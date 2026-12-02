// Logika listy Sportu (NWSport): statusy treningów, widoki tabeli i liczby nagłówka.
import type { IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { SportProfile } from "./load-sport";
import { formatKm, sessionVolume, weekStats, type SportItem } from "./model";
import { sportRecords, stats, weekStartOf, wZakresie, type Dane, type Filtr, type Rekord } from "./overview-model";

export type SportStatus = "planned" | "in_progress" | "done" | "skipped";

// Zrobiony; pominięty (jawnie albo plan z minionym dniem); w toku (started_at); reszta to plan
export function sportStatus(item: SportItem, today: IsoDate): SportStatus {
  if (!item.planned) return "done";
  if (item.skippedAt) return "skipped";
  if (item.startedAt) return "in_progress";
  return item.date < today ? "skipped" : "planned";
}

export type SportViewFilter = {
  kind: Filtr | "planned";
  status: SportStatus | null;
  query: string;
  sort: { by: "date" | "title" | "distance" | "duration" | "effort"; dir: "asc" | "desc" };
  // Widoki wbudowane; zapisane widoki użytkownika go nie mają
  scope?: "week" | "records";
};

export const BUILTIN_VIEWS: { id: string; name: string; filter: SportViewFilter }[] = [
  { id: "all", name: "Wszystkie treningi", filter: { kind: "all", status: null, query: "", sort: { by: "date", dir: "desc" } } },
  { id: "week", name: "Ten tydzień", filter: { kind: "all", status: null, query: "", sort: { by: "date", dir: "asc" }, scope: "week" } },
  { id: "records", name: "Rekordy", filter: { kind: "all", status: null, query: "", sort: { by: "date", dir: "desc" }, scope: "records" } },
];

// Małe litery bez ogonków (ł nie rozkłada się w NFD)
const prosty = (t: string) =>
  t.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function applyView(
  items: SportItem[],
  filter: SportViewFilter,
  ctx: { today: IsoDate; weekStart: "mon" | "sun"; recordKeys?: Set<string> },
): SportItem[] {
  const zapytanie = prosty(filter.query.trim());
  const odTygodnia = weekStartOf(ctx.today, ctx.weekStart);
  const doTygodnia = addDays(odTygodnia, 6);

  const lista = items.filter((i) => {
    if (filter.kind === "planned" ? !i.planned : filter.kind !== "all" && i.kind !== filter.kind) return false;
    if (filter.status && sportStatus(i, ctx.today) !== filter.status) return false;
    if (zapytanie && !prosty(i.title).includes(zapytanie)) return false;
    if (filter.scope === "week" && (i.date < odTygodnia || i.date > doTygodnia)) return false;
    if (filter.scope === "records" && !ctx.recordKeys?.has(i.key)) return false;
    return true;
  });

  const znak = filter.sort.dir === "asc" ? 1 : -1;
  // Wartość do porównania; brak wartości zawsze na końcu
  const wartosc = (i: SportItem): number | string | null => {
    switch (filter.sort.by) {
      case "title":
        return prosty(i.title);
      case "distance":
        return i.distanceKm;
      case "duration":
        return i.durationS ?? i.durationMin * 60;
      case "effort":
        return i.difficulty;
      default:
        return `${i.date}${String(i.startMin).padStart(4, "0")}`;
    }
  };
  return [...lista].sort((a, b) => {
    const x = wartosc(a);
    const y = wartosc(b);
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== null && y !== null && x !== y) return (x < y ? -1 : 1) * znak;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
}

// Paski „Cel tygodnia”: tylko włączone cele większe od zera
export function weekGoalProgress(
  items: SportItem[],
  profile: SportProfile,
  weekStart: IsoDate,
): { label: string; done: number; goal: number; remainingText: string }[] {
  const s = weekStats(items, weekStart);
  const koniec = weekdayOf(addDays(weekStart, 6)) === 7 ? "niedzieli" : "soboty";
  const wynik = [];
  if (profile.kmGoalOn && profile.weeklyKmGoal > 0) {
    const km = Math.round(s.km * 10) / 10;
    const brak = Math.round((profile.weeklyKmGoal - km) * 10) / 10;
    wynik.push({
      label: "Kilometry",
      done: km,
      goal: profile.weeklyKmGoal,
      remainingText: brak > 0 ? `jeszcze ${formatKm(brak)} km do końca ${koniec}` : "cel osiągnięty",
    });
  }
  if (profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0) {
    const brak = profile.weeklyWorkoutsGoal - s.done;
    wynik.push({
      label: "Treningi",
      done: s.done,
      goal: profile.weeklyWorkoutsGoal,
      remainingText: brak > 0 ? `jeszcze ${brak} do końca ${koniec}` : "cel osiągnięty",
    });
  }
  return wynik;
}

// Najbliższy zaplanowany trening od dziś (bez pominiętych)
export function nextTraining(items: SportItem[], today: IsoDate): SportItem | null {
  const plan = items
    .filter((i) => i.planned && i.date >= today && sportStatus(i, today) !== "skipped")
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  return plan[0] ?? null;
}

// n najświeższych rekordów (data malejąco)
export function recentRecords(items: SportItem[], dane: Dane, n: number): Rekord[] {
  return sportRecords(items, dane)
    .sort((a, b) => (a.date === b.date ? 0 : a.date > b.date ? -1 : 1))
    .slice(0, n);
}

// Kafelki nagłówka: tydzień x / y, bieg w miesiącu, tempo, objętość siłowni, pominięte
export function headlineStats(items: SportItem[], dane: Dane, today: IsoDate) {
  const { profile } = dane;
  const tydzien = weekStats(items, weekStartOf(today, profile.weekStart));
  const od = `${today.slice(0, 7)}-01`;
  const doDnia = `${today.slice(0, 7)}-31`;
  const miesiac = wZakresie(items, od, doDnia);
  const s = stats(miesiac);
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  const gymVolumeKg = miesiac
    .filter((i) => !i.planned && i.kind === "gym")
    .reduce((suma, i) => {
      const serie = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
      return suma + sessionVolume(serie, zMasaCiala, profile.weightKg);
    }, 0);
  return {
    weekDone: tydzien.done,
    weekGoal: profile.workoutsGoalOn && profile.weeklyWorkoutsGoal > 0 ? profile.weeklyWorkoutsGoal : null,
    monthName: MIESIACE[Number(today.slice(5, 7)) - 1],
    monthRunKm: s.km,
    paceS: s.paceS,
    gymVolumeKg,
    skipped: miesiac.filter((i) => sportStatus(i, today) === "skipped").length,
  };
}
