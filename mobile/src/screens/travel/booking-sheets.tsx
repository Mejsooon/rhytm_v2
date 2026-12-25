import { StyleSheet, View } from "react-native";

import type { PhoneTravel } from "@/features/phone/contract";
import { bookingMoney, bookingName, type BookingKind, tripMoney, type TripBooking, type TripSummary } from "@/features/travel/model";
import type { BookingInput, RefundInput } from "@/features/travel/schemas";
import { nightsText } from "@/features/travel/list-model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { RadioMark, Segments } from "~/components/choices";
import { Field } from "~/components/field";
import { useFold } from "~/components/form-rows";
import type { SheetParts } from "~/components/sheet";
import { Toggle } from "~/components/toggle";
import { DeleteButton, Form, Quiet } from "~/screens/learn/look";
import { Label } from "~/screens/projects/look";
import { BigField } from "~/screens/sport/look";
import { colors } from "~/theme";

import { type BookingDraft, budgetNote, hasHours, payNote, payOf, readBooking, readRefund, type RefundDraft, withDate, withKind } from "./form-model";
import { Accounts, DayRow, HourRow, Line } from "./look";
import { dueText, KIND_NAME, subtitleOf } from "./model";
import { useTravel } from "./provider";

const KINDS = (Object.keys(KIND_NAME) as BookingKind[]).map((value) => ({ value, label: KIND_NAME[value] }));
const PLACEHOLDER: Record<BookingKind, string> = { flight: "np. Lot do Porto", stay: "np. Hostel w Porto", ticket: "np. Oceanarium, bilety", other: "np. Wynajem auta" };
const MODES = [{ value: "paid" as const, label: "Opłacona" }, { value: "deposit" as const, label: "Zaliczka" }, { value: "due" as const, label: "Później" }];
const PER = [{ value: "group" as const, label: "Za całość" }, { value: "person" as const, label: "Za osobę" }];
const CALENDAR: Record<BookingKind, string> = { flight: "loty jako bloki", stay: "zameldowanie i wymeldowanie", ticket: "blok w godzinach rezerwacji", other: "blok w godzinach rezerwacji" };
const GONE = "Tej rezerwacji już nie ma.";

type Props = { draft: BookingDraft; trip: TripSummary | undefined; change: (next: Partial<BookingDraft>) => void; onSave: (input: BookingInput, gross: number) => void; onDelete: () => void };
export const bookingParts = ({ trip, ...props }: Props): SheetParts => ({ title: props.draft.edit ? "Zmień rezerwację" : "Nowa rezerwacja", subtitle: trip && subtitleOf(trip.trip), isTall: "fit", body: trip ? <BookingForm trip={trip} {...props} /> : <Quiet>{GONE}</Quiet> });

function BookingForm({ draft, trip, change, onSave, onDelete }: Props & { trip: TripSummary }) {
  const { data } = useTravel();
  const { open, toggle } = useFold();
  const { edit, kind, title, details, number, number2, code, per, date, startMin, endMin, date2, start2, end2, hasReturn, inCalendar, mode, dueDate } = draft;
  const { payDate, accountId, paidIn } = payOf(draft, trip, data);
  const { currency, today } = data;
  const read = readBooking(draft, trip, data);
  const { problem, input, gross } = read;
  const note = budgetNote(read, trip, currency);
  const { start, end, people } = trip.trip;
  const isFlight = kind === "flight";
  const isStay = kind === "stay";
  const hour = (key: string, label: string, value: number | null, first: number, set: (min: number | null) => Partial<BookingDraft>, isEnd = false, disabled = false) => (
    <HourRow key={key} label={label} value={value} first={first} hasEnd={isEnd} disabled={disabled} isOpen={open === key} onToggle={toggle(key)} onChange={(min) => change(set(min))} />
  );
  const hasPaid = edit !== null && bookingMoney(edit, people, trip.payments).net > 0;
  return (
    <Form problem={problem} label={edit ? "Zapisz zmiany" : "Dodaj rezerwację"} onSave={() => onSave(input, gross)}>
      <Segments label="Rodzaj" options={KINDS} value={kind} onChange={(next) => next !== kind && change(withKind(draft, next, trip))} />
      <Field isTitle label="Nazwa" placeholder={PLACEHOLDER[kind]} value={title} onChange={(text) => change({ title: text })} maxLength={120} returnKeyType="done" />
      <Field label="Szczegóły" placeholder="Szczegóły, np. adres albo bagaż" value={details} onChange={(text) => change({ details: text })} maxLength={isFlight ? 170 : 200} returnKeyType="done" />
      {isFlight && (
        <>
          <CardList>
            <DayRow label="Wylot" value={date} from={start} to={end} isOpen={open === "date"} onToggle={toggle("date")} onChange={(day) => change({ date: day })} />
            {hour("start", "Godzina wylotu", startMin, 600, (min) => ({ startMin: min, ...(min === null && { endMin: null }) }))}
            {hour("end", "Lądowanie", endMin, startMin === null ? 720 : (startMin + 120) % 1440, (min) => ({ endMin: min }), false, startMin === null)}
          </CardList>
          <Field label="Numer lotu" placeholder="Numer lotu, np. TP1245" autoCapitalize="characters" value={number} onChange={(text) => change({ number: text })} maxLength={12} returnKeyType="done" />
          <CardList>
            <Toggle inCard label="Lot powrotny" detail="ten sam bilet" isOn={hasReturn} onChange={(isOn) => change({ hasReturn: isOn, date2: isOn ? (date2 ?? end) : date2 })} />
            {hasReturn && <DayRow label="Powrót" value={date2} from={date ?? start} to={end} isOpen={open === "date2"} onToggle={toggle("date2")} onChange={(day) => change({ date2: day })} />}
            {hasReturn && hour("start2", "Godzina powrotu", start2, 600, (min) => ({ start2: min, ...(min === null && { end2: null }) }))}
            {hasReturn && hour("end2", "Lądowanie", end2, start2 === null ? 720 : (start2 + 120) % 1440, (min) => ({ end2: min }), false, start2 === null)}
          </CardList>
          {hasReturn && <Field label="Numer lotu powrotnego" placeholder="Numer lotu powrotnego" autoCapitalize="characters" value={number2} onChange={(text) => change({ number2: text })} maxLength={12} returnKeyType="done" />}
        </>
      )}
      {isStay && (
        <>
          <CardList>
            <DayRow label="Od" value={date} from={start} to={end} isOpen={open === "date"} onToggle={toggle("date")} onChange={(day) => change(withDate(draft, day, trip))} />
            <DayRow label="Do" value={date2} from={date ?? start} to={end} isOpen={open === "date2"} onToggle={toggle("date2")} onChange={(day) => change({ date2: day })} />
            {hour("start", "Zameldowanie od", startMin, 900, (min) => ({ startMin: min }))}
            {hour("end2", "Wymeldowanie do", end2, 720, (min) => ({ end2: min }))}
          </CardList>
          {date && date2 && date2 > date && <Line>{nightsText(nightsOf(date, date2))}</Line>}
        </>
      )}
      {!isFlight && !isStay && (
        <CardList>
          <DayRow label="Dzień" value={date} from={start} to={end} isOpen={open === "date"} onToggle={toggle("date")} onChange={(day) => change({ date: day })} />
          {hour("start", "Od", startMin, 600, (min) => ({ startMin: min, ...(min === null && { endMin: null }) }))}
          {hour("end", "Do", endMin, Math.min(1435, (startMin ?? 600) + 60), (min) => ({ endMin: min }), true, startMin === null)}
        </CardList>
      )}
      <BigField label="Cena w złotych" placeholder="0" keyboardType="decimal-pad" value={draft.priceText} onChange={(text) => change({ priceText: text })} maxLength={12} />
      {people > 1 && <Segments label="Cena" options={PER} value={per} onChange={(next) => change({ per: next })} />}
      {note && <Line color={note.isOver ? colors.now : undefined}>{note.text}</Line>}
      {gross > 0 && (
        <>
          <Label>Płatność</Label>
          <Segments label="Płatność" options={MODES} value={mode} onChange={(next) => change({ mode: next })} />
          {mode === "deposit" && <BigField label="Zaliczka w złotych" placeholder="0" keyboardType="decimal-pad" value={draft.depositText} onChange={(text) => change({ depositText: text })} maxLength={12} />}
          <CardList>
            {mode !== "due" && <DayRow label={mode === "paid" && hasPaid && bookingMoney(edit, people, trip.payments).left > 0 ? "Dopłata" : "Zapłacone"} value={payDate} to={today} isOpen={open === "pay"} onToggle={toggle("pay")} onChange={(day) => change({ payDate: day })} />}
            {mode !== "paid" && <DayRow label={mode === "deposit" ? "Reszta do" : "Termin płatności"} value={dueDate} from={edit?.dueDate && edit.dueDate < today ? edit.dueDate : today} isOpen={open === "due"} onToggle={toggle("due")} onChange={(day) => change({ dueDate: day })} />}
          </CardList>
          {mode !== "due" && <Accounts label="Z konta" value={accountId} onChange={(next) => change({ accountId: next })} />}
          <Line>{payNote(draft, gross, paidIn, trip.trip, currency)}</Line>
        </>
      )}
      <Field label="Kod rezerwacji" placeholder="Kod rezerwacji" autoCapitalize="characters" autoCorrect={false} value={code} onChange={(text) => change({ code: text })} maxLength={60} returnKeyType="done" />
      {hasHours(draft) && (
        <CardList>
          <Toggle inCard label="W Kalendarzu" detail={CALENDAR[kind]} isOn={inCalendar} onChange={(isOn) => change({ inCalendar: isOn })} />
        </CardList>
      )}
      {edit && <DeleteButton label="Usuń rezerwację" onPress={onDelete} />}
    </Form>
  );
}
const nightsOf = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

type PayProps = { data: PhoneTravel;  booking: TripBooking | undefined; trip: TripSummary | undefined; accountId: string; change: (next: { accountId: string }) => void; onSave: (left: number) => void };
export const payParts = ({ booking, trip, ...props }: PayProps): SheetParts => ({ title: booking ? `Zapłać: ${bookingName(booking.title)}` : "Zapłata", subtitle: booking && trip && `${tripMoney(bookingMoney(booking, trip.trip.people, trip.payments).left, props.data.currency)}, ${dueText(booking.dueDate, props.data.today)}`, body: booking && trip ? <PayForm booking={booking} trip={trip} {...props} /> : <Quiet>{GONE}</Quiet> });
function PayForm({ data, booking, trip, accountId, change, onSave }: PayProps & { booking: TripBooking; trip: TripSummary }) {
  const { left } = bookingMoney(booking, trip.trip.people, trip.payments);
  const amount = tripMoney(left, data.currency);
  if (left === 0) return <Quiet>Ta rezerwacja jest już opłacona.</Quiet>;
  return (
    <View style={styles.body}>
      {data.accounts.length > 0 && (
        <>
          <Label>Z konta</Label>
          <AccountList value={accountId} onChange={(id) => change({ accountId: id })} />
        </>
      )}
      <Button label={`Zapłacone ${amount}`} onPress={() => onSave(left)} />
    </View>
  );
}

type RefundProps = { data: PhoneTravel;  draft: RefundDraft; booking: TripBooking | undefined; trip: TripSummary | undefined; change: (next: Partial<RefundDraft>) => void; onSave: (input: RefundInput) => void };
export const refundParts = ({ booking, trip, ...props }: RefundProps): SheetParts => ({ title: "Zwrot", subtitle: booking && trip && `${bookingName(booking.title)}, wpłacone ${tripMoney(Math.max(0, bookingMoney(booking, trip.trip.people, trip.payments).net), props.data.currency)}`, isTall: "fit", body: booking && trip ? <RefundForm booking={booking} trip={trip} {...props} /> : <Quiet>{GONE}</Quiet> });
function RefundForm({ data, draft, booking, trip, change, onSave }: RefundProps & { booking: TripBooking; trip: TripSummary }) {
  const most = Math.max(0, bookingMoney(booking, trip.trip.people, trip.payments).net);
  const { problem, input } = readRefund(draft, most, data.currency);
  return (
    <Form problem={problem} label="Zapisz zwrot" onSave={() => onSave(input)}>
      <BigField label="Kwota zwrotu" placeholder="0" keyboardType="decimal-pad" autoFocus value={draft.text} onChange={(text) => change({ text })} maxLength={12} />
      <Label>Na konto</Label>
      <AccountList value={draft.accountId} onChange={(accountId) => change({ accountId })} />
    </Form>
  );
}

type DeleteProps = { data: PhoneTravel;  trip: TripSummary | undefined; booking: TripBooking | undefined; isWhole: boolean; keep: boolean; change: (next: { keep: boolean }) => void; onSave: (paid: number) => void };
export function deleteParts({ data, trip, booking, isWhole, keep, change, onSave }: DeleteProps): SheetParts {
  if (!trip || (!isWhole && !booking)) return { title: isWhole ? "Usunąć wyjazd?" : "Usunąć rezerwację?", body: <Quiet>{isWhole ? "Tego wyjazdu już nie ma." : GONE}</Quiet> };
  const paid = booking ? bookingMoney(booking, trip.trip.people, trip.payments).net : trip.money.paid;
  return { title: `Usunąć „${booking ? bookingName(booking.title) : trip.trip.title}”?`, subtitle: `Zapłacone już ${tripMoney(paid, data.currency)}.`, body: <DeleteForm data={data} trip={trip} isWhole={isWhole} paid={paid} keep={keep} change={change} onSave={onSave} /> };
}
function DeleteForm({ data: { currency }, trip, isWhole, paid, keep, change, onSave }: Omit<DeleteProps, "booking" | "trip"> & { trip: TripSummary; paid: number }) {
  const amount = tripMoney(paid, currency);
  const { inMoney } = trip.trip;
  return (
    <View style={styles.body}>
      <CardList>
        <Row title="Zostaw zapłaty" detail={isWhole ? (inMoney ? "zostaną w Pieniądzach jako Podróże" : "wrócą razem z wyjazdem z Kosza") : "przejdą do innych wydatków wyjazdu"} trailing={<RadioMark isOn={keep} />} accessibilityRole="radio" accessibilityState={{ checked: keep }} onPress={() => change({ keep: true })} />
        <Row title="Usuń też zapłaty" detail={inMoney ? `salda kont wzrosną o ${amount}` : "jeśli pieniądze wróciły na konto"} trailing={<RadioMark isOn={!keep} />} accessibilityRole="radio" accessibilityState={{ checked: !keep }} onPress={() => change({ keep: false })} />
      </CardList>
      {isWhole && <Line>Plan, rezerwacje i lista trafią do Kosza na 30 dni. Bloki wyjazdu znikną z Kalendarza, a pominięte stałe bloki wrócą.</Line>}
      <Button isDanger label={isWhole ? "Usuń wyjazd" : "Usuń rezerwację"} onPress={() => onSave(paid)} />
    </View>
  );
}
function AccountList({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <CardList>
      {useTravel().data.accounts.map(({ id, name }) => (
        <Row key={id} title={name} trailing={<RadioMark isOn={id === value} />} accessibilityRole="radio" accessibilityState={{ checked: id === value }} onPress={() => onChange(id)} />
      ))}
    </CardList>
  );
}

const styles = StyleSheet.create({ body: { gap: 12 } });
