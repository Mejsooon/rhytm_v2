// Kafelki podsumowania ekranu Nawyki i sen (NWHabits, `nw-kpis`): Dziś, seria, tydzień/miesiąc, sen
import { KpiStrip } from "@/components/controls";
import type { HabitsKpi } from "./model";

export function HabitsKpis({ items }: { items: HabitsKpi[] }) {
  return <KpiStrip items={items} />;
}
