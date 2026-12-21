// The card of a made plan (a week or four weeks of training): items that code has checked, each with a second free
// time to swap to. The browser gets names, times and loads; ids stay on the server.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { plPlural, type RunKind } from "@/features/sport/model";
import type { ChangeCard } from "./cards";
import { NO_PICKS, type MenuPicks } from "./menu";
import type { ResolvedOp } from "./operations";
import { calendarLink, sportLink } from "./planned-change";
import type { Slot } from "./targets";

// slots[0] is the plan, slots[1] another free time
export type Item = { name: string; detail: string; slots: Slot[] };
// fixed: minutes taken already, per day
export type WeekForm = { kind: "week"; days: IsoDate[]; fixed: number[]; items: (Item & { projectId?: string })[] };
export type TrainingItem = Item & { week: number; load: number } & ({ run: { km: number; runKind: RunKind } } | { gym: { templateId: string } });
// weights: templateId → exerciseId → kg of the 4 weeks; fixed: load that is planned already, per week
export type TrainingForm = { kind: "training"; sport: "run" | "gym"; unit: "km" | "kg" | "sets"; from: IsoDate; fixed: number[]; items: TrainingItem[]; weights?: Record<string, Record<string, number[]>> };
export type PlanForm = WeekForm | TrainingForm;
export type PlanCard =
  | { kind: "week"; days: IsoDate[]; fixed: number[]; items: Item[] }
  | { kind: "training"; sport: "run" | "gym"; unit: "km" | "kg" | "sets"; from: IsoDate; fixed: number[]; items: (Item & { week: number; load: number })[] };

export const TRAINING_DAYS = 28;
const MAX_ITEMS = 40;

const picksSchema = z.object({
  off: z.array(z.number().int().min(0)).max(MAX_ITEMS),
  swaps: z.record(z.string().regex(/^(0|[1-9]\d?)$/), z.number().int().min(0)),
});

export const planCard = (form: PlanForm): PlanCard =>
  form.kind === "week"
    ? { kind: "week", days: form.days, fixed: form.fixed, items: form.items.map(({ name, detail, slots }) => ({ name, detail, slots })) }
    : { kind: "training", sport: form.sport, unit: form.unit, from: form.from, fixed: form.fixed, items: form.items.map(({ name, detail, slots, week, load }) => ({ name, detail, slots, week, load })) };

export function planDates(form: PlanForm | PlanCard): IsoDate[] {
  return form.kind === "week" ? form.days : Array.from({ length: TRAINING_DAYS }, (_, i) => addDays(form.from, i));
}

const dm = (date: IsoDate) => `${Number(date.slice(8))}.${date.slice(5, 7)}`;
// "Tydzień 23–29.11", "Bieganie 23.11–20.12"
export function planTitle(form: PlanForm | PlanCard): string {
  const dates = planDates(form);
  const [first, last] = [dates[0], dates.at(-1)!];
  const range = first === last ? dm(first) : `${first.slice(0, 7) === last.slice(0, 7) ? Number(first.slice(8)) : dm(first)}–${dm(last)}`;
  return `${form.kind === "week" ? "Tydzień" : form.sport === "run" ? "Bieganie" : "Siłownia"} ${range}`;
}

export const countText = (form: PlanForm | PlanCard, n: number): string =>
  form.kind === "week" ? plPlural(n, "blok", "bloki", "bloków") : form.sport === "run" ? plPlural(n, "bieg", "biegi", "biegów") : plPlural(n, "trening", "treningi", "treningów");

// null = the picks do not fit the card
export function readPlanPicks(form: PlanForm, value: unknown): MenuPicks | null {
  const { data } = picksSchema.safeParse(value);
  const isRight = data && data.off.every((i) => i < form.items.length) && Object.entries(data.swaps).every(([i, n]) => n < (form.items[Number(i)]?.slots.length ?? 0));
  return isRight && new Set(data.off).size < form.items.length ? data : null;
}

export function fromPlan(form: PlanForm, { off, swaps }: MenuPicks): { ops: ResolvedOp[]; card: ChangeCard } {
  const kept = form.items.flatMap((item, i) => (off.includes(i) ? [] : [{ item, after: item.slots[swaps[i] ?? 0] }]));
  const ops = kept.map(({ item, after }): ResolvedOp => {
    if (form.kind === "week") return { kind: "add_block", name: item.name, after, ...("projectId" in item && item.projectId && { projectId: item.projectId }) };
    const training = item as TrainingItem;
    const { week } = training;
    if ("run" in training) return { kind: "plan_run", name: item.name, after, km: training.run.km, runKind: training.run.runKind, ...(item.detail && { note: item.detail }) };
    const kg = Object.entries(form.weights?.[training.gym.templateId] ?? {}).flatMap(([exercise, list]) => (list[week - 1] === undefined ? [] : [[exercise, list[week - 1]] as const]));
    return { kind: "plan_gym", name: item.name, templateId: training.gym.templateId, after, weights: Object.fromEntries(kg) };
  });
  const name = planTitle(form);
  const first = kept.map((k) => k.after.date).sort()[0];
  return {
    ops,
    card: { type: "change", modules: [form.kind === "week" ? "calendar" : "sport"], title: "Plan dodany", openTitle: name, rows: [[name, "", countText(form, kept.length)]], link: form.kind === "week" ? calendarLink(first) : sportLink(first) },
  };
}

// The table of changes holds at most 20 000 bytes of the card and of the operations, each as the text of jsonb, which
// has a space after every ":" and ",". Measured as the text of JSON with a margin for them; the picks are the biggest
// they can be, because they are saved into the card at the click.
const ROW_LIMIT = 20_000;
const MARGIN = 1.15;
export function fitsInRow(form: PlanForm): boolean {
  const { ops, card } = fromPlan(form, NO_PICKS);
  const swapped: MenuPicks = { off: [], swaps: Object.fromEntries(form.items.map((_, i) => [i, 1])) };
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length * MARGIN;
  return bytes(ops) <= ROW_LIMIT && bytes({ ...card, text: "", plan: { form, picks: swapped } }) <= ROW_LIMIT;
}
