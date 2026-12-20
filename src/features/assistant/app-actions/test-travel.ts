// The account in memory with some travel, and what the database functions of that module do, for tests and the trial
import { TODAY, uid, USER } from "../changes/test-plan";

import { type Account } from "./test-actions";

// One account at a time
let db: Account;
export type Row = Record<string, unknown>;
export const TRAVEL = ["trips", "trip_points", "trip_bookings", "trip_items", "money_transactions"];
export const CREATED = "2026-11-10T10:00:00+00:00";
export const LISBON = { lat: 38.72, lon: -9.14, country: "Portugalia", tz: "Europe/Lisbon" };
export const [TRIP, POINT, LATE, FLIGHT, STAY, PAID, SIM] = ["Lizbona", "Muzeum", "Zakupy", "Samolot", "Hotel", "Oplata", "Karta sim"].map(uid);

export const tripRow = (o: Row = {}): Row => ({
  id: TRIP, user_id: USER, title: "Lizbona", country: "Portugalia", route: "WAW → LIS", lat: 38.72, lon: -9.14, tz: "Europe/Lisbon", start_date: "2027-02-12", end_date: "2027-02-16", people: 2, budget: 3000, stay: "", stay_address: "",
  stay_lat: null, stay_lon: null, template: null, color: "#c2410c", in_calendar: true, in_money: true, keep: [], restored: [], packing_seen: false, created_at: CREATED, deleted_at: null, ...o,
});
export const pointRow = (o: Row): Row => ({ user_id: USER, trip_id: TRIP, day: 1, start_min: null, end_min: null, cost: 0, in_calendar: false, place: "", address: "", lat: null, lon: null, kind: "see", at_stay: false, created_at: CREATED, deleted_at: null, travel: null, route: null, ...o });
export const bookingRow = (o: Row): Row => ({ user_id: USER, trip_id: TRIP, kind: "other", details: "", code: "", price: 0, per: "group", date: null, start_min: null, end_min: null, date2: null, start2: null, end2: null, in_calendar: true, due_date: null, created_at: CREATED, deleted_at: null, ...o });
export const paymentRow = (o: Row): Row => ({ id: crypto.randomUUID(), user_id: USER, kind: "expense", date: TODAY, description: "", category_id: uid("travel"), income_other: false, account_id: uid("card"), to_account_id: null, trip_id: TRIP, booking_id: null, outside: false, created_at: CREATED, deleted_at: null, ...o });
export const itemRow = (title: string, position: number, o: Row = {}): Row => ({ id: uid(title), user_id: USER, trip_id: TRIP, grp: "Ubrania", title, done: false, from_template: false, position, ...o });

// Short ports of the SQL of the travel migration; pgTAP tests the originals
export function travelDatabase(db: Account) {
  const of = (table: string, id: unknown, column = "trip_id") => db.all(table).filter((r) => r[column] === id);
  const now = () => new Date().toISOString();
  const missing = { code: "P0002", message: "trip_not_found" };
  const trip = (id: unknown) => {
    const found = db.all("trips").find((t) => t.id === id && t.deleted_at === null);
    if (!found) throw missing;
    return found;
  };
  const functions: Record<string, (p: never) => unknown> = {
    ensure_money: () => null,
    trip_snapshot: ({ p_id }: Row) => {
      const found = db.all("trips").find((t) => t.id === p_id);
      return found ? { trip: found, points: of("trip_points", p_id), bookings: of("trip_bookings", p_id), items: of("trip_items", p_id), payments: of("money_transactions", p_id) } : null;
    },
    create_trip: ({ p }: { p: Row & { items: Row[] } }) => {
      const { items } = p;
      const made = tripRow({ ...p, id: crypto.randomUUID(), created_at: now() });
      db.all("trips").push(made);
      db.all("trip_items").push(...items.map((i, n) => itemRow(i.title as string, n + 1, { id: crypto.randomUUID(), trip_id: made.id, grp: i.grp, from_template: true })));
      return { id: made.id, undo: { id: made.id, blocks: [] } };
    },
    undo_create_trip: ({ p_undo }: { p_undo: Row }) => {
      db.tables.trips = db.all("trips").filter((t) => t.id !== p_undo.id);
      for (const table of ["trip_points", "trip_items"]) db.tables[table] = db.all(table).filter((r) => r.trip_id !== p_undo.id);
    },
    update_trip: ({ p_id, p, p_items }: { p_id: string; p: Row; p_items: Row[] | null }) => {
      const found = trip(p_id);
      const { drop_points, ...values } = p;
      const days = (Date.parse(p.end_date as string) - Date.parse(p.start_date as string)) / 86_400_000 + 1;
      const lost = of("trip_points", p_id).filter((x) => x.deleted_at === null && Number(x.day) > days);
      if (lost.length > 0 && !drop_points) throw { code: "22023", message: "points_out_of_range" };
      for (const x of lost) x.deleted_at = now();
      if (p_items) {
        db.tables.trip_items = db.all("trip_items").filter((i) => i.trip_id !== p_id || !i.from_template || i.done);
        db.all("trip_items").push(...p_items.map((i, n) => itemRow(i.title as string, 100 + n, { id: crypto.randomUUID(), grp: i.grp, from_template: true })));
      }
      if (found.in_money !== p.in_money) for (const m of of("money_transactions", p_id)) m.outside = !p.in_money;
      Object.assign(found, values);
    },
    delete_trip: ({ p_id, p_payments }: Row) => {
      const found = trip(p_id);
      found.deleted_at = now();
      for (const table of ["block_exceptions", "template_skips"]) for (const x of of(table, p_id)) if (String(x.occurrence_date ?? x.date) < TODAY) x.trip_id = null;
      if (p_payments === "remove" || !found.in_money) for (const m of of("money_transactions", p_id)) m.deleted_at ??= now();
    },
    save_trip_booking: ({ p }: { p: Row & { payments?: Row[]; add?: Row[] } }) => {
      const { payments, add = [], ...values } = p;
      const known = db.all("trip_bookings").find((b) => b.id === p.id);
      const booking = known ?? bookingRow({ created_at: now() });
      Object.assign(booking, values);
      if (!known) db.all("trip_bookings").push(booking);
      if (payments) for (const m of of("money_transactions", p.id, "booking_id")) if (!payments.some((x) => x.id === m.id)) m.deleted_at ??= now();
      for (const x of [...(payments ?? []), ...add]) {
        const old = x.id && db.all("money_transactions").find((m) => m.id === x.id);
        if (old) Object.assign(old, x);
        else db.all("money_transactions").push(paymentRow({ ...x, trip_id: booking.trip_id, booking_id: booking.id }));
      }
      return p.id;
    },
    delete_trip_booking: ({ p_id, p_keep }: Row) => {
      Object.assign(db.all("trip_bookings").find((b) => b.id === p_id)!, { deleted_at: now() });
      if (!p_keep) for (const m of of("money_transactions", p_id, "booking_id")) m.deleted_at ??= now();
    },
  };
  const { from, rpc } = db.client;
  const DEFAULTS: Record<string, () => Row> = { trip_points: () => pointRow({ created_at: now() }), trip_items: () => itemRow("x", 0), money_transactions: () => paymentRow({}) };
  return {
    ...db.client,
    rpc: async (name: string, args: object) => {
      if (!functions[name]) return rpc(name, args);
      try {
        return { data: structuredClone(functions[name](structuredClone(args) as never) ?? null), error: null };
      } catch (error) {
        if (!(error as { code?: string }).code) throw error;
        return { data: null, error };
      }
    },
    from: (table: string) => {
      const query = from(table);
      const { insert, upsert } = query;
      const full = (rows: Row | Row[]) => (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...DEFAULTS[table]?.(), ...r }));
      query.insert = (rows) => insert(full(rows as Row));
      query.upsert = (rows, o = { onConflict: "id" }) => upsert(full(rows), o);
      return query;
    },
  } as typeof db.client;
}

export function seedTravelAccount(target: Account): void {
  db = target;
  Object.assign(db.tables, {
    trips: [tripRow()],
    trip_points: [pointRow({ id: POINT, day: 2, start_min: 600, end_min: 660, title: "Muzeum", cost: 36 }), pointRow({ id: LATE, day: 5, title: "Zakupy" })],
    trip_bookings: [
      bookingRow({ id: FLIGHT, kind: "flight", title: "Lot do Lizbony", code: "TAJNY1", details: "https://bilety.example", price: 500, per: "person", date: "2027-02-12", start_min: 395, end_min: 620 }),
      bookingRow({ id: STAY, kind: "stay", title: "Hostel", price: 900, due_date: "2027-01-10" }),
    ],
    trip_items: [itemRow("Sweter", 1), itemRow("Paszport", 2, { grp: "Dokumenty", done: true })],
    money_transactions: [paymentRow({ id: PAID, booking_id: FLIGHT, amount: 1000, description: "Lot do Lizbony" }), paymentRow({ id: SIM, amount: 39, description: "Karta SIM" })],
    money_accounts: ["card", "savings"].map((id, position) => ({ id: uid(id), user_id: USER, name: id === "card" ? "Karta" : "Oszczędności", kind: "own", position, created_at: CREATED, archived_at: null, deleted_at: null })),
    money_settings: [{ user_id: USER, default_account_id: uid("card") }],
    money_categories: [{ id: uid("travel"), user_id: USER, name: "Podróże", system_key: "trip", deleted_at: null }],
  });
  db.client = travelDatabase(db);
}
