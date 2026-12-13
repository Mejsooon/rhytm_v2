// Nawyki: harmonogram, % dnia, serie, skuteczność i heatmapy — czyste funkcje.
// Daty to stringi 'YYYY-MM-DD'; dni przesuwamy addDays (UTC, bez DST),
// a stringi w tym formacie można porównywać zwykłym < i >.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";

// „paused” = archiwum albo przerwa po przywróceniu: dni bez planu, które nie psują serii
export type ScheduleType = "daily" | "weekdays" | "times_per_week" | "paused";

export type ScheduleVersion = {
  validFrom: IsoDate;
  type: ScheduleType;
  weekdays: number[]; // 1 = pn … 7 = nd
  timesPerWeek: number | null;
};

// Ikony i kolory nawyku: klucze z bazy, rysunki i wartości w habit-icon.tsx
export type HabitIconKey =
  | "act"
  | "water"
  | "book"
  | "pill"
  | "phone"
  | "cookie"
  | "moon"
  | "leaf"
  | "pen"
  | "sun";
export type HabitColorKey =
  | "szalwia"
  | "oliwka"
  | "piasek"
  | "grafit"
  | "lupek";

// Nawyk jako pozycja w serii bloków od `from` do `to` włącznie (null = do odwołania)
export type HabitLink = { blockId: string; from: IsoDate; to: IsoDate | null };

// Tyle aktywnych nawyków mieści ekran Dziś
export const TODAY_LIMIT = 5;

export type Habit = {
  id: string;
  name: string;
  remindAt: string | null;
  showOnToday: boolean;
  createdAt: string;
  schedules: ScheduleVersion[]; // rosnąco po validFrom
  // Cel ilościowy („2 l”); oba puste = „Zrobione / nie”
  goalQty?: number | null;
  goalUnit?: string | null;
  // Minuty z tego nawyku liczą się do czasu w Nauce (tylko przy celu w minutach)
  countsReading: boolean;
  // Przypięty w pasku bocznym (web)
  pinned?: boolean;
  icon: HabitIconKey;
  color: HabitColorKey;
  links: HabitLink[]; // rosnąco po from, nie nakładają się
};

// Czy jednostka celu to minuty: tylko takie nawyki zapisują minuty przy dniu i mogą liczyć się jako czytanie
export const isMinutes = (unit: string | null) => /^min(\.|ut[ay]?)?$/i.test(unit?.trim() ?? "");

export type Checks = Map<string /* habitId */, Set<IsoDate>>;

export type DayCell = {
  date: IsoDate;
  done: number;
  planned: number;
  percent: number | null; // null = bez planu albo przyszłość
};

type WeekStart = "mon" | "sun";
type Streak = { value: number; unit: "days" | "weeks" };

// Pierwszy dzień tygodnia, w którym leży `date`
export function startOfWeek(date: IsoDate, weekStart: WeekStart): IsoDate {
  const dzien = weekdayOf(date); // 1 = pn … 7 = nd
  const cofnij = weekStart === "mon" ? dzien - 1 : dzien % 7;
  return addDays(date, -cofnij);
}

// Wersja harmonogramu obowiązująca w dniu `date`: największe validFrom ≤ date
export function scheduleOn(
  habit: Habit,
  date: IsoDate,
): ScheduleVersion | null {
  let wynik: ScheduleVersion | null = null;
  for (const v of habit.schedules) {
    if (
      v.validFrom <= date &&
      (wynik === null || v.validFrom >= wynik.validFrom)
    ) {
      wynik = v;
    }
  }
  return wynik;
}

// Powiązanie z blokiem obowiązujące w dniu `date`
export function linkOn(habit: Habit, date: IsoDate): HabitLink | null {
  return (
    habit.links.find(
      (l) => l.from <= date && (l.to === null || l.to >= date),
    ) ?? null
  );
}

// Dzień archiwizacji, gdy nawyk jest dziś w archiwum; inaczej null
export function archivedSince(habit: Habit, today: IsoDate): IsoDate | null {
  const v = scheduleOn(habit, today);
  return v?.type === "paused" ? v.validFrom : null;
}

// Ostatni harmonogram sprzed przerwy (do przywrócenia i do serii nawyku z archiwum)
export function activeVersion(
  habit: Habit,
  date: IsoDate,
): ScheduleVersion | null {
  let wynik: ScheduleVersion | null = null;
  for (const v of habit.schedules) {
    if (v.type === "paused" || v.validFrom > date) continue;
    if (wynik === null || v.validFrom >= wynik.validFrom) wynik = v;
  }
  return wynik;
}

// Czy w dniach [od, do] jest choć jeden dzień przerwy
function pausedBetween(habit: Habit, od: IsoDate, koniec: IsoDate): boolean {
  for (let d = od; d <= koniec; d = addDays(d, 1)) {
    if (scheduleOn(habit, d)?.type === "paused") return true;
  }
  return false;
}

// Czy nawyk jest zaplanowany na konkretny dzień (X/tydz. nigdy nie jest)
export function isPlanned(habit: Habit, date: IsoDate): boolean {
  const v = scheduleOn(habit, date);
  if (v === null) return false;
  if (v.type === "daily") return true;
  if (v.type === "weekdays") return v.weekdays.includes(weekdayOf(date));
  return false;
}

// Czy można odhaczyć: nie przyszłość, nawyk już obowiązuje, a przy weekdays dzień zaplanowany
export function canCheck(habit: Habit, date: IsoDate, today: IsoDate): boolean {
  if (date > today) return false;
  const v = scheduleOn(habit, date);
  if (v === null) return false;
  if (v.type === "times_per_week") return true;
  return isPlanned(habit, date);
}

// % dnia = (zrobione zaplanowane + odhaczone X/tydz.) / (zaplanowane + odhaczone X/tydz.)
export function dayStats(
  habits: Habit[],
  checks: Checks,
  date: IsoDate,
  today: IsoDate,
): DayCell {
  let done = 0;
  let planned = 0;
  for (const habit of habits) {
    const v = scheduleOn(habit, date);
    if (v === null) continue;
    const odhaczone = checks.get(habit.id)?.has(date) ?? false;
    if (v.type === "times_per_week") {
      // X/tydz. liczy się tylko wtedy, gdy jest odhaczony
      if (odhaczone) {
        planned++;
        done++;
      }
    } else if (isPlanned(habit, date)) {
      planned++;
      if (odhaczone) done++;
    }
  }
  const percent =
    date > today || planned === 0 ? null : Math.round((done / planned) * 100);
  return { date, done, planned, percent };
}

// Bieżąca seria: w dniach (codziennie / weekdays) albo w tygodniach (X/tydz.)
export function currentStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak {
  const dzisiejsza = activeVersion(habit, today);
  if (dzisiejsza === null) return { value: 0, unit: "days" };
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();

  if (dzisiejsza.type !== "times_per_week") {
    // Idziemy wstecz od dziś po dniach zaplanowanych
    let value = 0;
    for (let d = today; ; d = addDays(d, -1)) {
      const v = scheduleOn(habit, d);
      if (v === null) break; // przed pierwszym validFrom
      if (v.type === "times_per_week") continue; // dni z wersją X/tydz. pomijamy
      if (!isPlanned(habit, d)) continue; // dni niezaplanowane nie przerywają
      if (odhaczone.has(d)) {
        value++;
      } else if (d === today) {
        continue; // dziś jeszcze można odhaczyć — liczymy od wczoraj
      } else {
        break;
      }
    }
    return { value, unit: "days" };
  }

  // X/tydz.: idziemy wstecz po tygodniach od bieżącego
  let value = 0;
  for (
    let start = startOfWeek(today, weekStart);
    ;
    start = addDays(start, -7)
  ) {
    // koniec tygodnia; w bieżącym tygodniu to dziś
    const koniec = addDays(start, 6) > today ? today : addDays(start, 6);
    // tydzień oceniamy wersją z jego końca (w bieżącym — dzisiejszą, tą samą co weekProgress);
    // wersja z początku tygodnia tylko wtedy, gdy na końcu żadnej nie ma
    const v = scheduleOn(habit, koniec) ?? scheduleOn(habit, start);
    if (v?.type === "paused") continue; // przerwa nie liczy się i nie przerywa
    if (v === null || v.type !== "times_per_week") break; // inny typ przerywa serię
    let ile = 0;
    for (let d = start; d <= koniec; d = addDays(d, 1)) {
      if (odhaczone.has(d)) ile++;
    }
    const spelniony = ile >= (v.timesPerWeek ?? 0);
    const biezacy = start === startOfWeek(today, weekStart);
    if (spelniony) {
      value++;
    } else if (!biezacy && !pausedBetween(habit, start, koniec)) {
      break; // niespełniony bieżący tydzień i tydzień z przerwą nie przerywają, wcześniejszy tak
    }
  }
  return { value, unit: "weeks" };
}

// Najdłuższa seria w całej historii — ta sama miara co currentStreak — z pierwszym i ostatnim dniem
// (w tygodniach: od początku pierwszego do końca ostatniego; przy równych wygrywa wcześniejsza)
export function recordStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak & { from: IsoDate; to: IsoDate } {
  const dzisiejsza = activeVersion(habit, today);
  if (dzisiejsza === null || habit.schedules.length === 0)
    return { value: 0, unit: "days", from: today, to: today };
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();
  const pierwszyDzien = habit.schedules[0].validFrom;
  let max = 0;
  let seria = 0;
  let poczatek = today;
  let from = today;
  let to = today;

  if (dzisiejsza.type !== "times_per_week") {
    // Idziemy do przodu od pierwszego validFrom do dziś
    for (let d = pierwszyDzien; d <= today; d = addDays(d, 1)) {
      const v = scheduleOn(habit, d);
      if (v === null || v.type === "times_per_week") continue;
      if (!isPlanned(habit, d)) continue;
      if (odhaczone.has(d)) {
        if (seria === 0) poczatek = d;
        seria++;
        if (seria > max) [max, from, to] = [seria, poczatek, d];
      } else if (d !== today) {
        seria = 0;
      }
    }
    return { value: max, unit: "days", from, to };
  }

  // X/tydz.: tygodnie od tego z pierwszym validFrom do bieżącego
  const biezacyStart = startOfWeek(today, weekStart);
  for (
    let start = startOfWeek(pierwszyDzien, weekStart);
    start <= biezacyStart;
    start = addDays(start, 7)
  ) {
    const koniec = addDays(start, 6) > today ? today : addDays(start, 6);
    // ta sama zasada co w currentStreak: wersja z końca tygodnia
    const v = scheduleOn(habit, koniec) ?? scheduleOn(habit, start);
    if (v?.type === "paused") continue;
    if (v === null || v.type !== "times_per_week") {
      seria = 0;
      continue;
    }
    let ile = 0;
    for (let d = start; d <= koniec; d = addDays(d, 1)) {
      if (odhaczone.has(d)) ile++;
    }
    if (ile >= (v.timesPerWeek ?? 0)) {
      if (seria === 0) poczatek = start < pierwszyDzien ? pierwszyDzien : start;
      seria++;
      if (seria > max) [max, from, to] = [seria, poczatek, koniec];
    } else if (start !== biezacyStart && !pausedBetween(habit, start, koniec)) {
      seria = 0;
    }
  }
  return { value: max, unit: "weeks", from, to };
}

// Sama długość rekordu
export function longestStreak(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): Streak {
  const { value, unit } = recordStreak(habit, checks, today, weekStart);
  return { value, unit };
}

// Skuteczność z ostatnich 7 albo 30 dni (dziś włącznie) albo od początku, w pełnych procentach
export function successRate(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  days: 7 | 30 | "all",
): number | null {
  const dzisiejsza = scheduleOn(habit, today);
  if (dzisiejsza === null) return null;
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();

  if (days === "all") {
    // Każdy dzień liczy się wersją, która wtedy obowiązywała: dzień z planu po 1, X/tydz. po X/7
    let oczekiwane = 0;
    let ile = 0;
    for (let d = habit.schedules[0].validFrom; d <= today; d = addDays(d, 1)) {
      const v = scheduleOn(habit, d);
      const xNaTydzien = v?.type === "times_per_week";
      if (!xNaTydzien && !isPlanned(habit, d)) continue;
      oczekiwane += xNaTydzien ? (v.timesPerWeek ?? 0) / 7 : 1;
      if (odhaczone.has(d)) ile++;
    }
    return oczekiwane === 0 ? null : Math.min(100, Math.round((ile / oczekiwane) * 100));
  }

  if (dzisiejsza.type === "times_per_week") {
    const naTydzien = dzisiejsza.timesPerWeek ?? 0;
    if (naTydzien === 0) return null;
    // Początek bieżącego ciągu wersji X/tydz.: cofamy się od dzisiejszej wersji,
    // dopóki poprzednia też jest X/tydz. (wersje są rosnąco po validFrom)
    let poczatekCiagu = dzisiejsza.validFrom;
    for (let i = habit.schedules.length - 1; i >= 0; i--) {
      const w = habit.schedules[i];
      if (w.validFrom > dzisiejsza.validFrom) continue; // wersje z przyszłości pomijamy
      if (w.type !== "times_per_week") break;
      poczatekCiagu = w.validFrom;
    }
    // D = dni od początku ciągu do dziś włącznie, najwyżej `days`
    // (nie karzemy za dni, gdy nawyk nie istniał albo miał inny typ harmonogramu)
    let dniOkna = 0;
    let ile = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(today, -i);
      if (d < poczatekCiagu) break;
      dniOkna++;
      if (odhaczone.has(d)) ile++;
    }
    // oczekiwane odhaczenia = X × D / 7; wynik obcięty do 100
    const oczekiwane = (naTydzien * dniOkna) / 7;
    return Math.min(100, Math.round((ile / oczekiwane) * 100));
  }

  let planned = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (!isPlanned(habit, d)) continue;
    planned++;
    if (odhaczone.has(d)) done++;
  }
  return planned === 0 ? null : Math.round((done / planned) * 100);
}

export const successRate30 = (habit: Habit, checks: Checks, today: IsoDate) =>
  successRate(habit, checks, today, 30);

// Postęp bieżącego tygodnia — tylko dla X/tydz.
export function weekProgress(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
): { done: number; target: number } | null {
  const v = scheduleOn(habit, today);
  if (v === null || v.type !== "times_per_week") return null;
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();
  let done = 0;
  for (let d = startOfWeek(today, weekStart); d <= today; d = addDays(d, 1)) {
    if (odhaczone.has(d)) done++;
  }
  return { done, target: v.timesPerWeek ?? 0 };
}

// Ostatnie `weeks` kolumn tygodni (po 7 dni) do bieżącego tygodnia włącznie
export function heatmapWeeks(
  habits: Habit[],
  checks: Checks,
  weeks: 4 | 13 | 26 | 52,
  today: IsoDate,
  weekStart: WeekStart,
): DayCell[][] {
  const pierwszyStart = addDays(
    startOfWeek(today, weekStart),
    -7 * (weeks - 1),
  );
  const kolumny: DayCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const kolumna: DayCell[] = [];
    for (let i = 0; i < 7; i++) {
      kolumna.push(
        dayStats(habits, checks, addDays(pierwszyStart, w * 7 + i), today),
      );
    }
    kolumny.push(kolumna);
  }
  return kolumny;
}

// Liczba wszystkich odhaczeń nawyku
export function totalChecks(habitId: string, checks: Checks): number {
  return checks.get(habitId)?.size ?? 0;
}

// Dni z odhaczeniem w 12 tygodniach (84 dniach) przed `date`, od najstarszego; `date` się nie liczy
export function weeksBefore(checks: Checks, habitId: string, date: IsoDate): number[] {
  return Array.from({ length: 12 }, (_, w) => {
    const od = addDays(date, 7 * (w - 12));
    return Array.from({ length: 7 }, (_, i) => addDays(od, i)).filter((d) => checks.get(habitId)?.has(d)).length;
  });
}

// Inicjały: pierwsze litery dwóch pierwszych słów (gdy oba zaczynają się od litery i mają > 2 znaki), inaczej dwie pierwsze litery
export function habitInitials(name: string): string {
  const nazwa = name.trim();
  if (nazwa === "") return "?";
  const slowa = nazwa.split(/\s+/);
  const slowo = (w: string | undefined) => !!w && w.length > 2 && /^\p{L}/u.test(w);
  if (slowo(slowa[0]) && slowo(slowa[1])) return (slowa[0][0] + slowa[1][0]).toUpperCase();
  return nazwa.slice(0, 2).toUpperCase();
}

// done = odhaczony; missed = zaplanowany i niezrobiony (przeszłość); future = zaplanowany na dziś, jeszcze do zrobienia;
// off = poza harmonogramem (nie psuje serii)
export type WeekDayState = "done" | "missed" | "off" | "future";

// Stan dnia w kalendarzu szczegółów: skip = miniony dzień z planu, neutral = miniony dzień „X razy w tygodniu”,
// future = dziś i później do zrobienia; off = poza planem, w przerwie i przed startem
export type MonthDayState = "done" | "skip" | "neutral" | "future" | "off";

export function monthDayState(habit: Habit, checks: Checks, date: IsoDate, today: IsoDate): MonthDayState {
  if (checks.get(habit.id)?.has(date)) return "done";
  const xNaTydzien = scheduleOn(habit, date)?.type === "times_per_week";
  if (!xNaTydzien && !isPlanned(habit, date)) return "off";
  if (date >= today) return "future";
  return xNaTydzien ? "neutral" : "skip";
}

export function lastSevenDays(habit: Habit, checks: Checks, today: IsoDate): WeekDayState[] {
  const odhaczone = checks.get(habit.id);
  const wynik: WeekDayState[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    if (odhaczone?.has(d)) wynik.push("done");
    else if (!isPlanned(habit, d)) wynik.push("off");
    else wynik.push(d === today ? "future" : "missed");
  }
  return wynik;
}

// Ostatnie `weeks` tygodni (najstarszy pierwszy, ostatni = bieżący): odhaczenia i cel tygodnia
export function weeklyRates(
  habit: Habit,
  checks: Checks,
  today: IsoDate,
  weekStart: WeekStart,
  weeks: number,
): { from: IsoDate; done: number; target: number }[] {
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();
  const biezacy = startOfWeek(today, weekStart);
  const wynik: { from: IsoDate; done: number; target: number }[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(biezacy, -7 * w);
    const koniec = addDays(start, 6);
    let done = 0;
    for (let d = start; d <= koniec && d <= today; d = addDays(d, 1)) {
      if (odhaczone.has(d)) done++;
    }
    // Zmiana w środku tygodnia: liczy się wersja z większości dni. Przerwa liczy się tylko, gdy nawyk kończy nią
    // tydzień (archiwizacja); po przywróceniu cel zostaje.
    const wersje = Array.from({ length: 7 }, (_, i) => scheduleOn(habit, addDays(start, i)));
    const liczone = wersje.filter((w) => w !== null && (w.type !== "paused" || wersje[6]?.type === "paused"));
    const ileDni = (w: ScheduleVersion | null) => liczone.filter((x) => x === w).length;
    const v = liczone.reduce((a, b) => (ileDni(b) >= ileDni(a) ? b : a), null);
    let target = 0;
    if (v?.type === "times_per_week") target = v.timesPerWeek ?? 0;
    else for (let d = start; d <= koniec; d = addDays(d, 1)) if (isPlanned(habit, d)) target++;
    wynik.push({ from: start, done, target });
  }
  return wynik;
}
