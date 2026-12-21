// Another free time for an item of a plan, found by code, so that swapping never makes a clash
import type { IsoDate } from "@/components/controls/calendar-math";
import type { SportClock } from "@/features/sport/model";
import { minuteOf, overlap } from "../../changes/planned-change";
import type { Item } from "../../changes/plan";
import type { Slot } from "../../changes/targets";

const FIRST_START = 7 * 60;
const LAST_END = 22 * 60 + 30;
const STEP = 30;
const MIN_DISTANCE = 60;

type Options = { now: SportClock; days?: IsoDate[] };

export function otherSlot(slot: Slot, taken: Slot[], { now, days = [] }: Options): Slot | null {
  const isFree = (s: Slot) => minuteOf(s) > minuteOf({ date: now.today, startMin: now.nowMin }) && taken.every((t) => !overlap(s, t));
  const starts = Array.from({ length: Math.floor((LAST_END - slot.durationMin - FIRST_START) / STEP) + 1 }, (_, i) => FIRST_START + i * STEP);
  const sameDay = starts
    .filter((startMin) => Math.abs(startMin - slot.startMin) >= MIN_DISTANCE && isFree({ ...slot, startMin }))
    .sort((a, b) => Math.abs(a - slot.startMin) - Math.abs(b - slot.startMin) || a - b)[0];
  if (sameDay !== undefined) return { ...slot, startMin: sameDay };
  const distance = (date: IsoDate) => Math.abs(minuteOf({ date, startMin: 0 }) - minuteOf({ date: slot.date, startMin: 0 }));
  const nearest = [...days].filter((date) => date !== slot.date).sort((a, b) => distance(a) - distance(b) || a.localeCompare(b)).find((date) => isFree({ ...slot, date }));
  return nearest ? { ...slot, date: nearest } : null;
}

// own: the busy time that this item replaces; it stays taken for the others, because the item can be unticked.
// The first slots of all the other items and the second ones given so far are taken, whichever of them is picked
export function withOthers<T extends Item>(items: T[], busy: Slot[], options: (item: T, seconds: Slot[]) => Options & { own?: Slot }): T[] {
  const seconds: Slot[] = [];
  return items.map((item, i) => {
    const { own, ...choice } = options(item, seconds);
    const taken = [...busy.filter((b) => b !== own), ...items.flatMap((x, j) => (j === i ? [] : [x.slots[0]])), ...seconds];
    const other = otherSlot(item.slots[0], taken, choice);
    if (other) seconds.push(other);
    return { ...item, slots: other ? [item.slots[0], other] : [item.slots[0]] };
  });
}
