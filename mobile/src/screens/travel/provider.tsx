import { randomUUID } from "expo-crypto";
import { type Href, usePathname, useRouter } from "expo-router";
import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { PhoneTravel } from "@/features/phone/contract";
import { bookingMoney, type BookingKind, type RouteLeg, type TripBooking, type TripPayment, type TripPoint, tripSummary, type TripSummary } from "@/features/travel/model";
import type { SavedRoute } from "@/features/travel/routes";

import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useLatest } from "~/utils/use-latest";
import { useNow } from "~/utils/use-now";

import { bookingParts, deleteParts, payParts, refundParts } from "./booking-sheets";
import { accountFor, amountText, bookingDraft, type BookingDraft, expenseDraft, type ExpenseDraft, type ItemDraft, newBooking, newExpense, newPoint, newTrip, type PlaceChoice, pointDraft, type PointDraft, readTrip, type RefundDraft, type Stay, tripDraft, type TripDraft } from "./form-model";
import { expenseParts, itemParts, limitParts } from "./list-sheets";
import { isFull, type Live, liveOf, MODULE } from "./model";
import { legParts, placeParts, pointParts } from "./plan-sheets";
import { stayParts, tripParts } from "./trip-sheets";
import { type TravelSave, useTravelSave } from "./use-travel-save";

type PayDraft = { tripId: string; bookingId: string; accountId: string };
// `bookingId`: null for the whole trip
type DeleteDraft = { tripId: string; bookingId: string | null; keep: boolean };
type NewSheet =
  | { name: "trip"; draft: TripDraft }
  // `entry`: the form it was opened from, which comes back
  // `isAlone`: opened from the plan of days, so it is saved at once
  | { name: "stay"; draft: Stay; entry: TripDraft; isAlone?: boolean }
  | { name: "booking"; draft: BookingDraft }
  | { name: "point"; draft: PointDraft }
  | { name: "place"; entry: PointDraft }
  | { name: "stayPlace"; entry: { stay: Stay; trip: TripDraft; isAlone?: boolean } }
  | { name: "leg"; tripId: string; pointId: string; leg: RouteLeg }
  | { name: "pay"; draft: PayDraft }
  | { name: "refund"; draft: RefundDraft }
  | { name: "expense"; draft: ExpenseDraft }
  | { name: "item"; draft: ItemDraft }
  | { name: "delete"; draft: DeleteDraft }
  | { name: "limit"; back?: Open };
type Open = NewSheet & { id: number };
type WithDraft = Extract<NewSheet, { draft: object }>;

type Routes = Record<string, SavedRoute | null>;
type Value = {
  data: PhoneTravel;
  live: Live | null;
  now: Date;
  actions: TravelSave;
  tripOf: (id: string) => TripSummary | undefined;
  // Fetched since the module was opened; null: there is none
  routes: Routes;
  addRoutes: (routes: Routes) => void;
  // null: a new one
  openTrip: (trip: TripSummary | null) => void;
  // `name`: of its booking, when the trip has no stay yet
  openStay: (trip: TripSummary, name: string) => void;
  openBooking: (trip: TripSummary, booking: TripBooking | null, kind?: BookingKind) => void;
  openPoint: (trip: TripSummary, point: TripPoint | null, day: number) => void;
  openLeg: (trip: TripSummary, leg: RouteLeg) => void;
  openPay: (trip: TripSummary, booking: TripBooking) => void;
  openRefund: (trip: TripSummary, booking: TripBooking) => void;
  openExpense: (trip: TripSummary, payment: TripPayment | null) => void;
  openItem: (trip: TripSummary) => void;
};
const TravelContext = createContext<Value | null>(null);
export function useTravel(): Value {
  const value = useContext(TravelContext);
  if (!value) throw new Error("Outside of TravelProvider");
  return value;
}

// One copy of the module for all its screens
export function TravelProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data, loadedAt, hasFailed, refresh } = useScreen("travel");
  if (!data)
    return (
      <Place title="Podróże" left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}>
        {hasFailed ? <Failed what="podróży" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję podróże.</Txt>}
      </Place>
    );
  return (
    <Content loaded={data} loadedAt={loadedAt} refresh={refresh}>
      {children}
    </Content>
  );
}

let nextId = 1;

function Content({ loaded, loadedAt, refresh, children }: { loaded: PhoneTravel; loadedAt: number; refresh: () => Promise<void>; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const now = useNow();
  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const [routes, setRoutes] = useState<Routes>({});
  const addRoutes = useCallback((added: Routes) => setRoutes((all) => ({ ...all, ...added })), []);
  const latestId = useLatest(openId);
  const latestPath = useLatest(pathname);

  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  // In place of the open one, unless it was closed in the meantime
  const swap = (from: number, next: NewSheet) => {
    const id = nextId++;
    setSheet((current) => (current?.id === from ? { ...next, id } : current));
    setOpenId((current) => (current === from ? id : current));
  };
  // As it was, so that what is still being saved can close it
  const giveBack = (from: number, before: Open) => {
    setSheet((current) => (current?.id === from ? before : current));
    setOpenId((current) => (current === from ? before.id : current));
  };
  const back = openId !== 0 && sheet ? sheet : undefined;
  const actions = useTravelSave(refresh, loaded.currency, () => latestId() === openId && (show({ name: "limit", back }), true));
  const { withChecks } = actions;
  const data = useMemo<PhoneTravel>(
    () => ({
      ...loaded,
      trips: loaded.trips.map((trip) => {
        const items = withChecks(trip.items, loadedAt);
        return items === trip.items ? trip : { ...tripSummary({ ...trip, items }, loaded.today) };
      }),
    }),
    [loaded, loadedAt, withChecks],
  );
  const latestData = useLatest(data);
  const live = useMemo(() => liveOf(data, now), [data, now]);
  const tripOf = (id: string) => data.trips.find(({ trip }) => trip.id === id);

  // With the values from the newest copy, unless something else was opened in the meantime
  const fresh = ({ trip }: TripSummary, open: (current: TripSummary, all: PhoneTravel) => void) => {
    const from = latestId();
    actions.whenFresh(() => {
      const all = latestData();
      const current = latestId() === from && all.trips.find((one) => one.trip.id === trip.id);
      if (current) open(current, all);
    });
  };
  const leavePage = (path: string, to: Href) => {
    if (latestPath() !== path) return;
    if (router.canGoBack()) router.back();
    else router.dismissTo(to);
  };
  const leaveTrip = (id: string) => {
    if (latestPath().startsWith(`${MODULE}/wyjazd/${id}`)) router.dismissTo(MODULE);
  };

  const value: Value = {
    data,
    live,
    now,
    actions,
    tripOf,
    routes,
    addRoutes,
    openTrip: (trip) => (trip ? fresh(trip, (current) => show({ name: "trip", draft: tripDraft(current) })) : show(isFull(data) ? { name: "limit" } : { name: "trip", draft: newTrip(data) })),
    openStay: (trip, name) =>
      fresh(trip, (current) => {
        const entry = tripDraft(current);
        show({ name: "stay", draft: { ...entry.stay, title: entry.stay.title || name }, entry, isAlone: true });
      }),
    openBooking: (trip, booking, kind) =>
      fresh(trip, (current, all) => {
        const own = booking && current.bookings.find(({ id }) => id === booking.id);
        if (!booking || own) show({ name: "booking", draft: own ? bookingDraft(own, current, all) : newBooking(current, randomUUID(), all, kind) });
      }),
    openPoint: (trip, point, day) =>
      fresh(trip, (current, { timezone }) => {
        const own = point && current.points.find(({ id }) => id === point.id);
        if (!point || own) show({ name: "point", draft: own ? pointDraft(own, current.trip.id) : newPoint(current, day, randomUUID(), timezone) });
      }),
    openLeg: ({ trip }, leg) => show({ name: "leg", tripId: trip.id, pointId: leg.pointId, leg }),
    openPay: (trip, { id }) =>
      fresh(trip, (current, all) => {
        const own = current.bookings.find((booking) => booking.id === id);
        if (own) show({ name: "pay", draft: { tripId: trip.trip.id, bookingId: id, accountId: accountFor(all, bookingMoney(own, current.trip.people, current.payments).last?.accountId) } });
      }),
    openRefund: (trip, { id }) =>
      fresh(trip, (current, all) => {
        const own = current.bookings.find((booking) => booking.id === id);
        if (!own) return;
        const { over, net, last } = bookingMoney(own, current.trip.people, current.payments);
        show({ name: "refund", draft: { id: randomUUID(), tripId: trip.trip.id, bookingId: id, text: amountText(over || Math.max(0, net)), accountId: accountFor(all, last?.accountId) } });
      }),
    openExpense: (trip, payment) =>
      fresh(trip, (current, all) => {
        const own = payment && current.payments.find(({ id }) => id === payment.id);
        if (!payment || own) show({ name: "expense", draft: own ? expenseDraft(own, trip.trip.id, all) : newExpense(trip.trip.id, randomUUID(), all) });
      }),
    openItem: ({ trip }) => show({ name: "item", draft: { id: randomUUID(), tripId: trip.id, title: "", grp: "Dokumenty" } }),
  };

  const partsOf = (current: Open): SheetParts => {
    const { id } = current;
    const changer =
      <Name extends WithDraft["name"]>(name: Name) =>
      (next: Partial<Extract<WithDraft, { name: Name }>["draft"]>) =>
        setSheet((shown) => (shown?.id === id && shown.name === name && "draft" in shown ? ({ ...shown, draft: { ...shown.draft, ...next } } as Open) : shown));
    const ifStill = (act: () => void) => () => latestId() === id && act();
    const closing = { onSaved: close };
    switch (current.name) {
      case "trip": {
        const { draft } = current;
        return tripParts({
          draft,
          change: changer("trip"),
          onStay: () => swap(id, { name: "stay", draft: draft.stay, entry: draft }),
          onSave(input, edited, text) {
            const key = `trip:${id}`;
            if (draft.edit) return actions.editTrip(key, draft.edit.trip.id, edited, closing);
            const from = latestPath();
            const openPage = (tripId: string) => router.push({ pathname: `${MODULE}/wyjazd/[id]`, params: { id: tripId } });
            // Nothing else may have been opened since
            actions.addTrip(key, input, text, { onSaved: close, onFresh: (result) => result.id && latestId() === 0 && latestPath() === from && openPage(result.id) });
          },
          onDelete() {
            const { edit } = draft;
            if (!edit) return;
            if (edit.money.paid > 0) return swap(id, { name: "delete", draft: { tripId: edit.trip.id, bookingId: null, keep: true } });
            actions.deleteTrip(edit, null, () => {
              close();
              leaveTrip(edit.trip.id);
            });
          },
        });
      }
      case "stay": {
        const { draft, entry, isAlone } = current;
        const done = (stay: Stay) => {
          const next = { ...entry, stay };
          const { problem, edited } = readTrip(next, data);
          if (isAlone && next.edit && !problem) actions.editTrip(`trip:${id}`, next.edit.trip.id, edited, closing);
          else swap(id, { name: "trip", draft: next });
        };
        return stayParts({ draft, trip: entry, label: isAlone ? "Zapisz nocleg" : "Gotowe", change: changer("stay"), onPlace: () => swap(id, { name: "stayPlace", entry: { stay: draft, trip: entry, isAlone } }), onSave: () => done(draft), onRemove: () => done({ title: "", address: "", at: null }) });
      }
      case "stayPlace": {
        const { stay, trip, isAlone } = current.entry;
        const done = (next: Stay) => swap(id, { name: "stay", draft: next, entry: trip, isAlone });
        return placeParts({
          trip: trip.edit ?? undefined,
          near: stay.at ?? trip.city ?? null,
          where: trip.title,
          query: stay.title,
          isForStay: true,
          hasPlace: stay.at !== null,
          onPick: ({ title, address, lat, lon }) => done({ title: stay.title.trim() || title, address: stay.address.trim() || address, at: { lat, lon } }),
          onClear: () => done({ ...stay, at: null }),
        });
      }
      case "booking": {
        const { draft } = current;
        const trip = tripOf(draft.tripId);
        return bookingParts({
          draft,
          trip,
          change: changer("booking"),
          onSave: (input, gross) => trip && actions.saveBooking(draft.id, trip, input, draft.edit === null, gross, closing),
          onDelete() {
            const booking = trip?.bookings.find((one) => one.id === draft.id);
            if (!trip || !booking) return;
            if (bookingMoney(booking, trip.trip.people, trip.payments).net > 0) return swap(id, { name: "delete", draft: { tripId: draft.tripId, bookingId: booking.id, keep: true } });
            actions.deleteBooking(trip, booking, 0, false, {
              onSaved() {
                close();
                leavePage(`${MODULE}/rezerwacja/${booking.id}`, { pathname: `${MODULE}/rezerwacje/[id]`, params: { id: draft.tripId } });
              },
            });
          },
        });
      }
      case "point": {
        const { draft } = current;
        const trip = tripOf(draft.tripId);
        return pointParts({
          draft,
          trip,
          change: changer("point"),
          onPlace: () => swap(id, { name: "place", entry: draft }),
          onSave: (input, text) => actions.savePoint(draft.id, draft.tripId, input, text, closing),
          onDelete: () => draft.edit && actions.deletePoint(draft.tripId, draft.edit, closing),
        });
      }
      case "place": {
        const { entry } = current;
        const trip = tripOf(entry.tripId);
        const done = (next: Partial<PointDraft>) => swap(id, { name: "point", draft: { ...entry, ...next } });
        return placeParts({
          trip,
          near: trip?.trip.stayAt ?? trip?.trip.at ?? null,
          where: trip?.trip.title ?? "",
          query: entry.title,
          hasPlace: entry.at !== null || entry.atStay || entry.place !== "",
          onPick: ({ title, address, lat, lon, kind, atStay }: PlaceChoice) => done(atStay ? { place: "", address: "", at: null, atStay, kind: "bed" } : { place: title, address, at: { lat, lon }, atStay, kind }),
          onClear: () => done({ place: "", address: "", at: null, atStay: false, kind: "see" }),
        });
      }
      case "leg": {
        const { tripId, pointId, leg } = current;
        const point = tripOf(tripId)?.points.find((one) => one.id === pointId);
        return legParts({ leg, title: point?.title ?? "", onPick: (travel, text) => actions.setTravel(tripId, pointId, travel, text, { onSaved: ifStill(close) }) });
      }
      case "pay": {
        const { draft } = current;
        const trip = tripOf(draft.tripId);
        const booking = trip?.bookings.find((one) => one.id === draft.bookingId);
        return payParts({ data, booking, trip, accountId: draft.accountId, change: changer("pay"), onSave: (left) => trip && booking && actions.pay(trip, booking, left, draft.accountId, closing) });
      }
      case "refund": {
        const { draft } = current;
        const trip = tripOf(draft.tripId);
        const booking = trip?.bookings.find((one) => one.id === draft.bookingId);
        return refundParts({ data, draft, booking, trip, change: changer("refund"), onSave: (input) => trip && booking && actions.refund(trip, booking, input, closing) });
      }
      case "expense": {
        const { draft } = current;
        const trip = tripOf(draft.tripId);
        return expenseParts({ draft, trip, change: changer("expense"), onSave: (input) => trip && actions.saveExpense(trip, input, draft.edit === null, closing), onDelete: () => draft.edit && actions.deleteExpense(draft.tripId, draft.edit, closing) });
      }
      case "item": {
        const { draft } = current;
        // The sheet stays for the next thing
        const next = () => changer("item")({ id: randomUUID(), title: "" });
        return itemParts({ draft, trip: tripOf(draft.tripId), change: changer("item"), onSave: (input) => actions.addItem(draft.tripId, input, { onSaved: next }) });
      }
      case "delete": {
        const { tripId, bookingId, keep } = current.draft;
        const trip = tripOf(tripId);
        const booking = trip?.bookings.find((one) => one.id === bookingId);
        return deleteParts({
          data,
          trip,
          booking,
          isWhole: bookingId === null,
          keep,
          change: changer("delete"),
          onSave(paid) {
            if (!trip) return;
            if (bookingId === null)
              return actions.deleteTrip(trip, keep ? "keep" : "remove", () => {
                close();
                leaveTrip(tripId);
              });
            if (!booking) return;
            actions.deleteBooking(trip, booking, paid, keep, {
              onSaved() {
                close();
                leavePage(`${MODULE}/rezerwacja/${bookingId}`, { pathname: `${MODULE}/rezerwacje/[id]`, params: { id: tripId } });
              },
            });
          },
        });
      }
      case "limit":
        return limitParts(() => {
          close();
          toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.");
        });
    }
  };
  const parts = sheet && partsOf(sheet);
  // One opened from a form goes back there
  const dismiss = () => {
    if (!sheet) return;
    if (sheet.name === "limit" && sheet.back) return giveBack(sheet.id, sheet.back);
    if (sheet.name === "stay") return swap(sheet.id, { name: "trip", draft: sheet.entry });
    if (sheet.name === "place") return swap(sheet.id, { name: "point", draft: sheet.entry });
    if (sheet.name === "stayPlace") return swap(sheet.id, { name: "stay", draft: sheet.entry.stay, entry: sheet.entry.trip });
    close();
  };
  return (
    <TravelContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet?.id} onClose={dismiss} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </TravelContext>
  );
}
