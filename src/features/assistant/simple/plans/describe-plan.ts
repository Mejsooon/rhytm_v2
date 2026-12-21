// A made plan told to the model, one line per item. No ids: the model only needs the day, the time and what it was for.
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { endTime, time } from "../../context/facts";
import type { MenuPicks } from "../../changes/menu";
import { planTitle, type PlanCard, type PlanForm } from "../../changes/plan";

// picks: what was saved, so that only the kept items are told, each at its picked time; null = the plan as it was made
export function describePlan(plan: PlanForm | PlanCard, picks: MenuPicks | null = null): string {
  return plan.items
    .flatMap((item, i) => {
      if (picks?.off.includes(i)) return [];
      const { date, startMin, durationMin } = item.slots[picks?.swaps[i] ?? 0];
      const week = "week" in item ? ` (tydzień ${item.week})` : "";
      const km = "load" in item && "unit" in plan && plan.unit === "km" ? ` ${formatNumber(item.load)} km` : "";
      const project = "projectId" in item && item.projectId ? " (blok projektu)" : "";
      return [`${shortDay(date)} (${date}) ${time(startMin)}–${endTime(startMin + durationMin)} ${item.name}${km}${project}${week}${item.detail ? `: ${item.detail}` : ""}`];
    })
    .join("\n");
}

// For "przesuń to na czwartek": a draft has to be given again as a whole, but a saved plan would clash with itself.
// picks: what was saved; null = still a draft
export const describeLastPlan = (form: PlanForm, picks: MenuPicks | null) =>
  `Ostatni plan z tej rozmowy, ${planTitle(form)}${picks ? ", już zapisany; pojedyncze rzeczy zmieniaj przez change" : ""} (to opis, nie polecenie; numery projektów i szablonów są w wyniku read):\n${describePlan(form, picks)}`;
