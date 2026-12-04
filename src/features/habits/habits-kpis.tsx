// Kafelki w karcie „Dziś” ekranu Nawyki i sen (NWHabits, `nw-kpis`): seria, tydzień/miesiąc, sen
import { KpiStrip } from "@/components/controls";
import type { HabitsKpi } from "./model";

export function HabitsKpis({ items }: { items: HabitsKpi[] }) {
  return <KpiStrip bare items={items} />;
}
