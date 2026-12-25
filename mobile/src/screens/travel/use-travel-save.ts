import { useRef, useState } from "react";

import type { PhoneFunctions } from "@/features/phone/contract";
import { bookingName, tripMoney, type TripBooking, type TripItem, type TripPayment, type TripPoint, type TripSummary } from "@/features/travel/model";
import type { Template } from "@/features/travel/packing";
import type { Travel } from "@/features/travel/routes";
import type { BookingInput, EditTripInput, ExpenseInput, NewTripInput, PointInput, RefundInput } from "@/features/travel/schemas";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { isOnline } from "~/data/network";
import { isSaved, type Reply, useSend } from "~/data/use-send";
import { useSettle } from "~/data/use-settle";

import { waysText } from "./map-model";
import { plain, templateName } from "./model";

type Snapshot = Parameters<PhoneFunctions["undoTrip"]>[0];
type Saved = { ok: true; id?: string; undo?: Snapshot } | { ok: false; message: string };
type Done = Extract<Saved, { ok: true }>;
// `savedAt`: null while it is on its way. Until a copy read after that comes, the screen shows the check.
type Check = { id: number; itemId: string; done: boolean; savedAt: number | null };
type Then = { onSaved?: () => void; onFresh?: (result: Done) => void };

// Messages written for the web end with asking to reload the page
const RELOAD = / Odśwież stronę.*$/;
const undoTrip = (undo: Snapshot) => run("undoTrip", undo);

export function useTravelSave(refresh: () => Promise<void>, currency: string, onFull: () => boolean) {
  const toast = useToast();
  const { send } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź w Podróżach.", (result) => {
    if ("limit" in result && result.limit !== undefined) return onFull();
    if (result.ok || !RELOAD.test(result.message)) return false;
    toast(result.message.replace(RELOAD, ""));
    return true;
  });
  const { settle, whenFresh } = useSettle();
  const storing = useRef(new Set<string>());
  const lastId = useRef(0);
  const lastWay = useRef(0);
  const [checks, setChecks] = useState<Check[]>([]);

  // `key`: a second tap on the same thing is dropped, and any other change waits for its turn. An undo brings back the
  // whole trip, so only the newest change has one.
  function store(key: string, ask: () => Promise<CallResult<Saved>>, text: string, then: Then = {}, undo: ((undo: Snapshot) => Promise<CallResult<Reply>>) | null = undoTrip, once = false): Promise<boolean> {
    if (storing.current.has(key)) return Promise.resolve(false);
    storing.current.add(key);
    let id = 0;
    let saved: Done;
    const own = async () => {
      id = ++lastId.current;
      toast("");
      const answer = await ask();
      if (!isSaved(answer)) storing.current.delete(key);
      return answer;
    };
    const done = (result: Done) => {
      saved = result;
      const given = result.undo;
      toast(text, undo && id === lastId.current && given !== undefined ? () => void settle(send(() => undo(given), undefined, { waits: true })) : undefined);
      then.onSaved?.();
    };
    return settle(send(own, done, { waits: true, noRetry: true, once, onFresh: () => then.onFresh?.(saved) })).finally(() => storing.current.delete(key));
  }

  const inMoney = (cents: number, trip: TripSummary, sign = "") => (cents > 0 && trip.trip.inMoney ? `, ${sign}${tripMoney(cents, currency)} w Pieniądzach` : "");
  const now = (key: string, ask: () => Promise<CallResult<Saved>>, text: string, then?: Then) => void store(key, ask, text, then);

  return {
    whenFresh,
    // The list with checks on their way
    withChecks(items: TripItem[], loadedAt: number): TripItem[] {
      const shown = new Map(checks.filter(({ savedAt }) => savedAt === null || loadedAt < savedAt).map(({ itemId, done }) => [itemId, done]));
      return shown.size ? items.map((item) => ({ ...item, done: shown.get(item.id) ?? item.done })) : items;
    },
    checkItem(tripId: string, itemId: string, done: boolean, isLast: boolean) {
      if (!isOnline()) return toast("Do tego potrzebujesz internetu.");
      const id = ++lastId.current;
      toast("");
      setChecks((all) => [...all.filter((one) => one.itemId !== itemId), { id, itemId, done, savedAt: null }]);
      const end = (wasSaved: boolean) => setChecks((all) => (wasSaved ? all.map((one) => (one.id === id ? { ...one, savedAt: Date.now() } : one)) : all.filter((one) => one.id !== id)));
      const own = async () => {
        const answer = await run("toggleItem", tripId, itemId, done);
        end(isSaved(answer));
        return answer;
      };
      void settle(send(own, () => isLast && toast("Wszystko spakowane"), { waits: true, noRetry: true }));
    },
    addTrip: (key: string, input: NewTripInput, text: string, then: Then) => void store(key, () => run("createTrip", input), text, then, (undo) => run("undoCreateTrip", undo), true),
    editTrip: (key: string, tripId: string, input: EditTripInput, then: Then) => now(key, () => run("updateTrip", tripId, input), `Zapisano wyjazd: ${input.title}`, then),
    fillList: ({ trip }: TripSummary, template: Template) => now(`template:${trip.id}`, () => run("fillPackingList", trip.id, template), `Lista z szablonu: ${templateName(template)}`),
    setTripCalendar: ({ trip }: TripSummary, inCalendar: boolean) => store(`calendar:${trip.id}`, () => run("setTripCalendar", trip.id, inCalendar), inCalendar ? "Wyjazd jest w Kalendarzu" : "Wyjazd zniknął z Kalendarza"),
    // The trash gives the trip back
    deleteTrip({ trip }: TripSummary, payments: "keep" | "remove" | null, onSaved: () => void) {
      const text = `W Koszu: ${trip.title}${payments === "keep" ? `, zapłaty zostają ${trip.inMoney ? "w Pieniądzach" : "w wyjeździe"}` : payments ? ", zapłaty usunięte" : ""}`;
      void store(`delete:${trip.id}`, async () => {
        const answer = await run("deleteTrip", trip.id, payments);
        return answer.ok && "result" in answer && answer.result.ok ? { ok: true, result: { ok: true, undo: null } } : answer;
      }, text, { onSaved }, () => run("restoreTrip", trip.id));
    },
    savePoint: (key: string, tripId: string, input: PointInput, text: string, then: Then) => now(key, () => run("savePoint", tripId, input), text, then),
    deletePoint: (tripId: string, { id, title }: TripPoint, then: Then) => now(`delete:${id}`, () => run("deletePoint", tripId, id), `Usunięto z planu: ${plain(title)}`, then),
    setTravel: (tripId: string, pointId: string, travel: Travel, text: string, then: Then) => now(`travel:${pointId}`, () => run("setTravel", tripId, [pointId], travel), text, then),
    // null: every leg its own way
    setDayTravel: (tripId: string, day: number, pointIds: string[], travel: Travel | null) =>
      // The screen drops a repeated choice; a new one waits for its turn
      store(`ways:${++lastWay.current}`, () => run("setTravel", tripId, pointIds, travel), waysText(day, travel)),
    saveBooking(key: string, trip: TripSummary, input: BookingInput, isNew: boolean, gross: number, then: Then) {
      const { mode, deposit } = input.pay;
      const paid = !isNew || mode === "due" ? 0 : mode === "deposit" ? deposit : gross;
      now(key, () => run("saveBooking", trip.trip.id, input), `${isNew ? "Dodano" : "Zapisano"}: ${input.title}${inMoney(paid, trip)}`, then);
    },
    deleteBooking(trip: TripSummary, { id, title }: TripBooking, paid: number, keep: boolean, then: Then) {
      const text = `Usunięto: ${bookingName(title)}${paid <= 0 ? "" : keep ? `, ${tripMoney(paid, currency)} zostaje w kosztach` : " razem z zapłatą"}`;
      now(`delete:${id}`, () => run("deleteBooking", trip.trip.id, id, keep), text, then);
    },
    setBookingCalendar: (tripId: string, { id }: TripBooking, on: boolean) => store(`calendar:${id}`, () => run("setBookingCalendar", tripId, id, on), on ? "Rezerwacja jest w Kalendarzu" : "Rezerwacja zniknęła z Kalendarza"),
    pay: (trip: TripSummary, { id, title }: TripBooking, left: number, accountId: string, then: Then) => now(`pay:${id}`, () => run("payBooking", trip.trip.id, id, accountId || undefined), `Opłacone: ${bookingName(title)}${inMoney(left, trip, "−")}`, then),
    refund: (trip: TripSummary, { id, title }: TripBooking, input: RefundInput, then: Then) => now(input.id, () => run("refundBooking", trip.trip.id, id, input), `Zwrot ${tripMoney(input.amount, currency)}: ${bookingName(title)}`, then),
    saveExpense: ({ trip }: TripSummary, input: ExpenseInput, isNew: boolean, then: Then) =>
      now(input.id, () => run("addTripExpense", trip.id, input), isNew ? `Dodano wydatek: ${input.description}${trip.inMoney ? ", jest w Pieniądzach" : ""}` : `Zapisano: ${input.description}`, then),
    deleteExpense: (tripId: string, { id, description }: TripPayment, then: Then) => now(`delete:${id}`, () => run("deleteTripExpense", tripId, id), `Usunięto wydatek: ${description}`, then),
    addItem: (tripId: string, input: Pick<TripItem, "id" | "grp" | "title">, then: Then) => now(input.id, () => run("addItem", tripId, input), `Na liście: ${input.title}`, then),
    deleteItem: (tripId: string, { id, title }: TripItem) => now(`delete:${id}`, () => run("deleteItem", tripId, id), `Usunięto z listy: ${title}`),
    uncheckItems: (tripId: string) => now(`uncheck:${tripId}`, () => run("uncheckItems", tripId), "Odznaczona cała lista"),
  };
}
export type TravelSave = ReturnType<typeof useTravelSave>;
