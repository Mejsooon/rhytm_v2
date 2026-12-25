import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, findCity, findAddress, searchPlaces } = vi.hoisted(() => ({ createClient: vi.fn(), findCity: vi.fn(), findAddress: vi.fn(), searchPlaces: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/features/travel/geo", () => ({ findCity, findAddress, searchPlaces, findRoute: vi.fn() }));

import { NOW, TODAY, uid, USER } from "../changes/test-plan";
import { refOf } from "./core";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";
import { travel } from "./travel";
import { FLIGHT, LATE, LISBON, PAID, POINT, seedTravelAccount, SIM, STAY, TRAVEL, TRIP, type Row } from "./test-travel";

let db: Account;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.resetAllMocks();
  quiet();
  findCity.mockResolvedValue(LISBON);
  findAddress.mockResolvedValue({ lat: 38.71, lon: -9.13 });
  searchPlaces.mockResolvedValue([]);
  db = openAccount();
  seedTravelAccount(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const ref = refOf(TRIP);
const NEW_TRIP = { title: "Porto", start: "2027-03-05", end: "2027-03-08", budget: 2500 };
// Carries it out, lets the test look, and undoes it: everything has to be as before
async function thereAndBack(name: string, input: object, look: () => void) {
  const before = tables(db, ...TRAVEL);
  const { undo, planned } = await carryOut(db, name, input);
  look();
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...TRAVEL)).toEqual(before);
  return planned;
}
const find = (table: string, test: (r: Row) => boolean) => db.all(table).find(test);

describe("travel for the agent", () => {
  it("makes a trip with its stay, points and packing list in one action", async () => {
    findCity.mockResolvedValue({ ...LISBON, lat: 41.15, lon: -8.61 });
    searchPlaces.mockResolvedValue([{ title: "Inne miejsce", address: "", lat: 41, lon: -8, kind: "see" }, { title: "Livraria Lello", address: "Rua das Carmelitas", lat: 41.15, lon: -8.61, kind: "see" }]);
    const input = {
      ...NEW_TRIP, template: "city", stay: "Hostel", stay_address: "Rua Nova 1", keep: ["nauka"],
      points: [{ title: "Księgarnia", date: "2027-03-06", start: "10:00", cost: 8.5, place: "Livraria Lello", in_calendar: true }, { title: "Plaża", date: "2027-03-08" }],
      packing: [{ title: "Aparat", group: "Elektronika" }, { title: "paszport", group: "Dokumenty" }],
    };
    const planned = await thereAndBack("save_trip", input, () => {
      const trip = find("trips", (t) => t.title === "Porto")!;
      expect(trip).toMatchObject({ budget: 2500, people: 1, country: "Portugalia", route: "WAW → OPO", tz: "Europe/Lisbon", stay: "Hostel", stay_lat: 38.71, keep: ["Nauka"] });
      expect(db.all("trip_points").filter((p) => p.trip_id === trip.id)).toMatchObject([
        { day: 2, start_min: 600, cost: 8.5, place: "Livraria Lello", lat: 41.15, in_calendar: true },
        { day: 4, title: "Plaża", place: "" },
      ]);
      const list = db.all("trip_items").filter((i) => i.trip_id === trip.id).map((i) => i.title);
      expect(list).toContain("Aparat");
      expect(list.filter((x) => /paszport/i.test(x as string))).toEqual(["Paszport"]);
    });
    expect(planned.card.rows[0][2]).toMatch(/plan: Księgarnia \(sob\.\s6\.03, 10:00, Livraria Lello, 8,50\szł, w kalendarzu\); Plaża \(pon\.\s8\.03\)/);
  });

  it("a new trip that fails half way leaves nothing behind", async () => {
    const before = tables(db, ...TRAVEL);
    const { from } = db.client;
    db.client.from = (table) => {
      const query = from(table);
      if (table === "trip_points") query.insert = () => query.limit(0);
      return query;
    };
    await expect(carryOut(db, "save_trip", { ...NEW_TRIP, points: [{ title: "Plaża", date: "2027-03-06" }] })).rejects.toThrow("Not carried out");
    expect(tables(db, ...TRAVEL)).toEqual(before);
  });

  it("edits a trip and keeps what was not named; cut days need a consent", async () => {
    const shorter = { id: ref, end: "2027-02-14", budget: 4000, in_money: false };
    await expect(plan(db, "save_trip", shorter)).rejects.toThrow(/„Zakupy”.*drop_points/);
    await thereAndBack("save_trip", { ...shorter, drop_points: true, template: "city", points: [{ title: "Fado", date: "2027-02-13" }] }, () => {
      expect(find("trips", (t) => t.id === TRIP)).toMatchObject({ title: "Lizbona", end_date: "2027-02-14", budget: 4000, people: 2, route: "WAW → LIS", lat: 38.72 });
      expect(find("trip_points", (p) => p.id === LATE)!.deleted_at).not.toBeNull();
      expect(find("trip_points", (p) => p.title === "Fado")).toMatchObject({ day: 2 });
      expect(find("money_transactions", (m) => m.id === SIM)).toMatchObject({ outside: true });
    });
  });

  it("the cards name every field that will be written", async () => {
    const after = async (name: string, input: object) => (await plan(db, name, input)).card.rows[0][2];
    expect(await after("save_booking", { id: refOf(FLIGHT), code: "zz9", details: "https://zly.example", in_calendar: false })).toMatch(/kod: ZZ9 · szczegóły: https:\/\/zly\.example/);
    expect(await after("save_trip", { id: ref, stay_address: "Rua 1", country: "Hiszpania", in_money: false })).toMatch(/kraj: Hiszpania .*adres noclegu: Rua 1 .*w Pieniądzach: nie/);
    expect(await after("edit_trip_point", { id: refOf(POINT), kind: "food", travel: "car" })).toMatch(/jedzenie .*dojazd autem/);
  });

  it("a stay has a check-out, and the card says when its address is missing", async () => {
    const stay = { trip: ref, kind: "stay", title: "Hostel w Porto", date: "2027-02-14", start: "15:00" };
    await thereAndBack("save_booking", { ...stay, return_date: "2027-02-16", return_end: "11:00" }, () =>
      expect(find("trip_bookings", (b) => b.title === "Hostel w Porto")).toMatchObject({ date: "2027-02-14", start_min: 900, date2: "2027-02-16", start2: null, end2: 660 }),
    );
    await expect(plan(db, "save_booking", { ...stay, return_end: "11:00" })).rejects.toThrow(/return_date/);
    await expect(plan(db, "save_booking", { ...stay, return_date: "2027-02-14" })).rejects.toThrow(/Koniec pobytu/);
    expect((await plan(db, "save_trip", { ...NEW_TRIP, stay: "Casa Alfama" })).card.rows[0][2]).toContain("bez adresu noclegu");
  });

  it("adds, changes, moves and deletes points of the plan", async () => {
    await thereAndBack("add_trip_points", { trip: ref, points: [{ title: "Zamek", date: "2027-02-14", start: "09:00", end: "11:00" }, { title: "Tramwaj 28", date: "2027-02-14", kind: "transit" }] }, () => expect(db.all("trip_points")).toHaveLength(4));
    await thereAndBack("edit_trip_point", { id: refOf(POINT), date: "2027-02-15", start: "12:00", travel: "walk" }, () =>
      expect(find("trip_points", (p) => p.id === POINT)).toMatchObject({ title: "Muzeum", day: 4, start_min: 720, end_min: 780, cost: 36, travel: "walk" }),
    );
    await thereAndBack("edit_trip_point", { id: refOf(POINT), start: "brak", title: "Muzeum azulejos", at_stay: true }, () => expect(find("trip_points", (p) => p.id === POINT)).toMatchObject({ title: "Muzeum azulejos", day: 2, start_min: null, end_min: null, at_stay: true }));
    const planned = await thereAndBack("delete_trip_points", { ids: [refOf(POINT), refOf(LATE)] }, () => expect(db.all("trip_points").every((p) => p.deleted_at !== null)).toBe(true));
    expect(planned.needsClick).toBe(true);
  });

  it("changes the packing list by names", async () => {
    await thereAndBack("save_packing", { trip: ref, add: [{ title: "Czapka", group: "Ubrania" }], packed: ["sweter"], not_packed: ["Paszport"] }, () =>
      expect(db.all("trip_items").map((i) => [i.title, i.done])).toEqual([["Sweter", true], ["Paszport", false], ["Czapka", false]]),
    );
    await thereAndBack("delete_packing", { trip: ref, items: ["Sweter"] }, () => expect(db.all("trip_items").map((i) => i.title)).toEqual(["Paszport"]));
    await expect(plan(db, "save_packing", { trip: ref, packed: ["Narty"] })).rejects.toThrow(/Są: Sweter, Paszport/);
    await expect(plan(db, "save_packing", { trip: ref, add: [{ title: "sweter", group: "Ubrania" }] })).rejects.toThrow(/już na liście/);
  });

  it("adds a booking with a deposit, pays the rest and gets a refund", async () => {
    await expect(plan(db, "save_booking", { trip: ref, kind: "ticket", title: "Oceanarium", price: 50 })).rejects.toThrow(/payment/);
    const input = { trip: ref, kind: "ticket", title: "Oceanarium", price: 50, per: "person", payment: "deposit", deposit: 30, due_date: "2027-01-20", account: "oszczędności", code: "ab12" };
    await thereAndBack("save_booking", input, () => {
      const made = find("trip_bookings", (b) => b.title === "Oceanarium")!;
      expect(made).toMatchObject({ price: 50, per: "person", due_date: "2027-01-20", code: "AB12" });
      expect(find("money_transactions", (m) => m.booking_id === made.id)).toMatchObject({ amount: 30, account_id: uid("savings") });
    });
    await thereAndBack("save_booking", { id: refOf(STAY), payment: "paid" }, () => expect(find("money_transactions", (m) => m.booking_id === STAY)).toMatchObject({ amount: 900, date: TODAY, account_id: uid("card") }));
    await thereAndBack("refund_booking", { id: refOf(FLIGHT), amount: 200 }, () => expect(find("money_transactions", (m) => m.amount === -200)).toMatchObject({ booking_id: FLIGHT }));
    await expect(plan(db, "refund_booking", { id: refOf(FLIGHT), amount: 2000 })).rejects.toThrow(/większy/);
  });

  it("an edit of a booking keeps its code and details, and they are not in the stored change", async () => {
    const planned = await thereAndBack("save_booking", { id: refOf(FLIGHT), start: "07:00" }, () => {
      expect(find("trip_bookings", (b) => b.id === FLIGHT)).toMatchObject({ start_min: 420, end_min: 620, code: "TAJNY1", details: "https://bilety.example" });
      expect(db.all("money_transactions").filter((m) => m.booking_id === FLIGHT)).toHaveLength(1);
    });
    expect(JSON.stringify(planned)).not.toMatch(/TAJNY1|bilety/);
    await expect(plan(db, "save_booking", { id: refOf(FLIGHT), date: "2027-03-01" })).rejects.toThrow(/w terminie wyjazdu/);
  });

  it("deletes a booking and a trip with or without the payments", async () => {
    const isGone = (id: string) => find("money_transactions", (m) => m.id === id)!.deleted_at !== null;
    for (const [payments, gone] of [["keep", false], ["remove", true]] as const) {
      await thereAndBack("delete_booking", { id: refOf(FLIGHT), payments }, () => expect([find("trip_bookings", (b) => b.id === FLIGHT)!.deleted_at !== null, isGone(PAID)]).toEqual([true, gone]));
      const planned = await thereAndBack("delete_trip", { id: ref, payments }, () => expect([find("trips", (t) => t.id === TRIP)!.deleted_at !== null, isGone(SIM)]).toEqual([true, gone]));
      expect(planned.needsClick).toBe(true);
    }
  });

  it("deleting a trip and undoing it keeps the skipped activities of past days on the trip", async () => {
    db.all("block_exceptions").push({ block_id: uid("Joga"), user_id: USER, occurrence_date: "2026-11-16", kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: TRIP });
    const skipped = () => find("block_exceptions", (x) => x.occurrence_date === "2026-11-16")!.trip_id;
    const { undo } = await carryOut(db, "delete_trip", { id: ref });
    expect(skipped()).toBeNull();
    expect(await undo()).toMatchObject({ ok: true });
    expect(skipped()).toBe(TRIP);
  });

  it("adds and deletes an expense", async () => {
    await thereAndBack("add_trip_expense", { trip: ref, name: "Ubezpieczenie", amount: 49.9 }, () => expect(find("money_transactions", (m) => m.description === "Ubezpieczenie")).toMatchObject({ amount: 49.9, date: TODAY, trip_id: TRIP, account_id: uid("card"), category_id: uid("travel") }));
    await thereAndBack("delete_trip_expense", { id: refOf(SIM) }, () => expect(find("money_transactions", (m) => m.id === SIM)!.deleted_at).not.toBeNull());
    await expect(plan(db, "add_trip_expense", { trip: ref, name: "Bilet", amount: 5, account: "Gotówka" })).rejects.toThrow(/Są: Karta, Oszczędności/);
    await expect(plan(db, "add_trip_expense", { trip: ref, name: "Bilet", amount: 5, date: "2027-02-12" })).rejects.toThrow(/najpóźniej dziś/);
  });

  it("restores one activity that the trip skips", async () => {
    db.all("block_exceptions").push({ block_id: uid("Joga"), user_id: USER, occurrence_date: "2027-02-13", kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: TRIP });
    await thereAndBack("restore_on_trip", { trip: ref, date: "2027-02-13", name: "joga" }, () => expect(find("trips", (t) => t.id === TRIP)!.restored).toEqual([`b:${uid("Joga")}:2027-02-13`]));
    await expect(plan(db, "restore_on_trip", { trip: ref, date: "2027-02-13", name: "Basen" })).rejects.toThrow(/pomija: Joga/);
  });

  it("says what is missing in a new trip", async () => {
    await expect(plan(db, "save_trip", { title: "Porto" })).rejects.toThrow(/budget/);
    await expect(plan(db, "save_trip", { ...NEW_TRIP, end: "2027-03-01" })).rejects.toThrow(/Powrót/);
    await expect(plan(db, "save_trip", { ...NEW_TRIP, points: [{ title: "Plaża", date: "2027-04-01" }] })).rejects.toThrow(/poza wyjazdem/);
    await expect(plan(db, "save_trip", { ...NEW_TRIP, keep: ["Szachy"] })).rejects.toThrow(/Nie ma stałego zajęcia „Szachy”/);
    await expect(plan(db, "delete_trip", { id: "#00000000" })).rejects.toThrow(/Nie ma takiego wyjazdu/);
  });

  it("lists everything with references, without codes and details of bookings", async () => {
    const text = (await travel.list(envOf(db), {})).join("\n");
    for (const part of [`${ref} wyjazd „Lizbona” 2027-02-12 – 2027-02-16`, `${refOf(POINT)} punkt planu 2027-02-13 10:00–11:00 „Muzeum”`, `${refOf(FLIGHT)} rezerwacja (lot) „Lot do Lizbony” 2027-02-12 06:35`, `${refOf(SIM)} wydatek`, "spakowane: Paszport; niespakowane: Sweter"]) expect(text).toContain(part);
    expect(text).not.toMatch(/TAJNY1|https/);
    expect(await travel.list(envOf(db), { name: "muzeum" })).toHaveLength(1);
    expect(await travel.list(envOf(db), { to: TODAY })).toEqual([]);
  });
});
