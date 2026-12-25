import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { rangeText, type Trip } from "./model";
import type { BookingInput } from "./schemas";

// The last day of a stay goes after the first one and stays within the trip, also when the first day or the trip moved
export const stayEnd = (date: IsoDate | null, date2: IsoDate | null, { end }: Pick<Trip, "end">): IsoDate | null =>
  date === null || date2 === null ? null : date2 > date && date2 <= end ? date2 : date < end ? addDays(date, 1) : null;

// Here, not in schemas.ts, because the phone app runs this file without zod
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
  if (b.kind === "stay" && b.date2 !== null && (b.date === null || b.date2 <= b.date || !withinTrip(b.date2)))
    return { field: "back", message: "Koniec pobytu: po pierwszym dniu i w terminie wyjazdu." };
  const total = b.price * (b.per === "person" ? trip.people : 1);
  if (total === 0) return null;
  if (b.pay.mode === "deposit" && (b.pay.deposit <= 0 || b.pay.deposit >= total)) return { field: "pay", message: "Zaliczka musi być większa od zera i mniejsza niż cena." };
  if (b.pay.mode === "deposit" && b.pay.deposit < refunded) return { field: "pay", message: "Zaliczka nie może być mniejsza niż zapisane zwroty." };
  if (b.pay.mode !== "due" && (b.pay.date > today || b.pay.date < "2000-01-01")) return { field: "pay", message: "Data zapłaty: dd.mm.rrrr, najpóźniej dziś." };
  if (b.pay.mode !== "paid" && (b.dueDate === null || (b.dueDate < today && b.dueDate !== oldDue))) return { field: "pay", message: "Termin: dd.mm.rrrr, od dziś." };
  return null;
}
