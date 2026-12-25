"use client";

// Dates, times and payments are validated by bookingProblem, the same as on the server
import { useState, type ChangeEvent, type ReactNode } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, LBL, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { blockEnd, bookingMoney, dm, nextPayments, parseDay, parseTime, timeText, tripBudget, tripMoney, type BookingKind, type PayForm, type TripBooking, type TripPage } from "./model";
import { stayEnd } from "./booking-check";
import { bookingProblem, type BookingInput } from "./schemas";
import { AccountChips, Field, PREVIEW, Segment } from "./trip-ui";
import { applyBooking, type useTripSave } from "./use-trip-save";

export type BookingDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; bookingId: string | null; preset?: "flight"; onClose: () => void };

const KINDS = [["flight", "Lot"], ["stay", "Nocleg"], ["ticket", "Bilet"], ["other", "Inne"]] as const;
const TITLE_HINT: Record<BookingKind, string> = { flight: "np. Lot LIS → OPO", stay: "np. Hostel w Porto", ticket: "np. Oceanarium · bilety", other: "np. Wynajem auta" };
const FOUR_COLUMNS = "grid grid-cols-[1fr_1fr_1fr_1.2fr] gap-3";
// "690" or "79,90"
const toFieldValue = (cents: number) => tripMoney(cents, "").replace(/\s/g, "");
const plainAmount = (cents: number) => tripMoney(cents, "").trim();
const timeValue = (min: number | null) => (min === null ? "" : timeText(min));

export function BookingDialog({ page, save, bookingId, preset, onClose }: BookingDialogProps) {
  // The trip as of opening: during the save the screen already has this booking, and the preview would count it twice
  const [d] = useState(page.data);
  // A retried save of a new booking has the same id, so nothing doubles after a lost response
  const [id] = useState(() => bookingId ?? crypto.randomUUID());
  const { trip } = d;
  const { today } = page;
  const money = (cents: number) => tripMoney(cents, page.currency);
  const existing = d.bookings.find((b) => b.id === bookingId) ?? null;
  const payments = existing ? d.payments.filter((p) => p.bookingId === existing.id) : [];
  const soFar = existing && bookingMoney(existing, trip.people, d.payments);
  const paidBefore = soFar?.paidIn ?? 0;

  const [f, setF] = useState(() => {
    const b: Partial<TripBooking> = existing ?? (preset === "flight" ? { kind: "flight", date: trip.start } : {});
    return {
      kind: b.kind ?? ("ticket" as BookingKind),
      title: b.title ?? "",
      details: b.details ?? "",
      date: b.date ? dm(b.date) : "",
      start: timeValue(b.startMin ?? null),
      end: timeValue(b.endMin ?? null),
      code: b.code ?? "",
      date2: b.date2 ? dm(b.date2) : "",
      start2: timeValue(b.start2 ?? null),
      end2: timeValue(b.end2 ?? null),
      price: b.price ? toFieldValue(b.price) : "",
      per: b.per ?? ("person" as TripBooking["per"]),
      cal: existing ? existing.inCalendar : true,
      mode: (!soFar || soFar.left === 0 ? "paid" : soFar.paidIn ? "deposit" : "due") as PayForm["mode"],
      deposit: soFar?.paidIn && soFar.left ? toFieldValue(soFar.paidIn) : "",
      // null = the suggestion below, until someone changes it
      payDate: null as string | null,
      account: null as string | null,
      due: formatDatePl(b.dueDate ?? (trip.start > today ? trip.start : today)),
    };
  });
  const update = (change: Partial<typeof f>) => setF((s) => ({ ...s, ...change }));
  const fieldProps = (k: "title" | "details" | "date" | "start" | "end" | "code" | "date2" | "start2" | "end2" | "price" | "deposit" | "payDate" | "due") => ({
    value: f[k] ?? "",
    onChange: (e: ChangeEvent<HTMLInputElement>) => update({ [k]: e.target.value }),
  });
  const [tried, setTried] = useState(false);
  // A new booking is added in steps; editing shows everything at once
  const [step, setStep] = useState(1);
  const [pending, setPending] = useState(false);

  const isFlight = f.kind === "flight";
  const price = f.price.trim() ? parseAmount(f.price) : 0;
  const badPrice = price === null || price < 0;
  const gross = (badPrice ? 0 : price) * (f.per === "person" ? trip.people : 1);
  const depositAmount = parseAmount(f.deposit) ?? 0;

  // Is a new payment added or an earlier one corrected: the suggested date and account depend on it
  const addsPayment = f.mode !== "due" && (f.mode === "paid" ? gross : depositAmount) > paidBefore;
  const lastPayment = soFar?.last ?? null;
  const paidOn = f.payDate ?? formatDatePl(lastPayment && !addsPayment ? lastPayment.date : today);
  const isActive = (id: string) => page.accounts.some((a) => a.id === id);
  const accountId = f.account ?? (lastPayment && (isActive(lastPayment.accountId) || !addsPayment) ? lastPayment.accountId : (page.defaultAccountId ?? page.accounts[0]?.id ?? ""));
  const accountName = page.accounts.find((a) => a.id === accountId)?.name ?? "z archiwum";

  const startDate = parseDay(f.date, trip);
  const startMin = parseTime(f.start);
  const endMin = parseTime(f.end);
  const returnDate = isFlight ? parseDay(f.date2, trip) : null;
  const returnStart = isFlight ? parseTime(f.start2) : null;
  const returnEnd = isFlight ? parseTime(f.end2) : null;
  // The last day of a stay is set in the phone app; here it only follows the first one
  const isStay = existing?.kind === "stay" && f.kind === "stay";
  const lastDay = isStay ? stayEnd(startDate ?? null, existing.date2, trip) : null;
  const paymentDay = parseDay(paidOn);
  const dueDate = parseDay(f.due);
  const badReturn = returnDate === undefined || returnStart === undefined;

  const input: BookingInput = {
    id,
    kind: f.kind,
    title: f.title.trim(),
    details: f.details.trim(),
    code: f.code.trim().toUpperCase(),
    price: badPrice ? 0 : price,
    per: f.per,
    // Unreadable input becomes a value that bookingProblem rejects with the right message
    date: startDate === undefined || startMin === undefined ? "0000-01-01" : startDate,
    startMin: startMin ?? null,
    endMin: endMin === undefined ? (startMin ?? 0) : endMin,
    date2: badReturn ? null : isStay ? lastDay : returnDate,
    start2: badReturn ? null : returnStart,
    end2: isStay ? (lastDay ? existing.end2 : null) : badReturn ? 0 : returnEnd === undefined ? returnStart : returnEnd,
    inCalendar: f.cal,
    dueDate: dueDate ?? null,
    // At price zero we do not ask about the payment, so earlier ones stay (an overpayment)
    pay: gross === 0 ? { mode: "paid", date: today, accountId, deposit: 0 } : { mode: f.mode, date: f.mode === "due" ? today : (paymentDay ?? "9999-12-31"), accountId, deposit: f.mode === "deposit" ? depositAmount : 0 },
  };
  const problem = bookingProblem(input, trip, today, existing?.dueDate, soFar?.refunded);
  const errorFor = (field: "when" | "back" | "pay") => (tried && problem?.field === field ? problem.message : "");
  const [dateError, returnError, paymentError] = [errorFor("when"), errorFor("back"), errorFor("pay")];
  const outsideTrip = (x: IsoDate | null | undefined) => x === undefined || (x !== null && (x < trip.start || x > trip.end));
  const invalidFields = {
    "nb-dt": !!dateError && outsideTrip(startDate),
    "nb-tm": !!dateError && startMin === undefined,
    "nb-te": !!dateError && !outsideTrip(startDate) && startMin !== undefined,
    "nb-dt2": !!returnError && (!returnDate || outsideTrip(returnDate) || (!!startDate && returnDate < startDate)),
    "nb-tm2": !!returnError && (typeof returnStart !== "number" || (returnDate === startDate && typeof startMin === "number" && returnStart <= startMin)),
    "nb-te2": !!returnError && (returnEnd === undefined || (returnEnd !== null && returnEnd === returnStart)),
    "nb-dep": !!paymentError && f.mode === "deposit" && (depositAmount <= 0 || depositAmount >= gross || depositAmount < (soFar?.refunded ?? 0)),
    "nb-pd": !!paymentError && f.mode !== "due" && (!paymentDay || paymentDay > today),
    "nb-du": !!paymentError && f.mode !== "paid" && (!dueDate || (dueDate < today && dueDate !== existing?.dueDate)),
  };
  const errorProps = (id: keyof typeof invalidFields, errorId: string) => ({ "aria-invalid": invalidFields[id], "aria-describedby": invalidFields[id] ? `nb-e-${errorId}` : undefined });
  const noTitle = tried && !input.title;

  const total = tripBudget(applyBooking(d, input)).total;
  const overBudget = total - trip.budget;

  const toBeAdded = nextPayments({ id: "", title: input.title }, payments, gross, input.pay, () => "new", "")
    .filter((p) => p.id === "new")
    .reduce((a, p) => a + p.amount, 0);
  const reminder = trip.inCalendar ? " Przypomnimy w Kalendarzu dzień przed terminem." : "";
  const moneyNote = (cents: number) => (trip.inMoney ? `W Pieniądzach: −${money(cents)}, kategoria Podróże, konto ${accountName}.` : "");
  let paymentNote: string;
  if (f.mode === "due") {
    const removal = paidBefore ? `Usunie ${payments.length > 1 ? plPlural(payments.length, "zapisaną płatność", "zapisane płatności", "zapisanych płatności") : "zapisaną zapłatę"} (${money(paidBefore)})${trip.inMoney ? ", także z Pieniędzy" : ""}. ` : "";
    paymentNote = `${removal}${trip.inMoney ? "W Pieniądzach pojawi się po zapłacie." : ""}${reminder}`.trim();
  } else if (f.mode === "deposit") {
    paymentNote = depositAmount > 0 && depositAmount < gross ? `${depositAmount < paidBefore ? `Zapisane wpłaty (${money(paidBefore)}) zmienią się na ${money(depositAmount)}, zostanie` : `Teraz ${money(depositAmount)}, zostanie`} ${money(gross - depositAmount)}.${reminder}` : "Wpisz kwotę zaliczki.";
  } else if (paidBefore > gross) {
    paymentNote = `Wpłacone ${money(paidBefore)} zostaje, więc będzie nadpłata. Zwrot zapiszesz w menu rezerwacji.`;
  } else if (paidBefore && toBeAdded) {
    paymentNote = `Wpłacone ${money(paidBefore)} zostaje, dojdzie reszta ${money(toBeAdded)}. ${moneyNote(toBeAdded)}`.trim();
  } else if (payments.filter((p) => p.amount > 0).length > 1) {
    paymentNote = `Opłacone w kilku wpłatach, razem ${money(paidBefore)}. Data i konto dotyczą ostatniej.`;
  } else paymentNote = moneyNote(gross);

  const hasTime = typeof startDate === "string" && typeof startMin === "number" && endMin !== undefined;
  const calendarNote = !hasTime
    ? "potrzebna data i godzina"
    : !trip.inCalendar
      ? "wyjazd jest poza Kalendarzem, włączysz w oknie Edytuj wyjazd"
      : `${returnDate && typeof returnStart === "number" ? `dwa bloki: ${dm(startDate)} i ${dm(returnDate)}` : `blok ${dm(startDate)} ${timeText(startMin, page.clock)}–${timeText(blockEnd(startMin, endMin), page.clock)}`}${endMin === null ? " · bez „do” trwa godzinę" : ""}`;

  async function submit() {
    if (pending) return;
    const inSteps = !existing && step < 3;
    const wrong = !inSteps ? !input.title || badPrice || !!problem : step === 1 ? !input.title : problem?.field === "when" || problem?.field === "back";
    setTried(wrong);
    if (inSteps && !wrong) return setStep(step + 1);
    if (wrong) {
      // The first invalid field, once the errors are drawn
      return requestAnimationFrame(() => document.querySelector<HTMLElement>("#nb-form [aria-invalid=true]")?.focus());
    }
    const amountNote = gross === 0 ? "" : ` · ${f.mode === "paid" ? `${money(gross)}${trip.inMoney ? " w Pieniądzach" : " opłacone"}` : f.mode === "deposit" ? `zaliczka ${money(depositAmount)}` : `${money(gross)} do opłacenia`}`;
    const message = `${existing ? "Zapisano" : "Dodano rezerwację"} „${input.title}”${amountNote}${f.cal && hasTime && trip.inCalendar ? " · w Kalendarzu" : ""}`;
    setPending(true);
    if (await save.saveBooking(input, message)) onClose();
    else setPending(false);
  }

  const what = (
    <>
      <div className={FLD}>
        <span className={LBL}>Rodzaj</span>
        <Segment label="Rodzaj rezerwacji" value={f.kind} options={KINDS} onChange={(kind) => update({ kind })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Field id="nb-n" label="Nazwa" maxLength={120} placeholder={TITLE_HINT[f.kind]} aria-invalid={noTitle} aria-describedby={noTitle ? "nb-e-n" : undefined} {...fieldProps("title")} />
        {noTitle && (
          <span id="nb-e-n" role="alert" className={FERR}>
            Wpisz nazwę rezerwacji.
          </span>
        )}
      </div>
      <Field id="nb-d" label="Szczegóły" maxLength={200} placeholder="np. adres, numer lotu, bagaż" {...fieldProps("details")} />
    </>
  );
  const when = (
    <>
      <div className={FOUR_COLUMNS}>
        <Field id="nb-dt" data-step-focus="" label="Data" placeholder="dd.mm" {...fieldProps("date")} {...errorProps("nb-dt", "when")} />
        <Field id="nb-tm" label={isFlight ? "Wylot" : "Od"} placeholder="09:30" {...fieldProps("start")} {...errorProps("nb-tm", "when")} />
        <Field id="nb-te" label={isFlight ? "Lądowanie" : "Do"} placeholder="11:00" {...fieldProps("end")} {...errorProps("nb-te", "when")} />
        {/* CSS makes the capitals and the save uses toUpperCase: replacing the value while typing would lose the caret */}
        <Field id="nb-c" label="Kod" maxLength={60} placeholder="np. QX7R2M" spellCheck={false} className="uppercase placeholder:normal-case" {...fieldProps("code")} />
      </div>
      {isFlight && (
        <div className={FOUR_COLUMNS}>
          <Field id="nb-dt2" label="Powrót" aria-label="Data powrotu" placeholder="dd.mm" {...fieldProps("date2")} {...errorProps("nb-dt2", "back")} />
          <Field id="nb-tm2" label="Wylot" aria-label="Powrót: wylot" placeholder="19:40" {...fieldProps("start2")} {...errorProps("nb-tm2", "back")} />
          <Field id="nb-te2" label="Lądowanie" aria-label="Powrót: lądowanie" placeholder="00:35" {...fieldProps("end2")} {...errorProps("nb-te2", "back")} />
          <span className="self-end pb-1 text-xs leading-4 text-[#52525b]">Godziny jak na bilecie, lokalne dla lotniska.</span>
        </div>
      )}
      {(dateError || returnError) && (
        <span id={dateError ? "nb-e-when" : "nb-e-back"} role="alert" className={FERR}>
          {dateError || returnError}
        </span>
      )}
    </>
  );
  const cost = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field
          id="nb-p"
          data-step-focus=""
          label="Cena"
          unit={page.currency}
          inputMode="decimal"
          placeholder="0"
          aria-invalid={tried && badPrice}
          aria-describedby={tried && badPrice ? "nb-e-p" : undefined}
          {...fieldProps("price")}
        />
        <div className={FLD}>
          <span className={LBL}>Cena dotyczy</span>
          <Segment label="Cena dotyczy" value={f.per} options={[["group", "za grupę"], ["person", "za osobę"]]} onChange={(per) => update({ per })} />
        </div>
      </div>
      {tried && badPrice && (
        <span id="nb-e-p" role="alert" className={FERR}>
          Kwota w złotych, np. 80 albo 79,90.
        </span>
      )}
      {gross > 0 && (
        <div className="flex flex-col gap-3 rounded-[8px] border border-black/[.07] bg-[#fafafa] p-3.5">
          <div className={FLD}>
            <span className={LBL}>Płatność</span>
            <Segment label="Płatność" value={f.mode} options={[["paid", "Opłacona"], ["deposit", "Zaliczka"], ["due", "Do opłacenia"]]} onChange={(mode) => update({ mode })} />
          </div>
          <div className="flex gap-3 *:flex-1">
            {f.mode === "deposit" && (
              <Field id="nb-dep" label="Zaliczka" aria-label="Kwota zaliczki" unit={page.currency} inputMode="decimal" placeholder="0" {...fieldProps("deposit")} {...errorProps("nb-dep", "pay")} />
            )}
            {f.mode !== "due" && (
              <Field id="nb-pd" label={f.mode === "deposit" ? "Data zaliczki" : "Zapłacone dnia"} placeholder="dd.mm.rrrr" {...fieldProps("payDate")} value={paidOn} {...errorProps("nb-pd", "pay")} />
            )}
            {f.mode !== "paid" && <Field id="nb-du" label={f.mode === "deposit" ? "Reszta do" : "Termin płatności"} placeholder="dd.mm.rrrr" {...fieldProps("due")} {...errorProps("nb-du", "pay")} />}
          </div>
          {f.mode !== "due" && <AccountChips label="Z konta" accounts={page.accounts} value={accountId} onChange={(account) => update({ account })} />}
          {paymentError && (
            <span id="nb-e-pay" role="alert" className={FERR}>
              {paymentError}
            </span>
          )}
          {paymentNote && <span className={cn("text-xs leading-4", f.mode === "due" && paidBefore ? "text-[#b42318]" : "text-[#52525b]")}>{paymentNote}</span>}
        </div>
      )}
      <div className={PREVIEW} aria-live="polite">
        <span className="kk-12">Do budżetu</span>
        <b className="font-mono text-[13px] font-medium">
          {badPrice ? "—" : gross ? `+${money(gross)}${f.per === "person" ? ` (${plainAmount(price)} × ${trip.people} os.)` : ""}` : "bez ceny"}
        </b>
        <span className={cn("ml-auto min-w-0 truncate text-[12.5px]", !badPrice && overBudget > 0 ? "text-[#b42318]" : "text-[#52525b]")}>
          {badPrice ? "popraw kwotę" : `budżet ${plainAmount(total)} / ${money(trip.budget)}${overBudget > 0 ? ` · ponad o ${money(overBudget)}` : ""}`}
        </span>
      </div>
    </>
  );
  const calendar = (
    <div className="[&>label]:rounded-[6px] [&>label]:border-black/10">
      <SwitchRow label="W Kalendarzu" hint={calendarNote} checked={f.cal} onChange={(cal) => update({ cal })} />
    </div>
  );
  const form = (children: ReactNode) => (
    <form
      id="nb-form"
      noValidate
      className="flex flex-none flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {children}
    </form>
  );
  const submitButton = (label: string) => (
    <Button type="submit" form="nb-form" className="px-4" disabled={pending}>
      {label}
    </Button>
  );

  if (!existing) {
    return (
      <StepDialog
        kick="nowa rezerwacja"
        step={step}
        of={3}
        title={["Co rezerwujesz?", "Kiedy?", "Ile to kosztuje?"][step - 1]}
        crumbs={[input.title, startDate ? `${dm(startDate)}${typeof startMin === "number" ? `, ${timeText(startMin, page.clock)}` : ""}` : "bez daty"].slice(0, step - 1)}
        pending={pending}
        onStep={(n) => {
          setTried(false);
          setStep(n);
        }}
        onClose={onClose}
        actions={submitButton(step < 3 ? "Dalej" : "Dodaj rezerwację")}
      >
        {form(
          step === 1 ? (
            what
          ) : step === 2 ? (
            <>
              {when}
              {calendar}
            </>
          ) : (
            cost
          ),
        )}
      </StepDialog>
    );
  }
  return (
    <SportDialog
      kk={`:: podróże · ${trip.title} · rezerwacja`}
      title="Edytuj rezerwację"
      description={trip.inMoney ? "Do Pieniędzy trafi tylko to, co zapłacone, w dniu zapłaty." : "Ten wyjazd jest poza Pieniędzmi, płatności widać tylko tutaj."}
      pending={pending}
      onClose={onClose}
      actions={submitButton("Zapisz zmiany")}
    >
      {form(
        <>
          {what}
          {when}
          {cost}
          {calendar}
        </>,
      )}
    </SportDialog>
  );
}
