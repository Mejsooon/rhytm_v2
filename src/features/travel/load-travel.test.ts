import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";
import { loadTodayTrip, loadTrip, loadTripEvents } from "./load-travel";
import { paymentText, tripBudget } from "./model";

const TRIP = "d1000000-0000-4000-8000-000000000001";
const trip = {
  id: TRIP, user_id: "u1", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon", start_date: "2027-02-12", end_date: "2027-02-16", people: 2, budget: 3000.5,
  stay: "", stay_address: "", stay_lat: null, stay_lon: null, template: "city", color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: [], packing_seen: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null,
};
const point = { id: "p1", trip_id: TRIP, day: 2, start_min: 600, end_min: null, title: "Belém", cost: 36.5, in_calendar: true, place: "", address: "", lat: null, lon: null, kind: "see", at_stay: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null };
const transaction = { id: "t1", trip_id: TRIP, booking_id: null, kind: "expense", amount: 12.5, date: "2026-11-14", account_id: "k", description: "SIM", created_at: "2026-11-14T10:00:00Z", deleted_at: null as string | null };
const block = { id: "b1", title: "Długi bieg", start_local: "2026-09-01T09:00:00", duration_min: 90, category_id: "c1", recurrence: { freq: "custom", byWeekday: [6] }, note: null, remind: false, timezone: "Europe/Warsaw", user_id: "u1", created_at: null, updated_at: null };

function fakeDb(tables: Record<string, unknown> = {}, snapshot: unknown = null) {
  const data: Record<string, unknown> = {
    profiles: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", currency: "PLN" },
    trips: [trip],
    trip_points: [point],
    block_exceptions: [{ block_id: "b1", user_id: "u1", occurrence_date: "2027-02-13", kind: "cancelled", new_duration_min: null, new_start_local: null, new_title: null, trip_id: TRIP }],
    blocks: [block],
    categories: [{ id: "c1", color: "#111111" }],
    money_settings: { default_account_id: "k" },
    ...tables,
  };
  return { from: (t: string) => fakeTable({ data: data[t] ?? [] }), rpc: vi.fn(async () => ({ data: snapshot, error: null })) } as unknown as SupabaseClient<Database>;
}

it("trip page: cents, without the trash and without transactions other than expenses", async () => {
  const snapshot = {
    trip,
    points: [point, { ...point, id: "p2", deleted_at: "2026-11-16T10:00:00Z" }],
    bookings: [],
    items: [],
    payments: [transaction, { ...transaction, id: "t2", deleted_at: "2026-11-16T10:00:00Z" }, { ...transaction, id: "t3", kind: "income" }],
  };
  const page = await loadTrip(fakeDb({}, snapshot), "u1", TRIP, new Date("2026-11-17T12:00:00Z"));
  expect(page).toMatchObject({ today: "2026-11-17", nowMin: 780, currency: "zł", defaultAccountId: "k", data: { trip: { budget: 300050, stayAt: null, at: { lat: 38.72 } }, points: [{ id: "p1", cost: 3650 }], payments: [{ id: "t1", amount: 1250 }] } });
  expect(await loadTrip(fakeDb({}, { ...snapshot, trip: { ...trip, deleted_at: "2026-11-16T10:00:00Z" } }), "u1", TRIP)).toBeNull();
  expect(await loadTrip(fakeDb({}, snapshot), "u1", "not-a-uuid")).toBeNull();
});

it("a payment of a booking in the trash is another expense, and its payment again after a restore; tasks are counted per occurrence", async () => {
  const booking = (deleted_at: string | null) => ({ id: "r1", trip_id: TRIP, kind: "stay", title: "Casa", details: "", code: "", price: 10, per: "group", deleted_at });
  const loadWith = async (deleted_at: string | null) => {
    const snapshot = { trip, points: [], bookings: [booking(deleted_at)], items: [], payments: [{ ...transaction, booking_id: "r1" }] };
    const tasks = [1, 2].map(() => ({ block_id: "b1", occurrence_date: "2027-02-13" }));
    return (await loadTrip(fakeDb({ tasks }, snapshot), "u1", TRIP, new Date("2026-11-17T12:00:00Z")))!;
  };
  const inTrash = await loadWith("2026-11-16T10:00:00Z");
  expect(inTrash.data.payments).toMatchObject([{ bookingId: null, cancelled: true, description: "SIM" }]);
  expect(paymentText(inTrash.data.payments[0])).toBe("SIM (odwołane)");
  expect(tripBudget(inTrash.data)).toMatchObject({ bookings: 0, other: 1250, total: 1250 });
  const live = await loadWith(null);
  expect(live.data.payments).toMatchObject([{ bookingId: "r1" }]);
  expect(tripBudget(live.data)).toMatchObject({ bookings: 1000, other: 0 });
  expect(live.schedule.todo).toEqual({ "b1:2027-02-13": 2 });
});

it("the calendar gets entries of the range and everything the trip skips", async () => {
  const result = await loadTripEvents(fakeDb(), "u1", { from: "2027-02-15", to: "2027-02-21" });
  expect(result.events.map((e) => e.kind)).toEqual(["bar"]);
  expect(result.skips[TRIP]).toEqual([{ key: "b:b1:2027-02-13", date: "2027-02-13", startMin: 540, endMin: 630, title: "Długi bieg", color: "#111111" }]);
});

it("the today screen during a trip has the date and clock of the destination", async () => {
  const result = await loadTodayTrip(fakeDb(), "u1", new Date("2027-02-13T23:30:00Z"));
  // In Warsaw it is already 14.02, 00:30
  expect(result).toMatchObject({ shift: "−1 h", trip: { today: "2027-02-13", nowMin: 1410, away: true }, card: { day: 2, phase: "on" }, events: [{ title: "Belém" }], skipped: [{ title: "Długi bieg" }] });
  expect(await loadTodayTrip(fakeDb({ trips: [] }), "u1", new Date("2027-02-13T12:00:00Z"))).toBeNull();
});
