// A week as the agent drafted it, checked by code against the calendar and turned into the form of the card. Problems go
// back to the agent as texts, so it corrects the draft itself.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import type { SportClock } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { hours, time } from "../../context/facts";
import type { Item, WeekForm } from "../../changes/plan";
import { categoryNamed, clashText, firstClash, minuteOf, overlap, quoted, Refusal } from "../../changes/planned-change";
import { HORIZON_DAYS, type Slot, type TargetList } from "../../changes/targets";
import { withOthers } from "./other-slot";

const MAX_WEEK_BLOCKS = 14;

export const startSchema = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "GG:MM");

export const weekSchema = z.object({
  from: isoDateSchema.describe("Pierwszy dzień, RRRR-MM-DD"),
  days: z.number().int().min(1).max(7).describe("Ile dni od from; nie musi to być poniedziałek"),
  blocks: z
    .array(
      z.object({
        date: isoDateSchema,
        start: startSchema,
        minutes: z.number().int().min(15).max(240),
        title: z.string().min(1).max(120),
        project: z.string().max(10).nullish().describe("Numer projektu z odczytu, np. Q1"),
        category: z.string().max(60).nullish().describe("Nazwa istniejącej kategorii z odczytu kalendarza, pasującej do bloku; \"\" = bez kategorii"),
        reason: z.string().max(80).describe("Krótko, dlaczego tu"),
      }),
    )
    .min(1)
    .max(MAX_WEEK_BLOCKS),
});
export type WeekInput = z.infer<typeof weekSchema>;

export type Built<F> = { form: F; text: string } | { problems: string[] };

// Checks of every draft -----------------------------------------------------------------------------------------------

export function readSlot(date: string, start: string, durationMin: number): Slot {
  const [hour, minute] = start.split(":").map(Number);
  return { date: date as IsoDate, startMin: hour * 60 + minute, durationMin };
}

export const horizonProblems = (last: IsoDate, { today }: SportClock) => (last > addDays(today, HORIZON_DAYS) ? [`Plan da się układać najdalej na ${HORIZON_DAYS} dni do przodu.`] : []);

// without: Busy keys that the plan replaces
export function slotProblems(label: string, slot: Slot, { clock, busy }: TargetList, without: ReadonlySet<string> = new Set()): string[] {
  const clash = firstClash(slot, busy, without);
  return [
    ...(minuteOf(slot) <= minuteOf({ date: clock.today, startMin: clock.nowMin }) ? [`${label}: ${shortDay(slot.date)} ${time(slot.startMin)} to już przeszłość (teraz jest ${time(clock.nowMin)}).`] : []),
    ...(slot.startMin + slot.durationMin > 1440 ? [`${label}: to nie może przechodzić przez północ.`] : []),
    ...(clash ? [`${label}: ${clashText({ clash, slot }, clock.today)}`] : []),
  ];
}

export const overlapProblems = (items: Item[]) =>
  items.flatMap((a, i) => items.slice(i + 1).flatMap((b) => (overlap(a.slots[0], b.slots[0]) ? [`${quoted(a.name)} i ${quoted(b.name)} wypadają w tym samym czasie (${shortDay(a.slots[0].date)}).`] : [])));

const oneLine = (text: string) => text.replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();

// The week ------------------------------------------------------------------------------------------------------------

// Minutes of busy time that fall on each day; what goes past midnight belongs to the next day
const takenOn = (date: IsoDate, busy: Slot[]) => {
  const start = minuteOf({ date, startMin: 0 });
  return busy.reduce((sum, b) => sum + Math.max(0, Math.min(minuteOf(b) + b.durationMin, start + 1440) - Math.max(minuteOf(b), start)), 0);
};

// last: a correction often leaves the projects and categories out, so a block of the same name keeps its own
export function buildWeek({ from, days: count, blocks }: WeekInput, list: TargetList, last: WeekForm | null = null): Built<WeekForm> {
  const { clock, busy } = list;
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));
  const problems = horizonProblems(days.at(-1)!, clock);

  const items = blocks.map((b) => {
    const name = oneLine(b.title);
    const label = quoted(name);
    const slot = readSlot(b.date, b.start, b.minutes);
    const old = last?.items.find((i) => i.name === name);
    const lastId = old?.projectId;
    const project = list.targets.find((t) => t.type === "project" && (b.project ? t.id === b.project : t.projectId === lastId));
    if (!name) problems.push("Blok bez nazwy.");
    if (!days.includes(slot.date)) problems.push(`${label}: ${slot.date} jest poza dniami planu (${days[0]}–${days.at(-1)}).`);
    problems.push(...slotProblems(label, slot, list));
    if (b.project && project?.type !== "project") problems.push(`${label}: nie ma projektu o numerze ${b.project}. Numery są w wyniku read.`);
    let categoryId = b.category == null ? list.categories.find((c) => c.id === old?.categoryId)?.id : undefined;
    try {
      categoryId ??= categoryNamed(b.category, list.categories)?.id;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      problems.push(`${label}: ${error.text}`);
    }
    return { name, detail: oneLine(b.reason), slots: [slot], ...(project?.type === "project" && { projectId: project.projectId }), ...(categoryId && { categoryId }) };
  });
  problems.push(...overlapProblems(items));
  if (count === 7 && days.every((d) => items.some((i) => i.slots[0].date === d))) problems.push("Każdy dzień tygodnia ma nowe bloki. Zostaw co najmniej jeden dzień bez nowych bloków.");
  if (problems.length > 0) return { problems: [...new Set(problems)] };

  const sorted = [...items].sort((a, b) => minuteOf(a.slots[0]) - minuteOf(b.slots[0]));
  // In a full week the free day stays free, so a swap goes only to a day that has new blocks already
  const allowed = count === 7 ? days.filter((d) => sorted.some((i) => i.slots[0].date === d)) : days;
  const form: WeekForm = { kind: "week", days, fixed: days.map((d) => takenOn(d, busy)), items: withOthers(sorted, busy, () => ({ now: clock, days: allowed })) };
  const lines = days.map((d, i) => {
    const added = form.items.filter((x) => x.slots[0].date === d).reduce((sum, x) => sum + x.slots[0].durationMin, 0);
    return `${shortDay(d)}: nowe ${hours(added)}, już zajęte ${hours(form.fixed[i])}`;
  });
  const single = form.items.filter((x) => x.slots.length < 2).map((x) => quoted(x.name));
  return { form, text: [...lines, single.length > 0 ? `Bez drugiego terminu: ${single.join(", ")}.` : "Każda pozycja ma drugi termin do zamiany."].join("\n") };
}
