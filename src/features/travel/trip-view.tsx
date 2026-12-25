"use client";

// The selected place and day live here because both the map and the plan change them; all dialogs open here too
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";

import { KpiRow, type Kpi } from "@/components/kpi-row";
import { HEADING_BUTTON, PageHeading } from "@/components/page-heading";
import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { BookingDialog } from "./booking-dialog";
import { DayPlan, EMPTY_DRAFT, type Adding } from "./day-plan";
import { EditTripDialog } from "./edit-trip-dialog";
import { bookingName, daysTo, dm, emptyDays, flightLegs, nights, rangeText, timeText, tripBudget, tripDays, tripState, tripMoney, type TripPage } from "./model";
import { TEMPLATES } from "./packing";
import { PointDialog } from "./point-dialog";
import { RouteMap } from "./route-map";
import { useRoutes } from "./use-routes";
import { TripSide, type TripPanel } from "./trip-side";
import { ENTRANCE } from "./trip-ui";
import { useTripSave } from "./use-trip-save";

const daysText = (n: number) => plPlural(n, "dzień", "dni", "dni");
const templateLabel = (page: TripPage) => (page.data.trip.template ? TEMPLATES[page.data.trip.template].label : null);
// Links from the list of trips: /podroze/<id>#tp-pack. "#tp-plan" is a section, so the browser scrolls to it itself.
const HASH_PANEL: Record<string, TripPanel> = { "#tp-book": "book", "#tp-budget": "budget", "#tp-pack": "pack" };

// From the address: `?okno=edycja`, `?okno=punkt&dzien=N` or `?okno=lista`; `dialog` keeps the address values. Every entry is a new object
// from the server.
export type TripEntry = { dialog: "edycja" | "punkt" | "lista"; day: number | null };
type OpenDialog = null | { kind: "booking"; bookingId: string | null; preset?: "flight" } | { kind: "edit" } | { kind: "point"; pointId: string; place?: boolean };

function tripKpis({ data, today, currency, timezone, clock }: TripPage): Kpi[] {
  const { trip, points, bookings } = data;
  const money = (cents: number) => tripMoney(cents, currency);
  const budget = tripBudget(data);
  const state = tripState(trip, today);
  const dayCount = tripDays(trip).length;
  const empty = emptyDays(data, timezone).map((d) => d.day);
  const emptyText = empty.length === dayCount ? "nic jeszcze nie zaplanowane" : empty.length ? `${empty.length === 1 ? "pusty dzień" : "puste dni"}: ${empty.join(", ")}` : "wszystkie dni zaplanowane";
  const departure = flightLegs(data, timezone)[0];
  const untilTrip = daysTo(trip, today);
  const sinceReturn = -daysTo({ start: trip.end }, today);

  return [
    {
      name: state === "soon" ? "Do wyjazdu" : state === "now" ? "Dzień wyjazdu" : "Po powrocie",
      value: state === "soon" ? daysText(untilTrip) : state === "now" ? `${1 - untilTrip} z ${dayCount}` : daysText(sinceReturn),
      text: state !== "soon" ? `powrót ${dm(trip.end)}` : departure ? `wylot ${dm(departure.date)} o ${timeText(departure.startMin, clock)}` : `start ${dm(trip.start)}`,
      tip: {
        rows: [
          ["Termin", rangeText(trip.start, trip.end, true)],
          ["Długość", `${daysText(dayCount)}, ${plPlural(nights(trip), "noc", "noce", "nocy")}`],
        ],
        note: state === "soon" ? "Od 7 dni przed wyjazdem jest też na Dziś." : state === "now" ? "W trakcie wyjazdu jego karta jest na Dziś." : "Liczone od ostatniego dnia wyjazdu.",
      },
    },
    {
      name: budget.left >= 0 ? "Zostało z budżetu" : "Ponad budżet",
      value: money(Math.abs(budget.left)),
      bad: budget.left < 0,
      text: `z ${money(trip.budget)}`,
      tip: {
        rows: [
          ["Rezerwacje", money(budget.bookings)],
          ["Koszty z planu dni", money(budget.plan)],
          ["Inne wydatki", money(budget.other)],
          ["Już w Pieniądzach", trip.inMoney ? money(budget.paid) : "—"],
        ],
        note: "Koszty z planu dni to szacunek. Do Pieniędzy trafi dopiero wpisany wydatek.",
      },
    },
    {
      name: "Do zapłaty za rezerwacje",
      value: money(budget.due),
      text: !bookings.length ? "brak rezerwacji" : budget.due ? `z ${money(budget.bookings)} za ${plPlural(bookings.length, "rezerwację", "rezerwacje", "rezerwacji")}` : "wszystko opłacone",
      tip: { rows: bookings.filter((b) => b.code).map((b) => [bookingName(b.title), b.code]), note: bookings.length ? "Kody skopiujesz w panelu Rezerwacje." : "Kody rezerwacji będą w panelu Rezerwacje." },
    },
    {
      name: "Zaplanowane dni",
      value: `${dayCount - empty.length} z ${dayCount}`,
      text: emptyText,
      tip: {
        rows: [
          ["Punkty planu", String(points.length)],
          ["Koszt", money(budget.plan)],
        ],
        // The tile cuts a long list
        note: `Dni z co najmniej jednym punktem planu albo lotem.${empty.length > 5 && empty.length < dayCount ? ` Teraz ${emptyText}.` : ""}`,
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
  const [panel, setPanel] = useState<TripPanel | null>(null);
  // The last booking went away: "Cofnij" must not open its block again
  if (panel === "book" && !bookings.length) setPanel(null);

  // A shortened trip no longer has the chosen day
  const dayCount = nights(trip) + 1;
  const shownDay = pickedDay !== null && pickedDay <= dayCount ? pickedDay : null;

  const firstEmpty = emptyDays(page.data, page.timezone)[0]?.day ?? 1;
  const addPoint = (day: number) => setAdding((a) => ({ day, draft: a?.draft ?? EMPTY_DRAFT }));
  const showDay = (day: number | null) => {
    setPickedDay(day);
    setSelected(null);
    setHovered(null);
  };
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
    if (e.dialog === "lista") setPanel("pack");
  });
  const openFromHash = useEffectEvent(() => {
    const target = HASH_PANEL[window.location.hash];
    if (!target) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (target === "book" && !bookings.length) setDialog({ kind: "booking", bookingId: null });
    else setPanel(target);
  });
  useEffect(() => {
    const t = setTimeout(() => openFromHash());
    const onHash = () => openFromHash();
    window.addEventListener("hashchange", onHash);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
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
      setPanel(null);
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
        setPanel("pack");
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
          <>
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white hover:bg-[#f6f6f6] has-[>svg]:px-4" onClick={() => setDialog({ kind: "booking", bookingId: null })}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj rezerwację
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => addPoint(shownDay ?? firstEmpty)}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj punkt planu
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className="mb-1">
          <PageHeading
            icon={<i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: trip.color }} />}
            label={["01", "Podróże", trip.route, trip.country, rangeText(trip.start, trip.end), plPlural(trip.people, "osoba", "osoby", "osób")].filter(Boolean).join(" · ")}
            title={trip.title}
            after="wyjazd"
            spaceBelow
          >
            <TripSide page={page} save={save} onBooking={(bookingId) => setDialog({ kind: "booking", bookingId })} onEdit={() => setDialog({ kind: "edit" })} panel={panel} onPanel={setPanel} />
            <Button variant="outline" className={HEADING_BUTTON} onClick={() => setDialog({ kind: "edit" })}>
              <Pencil aria-hidden="true" className="size-[15px]" />
              Edytuj
            </Button>
          </PageHeading>
        </div>

        <div className={cn("mb-1 [animation-delay:60ms]", ENTRANCE)}>
          <KpiRow label="Wyjazd w liczbach" items={tripKpis(page)} />
        </div>

        {showSteps && tripState(trip, page.today) !== "past" && (
          <SectionCard name="Od czego zacząć" side={<span className="kk-13">{`${doneCount} z ${steps.length}`}</span>} className={cn("mb-1 [animation-delay:80ms]", SECTION_LOW_HEADING, ENTRANCE)}>
            <ol className="m-0 grid list-none grid-cols-3 p-0">
              {steps.map((step, i) => (
                <li key={step.t} className="flex gap-3 border-l border-black/[.07] px-6 py-5 first:border-l-0">
                  <span className={cn("grid size-[22px] flex-none place-items-center rounded-[4px] border border-black/10 font-mono text-xs text-[#52525b]", step.ok && "border-[#3f7350] bg-[#3f7350] text-white")}>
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
          </SectionCard>
        )}

        <RouteMap
          page={page}
          day={shownDay}
          selected={selected}
          hovered={hovered}
          onDay={showDay}
          onSelect={(key) => select(key)}
          onHover={setHovered}
          onTravel={(ids, travel, message) => void save.setTravel(ids, travel, message)}
        />
        <DayPlan
          page={page}
          save={save}
          shown={shownDay}
          onAllDays={() => showDay(null)}
          selected={selected}
          hovered={hovered}
          onSelect={select}
          onHover={setHovered}
          adding={adding}
          onAdding={setAdding}
          onPoint={(pointId, place) => setDialog({ kind: "point", pointId, place })}
          onBooking={(bookingId) => setDialog({ kind: "booking", bookingId })}
          onStay={() => setDialog({ kind: "edit" })}
        />
      </div>

      {dialog?.kind === "booking" && <BookingDialog page={page} save={save} bookingId={dialog.bookingId} preset={dialog.preset} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <EditTripDialog page={page} save={save} onClose={() => setDialog(null)} />}
      {dialog?.kind === "point" && points.some((p) => p.id === dialog.pointId) && (
        <PointDialog page={page} save={save} pointId={dialog.pointId} place={dialog.place} onSaved={select} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
