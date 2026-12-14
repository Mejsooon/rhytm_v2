import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";
import { loadTodayTrip, loadTrip, loadTripEvents } from "./load-travel";
import { paymentText, tripBudget } from "./model";

const WYJAZD = "d1000000-0000-4000-8000-000000000001";
const wyjazd = {
  id: WYJAZD, user_id: "u1", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon", start_date: "2027-02-12", end_date: "2027-02-16", people: 2, budget: 3000.5,
  stay: "", stay_address: "", stay_lat: null, stay_lon: null, template: "city", color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: [], packing_seen: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null,
};
const punkt = { id: "p1", trip_id: WYJAZD, day: 2, start_min: 600, end_min: null, title: "Belém", cost: 36.5, in_calendar: true, place: "", address: "", lat: null, lon: null, kind: "see", at_stay: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null };
const transakcja = { id: "t1", trip_id: WYJAZD, booking_id: null, kind: "expense", amount: 12.5, date: "2026-11-14", account_id: "k", description: "SIM", created_at: "2026-11-14T10:00:00Z", deleted_at: null as string | null };
const blok = { id: "b1", title: "Długi bieg", start_local: "2026-09-01T09:00:00", duration_min: 90, category_id: "c1", recurrence: { freq: "custom", byWeekday: [6] }, note: null, remind: false, timezone: "Europe/Warsaw", user_id: "u1", created_at: null, updated_at: null };

function baza(tabele: Record<string, unknown> = {}, migawka: unknown = null) {
  const dane: Record<string, unknown> = {
    profiles: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", currency: "PLN" },
    trips: [wyjazd],
    trip_points: [punkt],
    block_exceptions: [{ block_id: "b1", user_id: "u1", occurrence_date: "2027-02-13", kind: "cancelled", new_duration_min: null, new_start_local: null, new_title: null, trip_id: WYJAZD }],
    blocks: [blok],
    categories: [{ id: "c1", color: "#111111" }],
    money_settings: { default_account_id: "k" },
    ...tabele,
  };
  return { from: (t: string) => fakeTable({ data: dane[t] ?? [] }), rpc: vi.fn(async () => ({ data: migawka, error: null })) } as unknown as SupabaseClient<Database>;
}

it("strona wyjazdu: grosze, bez Kosza i bez transakcji innych niż wydatki", async () => {
  const migawka = {
    trip: wyjazd,
    points: [punkt, { ...punkt, id: "p2", deleted_at: "2026-11-16T10:00:00Z" }],
    bookings: [],
    items: [],
    payments: [transakcja, { ...transakcja, id: "t2", deleted_at: "2026-11-16T10:00:00Z" }, { ...transakcja, id: "t3", kind: "income" }],
  };
  const strona = await loadTrip(baza({}, migawka), "u1", WYJAZD, new Date("2026-11-17T12:00:00Z"));
  expect(strona).toMatchObject({ today: "2026-11-17", nowMin: 780, currency: "zł", defaultAccountId: "k", data: { trip: { budget: 300050, stayAt: null, at: { lat: 38.72 } }, points: [{ id: "p1", cost: 3650 }], payments: [{ id: "t1", amount: 1250 }] } });
  expect(await loadTrip(baza({}, { ...migawka, trip: { ...wyjazd, deleted_at: "2026-11-16T10:00:00Z" } }), "u1", WYJAZD)).toBeNull();
  expect(await loadTrip(baza({}, migawka), "u1", "nie-uuid")).toBeNull();
});

it("zapłata po rezerwacji z Kosza jest innym wydatkiem, po przywróceniu znów jej wpłatą; zadania liczone na wystąpienie", async () => {
  const rezerwacja = (deleted_at: string | null) => ({ id: "r1", trip_id: WYJAZD, kind: "stay", title: "Casa", details: "", code: "", price: 10, per: "group", deleted_at });
  const strona = async (deleted_at: string | null) => {
    const migawka = { trip: wyjazd, points: [], bookings: [rezerwacja(deleted_at)], items: [], payments: [{ ...transakcja, booking_id: "r1" }] };
    const zadania = [1, 2].map(() => ({ block_id: "b1", occurrence_date: "2027-02-13" }));
    return (await loadTrip(baza({ tasks: zadania }, migawka), "u1", WYJAZD, new Date("2026-11-17T12:00:00Z")))!;
  };
  const wKoszu = await strona("2026-11-16T10:00:00Z");
  expect(wKoszu.data.payments).toMatchObject([{ bookingId: null, cancelled: true, description: "SIM" }]);
  expect(paymentText(wKoszu.data.payments[0])).toBe("SIM (odwołane)");
  expect(tripBudget(wKoszu.data)).toMatchObject({ bookings: 0, other: 1250, total: 1250 });
  const zywa = await strona(null);
  expect(zywa.data.payments).toMatchObject([{ bookingId: "r1" }]);
  expect(tripBudget(zywa.data)).toMatchObject({ bookings: 1000, other: 0 });
  expect(zywa.schedule.todo).toEqual({ "b1:2027-02-13": 2 });
});

it("Kalendarz dostaje wpisy z zakresu i pominięte całego wyjazdu", async () => {
  const w = await loadTripEvents(baza(), "u1", { from: "2027-02-15", to: "2027-02-21" });
  expect(w.events.map((e) => e.kind)).toEqual(["bar"]);
  expect(w.skips[WYJAZD]).toEqual([{ key: "b:b1:2027-02-13", date: "2027-02-13", startMin: 540, endMin: 630, title: "Długi bieg", color: "#111111" }]);
});

it("Dziś w trakcie wyjazdu ma datę i zegar celu", async () => {
  const w = await loadTodayTrip(baza(), "u1", new Date("2027-02-13T23:30:00Z"));
  // W Warszawie jest już 14.02, 00:30
  expect(w).toMatchObject({ shift: "−1 h", trip: { today: "2027-02-13", nowMin: 1410, away: true }, card: { day: 2, phase: "on" }, events: [{ title: "Belém" }], skipped: [{ title: "Długi bieg" }] });
  expect(await loadTodayTrip(baza({ trips: [] }), "u1", new Date("2027-02-13T12:00:00Z"))).toBeNull();
});
