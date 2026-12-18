"use client";

// Karta wyjazdu na Dziś (CMTodayFlow: .tc; plansze CMTodayTripSoon, CMTodayTripFly, CMTodayTrip; Podróże, r. 31–32):
// mała w prawej kolumnie od 7 dni przed wyjazdem, w dniach wyjazdu duża nad „Przebiegiem dnia”.
// Płatność, pakowanie i wydatek zapisują się na miejscu, z „Cofnij” w toaście.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Plane } from "lucide-react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { DNI_SKROT } from "@/features/calendar/pl";
import { weekdayOf } from "@/features/calendar/view-range";
import { parseAmount } from "@/features/money/model";
import { plPlural } from "@/features/sport/model";
import type { TodayTripData } from "@/features/travel/load-travel";
import { bookingName, dm, flightLegs, hoursText, localClock, nights, pointAt, timeText, tripCard, tripMoney, whenText, type TripTodo } from "@/features/travel/model";
import { useTripSave } from "@/features/travel/use-trip-save";
import { cn } from "@/lib/utils";
import { CK } from "./day-flow";

const KARTA = "min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const NAGLOWEK = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ODNOSNIK = "kk flex-none whitespace-nowrap underline hover:text-[#18181b]";
const KOLUMNA = "min-w-0 border-l border-black/[.07] px-6 py-5 first:border-l-0";
const BTN = "h-8 rounded-md border-black/10 bg-white px-3 shadow-xs";
const POLE = "h-8 min-w-0 rounded-md border-[#e4e4e7] bg-white px-2.5 text-[13.5px] md:text-[13.5px] shadow-xs";

// „pt. 12.02”
const dzien = (d: IsoDate) => `${DNI_SKROT[weekdayOf(d)]}. ${dm(d)}`;
const kluczZadania = (z: TripTodo) => (z.kind === "pay" ? z.booking.id : z.kind === "item" ? z.item.id : z.kind);

// Wspólny stan obu kart: wyjazd z trwającymi zapisami, treść na bieżący zegar i lista „zostało”
function useTripCard(trip: TodayTripData, nowMin: number) {
  const { context } = trip;
  const { today } = trip.trip;
  const save = useTripSave({ data: trip.trip.data, today, defaultAccountId: trip.defaultAccountId });
  const { data } = save;
  const card = tripCard({ ...trip.trip, data, nowMin }, context.timezone);
  const zl = (gr: number) => tripMoney(gr, context.currency);
  const adres = `/podroze/${data.trip.id}`;
  // Odhaczone tutaj zostają na liście przekreślone do następnego dnia.
  // shortcut: tylko do przeładowania strony, bo baza nie zna dnia spakowania rzeczy
  const [odhaczone, setOdhaczone] = useState<{ dzien: IsoDate; z: TripTodo }[]>([]);
  const zostalo = new Set(card.todo.map(kluczZadania));
  const zrobione = odhaczone
    .filter((o) => o.dzien === today && !zostalo.has(kluczZadania(o.z)))
    .map((o) => o.z)
    .filter((z) => data.bookings.some((b) => b.id === kluczZadania(z)) || data.items.some((i) => i.id === kluczZadania(z)));
  // Płatności od najbliższego terminu, potem pakowanie w kolejności listy, na końcu dni bez planu
  const miejsce = (z: TripTodo) => (z.kind === "pay" ? `0${z.booking.dueDate ?? "9999"}` : z.kind === "days" ? "2" : `1${z.kind === "item" ? String(data.items.findIndex((i) => i.id === z.item.id)).padStart(4, "0") : ""}`);
  const lista = [...card.todo, ...zrobione].sort((a, b) => miejsce(a).localeCompare(miejsce(b)));
  const zapamietaj = (z: TripTodo) => setOdhaczone((o) => [...o.filter((x) => kluczZadania(x.z) !== kluczZadania(z)), { dzien: today, z }]);

  const konto = trip.accounts.find((a) => a.id === trip.defaultAccountId)?.name;
  const wiersze = lista.map((z) => {
    const key = kluczZadania(z);
    const done = !zostalo.has(key);
    if (z.kind === "pay") {
      const { title, dueDate, kind } = z.booking;
      const termin = !dueDate ? "" : dueDate < today ? `, po terminie (${dm(dueDate)})` : dueDate === today ? `, dziś${kind === "stay" ? " na miejscu" : ""}` : ` do ${dzien(dueDate)}`;
      return (
        <Wiersz
          key={key}
          t={`Zapłać: ${bookingName(title)}`}
          s={done ? `${zl(z.left)} opłacone, ${data.trip.inMoney ? "w Pieniądzach" : "poza Pieniędzmi"}` : `${zl(z.left)}${termin}`}
          done={done}
          label={done ? `Opłacone: ${bookingName(title)}` : `Oznacz jako opłacone: ${bookingName(title)}`}
          // Zapłatę cofa tylko „Cofnij” w toaście: odznaczenie zabrałoby też wcześniejszą zaliczkę
          onToggle={
            done
              ? undefined
              : () => {
                  zapamietaj(z);
                  void save.payBooking(z.booking.id, `Opłacone: ${bookingName(title)}, ${zl(z.left)}${data.trip.inMoney ? ` · w Pieniądzach${konto ? ` z konta ${konto}` : ""}` : ""}`);
                }
          }
        />
      );
    }
    if (z.kind === "item") {
      const { title } = z.item;
      return (
        <Wiersz
          key={key}
          t={`Spakuj: ${title}`}
          done={done}
          label={`${done ? "Cofnij" : "Odhacz"}: Spakuj: ${title}`}
          onToggle={() => {
            zapamietaj(z);
            void save.toggleItem(z.item.id, !done, done ? `Spakuj: ${title} · cofnięte` : `${title} · spakowane`);
          }}
        />
      );
    }
    if (z.kind === "pack") return <Wiersz key={key} t={`Spakuj ${plPlural(z.left, "rzecz", "rzeczy", "rzeczy")}`} s={`gotowe ${z.done} z ${z.all}`} go={{ t: "Lista", href: `${adres}?okno=lista` }} />;
    const { days } = z;
    return (
      <Wiersz
        key={key}
        t={days.length === 1 ? `Dzień ${days[0].day} bez planu` : days.length < 4 ? `Dni ${days.map((d) => d.day).join(", ")} bez planu` : `${plPlural(days.length, "dzień", "dni", "dni")} bez planu`}
        s={`${days.length > 1 ? "od " : ""}${dzien(days[0].date)}`}
        go={{ t: "Zaplanuj", href: `${adres}?okno=punkt&dzien=${days[0].day}` }}
      />
    );
  });
  return { save, data, card, zl, adres, wiersze, ile: card.todo.length };
}

// Wiersz listy „zostało” (.tc-l): pole do odhaczenia albo kropka i link do wyjazdu
function Wiersz({ t, s, done = false, label, onToggle, go }: { t: string; s?: string; done?: boolean; label?: string; onToggle?: () => void; go?: { t: string; href: string } }) {
  return (
    <li className="flex items-center gap-3 border-t border-black/[.07] py-[7px] first:border-t-0">
      {go ? (
        <i aria-hidden="true" className="mx-[5px] size-1.5 flex-none rounded-full bg-[#d08a2a]" />
      ) : (
        // aria-disabled zamiast disabled: fokus zostaje na odhaczonej pozycji
        <button type="button" className={cn(CK, "aria-disabled:cursor-default")} aria-pressed={done} aria-label={label} aria-disabled={!onToggle} onClick={onToggle}>
          <Check size={14} aria-hidden="true" />
        </button>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <b className={cn("font-medium break-words", done && "text-muted-foreground")}>{t}</b>
        {s && <small className="text-[12.5px] leading-[17px] text-muted-foreground">{s}</small>}
      </span>
      {go && (
        <Link href={go.href} className="text-[13px] font-medium text-[#2f5239] no-underline hover:underline">
          {go.t}
        </Link>
      )}
    </li>
  );
}

// Od 7 dni przed wyjazdem: termin i tylko to, co zostało
export function TripSoonCard({ trip, nowMin }: { trip: TodayTripData; nowMin: number }) {
  const { data, adres, wiersze } = useTripCard(trip, nowMin);
  const { trip: t } = data;
  const lot = flightLegs(data, trip.context.timezone)[0];
  const noce = nights(t);
  return (
    <section aria-labelledby="tc-t2" className={cn(KARTA, "animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:170ms]")}>
      <div className={NAGLOWEK}>
        <span className="kk whitespace-nowrap" id="tc-t2">
          :: <b>Wyjazd</b> · {whenText(t, trip.trip.today)}
        </span>
        <Link href={adres} className={ODNOSNIK}>
          Otwórz →
        </Link>
      </div>
      <div className="flex items-center gap-3 px-6 pt-4 pb-2.5">
        <span className="grid size-9 flex-none place-items-center rounded-[8px] bg-[#e7f1f4] text-[#0e7490]">
          <Plane size={14} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate text-base leading-[22px] font-semibold">{t.title}</b>
          <small className="text-[12.5px] leading-[17px] text-muted-foreground">
            {lot ? `wylot ${dzien(lot.date)} o ${timeText(lot.startMin, trip.context.clock)}` : `początek ${dzien(t.start)}`}
            {` · ${noce ? plPlural(noce, "noc", "noce", "nocy") : "jeden dzień"}`}
          </small>
        </span>
      </div>
      <div className="px-6 pb-2.5">
        <ul className="m-0 list-none border-t border-black/[.07] p-0 text-sm [&>li]:min-h-12">
          {wiersze.length ? wiersze : <li className="flex items-center text-[13.5px] text-[#52525b]">Wszystko opłacone, spakowane i zaplanowane.</li>}
        </ul>
      </div>
    </section>
  );
}

// Dzień wylotu i dni wyjazdu: następny punkt, plan na dziś i „Przed wyjściem” albo wydatki
export function TripDayCard({ trip, nowMin }: { trip: TodayTripData; nowMin: number }) {
  const { save, data, card, zl, adres, wiersze, ile } = useTripCard(trip, nowMin);
  const { clock, timezone } = trip.context;
  const { next, rows, phase } = card;
  const godz = (min: number) => timeText(min, clock);
  const wylotDzis = phase === "fly" && rows.some((r) => r.flight);

  async function kopiuj(kod: string) {
    try {
      await navigator.clipboard.writeText(kod);
      toast(`Skopiowano kod ${kod}`);
    } catch {
      toast.error("Nie udało się skopiować kodu. Zezwól przeglądarce na schowek i spróbuj ponownie.");
    }
  }

  const lot = next?.flight;
  const punkt = next?.point;
  const opis = lot
    ? [lot.number, lot.endMin !== null && `lądowanie ${godz(lot.endMin)}${lot.endDate > lot.date ? " (+1)" : ""}, ${lot.to.city}`]
    : punkt
      ? [punkt.atStay ? data.trip.stay : punkt.place !== punkt.title && punkt.place, punkt.cost > 0 && `${zl(punkt.cost)} w planie`]
      : [];
  const bezGodziny = rows.filter((r) => r.startMin === null).map((r) => r.title);

  return (
    <section aria-labelledby="tc-t" className={cn(KARTA, "animate-[rh-rise_.5s_cubic-bezier(.16,1,.3,1)_both] [animation-delay:60ms]")}>
      <div className={NAGLOWEK}>
        <span className="kk truncate" id="tc-t">
          :: <b>Wyjazd</b> · {data.trip.title} · {phase === "fly" && `dziś ${wylotDzis ? "wylot" : "wyjazd"} · `}dzień {card.day} z {card.days}
        </span>
        <Link href={adres} className={ODNOSNIK}>
          Otwórz wyjazd →
        </Link>
      </div>
      <div className="grid grid-cols-3 [&_.kk]:block">
        {rows.length === 0 ? (
          <div className={cn(KOLUMNA, "col-span-2 flex flex-col items-start")}>
            <span className="kk">Plan na dziś</span>
            <b className="mt-2 text-base leading-[22px] font-semibold">Nic w planie</b>
            <Button asChild variant="outline" size="sm" className={cn(BTN, "mt-3")}>
              <Link href={`${adres}?okno=punkt&dzien=${card.day}`}>Dodaj plan dnia</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className={cn(KOLUMNA, "flex flex-col items-start")}>
              <span className="kk">
                Następne{next && next.startMin !== null && <> · <b>za {hoursText(card.nextIn)}</b></>}
              </span>
              {next && next.startMin !== null ? (
                <>
                  <span className="mt-2 text-[34px] leading-[38px] font-semibold tracking-[-.04em] text-[#0e7490] tabular-nums">{godz(next.startMin)}</span>
                  <b className="text-base leading-[22px] font-semibold">{next.title}</b>
                  <p className="m-0 mt-0.5 text-[13.5px] text-[#52525b]">{opis.filter(Boolean).join(" · ")}</p>
                  {lot?.code ? (
                    <Button variant="outline" size="sm" title={lot.code} className={cn(BTN, "mt-3 max-w-full")} aria-label={`Kopiuj kod rezerwacji ${lot.code}`} onClick={() => void kopiuj(lot.code)}>
                      Kod <span className="truncate font-mono font-normal">{lot.code}</span>
                    </Button>
                  ) : (
                    punkt &&
                    pointAt(data.trip, punkt) && (
                      <Button asChild variant="outline" size="sm" className={cn(BTN, "mt-3")}>
                        <Link href={adres}>Pokaż na mapie</Link>
                      </Button>
                    )
                  )}
                </>
              ) : (
                <>
                  <b className="mt-2 text-base leading-[22px] font-semibold">Nic więcej o stałej godzinie</b>
                  {bezGodziny.length > 0 && <p className="m-0 mt-0.5 text-[13.5px] text-[#52525b]">{`Bez godziny: ${bezGodziny.join(", ")}`}</p>}
                </>
              )}
            </div>
            <div className={KOLUMNA}>
              <span className="kk">Plan na dziś</span>
              <ol className="m-0 mt-2 list-none p-0">
                {rows.map((r) => {
                  const nast = r.key === next?.key;
                  return (
                    <li
                      key={r.key}
                      className={cn(
                        "relative grid min-h-[34px] grid-cols-[44px_10px_minmax(0,1fr)] items-center gap-2.5 text-sm not-last:after:absolute not-last:after:top-1/2 not-last:after:left-[58px] not-last:after:h-full not-last:after:w-px not-last:after:bg-black/[.12] not-last:after:content-['']",
                        clock === "12" && "grid-cols-[64px_10px_minmax(0,1fr)] not-last:after:left-[78px]",
                        r.past && "text-muted-foreground",
                        nast && "font-semibold",
                      )}
                    >
                      <span className={cn("font-mono text-[12.5px] whitespace-nowrap text-[#52525b]", nast && "text-[#0e7490]")}>{r.startMin === null ? "—" : godz(r.startMin)}</span>
                      <i
                        aria-hidden="true"
                        className={cn("z-1 size-[9px] rounded-full border-[1.5px] border-[#a1a1aa] bg-white", r.past && "bg-[#a1a1aa]", nast && "border-[#0e7490] bg-[#0e7490]")}
                      />
                      <span className="truncate" title={r.title}>
                        {r.title}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </>
        )}
        {phase === "fly" ? (
          <div className={KOLUMNA}>
            <span className="kk">
              Przed wyjściem · <b>{ile ? `zostało ${ile}` : "wszystko gotowe"}</b>
            </span>
            <ul className="m-0 mt-2 max-h-[280px] list-none overflow-y-auto p-0 text-sm [&>li]:min-h-10 [&>li]:py-1.5">{wiersze}</ul>
          </div>
        ) : (
          <Wydatki
            dzis={zl(card.spentToday)}
            total={card.money.total}
            budget={data.trip.budget}
            zl={zl}
            currency={trip.context.currency}
            onAdd={(id, description, amount) => {
              // U celu bywa jeszcze wczoraj: wydatek idzie wtedy na dzień z ekranu. Na jutro profilu zapisać nie można
              const { today } = trip.trip;
              return save.addExpense(
                { id, description, amount, ...(today < localClock(timezone, new Date()).today && { date: today }) },
                `${description} · ${zl(amount)}${data.trip.inMoney ? " w Pieniądzach, kategoria Podróże" : " w wydatkach wyjazdu"}`,
              );
            }}
          />
        )}
      </div>
    </section>
  );
}

function Wydatki({
  dzis,
  total,
  budget,
  zl,
  currency,
  onAdd,
}: {
  dzis: ReactNode;
  total: number;
  budget: number;
  zl: (gr: number) => string;
  currency: string;
  onAdd: (id: string, description: string, amount: number) => Promise<boolean>;
}) {
  const [pola, setPola] = useState({ id: "", nazwa: "", kwota: "" });
  const [proba, setProba] = useState(false);
  const nazwa = pola.nazwa.trim();
  const kwota = parseAmount(pola.kwota) ?? 0;
  const blad = !proba ? "" : !nazwa ? "Wpisz, na co poszło." : kwota <= 0 ? "Wpisz kwotę w złotych, np. 24,50." : "";
  const ponad = total > budget;

  async function dodaj(form: HTMLFormElement) {
    const [poleNazwy, poleKwoty] = form.querySelectorAll("input");
    if (!nazwa || kwota <= 0) {
      setProba(true);
      (nazwa ? poleKwoty : poleNazwy).focus();
      return;
    }
    // Nieudany wpis wraca do pól ze swoim id: ponowienie po zerwanej odpowiedzi nie doda go drugi raz
    const wpis = { ...pola, id: pola.id || crypto.randomUUID() };
    setProba(false);
    setPola({ id: "", nazwa: "", kwota: "" });
    poleNazwy.focus();
    // Chyba że jest w nich już następny
    if (!(await onAdd(wpis.id, nazwa, kwota))) setPola((p) => (p.nazwa || p.kwota ? p : wpis));
  }

  return (
    <div className={KOLUMNA}>
      <span className="kk">
        Wydatki · dziś <b>{dzis}</b>
      </span>
      <div className="mt-3 mb-2 flex justify-between gap-3 text-[13.5px] text-[#52525b]">
        <span>
          <b className="font-semibold text-[#18181b]">{zl(total)}</b> z {zl(budget)}
        </span>
        <span className={cn(ponad && "text-[#b42318]")}>{ponad ? `ponad budżet o ${zl(total - budget)}` : `zostało ${zl(budget - total)}`}</span>
      </div>
      <Progress
        value={Math.min(100, Math.max(0, (total / budget) * 100))}
        aria-label="Budżet wyjazdu"
        className={cn("bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]", ponad && "*:data-[slot=progress-indicator]:bg-[#d1453b]")}
      />
      <form
        noValidate
        className="mt-4 grid grid-cols-[minmax(0,1fr)_76px_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void dodaj(e.currentTarget);
        }}
      >
        <Input
          autoComplete="off"
          maxLength={200}
          placeholder="np. Kawa"
          aria-label="Nowy wydatek: nazwa"
          aria-invalid={blad !== "" && !nazwa}
          aria-describedby={blad ? "tc-e" : undefined}
          value={pola.nazwa}
          onChange={(e) => setPola({ ...pola, nazwa: e.target.value })}
          className={POLE}
        />
        <Input
          autoComplete="off"
          inputMode="decimal"
          placeholder={`0 ${currency}`}
          aria-label="Nowy wydatek: kwota"
          aria-invalid={blad !== "" && kwota <= 0}
          aria-describedby={blad ? "tc-e" : undefined}
          value={pola.kwota}
          onChange={(e) => setPola({ ...pola, kwota: e.target.value })}
          className={POLE}
        />
        <Button type="submit" variant="outline" size="sm" className={BTN}>
          Dodaj
        </Button>
      </form>
      {blad && (
        <span id="tc-e" role="alert" className="mt-1.5 block text-[12.5px] text-[#b42318]">
          {blad}
        </span>
      )}
    </div>
  );
}
