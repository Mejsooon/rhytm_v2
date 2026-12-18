// A trip on Today for tests: what loadTodayTrip returns at the given moment (profile time zone: Warsaw)
import type { TodayTripData } from "@/features/travel/load-travel";
import { todayTrip, tripCard, tripEvents, tzShift, type TripData } from "@/features/travel/model";
import { lizbona, travelBase } from "@/features/travel/test-data";

export function todayTripData(now: string, data: TripData = lizbona()): TodayTripData | null {
  const { timezone, currency, clock, accounts, defaultAccountId } = travelBase();
  const context = { timezone, currency, clock };
  const trip = todayTrip([data], new Date(now), timezone);
  return (
    trip && {
      trip,
      context,
      accounts,
      defaultAccountId,
      card: tripCard(trip, timezone),
      events: tripEvents(data, trip.today, trip.today, context).filter((e) => e.startMin !== null),
      skipped: [{ key: "b:x:y", date: trip.today, startMin: 780, endMin: 900, title: "Framer — strona klienta", color: null }],
      shift: trip.away ? tzShift(data.trip, timezone) : "",
    }
  );
}
