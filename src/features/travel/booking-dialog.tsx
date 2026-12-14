"use client";

// Okno rezerwacji (CMTripBooking, CMTripDeposit): rodzaj, godziny, kod, cena i płatność z podglądem budżetu.
// Walidacja dat, godzin i płatności to bookingProblem, ta sama co na serwerze.
import { useState, type ChangeEvent } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import { FERR, FLD, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { blockEnd, bookingMoney, dm, nextPayments, parseDay, parseTime, timeText, tripBudget, tripZl, type BookingKind, type PayForm, type TripBooking, type TripPage } from "./model";
import { bookingProblem, type BookingInput } from "./schemas";
import { AccountChips, Field, PODGLAD, Segment } from "./trip-ui";
import { applyBooking, type useTripSave } from "./use-trip-save";

export type BookingDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; bookingId: string | null; preset?: "flight"; onClose: () => void };

const RODZAJE = [["flight", "Lot"], ["stay", "Nocleg"], ["ticket", "Bilet"], ["other", "Inne"]] as const;
const PODPOWIEDZ: Record<BookingKind, string> = { flight: "np. Lot LIS → OPO", stay: "np. Hostel w Porto", ticket: "np. Oceanarium · bilety", other: "np. Wynajem auta" };
const CZTERY = "grid grid-cols-[1fr_1fr_1fr_1.2fr] gap-3";
// Kwota do pola: „690” albo „79,90”
const doPola = (gr: number) => tripZl(gr, "").replace(/\s/g, "");
const liczba = (gr: number) => tripZl(gr, "").trim();
const godzina = (min: number | null) => (min === null ? "" : timeText(min));

export function BookingDialog({ page, save, bookingId, preset, onClose }: BookingDialogProps) {
  // Wyjazd z chwili otwarcia: w trakcie zapisu ekran ma już tę rezerwację, a podgląd policzyłby ją drugi raz
  const [d] = useState(page.data);
  // Ponowiony zapis nowej rezerwacji ma to samo id, więc po zerwanej odpowiedzi nic się nie dubluje
  const [id] = useState(() => bookingId ?? crypto.randomUUID());
  const { trip } = d;
  const { today } = page;
  const zl = (gr: number) => tripZl(gr, page.currency);
  const stara = d.bookings.find((b) => b.id === bookingId) ?? null;
  const wplaty = stara ? d.payments.filter((p) => p.bookingId === stara.id) : [];
  const dotad = stara && bookingMoney(stara, trip.people, d.payments);
  const wplacone = dotad?.paidIn ?? 0;

  const [f, setF] = useState(() => {
    const b: Partial<TripBooking> = stara ?? (preset === "flight" ? { kind: "flight", date: trip.start } : {});
    return {
      kind: b.kind ?? ("ticket" as BookingKind),
      title: b.title ?? "",
      details: b.details ?? "",
      date: b.date ? dm(b.date) : "",
      start: godzina(b.startMin ?? null),
      end: godzina(b.endMin ?? null),
      code: b.code ?? "",
      date2: b.date2 ? dm(b.date2) : "",
      start2: godzina(b.start2 ?? null),
      end2: godzina(b.end2 ?? null),
      price: b.price ? doPola(b.price) : "",
      per: b.per ?? ("person" as TripBooking["per"]),
      cal: stara ? stara.inCalendar : true,
      mode: (!dotad || dotad.left === 0 ? "paid" : dotad.paidIn ? "deposit" : "due") as PayForm["mode"],
      deposit: dotad?.paidIn && dotad.left ? doPola(dotad.paidIn) : "",
      // null = podpowiedź niżej, dopóki nikt nie zmieni
      payDate: null as string | null,
      account: null as string | null,
      due: formatDatePl(b.dueDate ?? (trip.start > today ? trip.start : today)),
    };
  });
  const zmien = (z: Partial<typeof f>) => setF((s) => ({ ...s, ...z }));
  const pole = (k: "title" | "details" | "date" | "start" | "end" | "code" | "date2" | "start2" | "end2" | "price" | "deposit" | "payDate" | "due") => ({
    value: f[k] ?? "",
    onChange: (e: ChangeEvent<HTMLInputElement>) => zmien({ [k]: e.target.value }),
  });
  const [proba, setProba] = useState(false);
  const [pending, setPending] = useState(false);

  const lot = f.kind === "flight";
  const cena = f.price.trim() ? parseAmount(f.price) : 0;
  const zlaCena = cena === null || cena < 0;
  const gross = (zlaCena ? 0 : cena) * (f.per === "person" ? trip.people : 1);
  const zaliczka = parseAmount(f.deposit) ?? 0;

  // Dojdzie nowa wpłata, czy tylko poprawiamy wcześniejsze: od tego zależy podpowiedź daty i konta
  const nowaWplata = f.mode !== "due" && (f.mode === "paid" ? gross : zaliczka) > wplacone;
  const ostatnia = dotad?.last ?? null;
  const zaplacono = f.payDate ?? formatDatePl(ostatnia && !nowaWplata ? ostatnia.date : today);
  const aktywne = (id: string) => page.accounts.some((a) => a.id === id);
  const kontoId = f.account ?? (ostatnia && (aktywne(ostatnia.accountId) || !nowaWplata) ? ostatnia.accountId : (page.defaultAccountId ?? page.accounts[0]?.id ?? ""));
  const konto = page.accounts.find((a) => a.id === kontoId)?.name ?? "z archiwum";

  const data = parseDay(f.date, trip);
  const od = parseTime(f.start);
  const doo = parseTime(f.end);
  const data2 = lot ? parseDay(f.date2, trip) : null;
  const od2 = lot ? parseTime(f.start2) : null;
  const do2 = lot ? parseTime(f.end2) : null;
  const dzienZaplaty = parseDay(zaplacono);
  const termin = parseDay(f.due);
  const zlyPowrot = data2 === undefined || od2 === undefined;

  const input: BookingInput = {
    id,
    kind: f.kind,
    title: f.title.trim(),
    details: f.details.trim(),
    code: f.code.trim().toUpperCase(),
    price: zlaCena ? 0 : cena,
    per: f.per,
    // Nieczytelny zapis zamieniamy na wartość, którą bookingProblem odrzuci z właściwym komunikatem
    date: data === undefined || od === undefined ? "0000-01-01" : data,
    startMin: od ?? null,
    endMin: doo === undefined ? (od ?? 0) : doo,
    date2: zlyPowrot ? null : data2,
    start2: zlyPowrot ? null : od2,
    end2: zlyPowrot ? 0 : do2 === undefined ? od2 : do2,
    inCalendar: f.cal,
    dueDate: termin ?? null,
    // Przy cenie zero nie pytamy o płatność, więc wcześniejsze wpłaty zostają (nadpłata)
    pay: gross === 0 ? { mode: "paid", date: today, accountId: kontoId, deposit: 0 } : { mode: f.mode, date: f.mode === "due" ? today : (dzienZaplaty ?? "9999-12-31"), accountId: kontoId, deposit: f.mode === "deposit" ? zaliczka : 0 },
  };
  const problem = bookingProblem(input, trip, today, stara?.dueDate, dotad?.refunded);
  const blad = (pole: "when" | "back" | "pay") => (proba && problem?.field === pole ? problem.message : "");
  const [bladDat, bladPowrotu, bladPlatnosci] = [blad("when"), blad("back"), blad("pay")];
  const pozaWyjazdem = (x: IsoDate | null | undefined) => x === undefined || (x !== null && (x < trip.start || x > trip.end));
  const zleDaty = {
    "nb-dt": !!bladDat && pozaWyjazdem(data),
    "nb-tm": !!bladDat && od === undefined,
    "nb-te": !!bladDat && !pozaWyjazdem(data) && od !== undefined,
    "nb-dt2": !!bladPowrotu && (!data2 || pozaWyjazdem(data2) || (!!data && data2 < data)),
    "nb-tm2": !!bladPowrotu && (typeof od2 !== "number" || (data2 === data && typeof od === "number" && od2 <= od)),
    "nb-te2": !!bladPowrotu && (do2 === undefined || (do2 !== null && do2 === od2)),
    "nb-dep": !!bladPlatnosci && f.mode === "deposit" && (zaliczka <= 0 || zaliczka >= gross || zaliczka < (dotad?.refunded ?? 0)),
    "nb-pd": !!bladPlatnosci && f.mode !== "due" && (!dzienZaplaty || dzienZaplaty > today),
    "nb-du": !!bladPlatnosci && f.mode !== "paid" && (!termin || (termin < today && termin !== stara?.dueDate)),
  };
  const opisBledu = (id: keyof typeof zleDaty, blad: string) => ({ "aria-invalid": zleDaty[id], "aria-describedby": zleDaty[id] ? `nb-e-${blad}` : undefined });
  const bezNazwy = proba && !input.title;

  const razem = tripBudget(applyBooking(d, input)).total;
  const ponad = razem - trip.budget;

  // Co zapis zrobi z pieniędzmi
  const dojdzie = nextPayments({ id: "", title: input.title }, wplaty, gross, input.pay, () => "nowa", "")
    .filter((p) => p.id === "nowa")
    .reduce((a, p) => a + p.amount, 0);
  const przypomni = trip.inCalendar ? " Przypomnimy w Kalendarzu dzień przed terminem." : "";
  const wMoney = (gr: number) => (trip.inMoney ? `W Pieniądzach: −${zl(gr)}, kategoria Podróże, konto ${konto}.` : "");
  let platnosc: string;
  if (f.mode === "due") {
    const usunie = wplacone ? `Usunie ${wplaty.length > 1 ? plPlural(wplaty.length, "zapisaną płatność", "zapisane płatności", "zapisanych płatności") : "zapisaną zapłatę"} (${zl(wplacone)})${trip.inMoney ? ", także z Pieniędzy" : ""}. ` : "";
    platnosc = `${usunie}${trip.inMoney ? "W Pieniądzach pojawi się po zapłacie." : ""}${przypomni}`.trim();
  } else if (f.mode === "deposit") {
    platnosc = zaliczka > 0 && zaliczka < gross ? `${zaliczka < wplacone ? `Zapisane wpłaty (${zl(wplacone)}) zmienią się na ${zl(zaliczka)}, zostanie` : `Teraz ${zl(zaliczka)}, zostanie`} ${zl(gross - zaliczka)}.${przypomni}` : "Wpisz kwotę zaliczki.";
  } else if (wplacone > gross) {
    platnosc = `Wpłacone ${zl(wplacone)} zostaje, więc będzie nadpłata. Zwrot zapiszesz w menu rezerwacji.`;
  } else if (wplacone && dojdzie) {
    platnosc = `Wpłacone ${zl(wplacone)} zostaje, dojdzie reszta ${zl(dojdzie)}. ${wMoney(dojdzie)}`.trim();
  } else if (wplaty.filter((p) => p.amount > 0).length > 1) {
    platnosc = `Opłacone w kilku wpłatach, razem ${zl(wplacone)}. Data i konto dotyczą ostatniej.`;
  } else platnosc = wMoney(gross);

  const maCzas = typeof data === "string" && typeof od === "number" && doo !== undefined;
  const wKalendarzu = !maCzas
    ? "potrzebna data i godzina"
    : !trip.inCalendar
      ? "wyjazd jest poza Kalendarzem, włączysz w oknie Edytuj wyjazd"
      : `${data2 && typeof od2 === "number" ? `dwa bloki: ${dm(data)} i ${dm(data2)}` : `blok ${dm(data)} ${timeText(od, page.clock)}–${timeText(blockEnd(od, doo), page.clock)}`}${doo === null ? " · bez „do” trwa godzinę" : ""}`;

  async function zapisz() {
    if (pending) return;
    setProba(true);
    if (!input.title || zlaCena || problem) {
      // Pierwsze błędne pole, już po narysowaniu błędów
      return requestAnimationFrame(() => document.querySelector<HTMLElement>("#nb-form [aria-invalid=true]")?.focus());
    }
    const kwota = gross === 0 ? "" : ` · ${f.mode === "paid" ? `${zl(gross)}${trip.inMoney ? " w Pieniądzach" : " opłacone"}` : f.mode === "deposit" ? `zaliczka ${zl(zaliczka)}` : `${zl(gross)} do opłacenia`}`;
    const tekst = `${stara ? "Zapisano" : "Dodano rezerwację"} „${input.title}”${kwota}${f.cal && maCzas && trip.inCalendar ? " · w Kalendarzu" : ""}`;
    setPending(true);
    if (await save.saveBooking(input, tekst)) onClose();
    else setPending(false);
  }

  return (
    <SportDialog
      kk={`:: podróże · ${trip.title} · rezerwacja`}
      title={stara ? "Edytuj rezerwację" : "Nowa rezerwacja"}
      description={trip.inMoney ? "Do Pieniędzy trafi tylko to, co zapłacone, w dniu zapłaty." : "Ten wyjazd jest poza Pieniędzmi, płatności widać tylko tutaj."}
      pending={pending}
      onClose={onClose}
      actions={
        <Button type="submit" form="nb-form" className="px-4" disabled={pending}>
          {stara ? "Zapisz zmiany" : "Dodaj rezerwację"}
        </Button>
      }
    >
      <form
        id="nb-form"
        noValidate
        className="flex flex-none flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          void zapisz();
        }}
      >
        <div className={FLD}>
          <span className={ETYKIETA}>Rodzaj</span>
          <Segment label="Rodzaj rezerwacji" value={f.kind} options={RODZAJE} onChange={(kind) => zmien({ kind })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Field id="nb-n" label="Nazwa" maxLength={120} placeholder={PODPOWIEDZ[f.kind]} aria-invalid={bezNazwy} aria-describedby={bezNazwy ? "nb-e-n" : undefined} {...pole("title")} />
          {bezNazwy && (
            <span id="nb-e-n" role="alert" className={FERR}>
              Wpisz nazwę rezerwacji.
            </span>
          )}
        </div>
        <Field id="nb-d" label="Szczegóły" maxLength={200} placeholder="np. adres, numer lotu, bagaż" {...pole("details")} />
        <div className={CZTERY}>
          <Field id="nb-dt" label="Data" placeholder="dd.mm" {...pole("date")} {...opisBledu("nb-dt", "when")} />
          <Field id="nb-tm" label={lot ? "Wylot" : "Od"} placeholder="09:30" {...pole("start")} {...opisBledu("nb-tm", "when")} />
          <Field id="nb-te" label={lot ? "Lądowanie" : "Do"} placeholder="11:00" {...pole("end")} {...opisBledu("nb-te", "when")} />
          {/* Wielkie litery robi CSS, a przy zapisie toUpperCase: podmiana wartości w trakcie pisania gubiłaby kursor */}
          <Field id="nb-c" label="Kod" maxLength={60} placeholder="np. QX7R2M" spellCheck={false} className="uppercase placeholder:normal-case" {...pole("code")} />
        </div>
        {lot && (
          <div className={CZTERY}>
            <Field id="nb-dt2" label="Powrót" aria-label="Data powrotu" placeholder="dd.mm" {...pole("date2")} {...opisBledu("nb-dt2", "back")} />
            <Field id="nb-tm2" label="Wylot" aria-label="Powrót: wylot" placeholder="19:40" {...pole("start2")} {...opisBledu("nb-tm2", "back")} />
            <Field id="nb-te2" label="Lądowanie" aria-label="Powrót: lądowanie" placeholder="00:35" {...pole("end2")} {...opisBledu("nb-te2", "back")} />
            <span className="self-end pb-1 text-xs leading-4 text-[#52525b]">Godziny jak na bilecie, lokalne dla lotniska.</span>
          </div>
        )}
        {(bladDat || bladPowrotu) && (
          <span id={bladDat ? "nb-e-when" : "nb-e-back"} role="alert" className={FERR}>
            {bladDat || bladPowrotu}
          </span>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="nb-p"
            label="Cena"
            unit={page.currency}
            inputMode="decimal"
            placeholder="0"
            aria-invalid={proba && zlaCena}
            aria-describedby={proba && zlaCena ? "nb-e-p" : undefined}
            {...pole("price")}
          />
          <div className={FLD}>
            <span className={ETYKIETA}>Cena dotyczy</span>
            <Segment label="Cena dotyczy" value={f.per} options={[["group", "za grupę"], ["person", "za osobę"]]} onChange={(per) => zmien({ per })} />
          </div>
        </div>
        {proba && zlaCena && (
          <span id="nb-e-p" role="alert" className={FERR}>
            Kwota w złotych, np. 80 albo 79,90.
          </span>
        )}
        {gross > 0 && (
          <div className="flex flex-col gap-3 rounded-[8px] border border-black/[.07] bg-[#fafafa] p-3.5">
            <div className={FLD}>
              <span className={ETYKIETA}>Płatność</span>
              <Segment label="Płatność" value={f.mode} options={[["paid", "Opłacona"], ["deposit", "Zaliczka"], ["due", "Do opłacenia"]]} onChange={(mode) => zmien({ mode })} />
            </div>
            <div className="flex gap-3 *:flex-1">
              {f.mode === "deposit" && (
                <Field id="nb-dep" label="Zaliczka" aria-label="Kwota zaliczki" unit={page.currency} inputMode="decimal" placeholder="0" {...pole("deposit")} {...opisBledu("nb-dep", "pay")} />
              )}
              {f.mode !== "due" && (
                <Field id="nb-pd" label={f.mode === "deposit" ? "Data zaliczki" : "Zapłacone dnia"} placeholder="dd.mm.rrrr" {...pole("payDate")} value={zaplacono} {...opisBledu("nb-pd", "pay")} />
              )}
              {f.mode !== "paid" && <Field id="nb-du" label={f.mode === "deposit" ? "Reszta do" : "Termin płatności"} placeholder="dd.mm.rrrr" {...pole("due")} {...opisBledu("nb-du", "pay")} />}
            </div>
            {f.mode !== "due" && <AccountChips label="Z konta" accounts={page.accounts} value={kontoId} onChange={(account) => zmien({ account })} />}
            {bladPlatnosci && (
              <span id="nb-e-pay" role="alert" className={FERR}>
                {bladPlatnosci}
              </span>
            )}
            {platnosc && <span className={cn("text-xs leading-4", f.mode === "due" && wplacone ? "text-[#b42318]" : "text-[#52525b]")}>{platnosc}</span>}
          </div>
        )}
        <div className={PODGLAD} aria-live="polite">
          <span className="kk">Do budżetu</span>
          <b className="font-mono text-[13px] font-medium">
            {zlaCena ? "—" : gross ? `+${zl(gross)}${f.per === "person" ? ` (${liczba(cena)} × ${trip.people} os.)` : ""}` : "bez ceny"}
          </b>
          <span className={cn("ml-auto min-w-0 truncate text-[12.5px]", !zlaCena && ponad > 0 ? "text-[#b42318]" : "text-[#52525b]")}>
            {zlaCena ? "popraw kwotę" : `budżet ${liczba(razem)} / ${zl(trip.budget)}${ponad > 0 ? ` · ponad o ${zl(ponad)}` : ""}`}
          </span>
        </div>
        <div className="[&>label]:rounded-[6px] [&>label]:border-black/10">
          <SwitchRow label="W Kalendarzu" hint={wKalendarzu} checked={f.cal} onChange={(cal) => zmien({ cal })} />
        </div>
      </form>
    </SportDialog>
  );
}
