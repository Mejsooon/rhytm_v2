// A made plan told to the model, one line per item. No ids: the model only needs the day, the time and what it was for.
import { shortDay } from "@/features/sport/week-model";
import { time } from "../../context/facts";
import type { MenuPicks } from "../../changes/menu";
import type { PlanCard, PlanForm } from "../../changes/plan";
import { endTime } from "../../changes/targets";

// picks: what was saved, so that only the kept items are told, each at its picked time; null = the plan as it was made
export function describePlan(plan: PlanForm | PlanCard, picks: MenuPicks | null = null): string {
  return plan.items
    .flatMap((item, i) => {
      if (picks?.off.includes(i)) return [];
      const { date, startMin, durationMin } = item.slots[picks?.swaps[i] ?? 0];
      const week = "week" in item ? ` (tydzień ${item.week})` : "";
      return [`${shortDay(date)} (${date}) ${time(startMin)}–${endTime(startMin + durationMin)} ${item.name}${week}${item.detail ? `: ${item.detail}` : ""}`];
    })
    .join("\n");
}
