// Dziś: kafelki tygodnia i dnia, szybkie dodawanie biegu i przejście ze stanu pustego — czyste
// funkcje. Daty to 'YYYY-MM-DD', godziny to minuty od północy w strefie profilu (dostają je z zewnątrz jako `today` i `nowMin`).
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Occurrence } from "@/features/calendar/occurrences";
import { viewRange } from "@/features/calendar/view-range";
import {
  currentStreak,
  type Checks,
  type Habit,
} from "@/features/habits/model";
import { dueToday } from "@/features/habits/overview-model";
import { rowsForm } from "@/features/pages/rows-label";
import type { RunKind } from "@/features/sport/model";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";

// Numer tygodnia ISO 8601 — ten sam co w kalendarzu
export { isoWeekNumber } from "@/features/calendar/view-range";

// Pierwszy dzień tygodnia, w którym leży `today`
export function weekStart(today: IsoDate, start: "mon" | "sun"): IsoDate {
  return viewRange("tydzien", today, start).from;
}

// Szybki bieg z tekstu: dystans = pierwsza liczba przed „km” (przecinek dozwolony),
// rodzaj ze słów; domyślnie spokojny
export function parseQuickRun(text: string): {
  distanceKm: number | null;
  kind: RunKind;
} {
  const maly = text.toLowerCase();
  const liczba = maly.match(/(\d+(?:[.,]\d+)?)\s*km/);
  const distanceKm = liczba ? Number(liczba[1].replace(",", ".")) : null;

  // Rodzaj: słowo, które w tekście występuje najwcześniej („tempo potem spokojnie” → tempo)
  const slowa: [string, RunKind][] = [
    ["spokojn", "easy"],
    ["tempo", "tempo"],
    ["interwał", "intervals"],
    ["dług", "long"],
    ["zawod", "race"],
  ];
  let kind: RunKind = "easy";
  let najwczesniej = -1;
  for (const [slowo, rodzaj] of slowa) {
    const gdzie = maly.indexOf(slowo);
    if (gdzie === -1) continue;
    if (najwczesniej === -1 || gdzie < najwczesniej) {
      najwczesniej = gdzie;
      kind = rodzaj;
    }
  }

  return { distanceKm, kind };
}

export type TodayHabit = {
  id: string;
  name: string;
  done: boolean;
  streak: { value: number; unit: "days" | "weeks" };
  streakLabel: string;
  hot: boolean; // passa ≥ 3: płomień w kolorze #c2410c
  // Cel ilościowy (okienko z ilością zamiast samego odhaczenia)
  goal?: { qty: number; unit: string };
};

// Nawyki na dziś (z włączonym „pokaż na Dziś”): zaplanowane na dziś (codziennie / dni tygodnia) i X/tydz.
// z niespełnionym celem tygodnia albo odhaczone dziś (dueToday, jak w Nawykach i w pasku bocznym),
// w kolejności z wejścia (jak w module Nawyki)
export function todayHabits(input: {
  today: IsoDate;
  weekStart: "mon" | "sun";
  habits: Habit[];
  checks: Checks;
}): TodayHabit[] {
  const wynik: TodayHabit[] = [];
  for (const h of input.habits) {
    // Nawyk ukryty w module Nawyki („pokaż na Dziś” wyłączone) nie trafia na listę
    if (!h.showOnToday) continue;
    if (!dueToday(h, input.checks, input.today, input.weekStart)) continue;
    const passa = currentStreak(h, input.checks, input.today, input.weekStart);
    const v = passa.value;
    const etykieta =
      v === 0
        ? "zacznij passę"
        : passa.unit === "weeks"
          ? `${v} tyg. z rzędu`
          : v === 1
            ? "1 dzień z rzędu"
            : `${v} dni z rzędu`;
    wynik.push({
      id: h.id,
      name: h.name,
      done: input.checks.get(h.id)?.has(input.today) ?? false,
      streak: { value: v, unit: passa.unit },
      streakLabel: etykieta,
      hot: v >= 3,
      ...(h.goalQty && h.goalUnit ? { goal: { qty: h.goalQty, unit: h.goalUnit } } : {}),
    });
  }
  return wynik;
}

// „4 bloki czekają na decyzję, posiłki do potwierdzenia: 2”; same posiłki bez części o blokach
export function pendingLabel(blocks: number, meals: number): string {
  return [
    (blocks > 0 || meals === 0) && `${blocksCountLabel(blocks)} ${rowsForm(blocks) === "few" ? "czekają" : "czeka"} na decyzję`,
    meals > 0 && `posiłki do potwierdzenia: ${meals}`,
  ]
    .filter(Boolean)
    .join(", ");
}

// „0 bloków”, „1 blok”, „2 bloki”, „5 bloków”, „12 bloków”, „22 bloki”
export function blocksCountLabel(n: number): string {
  if (n === 1) return "1 blok";
  const reszta10 = n % 10;
  const reszta100 = n % 100;
  if (reszta10 >= 2 && reszta10 <= 4 && (reszta100 < 12 || reszta100 > 14)) {
    return `${n} bloki`;
  }
  return `${n} bloków`;
}

// ───────── Northwind: status bloku, podsumowanie zakresu, godziny, „Ostatnio” ─────────

// Śledzone sporty („Twój sport”): klucz `run` | `gym` | nazwa aktywności małymi literami
export type TrackedSports = Record<string, { on: boolean; goal: number | null }>;

// Brak klucza = bieg i siłownia włączone, reszta wyłączona; śmieci z bazy są pomijane
export function trackedWithDefaults(raw: unknown): TrackedSports {
  const wynik: TrackedSports = { run: { on: true, goal: null }, gym: { on: true, goal: null } };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return wynik;
  for (const [klucz, w] of Object.entries(raw)) {
    if (typeof w !== "object" || w === null) continue;
    const { on, goal } = w as { on?: unknown; goal?: unknown };
    if (typeof on !== "boolean") continue;
    wynik[klucz] = { on, goal: typeof goal === "number" ? goal : null };
  }
  return wynik;
}

export type BlockStatus = "done" | "skipped" | "running" | "planned";

// Status bloku bez kolumny w bazie: przyszły = zaplanowany, trwający = w toku, minął z zadaniami
// i żadnym zrobionym = pominięty, reszta minionych = zrobiony. Blok nie przechodzi przez północ.
export function blockStatus(o: {
  day: IsoDate;
  today: IsoDate;
  startMin: number;
  durationMin: number;
  nowMin: number;
  tasksDone: number;
  tasksTotal: number;
}): BlockStatus {
  if (o.day > o.today) return "planned";
  if (o.day === o.today) {
    if (o.nowMin < o.startMin) return "planned";
    if (o.nowMin < o.startMin + o.durationMin) return "running";
  }
  return o.tasksTotal > 0 && o.tasksDone === 0 ? "skipped" : "done";
}

// Wystąpienie bloku z postępem zadań (wejście funkcji ekranu Dziś)
export type DayBlock = {
  day: IsoDate;
  startMin: number;
  durationMin: number;
  tasksDone: number;
  tasksTotal: number;
  title: string;
};

// Wystąpienia bloków z postępem zadań. Zadania wystąpienia są przypięte do ORYGINALNEJ daty
// (ostatnie 10 znaków klucza), a nie do daty po przesunięciu.
export function dayBlocksFrom(occurrences: Occurrence[], tasks: TaskRow[]): DayBlock[] {
  return occurrences.map((o) => {
    const postep = occurrenceProgress(tasks, o.blockId, o.key.slice(-10) as IsoDate);
    return {
      day: o.date,
      startMin: o.startMin,
      durationMin: o.durationMin,
      tasksDone: postep.done,
      tasksTotal: postep.total,
      title: o.title,
    };
  });
}

function daysInMonth(date: IsoDate): number {
  const [r, m] = date.split("-").map(Number);
  return new Date(Date.UTC(r, m, 0)).getUTCDate();
}

export function monthBounds(date: IsoDate): { from: IsoDate; to: IsoDate } {
  const [r, m] = date.split("-");
  return { from: `${r}-${m}-01` as IsoDate, to: `${r}-${m}-${String(daysInMonth(date)).padStart(2, "0")}` as IsoDate };
}
