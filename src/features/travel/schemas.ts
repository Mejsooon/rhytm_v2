// Walidacja zapisów Podróży (lustro reguł z migracji podroze.sql). Te same funkcje i komunikaty mają okna.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { MAX_NIGHTS, nights, rangeText, TRIP_COLORS, type PayForm, type Trip, type TripBooking, type TripPoint } from "./model";
import { PACK_GROUPS } from "./packing";
import { TRAVELS } from "./routes";

export { idSchema };

const MAKS = 999_999_999;
const ZLA_KWOTA = "Kwota w złotych, np. 80 albo 79,90.";
export const ZLY_BUDZET = "Budżet od 1 do 100 000 zł, np. 3500 albo 2999,99.";
export const ZLY_WYDATEK = "Wpisz nazwę i kwotę, np. 25 albo 12,50.";
const ZLE_GODZINY_PUNKTU = "„Do” musi być po godzinie startu, np. 11:30.";

const tekst = (maks: number) => z.string().trim().max(maks, `Tekst może mieć maksymalnie ${maks} znaków.`);
const minuta = z.number().int().min(0).max(1439).nullable();
const koniec = z.number().int().min(0).max(1440).nullable();
const polozenie = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable();

const wyjazd = {
  title: z.string().trim().min(1, "Wpisz, dokąd jedziesz.").max(60, "Nazwa może mieć maksymalnie 60 znaków."),
  country: tekst(60),
  start: isoDateSchema.refine((d) => d >= "2000-01-01", "Nieprawidłowa data."),
  end: isoDateSchema,
  people: z.number().int().min(1).max(20, "Wyjazd może mieć najwyżej 20 osób."),
  budget: z.number(ZLY_BUDZET).int(ZLY_BUDZET).min(100, ZLY_BUDZET).max(10_000_000, ZLY_BUDZET),
  template: z.enum(["city", "mountain", "beach"]).nullable(),
  color: z.enum(TRIP_COLORS.map((c) => c.value)),
  inCalendar: z.boolean(),
  inMoney: z.boolean(),
  keep: z.array(tekst(200)).max(200),
};
const terminy = <T extends { start: IsoDate; end: IsoDate }>(t: T, ctx: z.RefinementCtx) => {
  if (t.end < t.start) ctx.addIssue({ code: "custom", path: ["end"], message: "Powrót nie może być wcześniej niż wyjazd." });
  else if (nights(t) > MAX_NIGHTS) ctx.addIssue({ code: "custom", path: ["end"], message: `Wyjazd może mieć najwyżej ${MAX_NIGHTS} nocy.` });
};

export const newTripSchema = z
  .object({ ...wyjazd, oneOff: z.array(z.object({ id: idSchema, action: z.enum(["move", "delete"]) })).max(200) })
  .superRefine(terminy);
// Nowy wyjazd; oneOff: bloki jednorazowe do przeniesienia albo usunięcia, pozostałe zostają (r. 9)
export type NewTripInput = z.infer<typeof newTripSchema>;

export const editTripSchema = z.object({ ...wyjazd, route: tekst(60), stay: tekst(120), stayAddress: tekst(200), dropPoints: z.boolean() }).superRefine(terminy);
// dropPoints: zgoda na usunięcie punktów z wyciętych dni (r. 1)
export type EditTripInput = z.infer<typeof editTripSchema>;

// Punkt planu; nowy dostaje id z przeglądarki
export type PointInput = Omit<TripPoint, "createdAt" | "travel" | "route">;
export const pointSchema = z
  .object({
    id: idSchema,
    day: z.number().int().min(1).max(MAX_NIGHTS + 1),
    startMin: minuta,
    endMin: koniec,
    title: z.string().trim().min(1, "Wpisz, co planujesz.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
    cost: z.number("Koszt w złotych, np. 80 albo 12,50.").int().min(0).max(MAKS, "Za duża kwota."),
    inCalendar: z.boolean(),
    place: tekst(120),
    address: tekst(200),
    at: polozenie,
    kind: z.enum(["see", "food", "transit", "air", "bed"]),
    atStay: z.boolean(),
  })
  .refine((p) => p.endMin === null || (p.startMin !== null && p.endMin > p.startMin), { path: ["endMin"], message: ZLE_GODZINY_PUNKTU })
  // Bez godziny startu nie ma bloku w Kalendarzu
  .transform((p) => ({ ...p, inCalendar: p.inCalendar && p.startMin !== null })) satisfies z.ZodType<PointInput>;
export const travelSchema = z.object({ pointIds: z.array(idSchema).min(1).max(500), travel: z.enum(TRAVELS).nullable() });
export type MoveInput = Pick<TripPoint, "day" | "startMin" | "endMin">;
export const moveSchema = z
  .object({ day: z.number().int().min(1).max(MAX_NIGHTS + 1), startMin: z.number().int().min(0).max(1439), endMin: koniec })
  .refine((p) => p.endMin === null || p.endMin > p.startMin, ZLE_GODZINY_PUNKTU);

// Rezerwacja z okna; nowa dostaje id z przeglądarki. Przy cenie zero `pay` się nie liczy.
export type BookingInput = Omit<TripBooking, "createdAt"> & { pay: PayForm };
export const bookingSchema = z
  .object({
    id: idSchema,
    kind: z.enum(["flight", "stay", "ticket", "other"]),
    title: z.string().trim().min(1, "Wpisz nazwę rezerwacji.").max(120, "Nazwa może mieć maksymalnie 120 znaków."),
    details: tekst(200),
    code: tekst(60),
    price: z.number(ZLA_KWOTA).int(ZLA_KWOTA).min(0, ZLA_KWOTA).max(MAKS, "Za duża kwota."),
    per: z.enum(["person", "group"]),
    date: isoDateSchema.nullable(),
    startMin: minuta,
    endMin: koniec,
    date2: isoDateSchema.nullable(),
    start2: minuta,
    end2: koniec,
    inCalendar: z.boolean(),
    dueDate: isoDateSchema.nullable(),
    pay: z.object({ mode: z.enum(["paid", "deposit", "due"]), date: isoDateSchema, accountId: idSchema, deposit: z.number().int().min(0).max(MAKS) }),
  })
  .transform((b) => ({
    ...b,
    inCalendar: b.inCalendar && b.date !== null && b.startMin !== null,
    ...(b.kind !== "flight" && { date2: null, start2: null, end2: null }),
  })) satisfies z.ZodType<BookingInput>;

// Pierwszy błąd dat, godzin albo płatności rezerwacji; null = można zapisać. oldDue: termin sprzed edycji, może już minąć; refunded: suma jej zwrotów
export function bookingProblem(b: BookingInput, trip: Pick<Trip, "start" | "end" | "people">, today: IsoDate, oldDue: IsoDate | null = null, refunded = 0): { field: "when" | "back" | "pay"; message: string } | null {
  const wTerminie = (d: IsoDate) => d >= trip.start && d <= trip.end;
  const lot = b.kind === "flight";
  if (b.date !== null && !wTerminie(b.date)) return { field: "when", message: `Data w terminie wyjazdu (${rangeText(trip.start, trip.end)}), godzina 00:00–23:59.` };
  if (b.endMin !== null && (b.startMin === null || (lot ? b.endMin === b.startMin : b.endMin <= b.startMin)))
    return { field: "when", message: lot ? "Lądowanie: inna godzina niż wylot." : "„Do” musi być po godzinie startu." };
  if (lot && (b.date2 !== null || b.start2 !== null || b.end2 !== null)) {
    if (b.date2 === null || b.start2 === null || b.end2 === b.start2) return { field: "back", message: "Powrót: podaj datę i godzinę wylotu." };
    if (!wTerminie(b.date2) || (b.date !== null && (b.date2 < b.date || (b.date2 === b.date && b.startMin !== null && b.start2 <= b.startMin))))
      return { field: "back", message: "Powrót: data po wylocie i w terminie wyjazdu." };
  }
  const cena = b.price * (b.per === "person" ? trip.people : 1);
  if (cena === 0) return null;
  if (b.pay.mode === "deposit" && (b.pay.deposit <= 0 || b.pay.deposit >= cena)) return { field: "pay", message: "Zaliczka musi być większa od zera i mniejsza niż cena." };
  if (b.pay.mode === "deposit" && b.pay.deposit < refunded) return { field: "pay", message: "Zaliczka nie może być mniejsza niż zapisane zwroty." };
  if (b.pay.mode !== "due" && (b.pay.date > today || b.pay.date < "2000-01-01")) return { field: "pay", message: "Data zapłaty: dd.mm.rrrr, najpóźniej dziś." };
  if (b.pay.mode !== "paid" && (b.dueDate === null || (b.dueDate < today && b.dueDate !== oldDue))) return { field: "pay", message: "Termin: dd.mm.rrrr, od dziś." };
  return null;
}

// Zwrot i wydatek dostają id z przeglądarki: powtórzony zapis poprawia ten sam wpis
export const refundSchema = z.object({ id: idSchema, amount: z.number().int().min(1).max(MAKS), accountId: idSchema });
export type RefundInput = z.infer<typeof refundSchema>;
export type ExpenseInput = { id: string; description: string; amount: number; accountId?: string; date?: IsoDate };
export const expenseSchema = z.object({
  id: idSchema,
  description: z.string().trim().min(1, ZLY_WYDATEK).max(200, "Opis może mieć maksymalnie 200 znaków."),
  amount: z.number(ZLY_WYDATEK).int(ZLY_WYDATEK).min(1, ZLY_WYDATEK).max(MAKS, "Za duża kwota."),
  accountId: idSchema.optional(),
  date: isoDateSchema.refine((d) => d >= "2000-01-01", "Nieprawidłowa data.").optional(),
}) satisfies z.ZodType<ExpenseInput>;

export const itemSchema = z.object({ id: idSchema, grp: z.enum(PACK_GROUPS), title: z.string().trim().min(1, "Wpisz nazwę rzeczy.").max(80, "Nazwa może mieć maksymalnie 80 znaków.") });
export const skipKeySchema = z.string().regex(/^[bt]:[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/);

// Zapytania do wyszukiwarki miejsc
export const querySchema = z.string().trim().min(2).max(120);
export const nearSchema = polozenie;

// „Cofnij” wraca z przeglądarki; własność i powiązania wierszy sprawdza baza
const wiersze = z.array(z.record(z.string(), z.json())).max(5000);
export const snapshotSchema = z.object({ trip: z.looseObject({ id: idSchema }), points: wiersze, bookings: wiersze, items: wiersze, payments: wiersze });
export const createUndoSchema = z.object({ id: idSchema, blocks: z.array(z.json()).max(200) });
