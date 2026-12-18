import type { IsoDate } from "./model";

export type BusyItem = { day: IsoDate; startMin: number; endMin: number; title: string };
export type FreeTime = { label: "rano" | "po południu" | "wieczorem"; startMin: number; until: number | null };

const DAY_END = 22.5 * 60;
const everyHalfHour = (from: number, toMin: number) => Array.from({ length: (toMin - from) / 30 }, (_, i) => from + i * 30);
// 17:30 first in the evening, as in the mockup
const DAY_PARTS: [FreeTime["label"], number[]][] = [
  ["rano", everyHalfHour(420, 720)],
  ["po południu", everyHalfHour(720, 1020)],
  ["wieczorem", [1050, ...everyHalfHour(1020, 1320)]],
];

// A block of a neighboring day (such as past midnight) counted from midnight of the chosen day
function onDay(busy: BusyItem[], day: IsoDate): BusyItem[] {
  return busy
    .map((b) => {
      const shift = (Date.parse(b.day) - Date.parse(day)) / 60000;
      return { ...b, startMin: b.startMin + shift, endMin: b.endMin + shift };
    })
    .sort((a, b) => a.startMin - b.startMin);
}

// An end past midnight passes up to 6 hours, a later one is a mistake and stays negative
export function minutesTo(startMin: number, endMin: number): number {
  const min = endMin - startMin;
  return min < 0 && min + 1440 <= 360 ? min + 1440 : min;
}

// One free slot each in the morning, afternoon and evening
export function freeTimes(busy: BusyItem[], day: IsoDate, durationMin: number, now: { today: IsoDate; nowMin: number }): FreeTime[] {
  const dayBusy = onDay(busy, day);
  const earliest = day === now.today ? now.nowMin + 15 : 0;
  return DAY_PARTS.flatMap(([label, starts]) => {
    const startMin = starts.find((s) => s >= earliest && s + durationMin <= DAY_END && !dayBusy.some((b) => b.startMin < s + durationMin && b.endMin > s));
    if (startMin === undefined) return [];
    const next = dayBusy.find((b) => b.startMin >= startMin + durationMin && b.startMin < 1440);
    return [{ label, startMin, until: next?.startMin ?? null }];
  });
}

export function findClash(busy: BusyItem[], day: IsoDate, startMin: number, durationMin: number): BusyItem | undefined {
  const i = onDay(busy, day).find((b) => b.startMin < startMin + durationMin && b.endMin > startMin);
  return i && { ...i, startMin: (i.startMin + 1440) % 1440, endMin: (i.endMin + 1440) % 1440 };
}
