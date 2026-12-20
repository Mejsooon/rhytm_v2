import { plPlural } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { nightsText } from "@/features/travel/list-model";
import { dayPoints, rangeText, tripDays, whenText, type PlanRow, type TravelData } from "@/features/travel/model";
import { clean, listed, sourceContext, time, type Budget, type SourceContext } from "./facts";

export function travelContext(d: TravelData, { deep }: Budget): SourceContext {
  const trips = d.trips
    .filter((t) => t.state !== "past")
    .sort((a, b) => a.trip.start.localeCompare(b.trip.start))
    // dayPoints adds flights from bookings, and bookings stay out
    .map((t) => ({ ...t, plan: tripDays(t.trip).map((x) => ({ ...x, rows: dayPoints({ ...t, bookings: [] }, x.day, d.timezone) })) }));
  const point = (r: PlanRow) => {
    const end = r.guessedEnd || r.endMin === null ? "" : `–${time(r.endMin)}`;
    return `${r.startMin === null ? "" : `${time(r.startMin)}${end} `}${clean(r.title)}`;
  };

  // "1 (dzień 4, pon. 15.02)"
  const empty = (plan: { day: number; date: string; rows: PlanRow[] }[]) => {
    const days = plan.filter((x) => x.rows.length === 0);
    return `${days.length}${days.length > 0 ? ` (${listed(days.map((x) => `dzień ${x.day}, ${shortDay(x.date)}`), 10, "; ")})` : ""}`;
  };

  return sourceContext("travel", { today: d.today, deep }, plPlural(trips.length, "wyjazd", "wyjazdy", "wyjazdów"), [
    `${trips.some((t) => t.state === "now") ? "Trwające i nadchodzące" : "Nadchodzące"} wyjazdy: ${trips.length}.`,
    ...trips.map(
      ({ trip, nights, plan }) =>
        `Wyjazd „${clean(trip.title)}”: ${rangeText(trip.start, trip.end, true)}, ${nightsText(nights)}, ${whenText(trip, d.today)}. Dni bez punktów w planie: ${empty(plan)} z ${plan.length} (rezerwacji tu nie widać).`,
    ),
    ...trips.flatMap(({ trip, plan }) =>
      plan.filter((x) => x.rows.length > 0).map((x) => `„${clean(trip.title)}”, dzień ${x.day} (${shortDay(x.date)}): ${listed(x.rows.map(point), 12, "; ")}.`),
    ),
  ]);
}
