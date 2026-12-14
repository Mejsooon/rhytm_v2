"use client";

// Zapis strony wyjazdu i karty na Dziś: ekran zmienia się od razu, zapisy idą po kolei, a toast ma „Cofnij”.
import { startTransition, useOptimistic, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import {
  addItem,
  addTripExpense,
  deleteBooking,
  deletePoint,
  deleteTripExpense,
  markPackingSeen,
  movePoint,
  payBooking,
  refundBooking,
  saveBooking,
  savePoint,
  setBookingCalendar,
  setPointCalendar,
  toggleItem,
  uncheckItems,
  undoTrip,
  updateTrip,
  type TripResult,
} from "./actions";
import { bookingMoney, bookingName, lostPoints, nextPayments, nights, type TripData, type TripPage, type TripPayment, type TripPoint } from "./model";
import { templateItems, type PackGroup } from "./packing";
import type { BookingInput, EditTripInput, ExpenseInput, MoveInput, PointInput } from "./schemas";

// Jeden komunikat naraz: „Cofnij” ze starszego nadpisałoby nowszą zmianę
const TOAST = "podroze";

// Wyjazd po zapisie okna edycji i okna rezerwacji: zmiana na ekranie i podgląd w oknie
export function applyTrip(d: TripData, input: EditTripInput): TripData {
  const zostaja = d.items.filter((i) => !i.fromTemplate || i.done);
  return {
    ...d,
    trip: { ...d.trip, ...input },
    points: d.points.filter((p) => !lostPoints([p], nights(input)).length),
    items:
      input.template === d.trip.template
        ? d.items
        : [
            ...zostaja,
            ...templateItems(input.template)
              .filter((n) => !zostaja.some((i) => i.title.trim().toLowerCase() === n.title.toLowerCase()))
              .map((n, i) => ({ id: crypto.randomUUID(), ...n, done: false, fromTemplate: true, position: 1000 + i })),
          ],
  };
}
export function applyBooking(d: TripData, input: BookingInput): TripData {
  const { pay, id: stareId, ...pola } = input;
  const bookingId = stareId ?? crypto.randomUUID();
  const stara = d.bookings.find((b) => b.id === bookingId);
  const nowa = { ...pola, id: bookingId, dueDate: pay.mode === "paid" ? (stara?.dueDate ?? null) : input.dueDate, createdAt: stara?.createdAt ?? new Date().toISOString() };
  const jej = d.payments.filter((p) => p.bookingId === bookingId);
  const cena = input.price * (input.per === "person" ? d.trip.people : 1);
  return {
    ...d,
    bookings: stara ? d.bookings.map((b) => (b === stara ? nowa : b)) : [...d.bookings, nowa],
    payments: [...d.payments.filter((p) => p.bookingId !== bookingId), ...nextPayments(nowa, jej, cena, pay, () => crypto.randomUUID(), new Date().toISOString())],
  };
}

// `data`: wyjazd z nałożonymi zmianami, które jeszcze się zapisują. Każda zmiana zwraca false, gdy się nie zapisała
// (komunikat już był). tekst null = bez toastu i bez „Cofnij”.
export function useTripSave(page: Pick<TripPage, "data" | "today" | "defaultAccountId">) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [data, pokaz] = useOptimistic(page.data, (stan: TripData, zmiana: (d: TripData) => TripData) => zmiana(stan));
  // Ostatni zapis w kolejce i klucz ostatniej czynności, dopóki trwa: drugie kliknięcie w to samo przepada
  const kolejka = useRef<Promise<unknown>>(Promise.resolve());
  const ostatnia = useRef("");
  const id = page.data.trip.id;

  function zapisz(klucz: unknown[], zmiana: (d: TripData) => TripData, akcja: () => Promise<TripResult>, tekst: string | null): Promise<boolean> {
    const k = JSON.stringify(klucz);
    if (ostatnia.current === k) return Promise.resolve(false);
    ostatnia.current = k;
    const zapis = kolejka.current.then(() => akcja().catch(() => null));
    kolejka.current = zapis;
    let koniec!: (ok: boolean) => void;
    const gotowe = new Promise<boolean>((r) => (koniec = r));
    startTransition(async () => {
      pokaz(zmiana);
      const w = await zapis;
      if (ostatnia.current === k) ostatnia.current = "";
      koniec(w?.ok === true);
      if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
      else if (tekst === null) toast.dismiss(TOAST);
      else {
        const { undo } = w;
        const cofnij = undo === undefined ? undefined : () => {
          const u = kolejka.current.then(() => undoTrip(undo));
          kolejka.current = u.catch(() => null);
          return u;
        };
        undoToast(tekst, cofnij, undefined, TOAST);
      }
      router.refresh();
    });
    return gotowe;
  }

  const punkt = (pointId: string, z: Partial<TripPoint>) => (d: TripData): TripData => ({ ...d, points: d.points.map((p) => (p.id === pointId ? { ...p, ...z } : p)) });
  // Nowa wpłata na ekranie; serwer liczy ją sam
  const wplata = (p: Omit<TripPayment, "id" | "createdAt">): TripPayment => ({ ...p, id: crypto.randomUUID(), createdAt: new Date().toISOString() });
  const konto = page.defaultAccountId ?? "";

  return {
    data,

    updateTrip: (input: EditTripInput, tekst: string | null) =>
      zapisz(["trip", input], (d) => applyTrip(d, input), () => updateTrip(id, input), tekst),

    // Nowy punkt dostaje id z crypto.randomUUID()
    savePoint: (input: PointInput, tekst: string | null) =>
      zapisz(["point", input], (d) => (d.points.some((p) => p.id === input.id) ? punkt(input.id, input)(d) : { ...d, points: [...d.points, { ...input, createdAt: new Date().toISOString() }] }), () => savePoint(id, input), tekst),
    deletePoint: (pointId: string, tekst: string | null) =>
      zapisz(["point-", pointId], (d) => ({ ...d, points: d.points.filter((p) => p.id !== pointId) }), () => deletePoint(id, pointId), tekst),
    movePoint: (pointId: string, to: MoveInput, tekst: string | null) => zapisz(["move", pointId, to], punkt(pointId, to), () => movePoint(id, pointId, to), tekst),
    setPointCalendar: (pointId: string, on: boolean, tekst: string | null) => zapisz(["cal", pointId, on], punkt(pointId, { inCalendar: on }), () => setPointCalendar(id, pointId, on), tekst),

    saveBooking: (input: BookingInput, tekst: string | null) =>
      zapisz(["booking", input], (d) => applyBooking(d, input), () => saveBooking(id, input), tekst),
    deleteBooking: (bookingId: string, keep: boolean, tekst: string | null) =>
      zapisz(["booking-", bookingId, keep], (d) => ({
        ...d,
        bookings: d.bookings.filter((b) => b.id !== bookingId),
        payments: d.payments.flatMap((p) => (p.bookingId !== bookingId ? p : keep ? { ...p, bookingId: null, description: `${p.description} (odwołane)` } : [])),
      }), () => deleteBooking(id, bookingId, keep), tekst),
    payBooking: (bookingId: string, tekst: string | null) =>
      zapisz(["pay", bookingId], (d) => {
        const b = d.bookings.find((x) => x.id === bookingId);
        if (!b) return d;
        const { gross, left } = bookingMoney(b, d.trip.people, d.payments);
        if (left === 0) return d;
        const jej = d.payments.filter((p) => p.bookingId === bookingId);
        const pay = { mode: "paid" as const, date: page.today, accountId: konto, deposit: 0 };
        return { ...d, payments: [...d.payments.filter((p) => p.bookingId !== bookingId), ...nextPayments(b, jej, gross, pay, () => crypto.randomUUID(), new Date().toISOString())] };
      }, () => payBooking(id, bookingId), tekst),
    refundBooking: (bookingId: string, amount: number, accountId: string, tekst: string | null) =>
      zapisz(["refund", bookingId, amount, accountId], (d) => {
        const b = d.bookings.find((x) => x.id === bookingId);
        return b ? { ...d, payments: [...d.payments, wplata({ bookingId, amount: -amount, date: page.today, accountId, description: `${bookingName(b.title)}, zwrot` })] } : d;
      }, () => refundBooking(id, bookingId, amount, accountId), tekst),
    setBookingCalendar: (bookingId: string, on: boolean, tekst: string | null) =>
      zapisz(["bcal", bookingId, on], (d) => ({ ...d, bookings: d.bookings.map((b) => (b.id === bookingId ? { ...b, inCalendar: on } : b)) }), () => setBookingCalendar(id, bookingId, on), tekst),

    addExpense: (input: ExpenseInput, tekst: string | null) =>
      zapisz(["expense", input], (d) => ({
        ...d,
        payments: [...d.payments, wplata({ bookingId: null, amount: input.amount, date: input.date ?? page.today, accountId: input.accountId ?? konto, description: input.description })],
      }), () => addTripExpense(id, input), tekst),
    deleteExpense: (paymentId: string, tekst: string | null) =>
      zapisz(["expense-", paymentId], (d) => ({ ...d, payments: d.payments.filter((p) => p.id !== paymentId) }), () => deleteTripExpense(id, paymentId), tekst),

    toggleItem: (itemId: string, done: boolean, tekst: string | null = null) =>
      zapisz(["item", itemId, done], (d) => ({ ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, done } : i)) }), () => toggleItem(id, itemId, done), tekst),
    addItem: (grp: PackGroup, title: string, tekst: string | null = null) => {
      const nowa = { id: crypto.randomUUID(), grp, title: title.trim() };
      return zapisz(["item+", grp, title], (d) => ({ ...d, items: [...d.items, { ...nowa, done: false, fromTemplate: false, position: 2000 }] }), () => addItem(id, nowa), tekst);
    },
    uncheckItems: (tekst: string | null) => zapisz(["uncheck"], (d) => ({ ...d, items: d.items.map((i) => ({ ...i, done: false })) }), () => uncheckItems(id), tekst),
    markPackingSeen: () => zapisz(["seen"], (d) => ({ ...d, trip: { ...d.trip, packingSeen: true } }), () => markPackingSeen(id), null),
  };
}
