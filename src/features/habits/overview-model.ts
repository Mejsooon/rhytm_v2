// Liczby pulpitu Nawyki i sen oraz oś dnia — czyste funkcje, teksty jak w makiecie CMHabits
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { rowsForm } from "@/features/pages/rows-label";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";
import {
  activeVersion,
  archivedSince,
  currentStreak,
  dayStats,
  heatmapWeeks,
  isPlanned,
  scheduleOn,
  startOfWeek,
  successRate30,
  weekProgress,
  type Checks,
  type Habit,
} from "./model";
import { nightDates, nightLog, sleepMinutes, sleepStats, sleepSummary, type HabitRange, type SleepLog } from "./sleep";
import { formatDuration, goalLabel, shortDate, streakUnit } from "./text";

export type HabitReadout = {
  k: string;
  v: string;
  u: string;
  note: string;
  sub: string;
  // Koniec podpisu, którego nie skraca długa nazwa nawyku („ · 30 dni”)
  subEnd?: string;
  bar?: number;
  tri?: { dir: "up" | "dn" | "eq"; h: string; d: string };
  tip: { rows: { k: string; v: string }[]; note: string };
};
export type AxisHabit = { habit: Habit; done: boolean; min: number | null; late: boolean; lane: number; end: boolean };

type WeekStart = "mon" | "sun";
type Clock = "24" | "12";

// Najsłabszy nawyk liczy się od tylu dni z planu (spec 3)
const MIN_PLAN_DAYS = 7;

// „HH:MM” → minuty od północy; null gdy brak godziny
function toMin(t: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function clockText(min: number, clock: Clock): string {
  return formatClockTime(Math.floor(min / 60), min % 60, clock);
}

// „11 h”, „1 h 5 min”, „45 min”
export function inText(min: number): string {
  return `${min >= 60 ? `${Math.floor(min / 60)} h ` : ""}${min % 60 ? `${min % 60} min` : ""}`.trim();
}

// „2026-10-28” → „28.10”
const dayMonth = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

// Następny nieodhaczony nawyk z godziną; bez niego `noTime` mówi, czy pozostałe w ogóle jakąś mają
function nextHabit(due: Pick<AxisHabit, "habit" | "done" | "min">[], nowMin: number, clock: Clock) {
  const zostale = due.filter((h) => !h.done);
  const nast = zostale.filter((h) => h.min !== null && h.min >= nowMin).sort((a, b) => a.min! - b.min!)[0];
  return {
    next: nast && {
      name: nast.habit.name,
      at: clockText(nast.min!, clock),
      wait: nast.min! > nowMin ? `za ${inText(nast.min! - nowMin)}` : "teraz",
    },
    noTime: zostale.every((h) => h.min === null),
  };
}

// Pierwszy dzień trwającej serii (dla serii tygodniowej: pierwszy dzień jej pierwszego tygodnia)
function streakStart(habit: Habit, checks: Checks, today: IsoDate, weekStart: WeekStart, value: number, unit: "days" | "weeks"): IsoDate {
  const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();
  const najwczesniej = habit.schedules[0]?.validFrom ?? today;
  let ile = 0;
  if (unit === "days") {
    for (let d = today; d >= najwczesniej; d = addDays(d, -1)) {
      if (isPlanned(habit, d) && odhaczone.has(d) && ++ile === value) return d;
    }
    return today;
  }
  for (let start = startOfWeek(today, weekStart); addDays(start, 6) >= najwczesniej; start = addDays(start, -7)) {
    const koniec = addDays(start, 6) > today ? today : addDays(start, 6);
    const v = scheduleOn(habit, koniec) ?? scheduleOn(habit, start);
    if (v?.type !== "times_per_week") continue;
    let odhaczen = 0;
    for (let d = start; d <= koniec; d = addDays(d, 1)) if (odhaczone.has(d)) odhaczen++;
    if (odhaczen >= (v.timesPerWeek ?? 0) && ++ile === value) return start;
  }
  return today;
}

// Sześć liczb pulpitu, kolejność jak w makiecie
export function habitReadouts(i: {
  habits: Habit[];
  checks: Checks;
  sleepLogs: SleepLog[];
  today: IsoDate;
  nowMin: number;
  weekStart: WeekStart;
  clock: Clock;
  range: HabitRange;
  goalMin: number;
}): HabitReadout[] {
  const { habits, checks, sleepLogs, today, nowMin, weekStart, clock, range, goalMin } = i;
  const aktywne = habits.filter((h) => archivedSince(h, today) === null);

  // 1. Dziś: nawyki „do zrobienia” (te same co na osi dnia, z X/tydz. do spełnienia celu)
  const naDzis = aktywne.filter((h) => dueToday(h, checks, today, weekStart));
  const odhaczono = (h: Habit) => checks.get(h.id)?.has(today) ?? false;
  const dzis = { done: naDzis.filter(odhaczono).length, planned: naDzis.length };
  const { next: nastepny, noTime } = nextHabit(
    naDzis.map((habit) => ({ habit, done: odhaczono(habit), min: toMin(habit.remindAt) })),
    nowMin,
    clock,
  );
  const zostalo = dzis.planned - dzis.done;
  const dzisRows = [{ k: "Odhaczone dziś", v: `${dzis.done} z ${dzis.planned}` }];
  let dzisNote = "";
  let dzisTip = "";
  if (nastepny) {
    dzisNote = `następny o ${nastepny.at}`;
    dzisRows.push({ k: "Następny", v: nastepny.name }, { k: "Godzina", v: `${nastepny.at} · ${nastepny.wait}` });
  } else if (dzis.planned > 0) {
    dzisNote = zostalo === 0 ? "komplet" : noTime ? "bez godziny" : "pora minęła";
    dzisTip = zostalo === 0 ? "Wszystko odhaczone." : noTime ? "Pozostałe nawyki nie mają godziny." : "Na dziś nie ma już kolejnej godziny.";
  }
  const readDzis: HabitReadout =
    dzis.planned === 0
      ? { k: "Dziś", v: "—", u: "nawyków", note: "", sub: "", tip: { rows: [], note: "Nic nie jest dziś zaplanowane." } }
      : { k: "Dziś", v: `${dzis.done}/${dzis.planned}`, u: "nawyków", bar: Math.round((dzis.done / dzis.planned) * 100), note: dzisNote, sub: "", tip: { rows: dzisRows, note: dzisTip } };

  // Do „Ten tydzień” zostaje semantyka dayStats (X/tydz. liczy się dopiero po odhaczeniu)
  const dzisStats = dayStats(habits, checks, today, today);

  // 2. Najsłabszy nawyk: najniższa skuteczność z 30 dni wśród nawyków z min. 7 dniami z planu
  let najslabszy: { habit: Habit; rate: number } | null = null;
  for (const h of aktywne) {
    let dniZPlanu = 0;
    for (let n = 0; n < 30; n++) {
      const d = addDays(today, -n);
      if (scheduleOn(h, d)?.type === "times_per_week" || isPlanned(h, d)) dniZPlanu++;
    }
    const rate = successRate30(h, checks, today);
    if (rate === null || dniZPlanu < MIN_PLAN_DAYS) continue;
    if (najslabszy === null || rate < najslabszy.rate) najslabszy = { habit: h, rate };
  }
  const readSlabszy: HabitReadout = najslabszy
    ? {
        k: "Najsłabszy nawyk",
        v: String(najslabszy.rate),
        u: "%",
        note: "",
        sub: najslabszy.habit.name,
        subEnd: " · 30 dni",
        tip: { rows: [{ k: "Nawyk", v: najslabszy.habit.name }, { k: "Dni z planu", v: `${najslabszy.rate}%` }, { k: "Okres", v: "ostatnie 30 dni" }], note: "" },
      }
    : { k: "Najsłabszy nawyk", v: "—", u: "", note: "", sub: "pojawi się po pierwszym tygodniu", tip: { rows: [], note: "Potrzeba nawyku z co najmniej 7 dniami z planu." } };

  // 3. Ten tydzień: od początku tygodnia do dziś, porównany z tymi samymi dniami poprzedniego
  const poczatek = startOfWeek(today, weekStart);
  let done = 0;
  let planned = 0;
  let prevDone = 0;
  let prevPlanned = 0;
  for (let d = poczatek; d <= today; d = addDays(d, 1)) {
    const s = dayStats(habits, checks, d, today);
    const p = dayStats(habits, checks, addDays(d, -7), today);
    done += s.done;
    planned += s.planned;
    prevDone += p.done;
    prevPlanned += p.planned;
  }
  const weekPct = planned === 0 ? null : Math.round((done / planned) * 100);
  const prevPct = prevPlanned === 0 ? null : Math.round((prevDone / prevPlanned) * 100);
  const dayLabel = weekStart === "mon" ? "pn" : "nd";
  let weekTri: HabitReadout["tri"];
  if (weekPct !== null && prevPct !== null) {
    const diff = weekPct - prevPct;
    // niepełny dzień zaniża wynik, więc spadek dopiero po odhaczeniu całego dzisiejszego planu
    if (diff >= 0 || dzisStats.done === dzisStats.planned) {
      weekTri = {
        dir: diff > 0 ? "up" : diff < 0 ? "dn" : "eq",
        h: diff === 0 ? "Tyle samo co w poprzednim tygodniu" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} pkt ${diff > 0 ? "więcej" : "mniej"} niż w poprzednim tygodniu`,
        d: `Od ${dayLabel} do dziś ${weekPct}% odhaczonych nawyków, w tych samych dniach poprzedniego tygodnia ${prevPct}%.`,
      };
    }
  }
  const readTydzien: HabitReadout = {
    k: "Ten tydzień",
    v: weekPct === null ? "—" : String(weekPct),
    u: weekPct === null ? "" : "%",
    note: "",
    sub: `od ${dayLabel} do dziś`,
    tri: weekTri,
    tip: {
      rows: [{ k: `Od ${dayLabel} do dziś`, v: weekPct === null ? "—" : `${weekPct}%` }, { k: "Poprzedni tydzień", v: prevPct === null ? "—" : `${prevPct}%` }],
      note: "Odsetek odhaczonych nawyków; poprzedni tydzień w tych samych dniach.",
    },
  };

  // 4. Najdłuższa trwająca seria (tygodnie jako 7 dni)
  let seria: { habit: Habit; value: number; unit: "days" | "weeks" } | null = null;
  for (const h of aktywne) {
    const s = currentStreak(h, checks, today, weekStart);
    const dni = s.unit === "weeks" ? s.value * 7 : s.value;
    if (s.value > 0 && (seria === null || dni > (seria.unit === "weeks" ? seria.value * 7 : seria.value))) seria = { habit: h, ...s };
  }
  let readSeria: HabitReadout = { k: "Najdłuższa seria", v: "—", u: "", note: "", sub: "pojawi się po pierwszym odhaczeniu", tip: { rows: [], note: "Brak trwającej serii." } };
  if (seria) {
    const od = dayMonth(streakStart(seria.habit, checks, today, weekStart, seria.value, seria.unit));
    const rodzaj = activeVersion(seria.habit, today)?.type;
    readSeria = {
      k: "Najdłuższa seria",
      v: String(seria.value),
      u: streakUnit(rodzaj, seria.value),
      note: "",
      sub: seria.habit.name,
      subEnd: ` · od ${od}`,
      tip: { rows: [{ k: "Nawyk", v: seria.habit.name }, { k: rodzaj === "times_per_week" ? "Tygodni z rzędu" : rodzaj === "weekdays" ? "Razy z rzędu" : "Dni z rzędu", v: String(seria.value) }, { k: "Od", v: od }], note: "To najdłuższa trwająca seria." },
    };
  }

  // 5. Sen, średnio: wybrany zakres kontra tyle samo nocy wcześniej
  const sen = sleepSummary(sleepLogs, today, range, goalMin);
  const poprzedni = sleepStats(sleepLogs, addDays(today, -range), range, goalMin).avg;
  let senTri: HabitReadout["tri"];
  if (sen.avg !== null && poprzedni !== null) {
    const diff = sen.avg - poprzedni;
    // Poniżej 5 minut to ten sam sen
    const tyleSamo = Math.abs(diff) < 5;
    senTri = {
      dir: tyleSamo ? "eq" : diff > 0 ? "up" : "dn",
      h: tyleSamo ? "Tyle samo co w poprzednim okresie" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} min ${diff > 0 ? "więcej" : "mniej"} niż w poprzednim okresie`,
      d: `Średnio ${formatDuration(sen.avg)} h z ostatnich ${sen.nights} nocy, w poprzednim okresie ${formatDuration(poprzedni)} h.`,
    };
  }
  const senRows =
    sen.avg === null
      ? []
      : [{ k: "Średnio", v: `${formatDuration(sen.avg)} h` }, { k: "Nocy", v: String(sen.nights) }, { k: "Cel", v: goalLabel(goalMin) }].concat(
          senTri ? [{ k: "Vs poprzedni okres", v: senTri.dir === "eq" ? "tyle samo" : `${Math.abs(sen.avg - poprzedni!)} min ${sen.avg > poprzedni! ? "więcej" : "mniej"}` }] : [],
        );
  const readSen: HabitReadout = {
    k: "Sen, średnio",
    v: sen.avg === null ? "—" : formatDuration(sen.avg),
    u: sen.avg === null ? "" : "h",
    note: "",
    sub: sen.avg === null ? "zapisz pierwszą noc" : `ostatnie ${range} nocy`,
    subEnd: sen.avg === null ? undefined : ` · cel ${goalLabel(goalMin)}`,
    tri: senTri,
    tip: { rows: senRows, note: sen.avg === null ? "Brak wpisów w tym okresie." : "" },
  };

  // 6. Ostatnia noc: tylko wpis z dzisiejszą datą pobudki
  const noc = nightLog(sleepLogs, today);
  const nocMin = noc ? sleepMinutes(noc.sleptAt, noc.wokeAt) : null;
  let readNoc: HabitReadout = { k: "Ostatnia noc", v: "—", u: "", note: "", sub: "zapisz dzisiejszą noc", tip: { rows: [], note: "Brak wpisu z dzisiaj." } };
  if (noc && nocMin !== null) {
    const brak = goalMin - nocMin;
    const note = brak <= 0 ? "cel osiągnięty" : `−${inText(brak)} do celu`;
    readNoc = {
      k: "Ostatnia noc",
      v: formatDuration(nocMin),
      u: "h",
      note,
      sub: `${clockText(toMin(noc.sleptAt)!, clock)}–${clockText(toMin(noc.wokeAt)!, clock)}`,
      tip: {
        rows: [
          { k: "Noc", v: nightDates(today) },
          { k: "Zaśnięcie", v: clockText(toMin(noc.sleptAt)!, clock) },
          { k: "Pobudka", v: clockText(toMin(noc.wokeAt)!, clock) },
          { k: `Cel ${goalLabel(goalMin)}`, v: brak <= 0 ? "osiągnięty" : `zabrakło ${inText(brak)}` },
        ],
        note: "",
      },
    };
  }

  return [readDzis, readSlabszy, readTydzien, readSeria, readSen, readNoc];
}

// Czy nawyk jest dziś „do zrobienia”: zaplanowany, a X/tydz. gdy cel tygodnia niespełniony albo dziś odhaczony
export function dueToday(habit: Habit, checks: Checks, today: IsoDate, weekStart: WeekStart): boolean {
  const v = scheduleOn(habit, today);
  if (v === null) return false;
  if (v.type !== "times_per_week") return isPlanned(habit, today);
  if (checks.get(habit.id)?.has(today)) return true;
  const p = weekProgress(habit, checks, today, weekStart);
  return p !== null && p.done < p.target;
}

// Oś dnia od 22:00 wczoraj (−120) do 24:00 (1440): nawyki z godziną na poziomach, sen i pora snu
export function dayAxis(i: {
  habits: Habit[];
  checks: Checks;
  sleep: SleepLog | null;
  bedtime: string;
  today: IsoDate;
  nowMin: number;
  weekStart: WeekStart;
}): { allDay: AxisHabit[]; timed: AxisHabit[]; sleepFrom: number | null; sleepTo: number | null; planFrom: number } {
  const { habits, checks, sleep, bedtime, today, nowMin, weekStart } = i;
  const naDzis = habits.filter((h) => dueToday(h, checks, today, weekStart));
  const odhaczony = (h: Habit) => checks.get(h.id)?.has(today) ?? false;

  const allDay: AxisHabit[] = naDzis
    .filter((h) => toMin(h.remindAt) === null)
    .map((habit) => ({ habit, done: odhaczony(habit), min: null, late: false, lane: 0, end: false }));

  // dwa nawyki bliżej niż 150 min zajmują kolejne poziomy; „end” od 62% szerokości osi
  let lane = 0;
  let poprzednia = -9999;
  const timed: AxisHabit[] = naDzis
    .filter((h) => toMin(h.remindAt) !== null)
    .sort((a, b) => toMin(a.remindAt)! - toMin(b.remindAt)!)
    .map((habit) => {
      const min = toMin(habit.remindAt)!;
      lane = min - poprzednia < 150 ? lane + 1 : 0;
      poprzednia = min;
      const done = odhaczony(habit);
      return { habit, done, min, late: !done && min < nowMin, lane, end: ((min + 120) / 1560) * 100 > 62 };
    });

  // sen: zaśnięcie od południa liczymy jako wczorajsze (−1440), pobudka = zaśnięcie + długość
  const dlugosc = sleep ? sleepMinutes(sleep.sleptAt, sleep.wokeAt) : null;
  let sleepFrom: number | null = null;
  let sleepTo: number | null = null;
  if (sleep && dlugosc !== null) {
    const zasniecie = toMin(sleep.sleptAt)!;
    const od = zasniecie >= 720 ? zasniecie - 1440 : zasniecie;
    sleepFrom = Math.max(od, -120);
    sleepTo = od + dlugosc;
  }

  const pora = toMin(bedtime) ?? 1410;
  const planFrom = Math.min(pora < 720 ? pora + 1440 : pora, 1440);
  return { allDay, timed, sleepFrom, sleepTo, planFrom };
}

// Nagłówek pulpitu i osi: „Zostały 2 nawyki na dziś” oraz „następny: Czytanie o 21:30 · za 5 h 10 min”
export function dayLead(i: { due: AxisHabit[]; nowMin: number; clock: Clock; bedtime: string }): { left: string; next: string } {
  const zostale = i.due.filter((h) => !h.done);
  if (i.due.length === 0) return { left: "Dziś nic nie jest zaplanowane", next: "" };
  if (zostale.length === 0)
    return { left: "Komplet na dziś", next: `wszystko odhaczone — zostaje tylko sen o ${clockText(toMin(i.bedtime) ?? 0, i.clock)}` };
  const forma = rowsForm(zostale.length);
  const left = `${forma === "one" ? "Został" : forma === "few" ? "Zostały" : "Zostało"} ${plPlural(zostale.length, "nawyk", "nawyki", "nawyków")} na dziś`;
  const { next, noTime } = nextHabit(i.due, i.nowMin, i.clock);
  if (next) return { left, next: `następny: ${next.name} o ${next.at} · ${next.wait}` };
  return { left, next: noTime ? "pozostałe nawyki nie mają godziny" : "na dziś nie ma już kolejnej godziny" };
}

// Dzień historii: nasycenie 0–4, null = bez planu albo przyszłość
export type HistoryDay = { date: IsoDate; level: number | null; text: string };

// „Historia nawyków” z 26 tygodni: wszystkie (średni dzienny udział odhaczonych) albo jeden nawyk
// (odhaczone dni z planu; „X razy w tygodniu” wobec oczekiwanych X na 7 dni)
export function habitHistory(i: {
  habits: Habit[];
  habit: Habit | null;
  checks: Checks;
  today: IsoDate;
  weekStart: WeekStart;
}): { percent: number | null; weeks: HistoryDay[][] } {
  const { habit, checks, today } = i;
  let zrobione = 0;
  let oczekiwane = 0;
  const weeks = heatmapWeeks(habit ? [habit] : i.habits, checks, 26, today, i.weekStart).map((tydzien) =>
    tydzien.map((c): HistoryDay => {
      const data = shortDate(c.date);
      if (c.date > today) return { date: c.date, level: null, text: `${data}: jeszcze przed nami` };
      if (habit) {
        const v = scheduleOn(habit, c.date);
        const waga = v?.type === "times_per_week" ? (v.timesPerWeek ?? 0) / 7 : isPlanned(habit, c.date) ? 1 : 0;
        const done = checks.get(habit.id)?.has(c.date) ?? false;
        oczekiwane += waga;
        if (done && waga > 0) zrobione++;
        return { date: c.date, level: done ? 4 : waga > 0 ? 0 : null, text: `${data}: ${done ? "zrobione" : waga > 0 ? "niezrobione" : "nie w planie"}` };
      }
      if (c.percent === null) return { date: c.date, level: null, text: `${data}: nie w planie` };
      zrobione += c.done / c.planned;
      oczekiwane++;
      // Najciemniejszy tylko za komplet, najjaśniejszy tylko za zero
      const level = c.done === 0 ? 0 : c.done === c.planned ? 4 : Math.min(3, Math.max(1, Math.round(c.percent / 25)));
      return { date: c.date, level, text: `${data}: ${c.done} z ${c.planned} ${c.planned === 1 ? "nawyku" : "nawyków"}` };
    }),
  );
  return { percent: oczekiwane === 0 ? null : Math.min(100, Math.round((zrobione / oczekiwane) * 100)), weeks };
}
