import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import type { Json } from "@/types/database";

const { getUser, from, rpc, findCity, findRoute, findAddress, searchPlaces } = vi.hoisted(() => ({
  getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), findCity: vi.fn(), findRoute: vi.fn(), findAddress: vi.fn(), searchPlaces: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./geo", () => ({ findCity, findAddress, findRoute, searchPlaces }));

import { addItem, addTripExpense, createTrip, deleteBooking, deleteItem, deleteTripExpense, deleteTripForever, fillPackingList, findPlaces, loadRoute, lookupCity, movePoint, payBooking, refundBooking, restoreBooking, restorePoint, restoreSkipped, saveBooking, savePoint, setTripCalendar, undoTrip, updateTrip } from "./actions";
import type { BookingInput, EditTripInput, NewTripInput, PointInput } from "./schemas";

const uuid = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [TRIP, STAY, POINT, CARD, PAYMENT, NEW_ID] = [1, 2, 3, 4, 5, 6].map(uuid);
const LISBON = { lat: 38.72, lon: -9.14, country: "Portugalia", tz: "Europe/Lisbon" };

const snapshot = () => ({
  trip: {
    id: TRIP, user_id: "u1", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon", start_date: "2027-02-12", end_date: "2027-02-16", people: 2, budget: 3000,
    stay: "Casa Alfama", stay_address: "Rua de São Miguel", stay_lat: 38.71, stay_lon: -9.13, template: "city", color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: ["b:old"], packing_seen: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null,
  },
  points: [{ id: POINT, trip_id: TRIP, day: 5, start_min: 720, end_min: null, title: "Wymeldowanie", cost: 0, in_calendar: false, place: "", address: "", lat: null, lon: null, kind: "bed", at_stay: true, created_at: "2026-11-10T10:00:00Z", deleted_at: null }],
  bookings: [{ id: STAY, trip_id: TRIP, kind: "stay", title: "Casa Alfama · 4 noce", details: "", code: "", price: 920, per: "group", date: null, start_min: null, end_min: null, date2: null, start2: null, end2: null, in_calendar: false, due_date: "2027-02-12", created_at: "2026-11-10T10:00:00Z", deleted_at: null }],
  items: [],
  payments: [{ id: PAYMENT, trip_id: TRIP, booking_id: STAY, kind: "expense", amount: 300, date: "2026-11-14", account_id: CARD, description: "Casa Alfama, zaliczka", created_at: "2026-11-14T10:00:00Z", deleted_at: null }],
});
let state = snapshot();
const tables: Record<string, ReturnType<typeof fakeTable>> = {};
const argsOf = (name: string) => rpc.mock.calls.find(([n]) => n === name)?.[1];

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  state = snapshot();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  Object.assign(tables, {
    profiles: fakeTable({ data: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", currency: "PLN" } }),
    money_accounts: fakeTable({ data: { id: CARD } }),
    money_settings: fakeTable({ data: { default_account_id: CARD } }),
    money_categories: fakeTable({ data: { id: "category" } }),
    money_transactions: fakeTable({ data: [{ id: NEW_ID }] }),
    trips: fakeTable({ data: [{ id: TRIP }] }),
    trip_points: fakeTable({ data: [{ id: POINT }] }),
    trip_items: fakeTable({ data: [] }),
  });
  from.mockImplementation((t: string) => tables[t]);
  rpc.mockImplementation(async (n: string) => ({ data: n === "trip_snapshot" ? state : n === "create_trip" ? { id: TRIP, undo: { id: TRIP, blocks: [] } } : null, error: null }));
});

const newTrip: NewTripInput = { title: " Lizbona ", country: "", start: "2027-02-12", end: "2027-02-16", people: 2, budget: 300000, template: "city", color: "#c2410c", inCalendar: true, inMoney: true, keep: ["Czytanie"], oneOff: [] };
const edit: EditTripInput = { ...newTrip, title: "Lizbona", country: "Portugalia", route: "WAW → LIS", stay: "Casa Alfama", stayAddress: "Rua de São Miguel", dropPoints: false };
const booking: BookingInput = {
  id: STAY, kind: "stay", title: "Casa Alfama · 4 noce", details: "", code: "", price: 92000, per: "group", date: null, startMin: null, endMin: null, date2: null, start2: null, end2: null, inCalendar: false, dueDate: "2027-02-12",
  pay: { mode: "paid", date: "2026-11-17", accountId: CARD, deposit: 0 },
};
const point: PointInput = { id: NEW_ID, day: 2, startMin: 540, endMin: null, title: "Belém", cost: 3600, inCalendar: true, place: "", address: "", at: null, kind: "see", atStay: false };

describe("trip", () => {
  it("redirects to /logowanie without a session, also when searching for places", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createTrip(newTrip)).rejects.toThrow("REDIRECT:/logowanie");
    await expect(findPlaces("fado", null)).rejects.toThrow("REDIRECT:/logowanie");
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it("new trip: money first, then the trip with its place, timezone and list from the template", async () => {
    findCity.mockResolvedValue(LISBON);
    expect(await createTrip(newTrip)).toEqual({ ok: true, id: TRIP, undo: { id: TRIP, blocks: [] } });
    expect(rpc.mock.calls.map(([n]) => n)).toEqual(["ensure_money", "create_trip"]);
    const { p } = argsOf("create_trip");
    expect(p).toMatchObject({ title: "Lizbona", country: "Portugalia", route: "WAW → LIS", tz: "Europe/Lisbon", lat: 38.72, budget: 3000, keep: ["Czytanie"] });
    expect(p.items).toHaveLength(9);
  });

  it("a new trip takes its stay and route, and looks up only an address without a place", async () => {
    findCity.mockResolvedValue(LISBON);
    findAddress.mockResolvedValue({ lat: 38.7, lon: -9.1 });
    await createTrip({ ...newTrip, route: "KRK → LIS", stay: "Casa Alfama", stayAddress: "Rua de São Miguel" });
    expect(argsOf("create_trip").p).toMatchObject({ route: "KRK → LIS", stay: "Casa Alfama", stay_address: "Rua de São Miguel", stay_lat: 38.7, stay_lon: -9.1 });

    vi.clearAllMocks();
    await createTrip({ ...newTrip, stay: "Casa Alfama", stayAddress: "", stayAt: { lat: 38.71, lon: -9.13 } });
    expect(argsOf("create_trip").p).toMatchObject({ stay_lat: 38.71, stay_lon: -9.13 });
    expect(findAddress).not.toHaveBeenCalled();
  });

  it("a new trip saves when the map does not know the place or does not answer", async () => {
    findCity.mockResolvedValue(null);
    expect((await createTrip({ ...newTrip, title: "Chatka", template: null })).ok).toBe(true);
    expect(argsOf("create_trip").p).toMatchObject({ lat: null, lon: null, tz: null, country: "", route: "WAW → CHA", items: [] });
  });

  it("rejects bad dates and a bad budget without writing", async () => {
    expect(await createTrip({ ...newTrip, end: "2027-02-11" })).toEqual({ ok: false, message: "Powrót nie może być wcześniej niż wyjazd." });
    expect(await createTrip({ ...newTrip, end: "2027-03-15" })).toEqual({ ok: false, message: "Wyjazd może mieć najwyżej 30 nocy." });
    expect((await createTrip({ ...newTrip, budget: 50 })).ok).toBe(false);
    expect((await createTrip({ ...newTrip, title: " " })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an edit looks places up only after the destination or the address changes", async () => {
    expect(await updateTrip(TRIP, edit)).toEqual({ ok: true, undo: state });
    expect([findCity.mock.calls.length, findAddress.mock.calls.length]).toEqual([0, 0]);
    expect(argsOf("update_trip")).toMatchObject({ p_items: null, p: { stay_lat: 38.71 } });
    expect(argsOf("update_trip").p).not.toHaveProperty("lat");

    rpc.mockClear();
    findCity.mockResolvedValueOnce(null).mockResolvedValueOnce({ lat: 41.15, lon: -8.62, country: "Portugalia", tz: "Europe/Lisbon" });
    findAddress.mockResolvedValue(null);
    await updateTrip(TRIP, { ...edit, title: "Porto", template: "beach" });
    expect(findCity.mock.calls).toEqual([["Porto, Portugalia"], ["Porto"]]);
    expect(findAddress).toHaveBeenCalledWith("Rua de São Miguel, Porto", expect.objectContaining({ lat: 41.15 }));
    expect(argsOf("update_trip")).toMatchObject({ p: { lat: 41.15, route: "WAW → OPO", stay_lat: null, stay_lon: null } });
    expect(argsOf("update_trip").p_items).toHaveLength(10);
  });

  it("a stay chosen on the map wins over its address", async () => {
    await updateTrip(TRIP, { ...edit, stayAddress: "Rua Nova", stayAt: { lat: 38.75, lon: -9.2 } });
    expect(argsOf("update_trip").p).toMatchObject({ stay_address: "Rua Nova", stay_lat: 38.75, stay_lon: -9.2 });
    expect(findAddress).not.toHaveBeenCalled();
  });

  it("an edit keeps the place when the map does not answer or does not know the added words", async () => {
    const edited = async (change: Partial<EditTripInput>) => {
      rpc.mockClear();
      expect((await updateTrip(TRIP, { ...edit, ...change })).ok).toBe(true);
      return argsOf("update_trip").p;
    };
    findCity.mockResolvedValue(undefined);
    findAddress.mockResolvedValue(undefined);
    for (const change of [{ country: "Hiszpania" }, { title: "Porto" }, { stayAddress: "Rua Nova 1" }]) {
      const p = await edited(change);
      expect([change, "lat" in p, "tz" in p, p.stay_lat]).toEqual([change, false, false, 38.71]);
    }
    findCity.mockResolvedValue(null);
    findAddress.mockResolvedValue(null);
    for (const change of [{ country: "Hiszpania" }, { title: "Lizbona z Olą" }, { stayAddress: "Rua de São Miguel 5" }]) {
      const p = await edited(change);
      expect([change, "lat" in p, p.stay_lat, p.route]).toEqual([change, false, 38.71, "WAW → LIS"]);
    }
    expect(await edited({ title: "Chatka" })).toMatchObject({ lat: null, lon: null, tz: null, stay_lat: null, route: "WAW → CHA" });
    expect(await edited({ stayAddress: "Inna 7" })).toMatchObject({ stay_lat: null, stay_lon: null });
    expect(await edited({ stayAddress: "" })).toMatchObject({ stay_lat: null });
  });

  it("clears the place of the stay when it was taken off, and keeps one without an address", async () => {
    await updateTrip(TRIP, { ...edit, stayAt: null });
    expect(argsOf("update_trip").p).toMatchObject({ stay_lat: null, stay_lon: null });
    rpc.mockClear();
    state.trip.stay_address = "";
    await updateTrip(TRIP, { ...edit, stayAddress: "" });
    expect(argsOf("update_trip").p).toMatchObject({ stay_lat: 38.71, stay_lon: -9.13 });
  });

  it("one switch of the phone changes only its field of the saved trip", async () => {
    state.trip.title = "Changed on the web";
    await setTripCalendar(TRIP, false);
    expect(argsOf("update_trip")).toMatchObject({ p: { title: "Changed on the web", budget: 3000, stay_lat: 38.71, in_calendar: false }, p_items: null });
    rpc.mockClear();
    // The same template again, after the list was emptied
    await fillPackingList(TRIP, "city");
    expect(argsOf("update_trip").p.template).toBe("city");
    expect(argsOf("update_trip").p_items).toHaveLength(9);
  });

  it("a trip in the trash or of another user takes no changes", async () => {
    state.trip.deleted_at = "2026-11-16T10:00:00Z";
    expect(await updateTrip(TRIP, edit)).toEqual({ ok: false, message: "Nie ma już takiego wyjazdu." });
    expect(argsOf("update_trip")).toBeUndefined();
    expect((await updateTrip("foreign", edit)).ok).toBe(false);
  });

  it("shortening without consent to drop points comes back with an explanation", async () => {
    rpc.mockImplementation(async (n: string) => (n === "trip_snapshot" ? { data: state, error: null } : { data: null, error: { message: "points_out_of_range" } }));
    expect(await updateTrip(TRIP, { ...edit, end: "2027-02-14" })).toEqual({ ok: false, message: "Skrócenie wyjazdu usunie punkty planu. Zaznacz zgodę." });
  });

  it("restoring an activity adds its key, and undo takes only a snapshot", async () => {
    const key = `b:${uuid(9)}:2027-02-13`;
    // An overlapping trip stops skipping the activity too
    tables.trips = fakeTable({ data: [{ id: TRIP, restored: ["b:old"] }, { id: uuid(8), restored: [] }, { id: uuid(7), restored: [key] }] });
    expect((await restoreSkipped(TRIP, key)).ok).toBe(true);
    expect(tables.trips.update.mock.calls).toEqual([[{ restored: ["b:old", key] }], [{ restored: [key] }]]);
    expect([tables.trips.lte.mock.calls, tables.trips.gte.mock.calls]).toEqual([[["start_date", "2027-02-13"]], [["end_date", "2027-02-13"]]]);
    expect((await restoreSkipped(TRIP, "anything")).ok).toBe(false);
    expect(await undoTrip(state as unknown as Json)).toEqual({ ok: true });
    expect(argsOf("trip_restore")).toEqual({ p_snapshot: state });
    expect((await undoTrip({ trip: {} })).ok).toBe(false);
  });
});

describe("day plan", () => {
  it("a new point is inserted, a known one is updated, both with undo", async () => {
    expect(await savePoint(TRIP, { ...point, startMin: null })).toEqual({ ok: true, undo: state });
    expect(tables.trip_points.insert).toHaveBeenCalledWith(expect.objectContaining({ id: NEW_ID, trip_id: TRIP, cost: 36, in_calendar: false }));
    await savePoint(TRIP, { ...point, id: POINT });
    expect(tables.trip_points.update).toHaveBeenCalledWith(expect.objectContaining({ start_min: 540, in_calendar: true }));
  });

  it("a point stays within the trip days and has valid times", async () => {
    expect((await savePoint(TRIP, { ...point, day: 6 })).ok).toBe(false);
    expect((await savePoint(TRIP, { ...point, endMin: 540 })).ok).toBe(false);
    expect((await movePoint(TRIP, POINT, { day: 6, startMin: 600, endMin: 660 })).ok).toBe(false);
    expect((await movePoint(TRIP, uuid(77), { day: 1, startMin: 600, endMin: 660 })).ok).toBe(false);
    expect(tables.trip_points.update).not.toHaveBeenCalled();
    expect((await movePoint(TRIP, POINT, { day: 1, startMin: 600, endMin: 660 })).ok).toBe(true);
  });
});

describe("bookings and money", () => {
  const sentPayments = () => argsOf("save_trip_booking").p.payments;

  it("a paid booking adds only the rest and remembers the due date", async () => {
    expect((await saveBooking(TRIP, booking)).ok).toBe(true);
    expect(argsOf("save_trip_booking").p).toMatchObject({ id: STAY, trip_id: TRIP, price: 920, due_date: "2027-02-12" });
    expect(sentPayments()).toEqual([
      { id: PAYMENT, amount: 300, date: "2026-11-14", account_id: CARD, description: "Casa Alfama, zaliczka" },
      { amount: 620, date: "2026-11-17", account_id: CARD, description: "Casa Alfama, reszta" },
    ]);
  });

  it("checks dates and amounts on the server", async () => {
    const invalid = async (change: Partial<BookingInput>) => (await saveBooking(TRIP, { ...booking, ...change })).ok;
    const pay = booking.pay;
    expect(await invalid({ pay: { ...pay, date: "2026-11-18" } })).toBe(false);
    expect(await invalid({ pay: { ...pay, mode: "deposit", deposit: 92000 } })).toBe(false);
    expect(await invalid({ pay: { ...pay, mode: "due" }, dueDate: "2026-11-16" })).toBe(false);
    expect(await invalid({ date: "2027-02-17" })).toBe(false);
    expect(await invalid({ startMin: 600, endMin: 600 })).toBe(false);
    expect(await invalid({ kind: "flight", date: "2027-02-12", startMin: 600, date2: "2027-02-16" })).toBe(false);
    expect(argsOf("save_trip_booking")).toBeUndefined();
  });

  it("a new booking uses the id from the browser, and a retry after a lost response does not pay twice", async () => {
    const newBooking = { ...booking, id: NEW_ID };
    expect((await saveBooking(TRIP, newBooking)).ok).toBe(true);
    expect(argsOf("save_trip_booking").p).toMatchObject({ id: NEW_ID, trip_id: TRIP });
    expect(sentPayments()).toMatchObject([{ amount: 920 }]);
    rpc.mockClear();
    // The first save did get through
    state.bookings.push({ ...state.bookings[0], id: NEW_ID });
    state.payments.push({ ...state.payments[0], id: uuid(60), booking_id: NEW_ID, amount: 920 });
    expect((await saveBooking(TRIP, newBooking)).ok).toBe(true);
    expect(sentPayments()).toMatchObject([{ id: uuid(60), amount: 920 }]);
  });

  it("a deposit is not smaller than the saved refunds", async () => {
    state.payments.push({ ...state.payments[0], id: uuid(61), amount: -200 });
    const deposit = (deposit: number) => saveBooking(TRIP, { ...booking, pay: { ...booking.pay, mode: "deposit", deposit } });
    expect(await deposit(19900)).toEqual({ ok: false, message: "Zaliczka nie może być mniejsza niż zapisane zwroty." });
    expect((await deposit(20000)).ok).toBe(true);
  });

  it("an account that is archived or of another user takes no payment", async () => {
    tables.money_accounts = fakeTable({ data: null });
    expect(await saveBooking(TRIP, { ...booking, pay: { ...booking.pay, accountId: uuid(50) } })).toEqual({ ok: false, message: "Wybierz aktywne konto." });
  });

  it("mark as paid: the rest today from the default account, nothing the second time", async () => {
    expect((await payBooking(TRIP, STAY)).ok).toBe(true);
    // No payment list: a payment from another tab stays, and the database counts the rest up to the full price
    expect(argsOf("save_trip_booking").p).toEqual({ id: STAY, add: [{ up_to: 920, date: "2026-11-17", account_id: CARD, description: "Casa Alfama, reszta" }] });
    rpc.mockClear();
    state.payments[0].amount = 920;
    expect((await payBooking(TRIP, STAY)).ok).toBe(true);
    expect(argsOf("save_trip_booking")).toBeUndefined();
  });

  it("pays from the chosen account when it is active", async () => {
    expect((await payBooking(TRIP, STAY, uuid(51))).ok).toBe(true);
    expect(argsOf("save_trip_booking").p.add[0]).toMatchObject({ account_id: uuid(51) });
    rpc.mockClear();
    tables.money_accounts = fakeTable({ data: null });
    expect(await payBooking(TRIP, STAY, uuid(51))).toEqual({ ok: false, message: "Wybierz aktywne konto." });
    expect(argsOf("save_trip_booking")).toBeUndefined();
  });

  it("a refund is only added, and the database rejects one that is too big", async () => {
    const refundInput = { id: NEW_ID, amount: 30000, accountId: CARD };
    expect((await refundBooking(TRIP, STAY, refundInput)).ok).toBe(true);
    expect(argsOf("save_trip_booking").p).toEqual({ id: STAY, add: [{ id: NEW_ID, amount: -300, date: "2026-11-17", account_id: CARD, description: "Casa Alfama, zwrot" }] });
    expect((await refundBooking(TRIP, STAY, { ...refundInput, amount: 0 })).ok).toBe(false);
    rpc.mockImplementation(async (n: string) => (n === "trip_snapshot" ? { data: state, error: null } : { data: null, error: { message: "refund_too_big" } }));
    expect(await refundBooking(TRIP, STAY, refundInput)).toEqual({ ok: false, message: "Zwroty nie mogą być większe niż zapłacona kwota." });
  });

  it("an expense of a trip outside money is marked as outside, and a repeated save updates the same row", async () => {
    state.trip.in_money = false;
    const coffee = { id: NEW_ID, description: "Kawa", amount: 1250 };
    expect((await addTripExpense(TRIP, coffee)).ok).toBe(true);
    expect(tables.money_transactions.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: NEW_ID, kind: "expense", amount: 12.5, date: "2026-11-17", category_id: "category", account_id: CARD, trip_id: TRIP, outside: true }));
    expect((await addTripExpense(TRIP, { ...coffee, date: "2026-11-18" })).ok).toBe(false);
  });

  it("a payment left by a deleted booking is removed like any other expense, one of a live booking is not", async () => {
    expect((await deleteTripExpense(TRIP, PAYMENT)).ok).toBe(false);
    Object.assign(state.bookings[0], { deleted_at: "2026-11-16T10:00:00Z" });
    expect((await deleteTripExpense(TRIP, PAYMENT)).ok).toBe(true);
    expect(tables.money_transactions.update).toHaveBeenCalledTimes(1);
  });

  it("deletes only a booking of this trip", async () => {
    expect((await deleteBooking(TRIP, uuid(99), true)).ok).toBe(false);
    expect((await deleteBooking(TRIP, STAY, true)).ok).toBe(true);
    expect(argsOf("delete_trip_booking")).toEqual({ p_id: STAY, p_keep: true });
  });
});

it("a repeated packing item has its own message", async () => {
  tables.trip_items = fakeTable({ error: { code: "23505", message: "duplicate" } });
  expect(await addItem(TRIP, { id: NEW_ID, grp: "Ubrania", title: "Sweter" })).toEqual({ ok: false, message: "„Sweter” jest już na liście." });
});

it("deletes only an item that is still on the list of this trip", async () => {
  tables.trip_items = fakeTable({ data: [{ id: NEW_ID }] });
  expect((await deleteItem(TRIP, NEW_ID)).ok).toBe(true);
  expect(tables.trip_items.eq.mock.calls).toEqual([["id", NEW_ID], ["trip_id", TRIP]]);
  tables.trip_items = fakeTable({ data: [] });
  expect(await deleteItem(TRIP, NEW_ID)).toEqual({ ok: false, message: "Nie ma już takiej rzeczy na liście." });
});

it("place search takes only short queries", async () => {
  searchPlaces.mockResolvedValue([]);
  await findPlaces("x".repeat(121), null);
  await lookupCity("a");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([0, 0]);
  await findPlaces(" fado ", { lat: 38.7, lon: -9.1 });
  expect(searchPlaces).toHaveBeenCalledWith("fado", { lat: 38.7, lon: -9.1 }, false);
});

it("place search has a limit per minute, separate for every account", async () => {
  searchPlaces.mockResolvedValue([]);
  getUser.mockResolvedValue({ data: { user: { id: "busy" } } });
  for (let i = 0; i < 29; i++) await findPlaces("fado", null);
  await lookupCity("Lizbona");
  await findPlaces("fado", null, true);
  await lookupCity("Porto");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([29, 1]);
  getUser.mockResolvedValue({ data: { user: { id: "other" } } });
  await findPlaces("fado", null, true);
  expect(searchPlaces).toHaveBeenLastCalledWith("fado", null, true);
  getUser.mockResolvedValue({ data: { user: { id: "busy" } } });
  vi.setSystemTime(Date.now() + 60_001);
  await lookupCity("Porto");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([30, 2]);
});

describe("trash", () => {
  const pointOnDay = (day: number, deleted_at: string | null = null) =>
    fakeTable({ data: [{ id: POINT }], single: { day, trips: { title: "Lizbona", start_date: "2027-02-12", end_date: "2027-02-14", deleted_at } } });

  it("a point returns only to a live trip that still has its day", async () => {
    tables.trip_points = pointOnDay(3);
    expect(await restorePoint(POINT)).toEqual({ ok: true });
    expect(tables.trip_points.update).toHaveBeenCalledWith({ deleted_at: null });

    tables.trip_points = pointOnDay(4);
    expect(await restorePoint(POINT)).toEqual({ ok: false, message: "Punkt był w dniu 4, a wyjazd „Lizbona” ma teraz 3 dni. Najpierw wydłuż wyjazd." });
    expect(tables.trip_points.update).not.toHaveBeenCalled();
    tables.trip_points = pointOnDay(1, "2026-11-16T10:00:00Z");
    expect(await restorePoint(POINT)).toEqual({ ok: false, message: "Wyjazd „Lizbona” jest w Koszu. Najpierw przywróć wyjazd." });
    expect(tables.trip_points.update).not.toHaveBeenCalled();
  });

  it("a booking of a deleted trip does not return silently", async () => {
    tables.trip_bookings = fakeTable({ data: [{ id: STAY }], single: { trips: { title: "Lizbona", deleted_at: "2026-11-16T10:00:00Z" } } });
    expect(await restoreBooking(STAY)).toEqual({ ok: false, message: "Wyjazd „Lizbona” jest w Koszu. Najpierw przywróć wyjazd." });
    expect(tables.trip_bookings.update).not.toHaveBeenCalled();
    tables.trip_bookings = fakeTable({ data: [{ id: STAY }], single: { trips: { title: "Lizbona", deleted_at: null } } });
    expect(await restoreBooking(STAY)).toEqual({ ok: true });
  });

  it("only what is in the trash is deleted forever", async () => {
    expect(await deleteTripForever(TRIP)).toEqual({ ok: true });
    expect(tables.trips.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tables.trips = fakeTable({ data: [] });
    expect(await deleteTripForever(TRIP)).toEqual({ ok: false, message: "Nie ma już takiego wyjazdu." });
  });
});

describe("routes", () => {
  // The database snapshot also has fields that the short version at the top of the file lacks
  const belem = (change: object = {}) => ({ ...state.points[0], id: NEW_ID, day: 2, start_min: 540, title: "Belém", at_stay: false, lat: 38.6979, lon: -9.2068, travel: null, route: null, ...change }) as unknown as (typeof state.points)[number];

  it("takes positions from the database and saves the route with the point", async () => {
    state.points.push(belem());
    findRoute.mockResolvedValue({ km: 7.4, min: 11, line: "abc" });
    const route = await loadRoute(TRIP, NEW_ID);
    expect(findRoute).toHaveBeenCalledWith("car", { lat: 38.71, lon: -9.13 }, { lat: 38.6979, lon: -9.2068 });
    expect(route).toEqual({ key: "car:38.71000,-9.13000:38.69790,-9.20680", km: 7.4, min: 11, line: "abc" });
    expect(tables.trip_points.update).toHaveBeenCalledWith({ route });
    state.points[1] = belem({ route });
    expect(await loadRoute(TRIP, NEW_ID)).toEqual(route);
    expect(findRoute).toHaveBeenCalledTimes(1);
  });

  it("a straight line, a point without a leg and a silent server write nothing", async () => {
    state.points.push(belem({ travel: "straight" }));
    expect(await loadRoute(TRIP, NEW_ID)).toBeNull();
    expect(await loadRoute(TRIP, uuid(77))).toBeNull();
    expect(findRoute).not.toHaveBeenCalled();
    state.points[1] = belem();
    findRoute.mockResolvedValue(null);
    expect(await loadRoute(TRIP, NEW_ID)).toBeNull();
    expect(tables.trip_points.update).not.toHaveBeenCalled();
  });
});
