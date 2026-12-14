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

import { addItem, addTripExpense, createTrip, deleteBooking, deleteTripExpense, deleteTripForever, findPlaces, loadRoute, lookupCity, movePoint, payBooking, refundBooking, restoreBooking, restorePoint, restoreSkipped, saveBooking, savePoint, undoTrip, updateTrip } from "./actions";
import type { BookingInput, EditTripInput, NewTripInput, PointInput } from "./schemas";

const uuid = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [WYJAZD, NOCLEG, PUNKT, KARTA, WPLATA, NOWY] = [1, 2, 3, 4, 5, 6].map(uuid);
const LIZBONA = { lat: 38.72, lon: -9.14, country: "Portugalia", tz: "Europe/Lisbon" };

const snapshot = () => ({
  trip: {
    id: WYJAZD, user_id: "u1", title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon", start_date: "2027-02-12", end_date: "2027-02-16", people: 2, budget: 3000,
    stay: "Casa Alfama", stay_address: "Rua de São Miguel", stay_lat: 38.71, stay_lon: -9.13, template: "city", color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: ["b:stary"], packing_seen: false, created_at: "2026-11-10T10:00:00Z", deleted_at: null as string | null,
  },
  points: [{ id: PUNKT, trip_id: WYJAZD, day: 5, start_min: 720, end_min: null, title: "Wymeldowanie", cost: 0, in_calendar: false, place: "", address: "", lat: null, lon: null, kind: "bed", at_stay: true, created_at: "2026-11-10T10:00:00Z", deleted_at: null }],
  bookings: [{ id: NOCLEG, trip_id: WYJAZD, kind: "stay", title: "Casa Alfama · 4 noce", details: "", code: "", price: 920, per: "group", date: null, start_min: null, end_min: null, date2: null, start2: null, end2: null, in_calendar: false, due_date: "2027-02-12", created_at: "2026-11-10T10:00:00Z", deleted_at: null }],
  items: [],
  payments: [{ id: WPLATA, trip_id: WYJAZD, booking_id: NOCLEG, kind: "expense", amount: 300, date: "2026-11-14", account_id: KARTA, description: "Casa Alfama, zaliczka", created_at: "2026-11-14T10:00:00Z", deleted_at: null }],
});
let stan = snapshot();
const tabele: Record<string, ReturnType<typeof fakeTable>> = {};
const argumenty = (nazwa: string) => rpc.mock.calls.find(([n]) => n === nazwa)?.[1];

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  stan = snapshot();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  Object.assign(tabele, {
    profiles: fakeTable({ data: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", currency: "PLN" } }),
    money_accounts: fakeTable({ data: { id: KARTA } }),
    money_settings: fakeTable({ data: { default_account_id: KARTA } }),
    money_categories: fakeTable({ data: { id: "kat" } }),
    money_transactions: fakeTable({ data: [{ id: NOWY }] }),
    trips: fakeTable({ data: [{ id: WYJAZD }] }),
    trip_points: fakeTable({ data: [{ id: PUNKT }] }),
    trip_items: fakeTable({ data: [] }),
  });
  from.mockImplementation((t: string) => tabele[t]);
  rpc.mockImplementation(async (n: string) => ({ data: n === "trip_snapshot" ? stan : n === "create_trip" ? { id: WYJAZD, undo: { id: WYJAZD, blocks: [] } } : null, error: null }));
});

const nowy: NewTripInput = { title: " Lizbona ", country: "", start: "2027-02-12", end: "2027-02-16", people: 2, budget: 300000, template: "city", color: "#c2410c", inCalendar: true, inMoney: true, keep: ["Czytanie"], oneOff: [] };
const edycja: EditTripInput = { ...nowy, title: "Lizbona", country: "Portugalia", route: "WAW → LIS", stay: "Casa Alfama", stayAddress: "Rua de São Miguel", dropPoints: false };
const rezerwacja: BookingInput = {
  id: NOCLEG, kind: "stay", title: "Casa Alfama · 4 noce", details: "", code: "", price: 92000, per: "group", date: null, startMin: null, endMin: null, date2: null, start2: null, end2: null, inCalendar: false, dueDate: "2027-02-12",
  pay: { mode: "paid", date: "2026-11-17", accountId: KARTA, deposit: 0 },
};
const punkt: PointInput = { id: NOWY, day: 2, startMin: 540, endMin: null, title: "Belém", cost: 3600, inCalendar: true, place: "", address: "", at: null, kind: "see", atStay: false };

describe("wyjazd", () => {
  it("bez sesji na /logowanie, także przy szukaniu miejsc", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(createTrip(nowy)).rejects.toThrow("REDIRECT:/logowanie");
    await expect(findPlaces("fado", null)).rejects.toThrow("REDIRECT:/logowanie");
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it("nowy: najpierw Pieniądze, potem wyjazd z miejscem, strefą i listą z szablonu", async () => {
    findCity.mockResolvedValue(LIZBONA);
    expect(await createTrip(nowy)).toEqual({ ok: true, id: WYJAZD, undo: { id: WYJAZD, blocks: [] } });
    expect(rpc.mock.calls.map(([n]) => n)).toEqual(["ensure_money", "create_trip"]);
    const { p } = argumenty("create_trip");
    expect(p).toMatchObject({ title: "Lizbona", country: "Portugalia", route: "WAW → LIS", tz: "Europe/Lisbon", lat: 38.72, budget: 3000, keep: ["Czytanie"] });
    expect(p.items).toHaveLength(9);
  });

  it("nowy zapisuje się, gdy mapa nie zna miejsca albo nie odpowiada", async () => {
    findCity.mockResolvedValue(null);
    expect((await createTrip({ ...nowy, title: "Chatka", template: null })).ok).toBe(true);
    expect(argumenty("create_trip").p).toMatchObject({ lat: null, lon: null, tz: null, country: "", route: "WAW → CHA", items: [] });
  });

  it("odmawia złych dat i budżetu bez zapisu", async () => {
    expect(await createTrip({ ...nowy, end: "2027-02-11" })).toEqual({ ok: false, message: "Powrót nie może być wcześniej niż wyjazd." });
    expect(await createTrip({ ...nowy, end: "2027-03-15" })).toEqual({ ok: false, message: "Wyjazd może mieć najwyżej 30 nocy." });
    expect((await createTrip({ ...nowy, budget: 50 })).ok).toBe(false);
    expect((await createTrip({ ...nowy, title: " " })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("edycja szuka miejsc tylko po zmianie celu albo adresu", async () => {
    expect(await updateTrip(WYJAZD, edycja)).toEqual({ ok: true, undo: stan });
    expect([findCity.mock.calls.length, findAddress.mock.calls.length]).toEqual([0, 0]);
    expect(argumenty("update_trip")).toMatchObject({ p_items: null, p: { stay_lat: 38.71 } });
    expect(argumenty("update_trip").p).not.toHaveProperty("lat");

    rpc.mockClear();
    findCity.mockResolvedValueOnce(null).mockResolvedValueOnce({ lat: 41.15, lon: -8.62, country: "Portugalia", tz: "Europe/Lisbon" });
    findAddress.mockResolvedValue(null);
    await updateTrip(WYJAZD, { ...edycja, title: "Porto", template: "beach" });
    expect(findCity.mock.calls).toEqual([["Porto, Portugalia"], ["Porto"]]);
    expect(findAddress).toHaveBeenCalledWith("Rua de São Miguel, Porto", expect.objectContaining({ lat: 41.15 }));
    expect(argumenty("update_trip")).toMatchObject({ p: { lat: 41.15, route: "WAW → OPO", stay_lat: null, stay_lon: null } });
    expect(argumenty("update_trip").p_items).toHaveLength(10);
  });

  it("edycja nie gubi miejsca, gdy mapa nie odpowiada albo nie zna dopisku", async () => {
    const zmiana = async (z: Partial<EditTripInput>) => {
      rpc.mockClear();
      expect((await updateTrip(WYJAZD, { ...edycja, ...z })).ok).toBe(true);
      return argumenty("update_trip").p;
    };
    findCity.mockResolvedValue(undefined);
    findAddress.mockResolvedValue(undefined);
    for (const z of [{ country: "Hiszpania" }, { title: "Porto" }, { stayAddress: "Rua Nova 1" }]) {
      const p = await zmiana(z);
      expect([z, "lat" in p, "tz" in p, p.stay_lat]).toEqual([z, false, false, 38.71]);
    }
    findCity.mockResolvedValue(null);
    findAddress.mockResolvedValue(null);
    for (const z of [{ country: "Hiszpania" }, { title: "Lizbona z Olą" }, { stayAddress: "Rua de São Miguel 5" }]) {
      const p = await zmiana(z);
      expect([z, "lat" in p, p.stay_lat, p.route]).toEqual([z, false, 38.71, "WAW → LIS"]);
    }
    expect(await zmiana({ title: "Chatka" })).toMatchObject({ lat: null, lon: null, tz: null, stay_lat: null, route: "WAW → CHA" });
    expect(await zmiana({ stayAddress: "Inna 7" })).toMatchObject({ stay_lat: null, stay_lon: null });
    expect(await zmiana({ stayAddress: "" })).toMatchObject({ stay_lat: null });
  });

  it("wyjazd z Kosza albo cudzy nie przyjmuje zmian", async () => {
    stan.trip.deleted_at = "2026-11-16T10:00:00Z";
    expect(await updateTrip(WYJAZD, edycja)).toEqual({ ok: false, message: "Nie ma już takiego wyjazdu." });
    expect(argumenty("update_trip")).toBeUndefined();
    expect((await updateTrip("obcy", edycja)).ok).toBe(false);
  });

  it("skrócenie bez zgody na usunięcie punktów wraca z wyjaśnieniem", async () => {
    rpc.mockImplementation(async (n: string) => (n === "trip_snapshot" ? { data: stan, error: null } : { data: null, error: { message: "points_out_of_range" } }));
    expect(await updateTrip(WYJAZD, { ...edycja, end: "2027-02-14" })).toEqual({ ok: false, message: "Skrócenie wyjazdu usunie punkty planu. Zaznacz zgodę." });
  });

  it("przywrócenie zajęcia dopisuje klucz, a „Cofnij” przyjmuje tylko migawkę", async () => {
    const klucz = `b:${uuid(9)}:2027-02-13`;
    // Nakładający się wyjazd też przestaje pomijać to zajęcie
    tabele.trips = fakeTable({ data: [{ id: WYJAZD, restored: ["b:stary"] }, { id: uuid(8), restored: [] }, { id: uuid(7), restored: [klucz] }] });
    expect((await restoreSkipped(WYJAZD, klucz)).ok).toBe(true);
    expect(tabele.trips.update.mock.calls).toEqual([[{ restored: ["b:stary", klucz] }], [{ restored: [klucz] }]]);
    expect([tabele.trips.lte.mock.calls, tabele.trips.gte.mock.calls]).toEqual([[["start_date", "2027-02-13"]], [["end_date", "2027-02-13"]]]);
    expect((await restoreSkipped(WYJAZD, "cokolwiek")).ok).toBe(false);
    expect(await undoTrip(stan as unknown as Json)).toEqual({ ok: true });
    expect(argumenty("trip_restore")).toEqual({ p_snapshot: stan });
    expect((await undoTrip({ trip: {} })).ok).toBe(false);
  });
});

describe("plan dni", () => {
  it("nowy punkt jest dodawany, znany zmieniany, oba z cofnięciem", async () => {
    expect(await savePoint(WYJAZD, { ...punkt, startMin: null })).toEqual({ ok: true, undo: stan });
    // Bez godziny nie ma bloku w Kalendarzu
    expect(tabele.trip_points.insert).toHaveBeenCalledWith(expect.objectContaining({ id: NOWY, trip_id: WYJAZD, cost: 36, in_calendar: false }));
    await savePoint(WYJAZD, { ...punkt, id: PUNKT });
    expect(tabele.trip_points.update).toHaveBeenCalledWith(expect.objectContaining({ start_min: 540, in_calendar: true }));
  });

  it("punkt zostaje w dniach wyjazdu i ma dobre godziny", async () => {
    expect((await savePoint(WYJAZD, { ...punkt, day: 6 })).ok).toBe(false);
    expect((await savePoint(WYJAZD, { ...punkt, endMin: 540 })).ok).toBe(false);
    expect((await movePoint(WYJAZD, PUNKT, { day: 6, startMin: 600, endMin: 660 })).ok).toBe(false);
    expect((await movePoint(WYJAZD, uuid(77), { day: 1, startMin: 600, endMin: 660 })).ok).toBe(false);
    expect(tabele.trip_points.update).not.toHaveBeenCalled();
    expect((await movePoint(WYJAZD, PUNKT, { day: 1, startMin: 600, endMin: 660 })).ok).toBe(true);
  });
});

describe("rezerwacje i pieniądze", () => {
  const wplaty = () => argumenty("save_trip_booking").p.payments;

  it("opłacona dopisuje tylko resztę i pamięta termin", async () => {
    expect((await saveBooking(WYJAZD, rezerwacja)).ok).toBe(true);
    expect(argumenty("save_trip_booking").p).toMatchObject({ id: NOCLEG, trip_id: WYJAZD, price: 920, due_date: "2027-02-12" });
    expect(wplaty()).toEqual([
      { id: WPLATA, amount: 300, date: "2026-11-14", account_id: KARTA, description: "Casa Alfama, zaliczka" },
      { amount: 620, date: "2026-11-17", account_id: KARTA, description: "Casa Alfama, reszta" },
    ]);
  });

  it("sprawdza daty i kwoty na serwerze", async () => {
    const zle = async (z: Partial<BookingInput>) => (await saveBooking(WYJAZD, { ...rezerwacja, ...z })).ok;
    const pay = rezerwacja.pay;
    expect(await zle({ pay: { ...pay, date: "2026-11-18" } })).toBe(false);
    expect(await zle({ pay: { ...pay, mode: "deposit", deposit: 92000 } })).toBe(false);
    expect(await zle({ pay: { ...pay, mode: "due" }, dueDate: "2026-11-16" })).toBe(false);
    expect(await zle({ date: "2027-02-17" })).toBe(false);
    expect(await zle({ startMin: 600, endMin: 600 })).toBe(false);
    expect(await zle({ kind: "flight", date: "2027-02-12", startMin: 600, date2: "2027-02-16" })).toBe(false);
    expect(argumenty("save_trip_booking")).toBeUndefined();
  });

  it("nowa idzie z id z przeglądarki, a ponowiona po zerwanej odpowiedzi nie płaci drugi raz", async () => {
    const nowa = { ...rezerwacja, id: NOWY };
    expect((await saveBooking(WYJAZD, nowa)).ok).toBe(true);
    expect(argumenty("save_trip_booking").p).toMatchObject({ id: NOWY, trip_id: WYJAZD });
    expect(wplaty()).toMatchObject([{ amount: 920 }]);
    rpc.mockClear();
    // Pierwszy zapis jednak doszedł
    stan.bookings.push({ ...stan.bookings[0], id: NOWY });
    stan.payments.push({ ...stan.payments[0], id: uuid(60), booking_id: NOWY, amount: 920 });
    expect((await saveBooking(WYJAZD, nowa)).ok).toBe(true);
    expect(wplaty()).toMatchObject([{ id: uuid(60), amount: 920 }]);
  });

  it("zaliczka nie mniejsza niż zapisane zwroty", async () => {
    stan.payments.push({ ...stan.payments[0], id: uuid(61), amount: -200 });
    const zaliczka = (deposit: number) => saveBooking(WYJAZD, { ...rezerwacja, pay: { ...rezerwacja.pay, mode: "deposit", deposit } });
    expect(await zaliczka(19900)).toEqual({ ok: false, message: "Zaliczka nie może być mniejsza niż zapisane zwroty." });
    expect((await zaliczka(20000)).ok).toBe(true);
  });

  it("obce albo zarchiwizowane konto nie przyjmie zapłaty", async () => {
    tabele.money_accounts = fakeTable({ data: null });
    expect(await saveBooking(WYJAZD, { ...rezerwacja, pay: { ...rezerwacja.pay, accountId: uuid(50) } })).toEqual({ ok: false, message: "Wybierz aktywne konto." });
  });

  it("oznacz jako opłacone: reszta dziś z konta domyślnego, drugi raz nic", async () => {
    expect((await payBooking(WYJAZD, NOCLEG)).ok).toBe(true);
    // Bez listy wpłat: wpłata z drugiej karty zostaje, a resztę do pełnej ceny liczy baza
    expect(argumenty("save_trip_booking").p).toEqual({ id: NOCLEG, add: [{ up_to: 920, date: "2026-11-17", account_id: KARTA, description: "Casa Alfama, reszta" }] });
    rpc.mockClear();
    stan.payments[0].amount = 920;
    expect((await payBooking(WYJAZD, NOCLEG)).ok).toBe(true);
    expect(argumenty("save_trip_booking")).toBeUndefined();
  });

  it("zwrot tylko się dopisuje, a za duży odrzuca baza", async () => {
    const zwrot = { id: NOWY, amount: 30000, accountId: KARTA };
    expect((await refundBooking(WYJAZD, NOCLEG, zwrot)).ok).toBe(true);
    expect(argumenty("save_trip_booking").p).toEqual({ id: NOCLEG, add: [{ id: NOWY, amount: -300, date: "2026-11-17", account_id: KARTA, description: "Casa Alfama, zwrot" }] });
    expect((await refundBooking(WYJAZD, NOCLEG, { ...zwrot, amount: 0 })).ok).toBe(false);
    rpc.mockImplementation(async (n: string) => (n === "trip_snapshot" ? { data: stan, error: null } : { data: null, error: { message: "refund_too_big" } }));
    expect(await refundBooking(WYJAZD, NOCLEG, zwrot)).toEqual({ ok: false, message: "Zwroty nie mogą być większe niż zapłacona kwota." });
  });

  it("wydatek wyjazdu poza Pieniędzmi ma outside, a powtórzony zapis poprawia ten sam wiersz", async () => {
    stan.trip.in_money = false;
    const kawa = { id: NOWY, description: "Kawa", amount: 1250 };
    expect((await addTripExpense(WYJAZD, kawa)).ok).toBe(true);
    expect(tabele.money_transactions.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: NOWY, kind: "expense", amount: 12.5, date: "2026-11-17", category_id: "kat", account_id: KARTA, trip_id: WYJAZD, outside: true }));
    expect((await addTripExpense(WYJAZD, { ...kawa, date: "2026-11-18" })).ok).toBe(false);
  });

  it("zapłatę po usuniętej rezerwacji usuwa się jak inny wydatek, a żywej nie", async () => {
    expect((await deleteTripExpense(WYJAZD, WPLATA)).ok).toBe(false);
    Object.assign(stan.bookings[0], { deleted_at: "2026-11-16T10:00:00Z" });
    expect((await deleteTripExpense(WYJAZD, WPLATA)).ok).toBe(true);
    expect(tabele.money_transactions.update).toHaveBeenCalledTimes(1);
  });

  it("usuwa tylko rezerwację tego wyjazdu", async () => {
    expect((await deleteBooking(WYJAZD, uuid(99), true)).ok).toBe(false);
    expect((await deleteBooking(WYJAZD, NOCLEG, true)).ok).toBe(true);
    expect(argumenty("delete_trip_booking")).toEqual({ p_id: NOCLEG, p_keep: true });
  });
});

it("powtórzona rzecz na liście ma własny komunikat", async () => {
  tabele.trip_items = fakeTable({ error: { code: "23505", message: "duplicate" } });
  expect(await addItem(WYJAZD, { id: NOWY, grp: "Ubrania", title: "Sweter" })).toEqual({ ok: false, message: "„Sweter” jest już na liście." });
});

it("szukanie miejsc przyjmuje tylko krótkie zapytania", async () => {
  searchPlaces.mockResolvedValue([]);
  await findPlaces("x".repeat(121), null);
  await lookupCity("a");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([0, 0]);
  await findPlaces(" fado ", { lat: 38.7, lon: -9.1 });
  expect(searchPlaces).toHaveBeenCalledWith("fado", { lat: 38.7, lon: -9.1 }, false);
});

it("szukanie miejsc ma limit na minutę, osobny dla każdego konta", async () => {
  searchPlaces.mockResolvedValue([]);
  getUser.mockResolvedValue({ data: { user: { id: "pilny" } } });
  for (let i = 0; i < 29; i++) await findPlaces("fado", null);
  await lookupCity("Lizbona");
  await findPlaces("fado", null, true);
  await lookupCity("Porto");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([29, 1]);
  getUser.mockResolvedValue({ data: { user: { id: "inny" } } });
  await findPlaces("fado", null, true);
  expect(searchPlaces).toHaveBeenLastCalledWith("fado", null, true);
  getUser.mockResolvedValue({ data: { user: { id: "pilny" } } });
  vi.setSystemTime(Date.now() + 60_001);
  await lookupCity("Porto");
  expect([searchPlaces.mock.calls.length, findCity.mock.calls.length]).toEqual([30, 2]);
});

describe("Kosz", () => {
  const punktu = (day: number, deleted_at: string | null = null) =>
    fakeTable({ data: [{ id: PUNKT }], single: { day, trips: { title: "Lizbona", start_date: "2027-02-12", end_date: "2027-02-14", deleted_at } } });

  it("punkt wraca tylko do żywego wyjazdu, który ma jeszcze jego dzień", async () => {
    tabele.trip_points = punktu(3);
    expect(await restorePoint(PUNKT)).toEqual({ ok: true });
    expect(tabele.trip_points.update).toHaveBeenCalledWith({ deleted_at: null });

    tabele.trip_points = punktu(4);
    expect(await restorePoint(PUNKT)).toEqual({ ok: false, message: "Punkt był w dniu 4, a wyjazd „Lizbona” ma teraz 3 dni. Najpierw wydłuż wyjazd." });
    expect(tabele.trip_points.update).not.toHaveBeenCalled();
    tabele.trip_points = punktu(1, "2026-11-16T10:00:00Z");
    expect(await restorePoint(PUNKT)).toEqual({ ok: false, message: "Wyjazd „Lizbona” jest w Koszu. Najpierw przywróć wyjazd." });
    expect(tabele.trip_points.update).not.toHaveBeenCalled();
  });

  it("rezerwacja z usuniętego wyjazdu nie wraca po cichu", async () => {
    tabele.trip_bookings = fakeTable({ data: [{ id: NOCLEG }], single: { trips: { title: "Lizbona", deleted_at: "2026-11-16T10:00:00Z" } } });
    expect(await restoreBooking(NOCLEG)).toEqual({ ok: false, message: "Wyjazd „Lizbona” jest w Koszu. Najpierw przywróć wyjazd." });
    expect(tabele.trip_bookings.update).not.toHaveBeenCalled();
    tabele.trip_bookings = fakeTable({ data: [{ id: NOCLEG }], single: { trips: { title: "Lizbona", deleted_at: null } } });
    expect(await restoreBooking(NOCLEG)).toEqual({ ok: true });
  });

  it("na zawsze znika tylko to, co leży w Koszu", async () => {
    expect(await deleteTripForever(WYJAZD)).toEqual({ ok: true });
    expect(tabele.trips.not).toHaveBeenCalledWith("deleted_at", "is", null);
    tabele.trips = fakeTable({ data: [] });
    expect(await deleteTripForever(WYJAZD)).toEqual({ ok: false, message: "Nie ma już takiego wyjazdu." });
  });
});

describe("trasy", () => {
  // Migawka z bazy ma też pola, których nie ma skrót na górze pliku
  const belem = (z: object = {}) => ({ ...stan.points[0], id: NOWY, day: 2, start_min: 540, title: "Belém", at_stay: false, lat: 38.6979, lon: -9.2068, travel: null, route: null, ...z }) as unknown as (typeof stan.points)[number];

  it("położenia bierze z bazy i zapisuje trasę przy punkcie", async () => {
    stan.points.push(belem());
    findRoute.mockResolvedValue({ km: 7.4, min: 11, line: "abc" });
    const trasa = await loadRoute(WYJAZD, NOWY);
    expect(findRoute).toHaveBeenCalledWith("car", { lat: 38.71, lon: -9.13 }, { lat: 38.6979, lon: -9.2068 });
    expect(trasa).toEqual({ key: "car:38.71000,-9.13000:38.69790,-9.20680", km: 7.4, min: 11, line: "abc" });
    expect(tabele.trip_points.update).toHaveBeenCalledWith({ route: trasa });
    // Aktualnej trasy nie pobiera drugi raz
    stan.points[1] = belem({ route: trasa });
    expect(await loadRoute(WYJAZD, NOWY)).toEqual(trasa);
    expect(findRoute).toHaveBeenCalledTimes(1);
  });

  it("linia prosta, punkt bez odcinka i milczący serwer niczego nie zapisują", async () => {
    stan.points.push(belem({ travel: "straight" }));
    expect(await loadRoute(WYJAZD, NOWY)).toBeNull();
    expect(await loadRoute(WYJAZD, uuid(77))).toBeNull();
    expect(findRoute).not.toHaveBeenCalled();
    stan.points[1] = belem();
    findRoute.mockResolvedValue(null);
    expect(await loadRoute(WYJAZD, NOWY)).toBeNull();
    expect(tabele.trip_points.update).not.toHaveBeenCalled();
  });
});
