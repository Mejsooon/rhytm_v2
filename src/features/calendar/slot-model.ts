// Pure logic of the "Wybierz termin" dialog
import type { IsoDate } from "@/components/controls/calendar-math";
import { parseHour } from "@/features/sport/model";
import { findClash, type BusyItem } from "@/features/sport/plan-times";
import { shortDay } from "@/features/sport/week-model";
import { formatClockTime } from "@/lib/time/timezones";
import { addDays } from "./view-range";

export type Slot = { date: IsoDate; startMin: number };
export type SlotItem = Slot & {
  // The key of the occurrence or workout; when moving, its own time does not count as busy
  key: string;
  title: string;
  durationMin: number;
  // A workout may end after midnight, a block may not
  workout: boolean;
  recurring?: boolean;
};
export type SlotBusy = BusyItem & { key: string; color: string };
export type SlotClock = { today: IsoDate; nowMin: number };

export const isPast = (s: Slot, c: SlotClock) => s.date < c.today || (s.date === c.today && s.startMin < c.nowMin);

// The day from which a free one is searched; null = the item stays where it is
export function searchFrom(item: SlotItem, duplicate: boolean, clock: SlotClock): IsoDate | null {
  if (!duplicate && !isPast(item, clock)) return null;
  const first = isPast({ date: clock.today, startMin: item.startMin }, clock) ? addDays(clock.today, 1) : clock.today;
  const next = addDays(item.date, 1);
  return duplicate && next > first ? next : first;
}

// The nearest day within a week with the same time free; without one the first day. With `last` (a copy) only the days
// up to it, and null when none of them is free: then the user picks the place.
export function firstSlot(item: SlotItem, from: IsoDate | null, busy: BusyItem[], last?: IsoDate): Slot | null {
  const { date, startMin, durationMin } = item;
  if (from === null) return { date, startMin };
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((d) => !last || d <= last);
  const free = days.find((d) => !findClash(busy, d, startMin, durationMin)) ?? (last ? null : from);
  return free === null ? null : { date: free, startMin };
}

export const latestStart = (item: SlotItem) => (item.workout ? 1440 - 15 : Math.max(0, 1440 - item.durationMin));

// "18:30", "18.30" and "1830"
export const parseSlotTime = (text: string) => parseHour(text.trim().replace(/^(\d{1,2})[.:]?(\d{2})$/, "$1:$2"));

// The parts of the items visible on a day: one that ends after midnight continues on the next day
export function dayPieces(busy: SlotBusy[], day: IsoDate): (SlotBusy & { from: number; to: number })[] {
  return busy.flatMap((b) => {
    const shift = b.day === day ? 0 : addDays(b.day, 1) === day ? -1440 : null;
    if (shift === null) return [];
    const from = Math.max(0, b.startMin + shift);
    const to = Math.min(1440, b.endMin + shift);
    return to > from ? [{ ...b, from, to }] : [];
  });
}

export const clockText = (min: number, clock: "24" | "12") => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
export const slotText = (s: Slot, clock: "24" | "12") => `${shortDay(s.date)}, ${clockText(s.startMin, clock)}`;
