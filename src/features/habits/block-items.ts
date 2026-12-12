// Nawyki jako pozycje w blokach: liczone przy wyświetlaniu z nawyków i odhaczeń, bez własnego stanu.
import type { IsoDate } from "@/components/controls/calendar-math";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import {
  minutyZStartu,
  type BlockRow,
  type Occurrence,
  type Recurrence,
} from "@/features/calendar/occurrences";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import {
  canCheck,
  isPlanned,
  linkOn,
  scheduleOn,
  startOfWeek,
  type Checks,
  type Habit,
} from "./model";

export type HabitBlockItem = {
  habit: Habit;
  date: IsoDate; // dzień, na którym leży wystąpienie — pod nim zapisuje się odhaczenie
  done: boolean;
  canToggle: boolean;
};

// Occurrence.key → nawyki w kolejności `habits`; wystąpienia bez nawyków nie mają wpisu
export function habitItemsByOccurrence({
  occurrences,
  habits,
  checks,
  today,
  weekStart,
}: {
  occurrences: Occurrence[];
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}): Map<string, HabitBlockItem[]> {
  // Blok może mieć dwa wystąpienia jednego dnia (własne i przeniesione): nawyk należy do własnego,
  // a gdy wszystkie są przeniesione — do najwcześniejszego
  const wybrane = new Map<string, Occurrence>();
  for (const o of occurrences) {
    const dzien = `${o.blockId}:${o.date}`;
    const jest = wybrane.get(dzien);
    if (
      !jest ||
      o.key === dzien ||
      (jest.key !== dzien && o.startMin < jest.startMin)
    ) {
      wybrane.set(dzien, o);
    }
  }

  const wynik = new Map<string, HabitBlockItem[]>();
  for (const o of wybrane.values()) {
    const pozycje: HabitBlockItem[] = [];
    for (const habit of habits) {
      if (linkOn(habit, o.date)?.blockId !== o.blockId) continue;
      const odhaczone = checks.get(habit.id) ?? new Set<IsoDate>();
      const done = odhaczone.has(o.date);
      const v = scheduleOn(habit, o.date);

      if (v?.type === "times_per_week") {
        // Od dziś znika po spełnieniu celu tygodnia; miniony i odhaczony dzień zostaje
        if (o.date >= today && !done) {
          const start = startOfWeek(o.date, weekStart);
          let ile = 0;
          for (let i = 0; i < 7; i++)
            if (odhaczone.has(addDays(start, i))) ile++;
          if (ile >= (v.timesPerWeek ?? 0)) continue;
        }
      } else if (!isPlanned(habit, o.date)) {
        continue;
      }

      pozycje.push({
        habit,
        date: o.date,
        done,
        canToggle: o.date <= today && (done || canCheck(habit, o.date, today)),
      });
    }
    if (pozycje.length > 0) wynik.set(o.key, pozycje);
  }
  return wynik;
}

export type BlockSeries = {
  id: string;
  title: string;
  startMin: number;
  durationMin: number;
  color: string | null;
  weekdays: number[]; // 1 = pn … 7 = nd
  until: IsoDate | null; // ostatni dzień serii; null = bez końca
};

// Serie do wyboru w oknie nawyku: powtarzalne, które jeszcze trwają, po godzinie
export function activeSeries(
  blocks: BlockRow[],
  categories: CategoryRow[],
  today: IsoDate,
): BlockSeries[] {
  const wynik: BlockSeries[] = [];
  for (const b of blocks) {
    const rec = b.recurrence as Recurrence | null;
    if (!rec || (rec.until && rec.until < today)) continue;
    let weekdays = rec.byWeekday ?? [];
    if (rec.freq === "daily") weekdays = [1, 2, 3, 4, 5, 6, 7];
    if (rec.freq === "weekdays") weekdays = [1, 2, 3, 4, 5];
    if (rec.freq === "weekly") weekdays = [weekdayOf(b.start_local.slice(0, 10))];
    wynik.push({
      id: b.id,
      title: b.title,
      startMin: minutyZStartu(b.start_local),
      durationMin: b.duration_min,
      color: categories.find((k) => k.id === b.category_id)?.color ?? null,
      weekdays,
      until: rec.until ?? null,
    });
  }
  return wynik.sort((a, b) => a.startMin - b.startMin);
}
