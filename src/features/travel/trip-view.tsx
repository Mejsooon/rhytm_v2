"use client";

// Strona wyjazdu (CMTrip, CMTripNew): odczyt, kroki na start, mapa trasy, plan dni i prawa kolumna.
// Zaznaczone miejsce i dzień na mapie są tu, bo zmieniają je mapa i plan; tu otwierają się też wszystkie okna.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import type { ReadoutCardItem } from "@/features/habits/habits-readouts";
import { formatAmount } from "@/features/money/model";
import { MoneyReadouts } from "@/features/money/readouts";
import { NAGLOWEK, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { BookingDialog } from "./booking-dialog";
import { DayPlan, EMPTY_DRAFT, type Adding } from "./day-plan";
import { EditTripDialog } from "./edit-trip-dialog";
import { bookingName, dayText, daysTo, emptyDays, flightLegs, nights, rangeLong, rangeText, timeText, tripBudget, tripDays, tripState, tripZl, whenText, type BookingKind, type TripPage } from "./model";
import { itemNote, TEMPLATES } from "./packing";
import { PointDialog } from "./point-dialog";
import { RouteMap } from "./route-map";
import { useRoutes } from "./use-routes";
import { TripSide } from "./trip-side";
import { useTripSave } from "./use-trip-save";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const AKCJA = "h-9 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4";
const MIESIACE = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const RODZAJ: Record<BookingKind, string> = { flight: "lot", stay: "nocleg", ticket: "bilet", other: "inne" };
const kwota = (gr: number) => formatAmount(gr, gr % 100 ? 2 : 0);
const dni = (n: number) => plPlural(n, "dzień", "dni", "dni");
const punkty = (n: number) => plPlural(n, "punkt", "punkty", "punktów");
const szablon = (page: TripPage) => (page.data.trip.template ? TEMPLATES[page.data.trip.template].label : null);

// Otwarcie z adresu: ?okno=edycja | ?okno=punkt&dzien=N | ?okno=lista. Każde wejście to nowy obiekt z serwera.
export type TripEntry = { okno: "edycja" | "punkt" | "lista"; dzien: number | null };
type Okno = null | { kind: "booking"; bookingId: string | null; preset?: "flight" } | { kind: "edit" } | { kind: "point"; pointId: string; place?: boolean };

// Sześć liczb nad mapą
function odczyt(page: TripPage): ReadoutCardItem[] {
  const { data, today, currency, timezone, clock } = page;
  const { trip, points, bookings, items } = data;
  const zl = (gr: number) => tripZl(gr, currency);
  const m = tripBudget(data);
  const stan = tripState(trip, today);
  const wszystkie = tripDays(trip);
  const puste = emptyDays(data, timezone).map((d) => d.day);
  const spakowane = items.filter((i) => i.done).length;
  const wylot = flightLegs(data, timezone)[0];
  const doWyjazdu = daysTo(trip, today);
  const poPowrocie = -daysTo({ start: trip.end }, today);
  const start = dayText(trip.start);

  const skala = Math.max(m.total, trip.budget, 1);
  let od = 0;
  const czesci = [
    [m.bookings, "#2f5fd0"],
    [m.plan, "#3f7350"],
    [m.other, "#a1a1aa"],
  ].map(([v, background]) => {
    const left = `${(od / skala) * 100}%`;
    od += Number(v);
    return { left, width: `${(Math.max(0, Number(v)) / skala) * 100}%`, background: String(background) };
  });

  return [
    {
      k: stan === "soon" ? "Do wyjazdu" : stan === "now" ? "Dzień wyjazdu" : "Po powrocie",
      v: String(stan === "soon" ? doWyjazdu : stan === "now" ? 1 - doWyjazdu : poPowrocie),
      u: stan === "now" ? `z ${wszystkie.length}` : (stan === "soon" ? doWyjazdu : poPowrocie) === 1 ? "dzień" : "dni",
      note: `${start}${wylot ? ` · wylot ${timeText(wylot.startMin, clock)}` : trip.route ? ` · ${trip.route}` : ""}`,
      noteTone: "up",
      sub: `dziś ${dayText(today)}.${today.slice(0, 4)}`,
      tip: { rows: [], note: stan === "soon" ? "Liczone od dziś do dnia wylotu. Od 7 dni przed wyjazdem karta wyjazdu jest na Dziś." : stan === "now" ? "W trakcie wyjazdu jego karta jest na Dziś." : "Liczone od ostatniego dnia wyjazdu." },
    },
    {
      k: "Termin",
      v: rangeText(trip.start, trip.end),
      u: "",
      note: `${plPlural(nights(trip), "noc", "noce", "nocy")} · ${MIESIACE[Number(trip.start.slice(5, 7)) - 1]} ${trip.start.slice(0, 4)}`,
      sub: `${start.slice(0, 2)}${trip.start === trip.end ? "" : ` → ${dayText(trip.end).slice(0, 2)}`} · ${dni(wszystkie.length)}`,
      tip: { rows: [{ k: "Od", v: start }, { k: "Do", v: dayText(trip.end) }], note: "Zmienisz w oknie Edytuj wyjazd." },
    },
    {
      k: "Budżet",
      // Od 10 000 bez groszy, żeby zmieścił się obok budżet; dokładna suma jest w panelu „Budżet”
      v: m.total >= 1_000_000 ? formatAmount(m.total, 0) : kwota(m.total),
      u: `/ ${kwota(trip.budget)}`,
      customBar: (
        <span role="img" aria-label={`Wydane i zarezerwowane ${zl(m.total)} z ${zl(trip.budget)}`} className="relative block h-2 w-full overflow-hidden rounded-full bg-black/[.06]">
          {czesci.map((s) => (
            <i key={s.background} className="absolute inset-y-0 transition-[left,width] duration-500" style={s} />
          ))}
        </span>
      ),
      note: m.left >= 0 ? `zostaje ${zl(m.left)}` : `ponad budżet o ${zl(-m.left)}`,
      noteTone: m.left >= 0 ? "up" : "down",
      sub: `${kwota(m.bookings)} + ${kwota(m.plan)} + ${zl(m.other)}`,
      tip: {
        rows: [
          { k: "Rezerwacje", v: zl(m.bookings) },
          { k: "Koszty z planu dni", v: zl(m.plan) },
          { k: "Inne wydatki", v: zl(m.other) },
          { k: "Już w Pieniądzach", v: trip.inMoney ? zl(m.paid) : "—" },
        ],
        note: "Koszty z planu dni to szacunek. Do Pieniędzy trafi dopiero wpisany wydatek.",
      },
    },
    {
      k: "Rezerwacje",
      v: String(bookings.length),
      u: zl(m.bookings),
      note: bookings.map((b) => RODZAJ[b.kind]).join(" · ") || "jeszcze żadnej",
      sub: m.due ? `${zl(m.due)} do opłacenia` : bookings.length ? "wszystko opłacone" : undefined,
      tip: { rows: bookings.filter((b) => b.code).map((b) => ({ k: bookingName(b.title), v: b.code })), note: "Kody skopiujesz w panelu Rezerwacje." },
    },
    {
      k: "Plan",
      v: String(wszystkie.length - puste.length),
      u: `z ${wszystkie.length} ${wszystkie.length === 1 ? "dnia" : "dni"}`,
      note: puste.length === wszystkie.length ? "nic nie zaplanowane" : puste.length ? `${puste.length === 1 ? "dzień" : "dni"} ${puste.join(", ")} ${puste.length === 1 ? "pusty" : "puste"}` : "wszystkie dni zaplanowane",
      noteTone: puste.length ? "warn" : "up",
      sub: `${punkty(points.length)} · ${zl(m.plan)}`,
      tip: { rows: [], note: "Dni z co najmniej jednym punktem planu albo lotem. Punkty z godziną wyślesz do Kalendarza ikoną przy punkcie." },
    },
    {
      k: "Spakowane",
      v: String(spakowane),
      u: `/ ${items.length}`,
      bar: items.length ? (spakowane / items.length) * 100 : 0,
      note: spakowane < items.length ? `${items.length - spakowane} do spakowania` : items.length ? "wszystko spakowane" : "pusta lista",
      sub: szablon(page) ? `szablon ${szablon(page)}` : "bez szablonu",
      tip: {
        rows: [{ k: "Szablon", v: szablon(page) ?? "—" }],
        note: items.some((i) => itemNote(i.title, trip.country)) ? `Adapter niepotrzebny: ${trip.country} ma gniazdka jak w Polsce.` : "Odhaczasz w panelu Do spakowania.",
      },
    },
  ];
}

export function TripView({ page: zSerwera, entry = null }: { page: TripPage; entry?: TripEntry | null }) {
  const save = useTripSave(zSerwera);
  const data = useRoutes(zSerwera.data, save.data);
  const page: TripPage = { ...zSerwera, data };
  const { trip, points, bookings, items } = page.data;

  const [okno, setOkno] = useState<Okno>(null);
  const [wybranyDzien, setDzien] = useState<number | null>(null);
  const [zaznaczony, setZaznaczony] = useState<string | null>(null);
  const [najechany, setNajechany] = useState<string | null>(null);
  const [dodawanie, setDodawanie] = useState<Adding | null>(null);
  const [podswietlony, setPodswietlony] = useState<"pack" | undefined>(undefined);

  // Skrócony wyjazd nie ma już wybranego dnia
  const ileDni = nights(trip) + 1;
  const dzien = wybranyDzien !== null && wybranyDzien <= ileDni ? wybranyDzien : null;

  const pierwszyPusty = emptyDays(page.data, page.timezone)[0]?.day ?? 1;
  const dodajPunkt = (day: number) => setDodawanie((a) => ({ day, draft: a?.draft ?? EMPTY_DRAFT }));
  const zaznacz = (key: string | null, day?: number) => {
    setZaznaczony(key);
    // Punkt z innego dnia niż pokazany na mapie przełącza mapę na swój dzień
    if (day !== undefined && dzien !== null) setDzien(day);
  };

  // Wejście z adresu działa raz; potem adres wraca do zwykłego, żeby odświeżenie nie otwierało okna drugi raz
  const obsluzone = useRef<TripEntry | null>(null);
  const otworz = useEffectEvent((e: TripEntry) => {
    obsluzone.current = e;
    window.history.replaceState(null, "", window.location.pathname);
    if (e.okno === "edycja") setOkno({ kind: "edit" });
    if (e.okno === "punkt") dodajPunkt(Math.min(Math.max(1, e.dzien ?? pierwszyPusty), ileDni));
    if (e.okno === "lista") setPodswietlony("pack");
  });
  useEffect(() => {
    if (!entry || obsluzone.current === entry) return;
    // Po sprzątaniu niżej, które w trybie ścisłym rusza zaraz po wejściu
    const t = setTimeout(() => otworz(entry));
    return () => clearTimeout(t);
  }, [entry]);

  // cacheComponents trzyma opuszczony ekran w <Activity>, więc okna zamykamy przy wyjściu
  useLayoutEffect(
    () => () => {
      setOkno(null);
      setDodawanie(null);
      setPodswietlony(undefined);
      setNajechany(null);
    },
    [],
  );

  const kroki = [
    {
      t: "Dodaj lot albo nocleg",
      s: "Kody, godziny i płatności w jednym miejscu.",
      go: "Dodaj rezerwację",
      ok: bookings.some((b) => b.kind === "flight" || b.kind === "stay"),
      pick: () => setOkno({ kind: "booking", bookingId: null, preset: "flight" }),
    },
    { t: "Zaplanuj pierwszy dzień", s: "Wystarczy jeden punkt, resztę dodasz później.", go: "Dodaj punkt", ok: points.length > 0, pick: () => dodajPunkt(1) },
    {
      t: "Sprawdź listę do spakowania",
      s: items.length ? `${plPlural(items.length, "rzecz", "rzeczy", "rzeczy")}${szablon(page) ? ` z szablonu ${szablon(page)}` : ""}.` : "Lista jest pusta, dodaj pierwszą rzecz.",
      go: "Zobacz listę",
      ok: trip.packingSeen || items.some((i) => i.done),
      pick: () => {
        void save.markPackingSeen();
        setPodswietlony("pack");
      },
    },
  ];
  const zrobione = kroki.filter((k) => k.ok).length;
  // Karta z krokami zostaje do wyjścia z ekranu: znikając po ostatnim kroku, przesuwała całą stronę w trakcie klikania
  const [pokazKroki, setPokazKroki] = useState(false);
  if (zrobione < kroki.length && !pokazKroki) setPokazKroki(true);
  useLayoutEffect(() => () => setPokazKroki(false), []);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title={trip.title}
        webParent="Podróże"
        webParentHref="/podroze"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => dodajPunkt(dzien ?? pierwszyPusty)}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj punkt planu
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex items-end justify-between gap-4 max-[1100px]:flex-wrap", WEJSCIE)}>
          <div className="min-w-0">
            <span className="kk block truncate">
              <i aria-hidden="true" className="mr-2 inline-block size-2 rounded-[2px]" style={{ background: trip.color }} />
              {[":: 01", "Podróże", trip.route, trip.country].filter(Boolean).join(" · ")}
            </span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em] break-words">
              {trip.title}
              <span className="text-[#8a8a86]"> / wyjazd</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {[rangeLong(trip.start, trip.end), plPlural(nights(trip), "noc", "noce", "nocy"), plPlural(trip.people, "osoba", "osoby", "osób"), whenText(trip, page.today)].join(" · ")}
            </p>
          </div>
          <div className="flex flex-none items-center gap-2">
            <Button asChild variant="outline" className={AKCJA}>
              <Link href="/podroze">
                <ArrowLeft aria-hidden="true" className="size-[15px]" />
                Wyjazdy
              </Link>
            </Button>
            <Button variant="outline" className={AKCJA} onClick={() => setOkno({ kind: "edit" })}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </div>
        </div>

        <div className={cn("[animation-delay:60ms] [&_b]:font-sans!", WEJSCIE)}>
          <MoneyReadouts fitUnits label="Wyjazd w liczbach" items={odczyt(page)} />
        </div>

        {pokazKroki && tripState(trip, page.today) !== "past" && (
          <section aria-labelledby="st-t" className={cn(PANEL, "[animation-delay:80ms]")}>
            <div className={NAGLOWEK}>
              <span id="st-t" className="kk">
                {":: "}
                <b>Od czego zacząć</b>
              </span>
              <span className="kk">{`${zrobione} z ${kroki.length}`}</span>
            </div>
            <ol className="m-0 grid list-none grid-cols-3 p-0">
              {kroki.map((k, i) => (
                <li key={k.t} className="flex gap-3 border-l border-black/[.07] px-6 py-5 first:border-l-0">
                  <span className={cn("grid size-[22px] flex-none place-items-center rounded-[4px] border border-black/10 font-mono text-[11.5px] text-[#52525b]", k.ok && "border-[#3f7350] bg-[#3f7350] text-white")}>
                    {k.ok ? <Check role="img" aria-label="Zrobione" className="size-[11px]" strokeWidth={3} /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <b className={cn("font-medium", k.ok && "text-muted-foreground")}>{k.t}</b>
                    <p className="m-0 mt-0.5 mb-3 text-[13px] leading-5 text-muted-foreground">{k.s}</p>
                    {/* Ukryty przycisk trzyma wysokość karty */}
                    <Button variant="outline" className={cn("h-8 border-black/10 bg-white px-3 text-[13px] hover:bg-[#f6f6f6]", k.ok && "invisible")} onClick={k.pick}>
                      {k.go}
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)_360px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <RouteMap
              page={page}
              day={dzien}
              selected={zaznaczony}
              hovered={najechany}
              onDay={(d) => {
                setDzien(d);
                setZaznaczony(null);
                setNajechany(null);
              }}
              onSelect={(k) => zaznacz(k)}
              onHover={setNajechany}
              onTravel={(ids, travel, opis) => void save.setTravel(ids, travel, opis)}
            />
            <DayPlan
              page={page}
              save={save}
              selected={zaznaczony}
              hovered={najechany}
              onSelect={zaznacz}
              onHover={setNajechany}
              adding={dodawanie}
              onAdding={setDodawanie}
              onPoint={(pointId, place) => setOkno({ kind: "point", pointId, place })}
              onBooking={(bookingId) => setOkno({ kind: "booking", bookingId })}
            />
          </div>
          <TripSide page={page} save={save} onBooking={(bookingId) => setOkno({ kind: "booking", bookingId })} onEdit={() => setOkno({ kind: "edit" })} highlight={podswietlony} />
        </div>
      </div>

      {okno?.kind === "booking" && <BookingDialog page={page} save={save} bookingId={okno.bookingId} preset={okno.preset} onClose={() => setOkno(null)} />}
      {okno?.kind === "edit" && <EditTripDialog page={page} save={save} onClose={() => setOkno(null)} />}
      {okno?.kind === "point" && points.some((p) => p.id === okno.pointId) && (
        <PointDialog page={page} save={save} pointId={okno.pointId} place={okno.place} onSaved={zaznacz} onClose={() => setOkno(null)} />
      )}
    </div>
  );
}
