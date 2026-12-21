// What a made plan uses of the monthly limit. A correction of a plan that was counted uses nothing.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { Plan } from "@/features/plan/limits";
import { planDates, type PlanCard, type PlanForm } from "../../changes/plan";
import { ASSISTANT_LIMITS } from "../../limits";
import type { AssistantUsage } from "../../load-conversations";

export type Planned = { kind: "week" | "training" | "meals"; dates: IsoDate[] };

// Meals of this many days are free
const FREE_MEAL_DAYS = 2;

export const datesFrom = (from: IsoDate, days: number) => Array.from({ length: days }, (_, i) => addDays(from, i));

// null = it is no plan
export function plannedOf({ menu, plan }: { menu?: { days: { date: IsoDate }[] }; plan?: PlanForm | PlanCard }): Planned | null {
  if (menu) return { kind: "meals", dates: menu.days.map((d) => d.date) };
  return plan ? { kind: plan.kind, dates: planDates(plan) } : null;
}

const isFree = ({ kind, dates }: Planned, counted: Planned[]) =>
  (kind === "meals" && dates.length <= FREE_MEAL_DAYS) || counted.some((c) => c.kind === kind && c.dates.some((d) => dates.includes(d)));

// earlier: the cards of the conversation, the oldest first. Only a counted one makes a later one free, so that a chain
// of corrections cannot move on through the month.
export function planUse(next: Planned, earlier: Planned[]): "counts" | "free" {
  const counted = earlier.reduce<Planned[]>((list, p) => (isFree(p, list) ? list : [...list, p]), []);
  return isFree(next, counted) ? "free" : "counts";
}

export const limitText = (plan: Plan, { plan: used, resetsOn }: AssistantUsage): string | null =>
  used >= ASSISTANT_LIMITS[plan].plan ? `Limit ułożonych planów na ten miesiąc jest wykorzystany, następny będzie od ${Number(resetsOn.slice(8))}.${resetsOn.slice(5, 7)}. Powiedz to i nie układaj planu w tekście ani innym narzędziem.` : null;
