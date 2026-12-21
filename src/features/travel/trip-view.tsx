"use client";

// The selected place and day live here because both the map and the plan change them; all dialogs open here too
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import type { ReadoutCardItem } from "@/features/habits/habits-readouts";
import { formatAmount } from "@/features/money/model";
import { MoneyReadouts } from "@/features/money/readouts";
import { HEADER, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { BookingDialog } from "./booking-dialog";
import { DayPlan, EMPTY_DRAFT, type Adding } from "./day-plan";
import { EditTripDialog } from "./edit-trip-dialog";
import { bookingName, dayText, daysTo, emptyDays, flightLegs, nights, rangeLong, rangeText, timeText, tripBudget, tripDays, tripState, tripMoney, whenText, type BookingKind, type TripPage } from "./model";
import { itemNote, TEMPLATES } from "./packing";
import { PointDialog } from "./point-dialog";
import { RouteMap } from "./route-map";
import { useRoutes } from "./use-routes";
import { TripSide } from "./trip-side";
import { useTripSave } from "./use-trip-save";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const ACTION = "h-9 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4";
const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const KIND_NAME: Record<BookingKind, string> = { flight: "lot", stay: "nocleg", ticket: "bilet", other: "inne" };
const amountText = (cents: number) => formatAmount(cents, cents % 100 ? 2 : 0);
const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
const pointsText = (n: number) => plPlural(n, "punkt", "punkty", "punktów");
const templateLabel = (page: TripPage) => (page.data.trip.template ? TEMPLATES[page.data.trip.template].label : null);

// From the address: `?okno=edycja`, `?okno=punkt&dzien=N` or `?okno=lista`; `dialog` keeps the address values. Every entry is a new object
// from the server.
export type TripEntry = { dialog: "edycja" | "punkt" | "lista"; day: number | null };
type OpenDialog = null | { kind: "booking"; bookingId: string | null; preset?: "flight" } | { kind: "edit" } | { kind: "point"; pointId: string; place?: boolean };

function readoutItems(page: TripPage): ReadoutCardItem[] {
  const { data, today, currency, timezone, clock } = page;
  const { trip, points, bookings, items } = data;
  const money = (cents: number) => tripMoney(cents, currency);
  const m = tripBudget(data);
  const state = tripState(trip, today);
  const allDays = tripDays(trip);
  const emptyDayNumbers = emptyDays(data, timezone).map((d) => d.day);
  const packed = items.filter((i) => i.done).length;
  const departure = flightLegs(data, timezone)[0];
  const untilTrip = daysTo(trip, today);
  const daysSinceReturn = -daysTo({ start: trip.end }, today);
  const start = dayText(trip.start);

  const scale = Math.max(m.total, trip.budget, 1);
  let offset = 0;
  const parts = [
    [m.bookings, "#2f5fd0"],
    [m.plan, "#3f7350"],
    [m.other, "#a1a1aa"],
  ].map(([v, background]) => {
    const left = `${(offset / scale) * 100}%`;
    offset += Number(v);
    return { left, width: `${(Math.max(0, Number(v)) / scale) * 100}%`, background: String(background) };
  });

  return [
    {
      k: state === "soon" ? "Do wyjazdu" : state === "now" ? "Dzień wyjazdu" : "Po powrocie",
      v: String(state === "soon" ? untilTrip : state === "now" ? 1 - untilTrip : daysSinceReturn),
      u: state === "now" ? `z ${allDays.length}` : (state === "soon" ? untilTrip : daysSinceReturn) === 1 ? "dzień" : "dni",
      note: `${start}${departure ? ` · wylot ${timeText(departure.startMin, clock)}` : trip.route ? ` · ${trip.route}` : ""}`,
      noteTone: "up",
      sub: `dziś ${dayText(today)}.${today.slice(0, 4)}`,
      tip: { rows: [], note: state === "soon" ? "Liczone od dziś do dnia wylotu. Od 7 dni przed wyjazdem karta wyjazdu jest na Dziś." : state === "now" ? "W trakcie wyjazdu jego karta jest na Dziś." : "Liczone od ostatniego dnia wyjazdu." },
    },
    {
      k: "Termin",
      v: rangeText(trip.start, trip.end),
      u: "",
      note: `${plPlural(nights(trip), "noc", "noce", "nocy")} · ${MONTHS[Number(trip.start.slice(5, 7)) - 1]} ${trip.start.slice(0, 4)}`,
      sub: `${start.slice(0, 2)}${trip.start === trip.end ? "" : ` → ${dayText(trip.end).slice(0, 2)}`} · ${daysText(allDays.length)}`,
      tip: { rows: [{ k: "Od", v: start }, { k: "Do", v: dayText(trip.end) }], note: "Zmienisz w oknie Edytuj wyjazd." },
    },
    {
      k: "Budżet",
      // From 10,000 without decimals, so the budget fits next to it; the exact sum is in the budget panel
      v: m.total >= 1_000_000 ? formatAmount(m.total, 0) : amountText(m.total),
      u: `/ ${amountText(trip.budget)}`,
      customBar: (
        <span role="img" aria-label={`Wydane i zarezerwowane ${money(m.total)} z ${money(trip.budget)}`} className="relative block h-2 w-full overflow-hidden rounded-full bg-black/[.06]">
          {parts.map((s) => (
            <i key={s.background} className="absolute inset-y-0 transition-[left,width] duration-500" style={s} />
          ))}
        </span>
      ),
      note: m.left >= 0 ? `zostaje ${money(m.left)}` : `ponad budżet o ${money(-m.left)}`,
      noteTone: m.left >= 0 ? "up" : "down",
      sub: `${amountText(m.bookings)} + ${amountText(m.plan)} + ${money(m.other)}`,
      tip: {
        rows: [
          { k: "Rezerwacje", v: money(m.bookings) },
          { k: "Koszty z planu dni", v: money(m.plan) },
          { k: "Inne wydatki", v: money(m.other) },
          { k: "Już w Pieniądzach", v: trip.inMoney ? money(m.paid) : "—" },
        ],
        note: "Koszty z planu dni to szacunek. Do Pieniędzy trafi dopiero wpisany wydatek.",
      },
    },
    {
      k: "Rezerwacje",
      v: String(bookings.length),
      u: money(m.bookings),
      note: bookings.map((b) => KIND_NAME[b.kind]).join(" · ") || "jeszcze żadnej",
      sub: m.due ? `${money(m.due)} do opłacenia` : bookings.length ? "wszystko opłacone" : undefined,
      tip: { rows: bookings.filter((b) => b.code).map((b) => ({ k: bookingName(b.title), v: b.code })), note: "Kody skopiujesz w panelu Rezerwacje." },
    },
    {
      k: "Plan",
      v: String(allDays.length - emptyDayNumbers.length),
      u: `z ${allDays.length} ${allDays.length === 1 ? "dnia" : "dni"}`,
      note: emptyDayNumbers.length === allDays.length ? "nic nie zaplanowane" : emptyDayNumbers.length ? `${emptyDayNumbers.length === 1 ? "dzień" : "dni"} ${emptyDayNumbers.join(", ")} ${emptyDayNumbers.length === 1 ? "pusty" : "puste"}` : "wszystkie dni zaplanowane",
      noteTone: emptyDayNumbers.length ? "warn" : "up",
      sub: `${pointsText(points.length)} · ${money(m.plan)}`,
      tip: { rows: [], note: "Dni z co najmniej jednym punktem planu albo lotem. Punkty z godziną wyślesz do Kalendarza ikoną przy punkcie." },
    },
    {
      k: "Spakowane",
      v: String(packed),
      u: `/ ${items.length}`,
      bar: items.length ? (packed / items.length) * 100 : 0,
      note: packed < items.length ? `${items.length - packed} do spakowania` : items.length ? "wszystko spakowane" : "pusta lista",
      sub: templateLabel(page) ? `szablon ${templateLabel(page)}` : "bez szablonu",
      tip: {
        rows: [{ k: "Szablon", v: templateLabel(page) ?? "—" }],
        note: items.some((i) => itemNote(i.title, trip.country)) ? `Adapter niepotrzebny: ${trip.country} ma gniazdka jak w Polsce.` : "Odhaczasz w panelu Do spakowania.",
      },
    },
  ];
}

export function TripView({ page: serverPage, entry = null }: { page: TripPage; entry?: TripEntry | null }) {
  const save = useTripSave(serverPage);
  const data = useRoutes(serverPage.data, save.data);
  const page: TripPage = { ...serverPage, data };
  const { trip, points, bookings, items } = page.data;

  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [highlighted, setHighlighted] = useState<"pack" | undefined>(undefined);

  // A shortened trip no longer has the chosen day
  const dayCount = nights(trip) + 1;
  const shownDay = pickedDay !== null && pickedDay <= dayCount ? pickedDay : null;

  const firstEmpty = emptyDays(page.data, page.timezone)[0]?.day ?? 1;
  const addPoint = (day: number) => setAdding((a) => ({ day, draft: a?.draft ?? EMPTY_DRAFT }));
  const select = (key: string | null, day?: number) => {
    setSelected(key);
    // A point of another day than the one on the map switches the map to its day
    if (day !== undefined && shownDay !== null) setPickedDay(day);
  };

  // Entry from the address works once; then the address is plain again, so a reload does not open the dialog twice
  const handledEntry = useRef<TripEntry | null>(null);
  const openEntry = useEffectEvent((e: TripEntry) => {
    handledEntry.current = e;
    window.history.replaceState(null, "", window.location.pathname);
    if (e.dialog === "edycja") setDialog({ kind: "edit" });
    if (e.dialog === "punkt") addPoint(Math.min(Math.max(1, e.day ?? firstEmpty), dayCount));
    if (e.dialog === "lista") setHighlighted("pack");
  });
  useEffect(() => {
    if (!entry || handledEntry.current === entry) return;
    // After the cleanup below, which strict mode runs right after mounting
    const t = setTimeout(() => openEntry(entry));
    return () => clearTimeout(t);
  }, [entry]);

  // cacheComponents keeps a left screen in <Activity>, so we close the dialogs on leaving
  useLayoutEffect(
    () => () => {
      setDialog(null);
      setAdding(null);
      setHighlighted(undefined);
      setHovered(null);
    },
    [],
  );

  const steps = [
    {
      t: "Dodaj lot albo nocleg",
      s: "Kody, godziny i płatności w jednym miejscu.",
      go: "Dodaj rezerwację",
      ok: bookings.some((b) => b.kind === "flight" || b.kind === "stay"),
      pick: () => setDialog({ kind: "booking", bookingId: null, preset: "flight" }),
    },
    { t: "Zaplanuj pierwszy dzień", s: "Wystarczy jeden punkt, resztę dodasz później.", go: "Dodaj punkt", ok: points.length > 0, pick: () => addPoint(1) },
    {
      t: "Sprawdź listę do spakowania",
      s: items.length ? `${plPlural(items.length, "rzecz", "rzeczy", "rzeczy")}${templateLabel(page) ? ` z szablonu ${templateLabel(page)}` : ""}.` : "Lista jest pusta, dodaj pierwszą rzecz.",
      go: "Zobacz listę",
      ok: trip.packingSeen || items.some((i) => i.done),
      pick: () => {
        void save.markPackingSeen();
        setHighlighted("pack");
      },
    },
  ];
  const doneCount = steps.filter((step) => step.ok).length;
  // The steps card stays until leaving the screen: vanishing after the last step, it moved the whole page during a
  // click
  const [showSteps, setShowSteps] = useState(false);
  if (doneCount < steps.length && !showSteps) setShowSteps(true);
  useLayoutEffect(() => () => setShowSteps(false), []);

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title={trip.title}
        webParent="Podróże"
        webParentHref="/podroze"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => addPoint(shownDay ?? firstEmpty)}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj punkt planu
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex items-end justify-between gap-4 max-[1100px]:flex-wrap", ENTRANCE)}>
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
            <Button asChild variant="outline" className={ACTION}>
              <Link href="/podroze">
                <ArrowLeft aria-hidden="true" className="size-[15px]" />
                Wyjazdy
              </Link>
            </Button>
            <Button variant="outline" className={ACTION} onClick={() => setDialog({ kind: "edit" })}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </div>
        </div>

        <div className={cn("[animation-delay:60ms] [&_b]:font-sans!", ENTRANCE)}>
          <MoneyReadouts fitUnits label="Wyjazd w liczbach" items={readoutItems(page)} />
        </div>

        {showSteps && tripState(trip, page.today) !== "past" && (
          <section aria-labelledby="st-t" className={cn(PANEL, "[animation-delay:80ms]")}>
            <div className={HEADER}>
              <span id="st-t" className="kk">
                {":: "}
                <b>Od czego zacząć</b>
              </span>
              <span className="kk">{`${doneCount} z ${steps.length}`}</span>
            </div>
            <ol className="m-0 grid list-none grid-cols-3 p-0">
              {steps.map((step, i) => (
                <li key={step.t} className="flex gap-3 border-l border-black/[.07] px-6 py-5 first:border-l-0">
                  <span className={cn("grid size-[22px] flex-none place-items-center rounded-[4px] border border-black/10 font-mono text-[11.5px] text-[#52525b]", step.ok && "border-[#3f7350] bg-[#3f7350] text-white")}>
                    {step.ok ? <Check role="img" aria-label="Zrobione" className="size-[11px]" strokeWidth={3} /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <b className={cn("font-medium", step.ok && "text-muted-foreground")}>{step.t}</b>
                    <p className="m-0 mt-0.5 mb-3 text-[13px] leading-5 text-muted-foreground">{step.s}</p>
                    {/* A hidden button keeps the height of the card */}
                    <Button variant="outline" className={cn("h-8 border-black/10 bg-white px-3 text-[13px] hover:bg-[#f6f6f6]", step.ok && "invisible")} onClick={step.pick}>
                      {step.go}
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
              day={shownDay}
              selected={selected}
              hovered={hovered}
              onDay={(d) => {
                setPickedDay(d);
                setSelected(null);
                setHovered(null);
              }}
              onSelect={(key) => select(key)}
              onHover={setHovered}
              onTravel={(ids, travel, message) => void save.setTravel(ids, travel, message)}
            />
            <DayPlan
              page={page}
              save={save}
              selected={selected}
              hovered={hovered}
              onSelect={select}
              onHover={setHovered}
              adding={adding}
              onAdding={setAdding}
              onPoint={(pointId, place) => setDialog({ kind: "point", pointId, place })}
              onBooking={(bookingId) => setDialog({ kind: "booking", bookingId })}
            />
          </div>
          <TripSide page={page} save={save} onBooking={(bookingId) => setDialog({ kind: "booking", bookingId })} onEdit={() => setDialog({ kind: "edit" })} highlight={highlighted} />
        </div>
      </div>

      {dialog?.kind === "booking" && <BookingDialog page={page} save={save} bookingId={dialog.bookingId} preset={dialog.preset} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <EditTripDialog page={page} save={save} onClose={() => setDialog(null)} />}
      {dialog?.kind === "point" && points.some((p) => p.id === dialog.pointId) && (
        <PointDialog page={page} save={save} pointId={dialog.pointId} place={dialog.place} onSaved={select} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
