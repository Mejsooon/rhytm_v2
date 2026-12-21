// The day of a return, for the server and for the screen
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { shortDay } from "@/features/sport/week-model";
import type { ReturnState, ReturnView } from "./return-store";

export const OPEN_STATES: ReturnState[] = ["waiting", "ready"];
export const isOpenReturn = ({ state }: Pick<ReturnView, "state">) => OPEN_STATES.includes(state);

// "data" = once there is enough of it
export type ReturnDay = IsoDate | "data";

// When the assistant comes back. A prepared review or question about a paused habit is its own idea, not a day that was set.
// Another prepared card has come already, unless it was put off till tomorrow.
export function returnDayOf(returns: Pick<ReturnView, "kind" | "state" | "dueOn">[], today: IsoDate): ReturnDay | undefined {
  const open = returns.findLast((r) => isOpenReturn(r) && !(r.state === "ready" && (r.kind === "review" || r.kind === "resume" || (r.dueOn !== null && r.dueOn <= today))));
  return open && (open.dueOn ?? "data");
}

// "Wrócę pon. 23.11"
export const returnText = (day: ReturnDay) => (day === "data" ? "Wrócę, gdy się uzbiera" : `Wrócę ${shortDay(day)}`);

export function returnChoices(today: IsoDate): { date: IsoDate; label: string; note: string }[] {
  const days = [
    { date: addDays(today, 8 - weekdayOf(today)), note: "po weekendzie" },
    { date: addDays(today, 7), note: "za tydzień" },
    { date: addDays(today, 14), note: "za dwa tygodnie" },
  ];
  // On a Monday the first two are the same day
  return days.filter(({ date }, i) => days.findIndex((d) => d.date === date) === i).map(({ date, note }) => ({ date, label: shortDay(date), note }));
}
