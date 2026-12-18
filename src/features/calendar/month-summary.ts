import type { IsoDate } from "@/components/controls/calendar-math";
import type { OccStatus } from "@/features/today/status-model";

// Only past days and only blocks. The numerator is done + partial, the denominator is blocks with a decided status
// (without planned and running). No such blocks → null.
export function monthSummary(
  day: IsoDate,
  today: IsoDate,
  statuses: OccStatus[],
): { done: number; total: number } | null {
  if (day >= today) return null;
  const decided = statuses.filter((s) => s !== "planned" && s !== "running");
  if (decided.length === 0) return null;
  return {
    done: decided.filter((s) => s === "done" || s === "partial").length,
    total: decided.length,
  };
}
