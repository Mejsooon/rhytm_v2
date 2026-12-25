// Mirrors the rules of the travel migration. The dialogs use the same functions and messages.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { FIRST_DAY, LAST_DAY } from "@/features/calendar/view-range";
import { MAX_NIGHTS, nights, rangeText, TRIP_COLORS, type PayForm, type Trip, type TripBooking, type TripPoint } from "./model";
import { PACK_GROUPS } from "./packing";
import { TRAVELS } from "./routes";

export { idSchema };

// Here, not in routes.ts, because the phone app runs that file without zod
export const savedRouteSchema = z.object({ key: z.string().max(100), km: z.number().min(0), min: z.number().min(0), line: z.string().max(190_000) });

const MAX_AMOUNT = 999_999_999;
const BAD_AMOUNT = "Kwota w złotych, np. 80 albo 79,90.";
export const BAD_BUDGET = "Budżet od 1 do 100 000 zł, np. 3500 albo 2999,99.";
export const BAD_EXPENSE = "Wpisz nazwę i kwotę, np. 25 albo 12,50.";
const BAD_POINT_TIMES = "„Do” musi być po godzinie startu, np. 11:30.";

const textSchema = (max: number) => z.string().trim().max(max, `Tekst może mieć maksymalnie ${max} znaków.`);
const minuteSchema = z.number().int().min(0).max(1439).nullable();
const endMinuteSchema = z.number().int().min(0).max(1440).nullable();
const latLonSchema = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable();

const tripShape = {
  title: z.string().trim().min(1, "Wpisz, dokąd jedziesz.").max(60, "Nazwa może mieć maksymalnie 60 znaków."),
  country: textSchema(60),
  start: isoDateSchema.refine((d) => d >= FIRST_DAY && d <= LAST_DAY, "Nieprawidłowa data."),
  end: isoDateSchema,
  people: z.number().int().min(1).max(20, "Wyjazd może mieć najwyżej 20 osób."),
  budget: z.number(BAD_BUDGET).int(BAD_BUDGET).min(100, BAD_BUDGET).max(10_000_000, BAD_BUDGET),
  template: z.enum(["city", "mountain", "beach"]).nullable(),
  color: z.enum(TRIP_COLORS.map((c) => c.value)),
  inCalendar: z.boolean(),
  inMoney: z.boolean(),
  keep: z.array(textSchema(200)).max(200),
};
const checkTerm = <T extends { start: IsoDate; end: IsoDate }>(t: T, ctx: z.RefinementCtx) => {
  if (t.end < t.start) ctx.addIssue({ code: "custom", path: ["end"], message: "Powrót nie może być wcześniej niż wyjazd." });
  else if (nights(t) > MAX_NIGHTS) ctx.addIssue({ code: "custom", path: ["end"], message: `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.` });
};

export const newTripSchema = z
  .object({
    ...tripShape,
    oneOff: z.array(z.object({ id: idSchema, action: z.enum(["move", "delete"]) })).max(200),
    // Only the phone asks for these at once; without a route the code comes from the name
    route: textSchema(60).optional(),
    stay: textSchema(120).optional(),
    stayAddress: textSchema(200).optional(),
    stayAt: latLonSchema.optional(),
  })
  .superRefine(checkTerm);
// oneOff: one-off blocks to move or delete, the others stay
export type NewTripInput = z.infer<typeof newTripSchema>;

export const editTripSchema = z.object({ ...tripShape, route: textSchema(60), stay: textSchema(120), stayAddress: textSchema(200), stayAt: latLonSchema.optional(), dropPoints: z.boolean() }).superRefine(checkTerm);
// stayAt: the place chosen on the map; without it the address is looked up. dropPoints: consent to delete the points of the cut days
export type EditTripInput = z.infer<typeof editTripSchema>;

// A new point gets its id in the browser
export type PointInput = Omit<TripPoint, "createdAt" | "travel" | "route">;
export const pointSchema = z
  .object({
    id: idSchema,
    day: z.number().int().min(1).max(MAX_NIGHTS + 1),
    startMin: minuteSchema,
    endMin: endMinuteSchema,
    title: z.string().trim().min(1, "Wpisz, co planujesz.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
    cost: z.number("Koszt w złotych, np. 80 albo 12,50.").int().min(0).max(MAX_AMOUNT, "Za duża kwota."),
    inCalendar: z.boolean(),
    place: textSchema(120),
    address: textSchema(200),
    at: latLonSchema,
    kind: z.enum(["see", "food", "transit", "air", "bed"]),
    atStay: z.boolean(),
  })
  .refine((p) => p.endMin === null || (p.startMin !== null && p.endMin > p.startMin), { path: ["endMin"], message: BAD_POINT_TIMES })
  // Without a start time there is no block in the calendar
  .transform((p) => ({ ...p, inCalendar: p.inCalendar && p.startMin !== null })) satisfies z.ZodType<PointInput>;
export const travelSchema = z.object({ pointIds: z.array(idSchema).min(1).max(500), travel: z.enum(TRAVELS).nullable() });
export type MoveInput = Pick<TripPoint, "day" | "startMin" | "endMin">;
export const moveSchema = z
  .object({ day: z.number().int().min(1).max(MAX_NIGHTS + 1), startMin: z.number().int().min(0).max(1439), endMin: endMinuteSchema })
  .refine((p) => p.endMin === null || p.endMin > p.startMin, BAD_POINT_TIMES);

// A new booking gets its id in the browser. At price zero `pay` does not count.
export type BookingInput = Omit<TripBooking, "createdAt"> & { pay: PayForm };
export const bookingSchema = z
  .object({
    id: idSchema,
    kind: z.enum(["flight", "stay", "ticket", "other"]),
    title: z.string().trim().min(1, "Wpisz nazwę rezerwacji.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
    details: textSchema(200),
    code: textSchema(60),
    price: z.number(BAD_AMOUNT).int(BAD_AMOUNT).min(0, BAD_AMOUNT).max(MAX_AMOUNT, "Za duża kwota."),
    per: z.enum(["person", "group"]),
    date: isoDateSchema.nullable(),
    startMin: minuteSchema,
    endMin: endMinuteSchema,
    date2: isoDateSchema.nullable(),
    start2: minuteSchema,
    end2: endMinuteSchema,
    inCalendar: z.boolean(),
    dueDate: isoDateSchema.nullable(),
    pay: z.object({ mode: z.enum(["paid", "deposit", "due"]), date: isoDateSchema, accountId: idSchema, deposit: z.number().int().min(0).max(MAX_AMOUNT) }),
  })
  .transform((b) => ({
    ...b,
    inCalendar: b.inCalendar && b.date !== null && b.startMin !== null,
    ...(b.kind !== "flight" && { date2: null, start2: null, end2: null }),
  })) satisfies z.ZodType<BookingInput>;

// null = it can be saved. oldDue: the due date before the edit, which may already have passed; refunded: the sum of its
// refunds
export function bookingProblem(b: BookingInput, trip: Pick<Trip, "start" | "end" | "people">, today: IsoDate, oldDue: IsoDate | null = null, refunded = 0): { field: "when" | "back" | "pay"; message: string } | null {
  const withinTrip = (d: IsoDate) => d >= trip.start && d <= trip.end;
  const isFlight = b.kind === "flight";
  if (b.date !== null && !withinTrip(b.date)) return { field: "when", message: `Data w terminie wyjazdu (${rangeText(trip.start, trip.end)}), godzina 00:00–23:59.` };
  if (b.endMin !== null && (b.startMin === null || (isFlight ? b.endMin === b.startMin : b.endMin <= b.startMin)))
    return { field: "when", message: isFlight ? "Lądowanie: inna godzina niż wylot." : "„Do” musi być po godzinie startu." };
  if (isFlight && (b.date2 !== null || b.start2 !== null || b.end2 !== null)) {
    if (b.date2 === null || b.start2 === null || b.end2 === b.start2) return { field: "back", message: "Powrót: podaj datę i godzinę wylotu." };
    if (!withinTrip(b.date2) || (b.date !== null && (b.date2 < b.date || (b.date2 === b.date && b.startMin !== null && b.start2 <= b.startMin))))
      return { field: "back", message: "Powrót: data po wylocie i w terminie wyjazdu." };
  }
  const total = b.price * (b.per === "person" ? trip.people : 1);
  if (total === 0) return null;
  if (b.pay.mode === "deposit" && (b.pay.deposit <= 0 || b.pay.deposit >= total)) return { field: "pay", message: "Zaliczka musi być większa od zera i mniejsza niż cena." };
  if (b.pay.mode === "deposit" && b.pay.deposit < refunded) return { field: "pay", message: "Zaliczka nie może być mniejsza niż zapisane zwroty." };
  if (b.pay.mode !== "due" && (b.pay.date > today || b.pay.date < "2000-01-01")) return { field: "pay", message: "Data zapłaty: dd.mm.rrrr, najpóźniej dziś." };
  if (b.pay.mode !== "paid" && (b.dueDate === null || (b.dueDate < today && b.dueDate !== oldDue))) return { field: "pay", message: "Termin: dd.mm.rrrr, od dziś." };
  return null;
}

// A refund and an expense get their id in the browser: a repeated save updates the same entry
export const refundSchema = z.object({ id: idSchema, amount: z.number().int().min(1).max(MAX_AMOUNT), accountId: idSchema });
export type RefundInput = z.infer<typeof refundSchema>;
export type ExpenseInput = { id: string; description: string; amount: number; accountId?: string; date?: IsoDate };
export const expenseSchema = z.object({
  id: idSchema,
  description: z.string().trim().min(1, BAD_EXPENSE).max(200, "Opis może mieć maksymalnie 200 znaków."),
  amount: z.number(BAD_EXPENSE).int(BAD_EXPENSE).min(1, BAD_EXPENSE).max(MAX_AMOUNT, "Za duża kwota."),
  accountId: idSchema.optional(),
  date: isoDateSchema.refine((d) => d >= FIRST_DAY && d <= LAST_DAY, "Nieprawidłowa data.").optional(),
}) satisfies z.ZodType<ExpenseInput>;

export const itemSchema = z.object({ id: idSchema, grp: z.enum(PACK_GROUPS), title: z.string().trim().min(1, "Wpisz nazwę rzeczy.").max(80, "Nazwa może mieć maksymalnie 80 znaków.") });
export const skipKeySchema = z.string().regex(/^[bt]:[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/);

export const querySchema = z.string().trim().min(2).max(120);
export const nearSchema = latLonSchema;

// The undo state comes back from the browser; the database checks the ownership and links of its rows
const rowsSchema = z.array(z.record(z.string(), z.json())).max(5000);
export const snapshotSchema = z.object({ trip: z.looseObject({ id: idSchema }), points: rowsSchema, bookings: rowsSchema, items: rowsSchema, payments: rowsSchema });
export const createUndoSchema = z.object({ id: idSchema, blocks: z.array(z.json()).max(200) });
