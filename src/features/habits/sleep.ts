// Sen: czas snu, tekst celu, tytuł nocy i statystyki — czyste funkcje
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";

// Zakres wykresu i średniej snu (dni)
export type HabitRange = 7 | 14 | 30;

export type SleepLog = {
  date: IsoDate; // dzień pobudki
  sleptAt: string; // 'HH:MM'
  wokeAt: string; // 'HH:MM'
  feeling: number | null;
  tags: string[];
  note: string | null;
  wakeups: number | null; // pobudki w nocy; null = nie podano
};

// Dni tygodnia (indeks 0 = pn): „z poniedziałku” i „na wtorek”
const DNI_DOPELNIACZ = [
  "poniedziałku",
  "wtorku",
  "środy",
  "czwartku",
  "piątku",
  "soboty",
  "niedzieli",
];
const DNI_BIERNIK = [
  "poniedziałek",
  "wtorek",
  "środę",
  "czwartek",
  "piątek",
  "sobotę",
  "niedzielę",
];

// Minuty snu: pobudka − zaśnięcie, +24 h gdy wynik ≤ 0; null gdy godziny równe
export function sleepMinutes(sleptAt: string, wokeAt: string): number | null {
  const [hs, ms] = sleptAt.split(":").map(Number);
  const [hw, mw] = wokeAt.split(":").map(Number);
  let roznica = hw * 60 + mw - (hs * 60 + ms);
  if (roznica === 0) return null;
  if (roznica < 0) roznica += 24 * 60;
  return roznica;
}

// „Noc z poniedziałku na wtorek”
export function nightTitle(date: IsoDate): string {
  const wczoraj = addDays(date, -1);
  const dzienWczoraj = DNI_DOPELNIACZ[weekdayOf(wczoraj) - 1];
  const dzienDzis = DNI_BIERNIK[weekdayOf(date) - 1];
  // „ze środy” — przyimek „ze” przed zbitką „śr”
  const przyimek = dzienWczoraj === "środy" ? "ze" : "z";
  return `Noc ${przyimek} ${dzienWczoraj} na ${dzienDzis}`;
}

// Statystyki z ostatnich `days` dni (dziś włącznie): średnia tylko z dni z wpisem
export function sleepStats(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
  goalMin: number,
): {
  avg: number | null;
  metGoal: number;
  bars: { date: IsoDate; minutes: number | null; met: boolean }[];
} {
  // wpisy po dacie (pierwszy wygrywa)
  const poDacie = new Map<IsoDate, SleepLog>();
  for (const log of logs) {
    if (!poDacie.has(log.date)) poDacie.set(log.date, log);
  }

  const bars: { date: IsoDate; minutes: number | null; met: boolean }[] = [];
  let suma = 0;
  let ileZWpisem = 0;
  let metGoal = 0;
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const log = poDacie.get(date);
    const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
    const met = minutes !== null && minutes >= goalMin;
    if (minutes !== null) {
      suma += minutes;
      ileZWpisem++;
    }
    if (met) metGoal++;
    bars.push({ date, minutes, met });
  }

  return {
    avg: ileZWpisem === 0 ? null : Math.round(suma / ileZWpisem),
    metGoal,
    bars,
  };
}

// Minuty od południa: 23:00 i 00:30 leżą obok siebie, a nie na dwóch końcach doby
export function bedtimeOffset(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h * 60 + m + 720) % 1440;
}

// Regularność = odchylenie standardowe godzin zaśnięcia w minutach; null bez wpisów
export function sleepRegularity(times: string[]): number | null {
  if (times.length === 0) return null;
  const x = times.map(bedtimeOffset);
  const srednia = x.reduce((a, b) => a + b, 0) / x.length;
  return Math.round(
    Math.sqrt(x.reduce((a, b) => a + (b - srednia) ** 2, 0) / x.length),
  );
}

// Słupki „Pory snu”: początek (minuty od południa, jak bedtimeOffset) i długość; brak wpisu = null
export function sleepTimeBars(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
): { date: IsoDate; startMin: number | null; minutes: number | null }[] {
  const poDacie = new Map<IsoDate, SleepLog>();
  for (const log of logs) if (!poDacie.has(log.date)) poDacie.set(log.date, log);
  const wynik: { date: IsoDate; startMin: number | null; minutes: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const log = poDacie.get(date);
    const minutes = log ? sleepMinutes(log.sleptAt, log.wokeAt) : null;
    wynik.push({ date, startMin: log && minutes !== null ? bedtimeOffset(log.sleptAt) : null, minutes });
  }
  return wynik;
}

// Podsumowanie okna: średnia, noce z celem, regularność oraz średnie godziny zaśnięcia i pobudki (minuty od północy)
export function sleepSummary(
  logs: SleepLog[],
  today: IsoDate,
  days: HabitRange,
  goalMin: number,
): {
  avg: number | null;
  metGoal: number;
  nights: number;
  regularity: number | null;
  avgSleptAt: number | null;
  avgWokeAt: number | null;
} {
  const { avg, metGoal, bars } = sleepStats(logs, today, days, goalMin);
  const poDacie = new Map<IsoDate, SleepLog>();
  for (const log of logs) if (!poDacie.has(log.date)) poDacie.set(log.date, log);
  const zasniecia = bars.flatMap((b) => (b.minutes !== null && poDacie.has(b.date) ? [poDacie.get(b.date)!.sleptAt] : []));
  const regularity = sleepRegularity(zasniecia);
  const srOffset = zasniecia.length === 0 ? null : zasniecia.map(bedtimeOffset).reduce((a, b) => a + b, 0) / zasniecia.length;
  const avgSleptAt = srOffset === null ? null : Math.round((srOffset + 720) % 1440);
  const avgWokeAt = avgSleptAt === null || avg === null ? null : (avgSleptAt + avg) % 1440;
  return { avg, metGoal, nights: zasniecia.length, regularity, avgSleptAt, avgWokeAt };
}

// Widok „Pora”: od 21:00 do 9:00 (minuty od południa), szerzej do pełnych godzin, gdy plan albo jakaś noc się nie mieści
export function sleepWindow(bedtime: string, nights: { startMin: number | null; minutes: number | null }[]): { from: number; to: number } {
  const plan = bedtimeOffset(bedtime);
  const sny = nights.flatMap((n) => (n.startMin === null || n.minutes === null ? [] : [{ od: n.startMin, doo: n.startMin + n.minutes }]));
  return {
    from: Math.min(540, Math.floor(Math.min(plan, ...sny.map((s) => s.od)) / 60) * 60),
    to: Math.max(1260, Math.ceil(Math.max(plan, ...sny.map((s) => s.doo)) / 60) * 60),
  };
}

// Przypomnienie wieczorne: pół godziny przed porą snu, ale najpóźniej o 23:55, żeby wypadło tego samego dnia
export function eveningReminder(bedtime: string): string {
  const min = (Math.min(bedtimeOffset(bedtime) - 30, 715) + 720) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

// Ostatnia noc: wpis z dzisiejszą datą pobudki; bez niego null (nie starsza noc)
export function nightLog(logs: SleepLog[], date: IsoDate): SleepLog | null {
  return logs.find((l) => l.date === date) ?? null;
}

// „Nowy wpis”: najnowsza z trzech ostatnich nocy bez wpisu, a gdy wszystkie są zapisane — edycja dzisiejszej
export function nightToLog(logs: SleepLog[], today: IsoDate): IsoDate {
  return [today, addDays(today, -1), addDays(today, -2)].find((d) => nightLog(logs, d) === null) ?? today;
}

// Noc z datą pobudki: „16/17.11”
export function nightDates(date: IsoDate): string {
  return `${addDays(date, -1).slice(8)}/${date.slice(8)}.${date.slice(5, 7)}`;
}
