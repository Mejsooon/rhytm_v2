"use client";

import { startTransition, useOptimistic, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { showLimit } from "@/features/plan/limits";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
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
  setTravel,
  toggleItem,
  uncheckItems,
  undoTrip,
  updateTrip,
  type TripResult,
} from "./actions";
import { bookingMoney, bookingName, lostPoints, nextPayments, nights, samePlace, type TripData, type TripPage, type TripPayment, type TripPoint } from "./model";
import { templateItems, type PackGroup } from "./packing";
import type { Travel } from "./routes";
import type { BookingInput, EditTripInput, ExpenseInput, MoveInput, PointInput, RefundInput } from "./schemas";

// Undo returns the whole trip from before the change, so an older one would wipe a newer save. Every save (here and in
// the calendar) therefore hides the previous toast. The id differs each time, because sonner loses a toast shown under
// one that is just being hidden.
let toastCounter = 0;
export function nextTripToast(): string {
  toast.dismiss(`podroze-${toastCounter}`);
  return `podroze-${++toastCounter}`;
}
export const isLastTripToast = (id: string) => id === `podroze-${toastCounter}`;

// The same change for the screen and for the preview in the dialogs
export function applyTrip(d: TripData, input: EditTripInput): TripData {
  const kept = d.items.filter((i) => !i.fromTemplate || i.done);
  return {
    ...d,
    trip: { ...d.trip, ...input },
    points: d.points.filter((p) => !lostPoints([p], nights(input)).length),
    items:
      input.template === d.trip.template
        ? d.items
        : [
            ...kept,
            ...templateItems(input.template)
              .filter((n) => !kept.some((i) => i.title.trim().toLowerCase() === n.title.toLowerCase()))
              .map((n, i) => ({ id: crypto.randomUUID(), ...n, done: false, fromTemplate: true, position: 1000 + i })),
          ],
  };
}
export function applyBooking(d: TripData, input: BookingInput): TripData {
  const { pay, ...fields } = input;
  const bookingId = input.id;
  const existing = d.bookings.find((b) => b.id === bookingId);
  const nextBooking = { ...fields, dueDate: pay.mode === "paid" ? (existing?.dueDate ?? null) : input.dueDate, createdAt: existing?.createdAt ?? new Date().toISOString() };
  const ownPayments = d.payments.filter((p) => p.bookingId === bookingId);
  const gross = input.price * (input.per === "person" ? d.trip.people : 1);
  return {
    ...d,
    bookings: existing ? d.bookings.map((b) => (b === existing ? nextBooking : b)) : [...d.bookings, nextBooking],
    payments: [...d.payments.filter((p) => p.bookingId !== bookingId), ...nextPayments(nextBooking, ownPayments, gross, pay, () => crypto.randomUUID(), new Date().toISOString())],
  };
}

// `data`: the trip with changes that are still being saved. Every change resolves to false when it was not saved (the
// toast has already been shown). message null = no toast and no undo.
export function useTripSave(page: Pick<TripPage, "data" | "today" | "defaultAccountId">) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [data, applyPatch] = useOptimistic(page.data, (state: TripData, patch: (d: TripData) => TripData) => patch(state));
  // The last save in the queue and the key of the running action: a second click on the same thing is dropped
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const lastAction = useRef("");
  const id = page.data.trip.id;

  function run(action: unknown[], patch: (d: TripData) => TripData, send: () => Promise<TripResult>, message: string | null): Promise<boolean> {
    const actionKey = JSON.stringify(action);
    if (lastAction.current === actionKey) return Promise.resolve(false);
    lastAction.current = actionKey;
    const toastId = nextTripToast();
    const request = queue.current.then(() => send().catch(() => null));
    queue.current = request;
    let settle!: (ok: boolean) => void;
    const done = new Promise<boolean>((r) => (settle = r));
    startTransition(async () => {
      applyPatch(patch);
      const result = await request;
      if (lastAction.current === actionKey) lastAction.current = "";
      settle(result?.ok === true);
      if (!result?.ok) {
        if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR);
      }
      // When the next save has already started, it shows the toast
      else if (message !== null && isLastTripToast(toastId)) {
        const { undo } = result;
        const undoAction = undo === undefined ? undefined : async () => {
          if (!isLastTripToast(toastId)) return { ok: true as const };
          const u = queue.current.then(() => undoTrip(undo));
          queue.current = u.catch(() => null);
          return u;
        };
        undoToast(message, undoAction, undefined, toastId);
      }
      router.refresh();
    });
    return done;
  }

  const patchPoint = (pointId: string, change: Partial<TripPoint>) => (d: TripData): TripData => ({ ...d, points: d.points.map((p) => (p.id === pointId ? { ...p, ...change } : p)) });
  const withCreatedAt = (p: Omit<TripPayment, "createdAt">): TripPayment => ({ ...p, createdAt: new Date().toISOString() });
  const accountId = page.defaultAccountId ?? "";

  return {
    data,

    updateTrip: (input: EditTripInput, message: string | null) =>
      run(["trip", input], (d) => applyTrip(d, input), () => updateTrip(id, input), message),

    savePoint: (input: PointInput, message: string | null) =>
      run(["point", input], (d) => (d.points.some((p) => p.id === input.id) ? { ...d, points: d.points.map((p) => (p.id === input.id ? { ...p, ...input, travel: samePlace(p, input) ? p.travel : null } : p)) } : { ...d, points: [...d.points, { ...input, createdAt: new Date().toISOString() }] }), () => savePoint(id, input), message),
    deletePoint: (pointId: string, message: string | null) =>
      run(["point-", pointId], (d) => ({ ...d, points: d.points.filter((p) => p.id !== pointId) }), () => deletePoint(id, pointId), message),
    movePoint: (pointId: string, to: MoveInput, message: string | null) => run(["move", pointId, to], patchPoint(pointId, to), () => movePoint(id, pointId, to), message),
    setPointCalendar: (pointId: string, on: boolean, message: string | null) => run(["cal", pointId, on], patchPoint(pointId, { inCalendar: on }), () => setPointCalendar(id, pointId, on), message),

    setTravel: (pointIds: string[], travel: Travel | null, message: string | null) =>
      run(["travel", pointIds, travel], (d) => ({ ...d, points: d.points.map((p) => (pointIds.includes(p.id) ? { ...p, travel } : p)) }), () => setTravel(id, pointIds, travel), message),

    saveBooking: (input: BookingInput, message: string | null) =>
      run(["booking", input], (d) => applyBooking(d, input), () => saveBooking(id, input), message),
    deleteBooking: (bookingId: string, keep: boolean, message: string | null) =>
      run(["booking-", bookingId, keep], (d) => ({
        ...d,
        bookings: d.bookings.filter((b) => b.id !== bookingId),
        payments: d.payments.flatMap((p) => (p.bookingId !== bookingId ? p : keep ? { ...p, bookingId: null, cancelled: true } : [])),
      }), () => deleteBooking(id, bookingId, keep), message),
    payBooking: (bookingId: string, message: string | null) =>
      run(["pay", bookingId], (d) => {
        const b = d.bookings.find((x) => x.id === bookingId);
        if (!b) return d;
        const { gross, left } = bookingMoney(b, d.trip.people, d.payments);
        if (left === 0) return d;
        const ownPayments = d.payments.filter((p) => p.bookingId === bookingId);
        const pay = { mode: "paid" as const, date: page.today, accountId, deposit: 0 };
        return { ...d, payments: [...d.payments.filter((p) => p.bookingId !== bookingId), ...nextPayments(b, ownPayments, gross, pay, () => crypto.randomUUID(), new Date().toISOString())] };
      }, () => payBooking(id, bookingId), message),
    refundBooking: (bookingId: string, input: RefundInput, message: string | null) =>
      run(["refund", bookingId, input], (d) => {
        const b = d.bookings.find((x) => x.id === bookingId);
        return b ? { ...d, payments: [...d.payments, withCreatedAt({ id: input.id, bookingId, amount: -input.amount, date: page.today, accountId: input.accountId, description: `${bookingName(b.title)}, zwrot` })] } : d;
      }, () => refundBooking(id, bookingId, input), message),
    setBookingCalendar: (bookingId: string, on: boolean, message: string | null) =>
      run(["bcal", bookingId, on], (d) => ({ ...d, bookings: d.bookings.map((b) => (b.id === bookingId ? { ...b, inCalendar: on } : b)) }), () => setBookingCalendar(id, bookingId, on), message),

    addExpense: (input: ExpenseInput, message: string | null) =>
      run(["expense", input], (d) => ({
        ...d,
        payments: [...d.payments, withCreatedAt({ id: input.id, bookingId: null, amount: input.amount, date: input.date ?? page.today, accountId: input.accountId ?? accountId, description: input.description })],
      }), () => addTripExpense(id, input), message),
    deleteExpense: (paymentId: string, message: string | null) =>
      run(["expense-", paymentId], (d) => ({ ...d, payments: d.payments.filter((p) => p.id !== paymentId) }), () => deleteTripExpense(id, paymentId), message),

    toggleItem: (itemId: string, done: boolean, message: string | null = null) =>
      run(["item", itemId, done], (d) => ({ ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, done } : i)) }), () => toggleItem(id, itemId, done), message),
    addItem: (grp: PackGroup, title: string, message: string | null = null) => {
      const item = { id: crypto.randomUUID(), grp, title: title.trim() };
      return run(["item+", grp, title], (d) => ({ ...d, items: [...d.items, { ...item, done: false, fromTemplate: false, position: 2000 }] }), () => addItem(id, item), message);
    },
    uncheckItems: (message: string | null) => run(["uncheck"], (d) => ({ ...d, items: d.items.map((i) => ({ ...i, done: false })) }), () => uncheckItems(id), message),
    markPackingSeen: () => run(["seen"], (d) => ({ ...d, trip: { ...d.trip, packingSeen: true } }), () => markPackingSeen(id), null),
  };
}
