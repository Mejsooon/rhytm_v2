"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";
import Link from "next/link";
import { Bed, Calendar, CarFront, ChevronDown, Footprints, Landmark, Pencil, Plane, Plus, Route, TrainFront, Utensils, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { parseAmount } from "@/features/money/model";
import { FERR } from "@/features/sport/sport-dialog";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { calendarCount, dayColor, dayPoints, dayRoute, dayText, kmText, legText, parseTime, placeKey, pointNumbers, stayRows, timeText, tripBudget, tripDays, tripMoney, TRAVEL_NAME, tzShift, withStays, type PlanRow, type PointKind, type RouteLeg, type StayRow, type Trip, type TripPage } from "./model";
import { TRAVELS, type Travel } from "./routes";
import { ENTRANCE, FOOT } from "./trip-ui";
import { useRowFocus } from "./use-row-focus";
import type { useTripSave } from "./use-trip-save";

export const KIND_ICON: Record<PointKind, LucideIcon> = { air: Plane, bed: Bed, see: Landmark, food: Utensils, transit: TrainFront };
const TRAVEL_ICON: Record<Travel, LucideIcon> = { walk: Footprints, car: CarFront, straight: Route };
export const SUFFIX = "pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-xs text-muted-foreground not-italic";

export type PointDraft = { title: string; start: string; end: string; cost: string };
export const EMPTY_DRAFT: PointDraft = { title: "", start: "", end: "", cost: "" };
export type PointCheck =
  | { ok: true; title: string; startMin: number | null; endMin: number | null; cost: number }
  | { ok: false; field: keyof PointDraft; message: string };
// Midnight at the end of the day ("24:00") can come from a drag in the calendar
const parseEnd = (t: string) => (/^24([:.,\s]?00)?$/.test(t.trim()) ? 1440 : parseTime(t));
export function checkPoint(d: PointDraft): PointCheck {
  const fail = (field: keyof PointDraft, message: string): PointCheck => ({ ok: false, field, message });
  const title = d.title.trim();
  const startMin = parseTime(d.start);
  const endMin = parseEnd(d.end);
  const cost = d.cost.trim() ? parseAmount(d.cost) : 0;
  if (startMin === undefined) return fail("start", "Godzina 00:00–23:59, np. 930 albo 9:30.");
  if (endMin === undefined || (endMin !== null && (startMin === null || endMin <= startMin))) return fail("end", "„Do” musi być po godzinie startu, np. 11:30.");
  if (!title) return fail("title", "Wpisz, co planujesz.");
  if (cost === null || cost < 0) return fail("cost", "Koszt w złotych, np. 80 albo 12,50.");
  return { ok: true, title, startMin, endMin, cost };
}

// A flight from a booking is not a point of the plan
export function rowsText(rows: PlanRow[]): string {
  const pointCount = rows.filter((r) => r.point).length;
  const flightCount = rows.length - pointCount;
  return [pointCount && plPlural(pointCount, "punkt", "punkty", "punktów"), flightCount && (flightCount === 1 ? "lot" : plPlural(flightCount, "lot", "loty", "lotów"))].filter(Boolean).join(" · ");
}

const ICON_BUTTON = "grid size-7 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-[#a1a1aa] outline-none group-hover/row:text-[#52525b] hover:bg-[#f4f4f5] focus-visible:text-[#52525b] focus-visible:shadow-focus";
const CALENDAR_BUTTON =
  "grid size-7 cursor-pointer place-items-center rounded-[4px] border border-[#3f7350] bg-[#3f7350] p-0 text-white outline-none focus-visible:shadow-focus aria-disabled:cursor-not-allowed aria-disabled:border-[#ececef] aria-disabled:bg-[#f6f6f5] aria-disabled:text-[#b4b4b8]";
// Next to "Kolacja: Time Out Market" the place "Time Out Market" says nothing new
const saysPlace = (title: string, place: string) => title.toLowerCase().includes(place.toLowerCase());

// Changing the day moves the typed fields, and they come back after a failed save
export type Adding = { day: number; draft: PointDraft };

const rowClass = (clock: "12" | "24", isOnMap: boolean, isLit: boolean) =>
  cn(
    "group/row grid h-[46px] items-center gap-3 rounded-[6px] pr-1.5 pl-2.5 transition-colors hover:bg-[#fafaf8]",
    clock === "12" ? "grid-cols-[136px_22px_minmax(0,1fr)_100px_28px_28px_28px]" : "grid-cols-[96px_22px_minmax(0,1fr)_100px_28px_28px_28px]",
    isOnMap && "cursor-pointer",
    isOnMap && isLit && "bg-[#f3f6f8] shadow-[inset_3px_0_0_var(--c)] hover:bg-[#f3f6f8]",
  );

function StayLine({
  row,
  trip,
  clock,
  isLit,
  isSelected,
  onSelect,
  onHover,
  onEdit,
  onAddress,
}: {
  row: StayRow;
  trip: Trip;
  clock: "12" | "24";
  isLit: boolean;
  isSelected: boolean;
  // Missing when the stay is not on the map
  onSelect?: () => void;
  onHover?: (isOver: boolean) => void;
  onEdit: () => void;
  onAddress: () => void;
}) {
  const { booking, isMain, startMin } = row;
  const title = `${row.out ? "Wymeldowanie" : "Zameldowanie"}: ${row.name}`;
  const address = isMain ? trip.stayAddress : (booking?.details ?? "");
  const inCalendar = trip.inCalendar && booking !== null && booking.inCalendar && startMin !== null;
  const calendarLabel = inCalendar ? `W Kalendarzu: ${title}` : `Nie ma w Kalendarzu: ${title}. ${booking ? "Dodasz w edycji rezerwacji" : "Dodasz przez rezerwację noclegu"}`;
  return (
    <div onClick={onSelect} onMouseEnter={onHover && (() => onHover(true))} onMouseLeave={onHover && (() => onHover(false))} className={rowClass(clock, onSelect !== undefined, isLit)}>
      <span className="font-mono text-[13px] whitespace-nowrap">{startMin === null ? "—" : timeText(startMin, clock)}</span>
      <span className="grid size-5 place-items-center rounded-[4px] bg-[#18181b] text-white">
        <Bed aria-hidden="true" className="size-3" strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <Bed aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
        {onSelect ? (
          <button type="button" title={title} aria-pressed={isSelected} className="min-w-0 cursor-pointer truncate rounded-[3px] border-0 bg-transparent p-0 text-left font-medium outline-none focus-visible:shadow-focus">
            {title}
          </button>
        ) : (
          <b title={title} className="min-w-0 truncate font-medium">
            {title}
          </b>
        )}
        {address && (
          <small title={address} className="min-w-10 shrink-[10] truncate text-[13px] text-muted-foreground">
            {address}
          </small>
        )}
        {isMain && !trip.stayAt && (
          <>
            <small className="flex-none text-[13px] text-muted-foreground">{address ? "nie ma na mapie" : "bez adresu"}</small>
            <button
              type="button"
              aria-label={`${address ? "Popraw" : "Dodaj"} adres: ${title}`}
              className="cursor-pointer rounded-[3px] border-0 bg-transparent p-0 text-[13px] font-medium whitespace-nowrap text-[#2f5239] outline-none hover:underline focus-visible:shadow-focus"
              onClick={onAddress}
            >
              {address ? "Popraw adres" : "Dodaj adres"}
            </button>
          </>
        )}
      </span>
      <span className="text-right font-mono text-[13px] whitespace-nowrap text-muted-foreground">{booking ? "w rezerwacji" : "Brak kwoty"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={inCalendar}
        aria-label={calendarLabel}
        title={calendarLabel}
        aria-disabled={!inCalendar}
        className={CALENDAR_BUTTON}
        onClick={(e) => {
          e.stopPropagation();
          if (inCalendar) toast("Ten nocleg jest w Kalendarzu z rezerwacji. Wyłączysz go tam.");
        }}
      >
        <Calendar aria-hidden="true" className="size-3" strokeWidth={2.2} />
      </button>
      <button
        type="button"
        aria-label={`Edytuj ${booking ? "rezerwację" : "nocleg"}: ${title}`}
        title="Edytuj"
        className={cn(ICON_BUTTON, "hover:text-[#18181b]!")}
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
      >
        <Pencil aria-hidden="true" className="size-[13px]" />
      </button>
    </div>
  );
}

export function DayPlan({
  page,
  save,
  shown,
  onAllDays,
  selected,
  hovered,
  onSelect,
  onHover,
  adding,
  onAdding,
  onPoint,
  onBooking,
  onStay,
}: {
  page: TripPage;
  save: ReturnType<typeof useTripSave>;
  // The day chosen on the map; null = all days
  shown: number | null;
  onAllDays: () => void;
  // placeKey values
  selected: string | null;
  hovered: string | null;
  onSelect: (key: string, day: number) => void;
  onHover: (key: string | null) => void;
  adding: Adding | null;
  onAdding: Dispatch<SetStateAction<Adding | null>>;
  // place: straight to the choice of a place
  onPoint: (pointId: string, place?: boolean) => void;
  onBooking: (bookingId: string) => void;
  // The stay and its address are edited with the trip
  onStay: () => void;
}) {
  const { data, currency, clock, timezone } = page;
  const { trip } = data;
  const days = tripDays(trip);
  // The day with an open form stays, so the typed text does not vanish
  const visibleDays = days.filter(({ day }) => shown === null || day === shown || day === adding?.day);
  const blockCount = calendarCount(data, page);
  const shift = tzShift(trip, timezone);

  const focusAfterDelete = useRowFocus();
  const openForm = (day: number) => onAdding((a) => ({ day, draft: a?.draft ?? EMPTY_DRAFT }));
  // Is any form open when the server answers
  const formOpen = useRef(false);
  useEffect(() => {
    formOpen.current = adding !== null && adding.day <= days.length;
  });

  function close(day: number) {
    onAdding(null);
    // The form can stand in a day hidden by the choice on the map, which disappears with it
    setTimeout(() => (document.getElementById(`add-${day}`) ?? document.getElementById("dp-all"))?.focus({ preventScroll: true }));
  }
  function addPoint(day: number, draft: PointDraft, p: Extract<PointCheck, { ok: true }>) {
    const { title, startMin, endMin, cost } = p;
    const id = crypto.randomUUID();
    close(day);
    onSelect(id, day);
    void save
      .savePoint(
        { id, day, startMin, endMin, title, cost, inCalendar: false, place: "", address: "", at: null, kind: "see", atStay: false },
        `Dodano „${title}” do dnia ${day}${cost ? ` · +${tripMoney(cost, currency)} do budżetu` : ""}`,
      )
      .then((ok) => {
        if (ok) return;
        if (!formOpen.current) return onAdding({ day, draft });
        // We do not clear a newer form, so the failed point stays in the message
        const { start, end, cost } = draft;
        toast.error(`Nie zapisano punktu: Dzień ${day} · ${[[start, end].filter(Boolean).join("–"), title, cost && `${cost} ${currency}`].filter(Boolean).join(" · ")}`, { duration: 20000 });
      });
  }
  function removeFromCalendar(r: PlanRow, date: string) {
    if (r.flight) return toast("Ten lot jest w Kalendarzu z rezerwacji. Wyłączysz go tam.");
    const when = `${date.slice(8)}.${date.slice(5, 7)} ${timeText(r.startMin!, clock)}–${timeText(r.endMin!, clock)}`;
    void save.setPointCalendar(r.point!.id, false, `Usunięto z Kalendarza: ${r.title} · ${when}`);
  }

  return (
    <SectionCard
      id="tp-plan"
      num="03"
      name="Plan dni"
      meta={shown === null ? plPlural(days.length, "dzień", "dni", "dni") : `dzień ${shown} · ${dayText(days[shown - 1].date)}`}
      side={
        <span className="flex flex-none items-center gap-4">
          <span className="kk-12 inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="size-2.5 rounded-[2px] bg-[#3f7350]" />w Kalendarzu
          </span>
          {shown !== null && (
            <Button id="dp-all" variant="outline" className="-my-1.5 h-8 border-black/10 bg-white px-3 text-[13px] hover:bg-[#f6f6f6]" onClick={onAllDays}>
              Pokaż wszystkie dni
            </Button>
          )}
        </span>
      }
      className={cn("scroll-mt-4 [animation-delay:120ms]", SECTION_LOW_HEADING, ENTRANCE)}
    >
      <div className="flex flex-col pt-3 pb-4">
        {visibleDays.map(({ day, date }, i) => {
          const rows = dayPoints(data, day, timezone);
          const stays = stayRows(data, day);
          const numbers = pointNumbers(data, day);
          const dayCost = rows.reduce((a, r) => a + (r.point?.cost ?? 0), 0);
          const { km, legs } = dayRoute(data, day);
          const isOpen = adding?.day === day;
          return (
            <div key={day} role="group" aria-label={`Dzień ${day}, ${dayText(date)}`} className="relative pr-6 pb-1.5 pl-[60px]" style={{ "--c": dayColor(day) } as CSSProperties}>
              {visibleDays.length > 1 && <i aria-hidden="true" className={cn("absolute left-[35px] w-px bg-black/10", i === 0 ? "top-[22px] bottom-0" : i === visibleDays.length - 1 ? "top-0 h-[22px]" : "inset-y-0")} />}
              <div className="flex h-11 items-center gap-2.5 whitespace-nowrap">
                <span aria-hidden="true" className="absolute top-[11px] left-6 grid size-[22px] place-items-center rounded-[4px] bg-[var(--c)] font-mono text-xs font-semibold text-white shadow-[0_0_0_3px_#fff]">
                  {day}
                </span>
                <b className="text-[15px] font-semibold">{`Dzień ${day}`}</b>
                <span className="font-mono text-[13px] text-muted-foreground">{dayText(date)}</span>
                <span className="ml-auto truncate font-mono text-[13px] text-muted-foreground">
                  {rows.length ? [rowsText(rows), dayCost ? tripMoney(dayCost, currency) : "bez kosztów", km && `≈ ${kmText(km)}`].filter(Boolean).join(" · ") : stays.length ? "nocleg" : "pusty"}
                </span>
                {rows.length > 0 && (
                  <Button id={`add-${day}`} variant="ghost" aria-label={`Dodaj punkt: Dzień ${day}`} className="h-8 gap-1.5 px-3 text-[13px] has-[>svg]:px-3" onClick={() => openForm(day)}>
                    <Plus aria-hidden="true" className="size-[13px]" />
                    punkt
                  </Button>
                )}
              </div>

              {withStays(rows, stays).map((r) => {
                if ("out" in r) {
                  const place = r.isMain && trip.stayAt ? "bed" : null;
                  return (
                    <StayLine
                      key={r.key}
                      row={r}
                      trip={trip}
                      clock={clock}
                      isLit={place !== null && (place === selected || place === hovered)}
                      isSelected={place !== null && place === selected}
                      onSelect={place === null ? undefined : () => onSelect(place, day)}
                      onHover={place === null ? undefined : (isOver) => onHover(isOver ? place : null)}
                      onEdit={() => (r.booking ? onBooking(r.booking.id) : onStay())}
                      onAddress={onStay}
                    />
                  );
                }
                const { point: p, flight } = r;
                const place = p && placeKey(trip, p);
                const isStay = place === "bed";
                const Icon = flight ? Plane : isStay ? Bed : KIND_ICON[p!.kind];
                const isSelected = place !== null && place === selected;
                const inCalendar = trip.inCalendar && r.startMin !== null && (flight ?? p!).inCalendar;
                const calendarLabel = inCalendar
                  ? `W Kalendarzu: ${r.title}`
                  : !trip.inCalendar
                    ? `Nie ma w Kalendarzu: ${r.title}. Wyjazd nie trafia do Kalendarza, włączysz to w Edytuj`
                    : `Nie ma w Kalendarzu: ${r.title}. Dodasz w edycji ${flight ? "rezerwacji" : "punktu"}`;
                const placeName = flight ? "" : isStay ? trip.stay || "Nocleg" : p!.place;
                const leg = p && legs.find((l) => l.pointId === p.id);
                return (
                  <Fragment key={r.key}>
                  {leg && <Leg leg={leg} title={r.title} wide={clock === "12"} onTravel={(travel) => void save.setTravel([p.id], travel, `${TRAVEL_NAME[travel]} do: ${r.title}`)} />}
                  <div
                    // A click anywhere in the row selects the point; the keyboard uses the button with the name
                    onClick={place === null ? undefined : () => onSelect(place, day)}
                    onMouseEnter={place === null ? undefined : () => onHover(place)}
                    onMouseLeave={place === null ? undefined : () => onHover(null)}
                    className={rowClass(clock, place !== null, isSelected || place === hovered)}
                  >
                    <span className="font-mono text-[13px] whitespace-nowrap">
                      {r.startMin === null ? "—" : `${timeText(r.startMin, clock)}${!r.guessedEnd && r.endMin !== null ? `–${timeText(r.endMin, clock)}` : ""}`}
                    </span>
                    <span className={cn("grid size-5 place-items-center rounded-[4px] font-mono text-xs leading-none font-semibold text-white", isStay ? "bg-[#18181b]" : "bg-[var(--c)]")}>
                      {flight ? <Plane aria-hidden="true" className="size-3" /> : isStay ? <Bed aria-hidden="true" className="size-3" strokeWidth={2.2} /> : numbers.get(p!.id)}
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
                      {p ? (
                        <button type="button" title={r.title} aria-pressed={isSelected} className="min-w-0 cursor-pointer truncate rounded-[3px] border-0 bg-transparent p-0 text-left font-medium outline-none focus-visible:shadow-focus">
                          {r.title}
                        </button>
                      ) : (
                        <b title={r.title} className="max-w-full min-w-0 shrink-0 truncate font-medium">
                          {r.title}
                        </b>
                      )}
                      {flight ? (
                        <small className="min-w-10 shrink-[10] truncate text-[13px] text-muted-foreground">{[flight.number, `${flight.from.city} → ${flight.to.city}`, flight.endDate > flight.date && "ląduje następnego dnia"].filter(Boolean).join(" · ")}</small>
                      ) : isStay || p!.at ? (
                        placeName && !saysPlace(r.title, placeName) && <small className="min-w-10 shrink-[10] truncate text-[13px] text-muted-foreground">{placeName}</small>
                      ) : (
                        <>
                          <small className="flex-none text-[13px] text-muted-foreground">bez adresu</small>
                          <button
                            type="button"
                            aria-label={`Dodaj miejsce: ${r.title}`}
                            className="cursor-pointer rounded-[3px] border-0 bg-transparent p-0 text-[13px] font-medium whitespace-nowrap text-[#2f5239] outline-none hover:underline focus-visible:shadow-focus"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPoint(p!.id, true);
                            }}
                          >
                            Dodaj miejsce
                          </button>
                        </>
                      )}
                    </span>
                    <span className={cn("text-right font-mono text-[13px] whitespace-nowrap", !p?.cost && "text-muted-foreground")}>{flight ? "w rezerwacji" : p!.cost ? tripMoney(p!.cost, currency) : "Brak kwoty"}</span>
                    {/* Adding asks for hours, so it happens in the dialog; here the button only shows the state and removes */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={inCalendar}
                      aria-label={calendarLabel}
                      title={calendarLabel}
                      // Not `disabled`: focus stays here after removing, and the hint can be reached by keyboard
                      aria-disabled={!inCalendar}
                      className={CALENDAR_BUTTON}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (inCalendar) removeFromCalendar(r, date);
                      }}
                    >
                      <Calendar aria-hidden="true" className="size-3" strokeWidth={2.2} />
                    </button>
                    <button
                      type="button"
                      aria-label={flight ? `Edytuj rezerwację: ${r.title}` : `Edytuj: ${r.title}`}
                      title="Edytuj"
                      className={cn(ICON_BUTTON, "hover:text-[#18181b]!")}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (flight) onBooking(flight.bookingId);
                        else onPoint(p!.id);
                      }}
                    >
                      <Pencil aria-hidden="true" className="size-[13px]" />
                    </button>
                    {p && (
                      <button
                        type="button"
                        data-remove={day}
                        aria-label={`Usuń: ${r.title}`}
                        title="Usuń"
                        className={cn(ICON_BUTTON, "hover:text-[#b42318]!")}
                        onClick={(e) => {
                          e.stopPropagation();
                          focusAfterDelete(e.currentTarget, `#tp-plan [data-remove="${day}"]`, `add-${day}`);
                          void save.deletePoint(p.id, `Usunięto „${p.title}”`);
                        }}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                      </button>
                    )}
                  </div>
                  </Fragment>
                );
              })}

              {!rows.length && !isOpen && (
                <div className="flex h-12 items-center justify-between gap-3 rounded-[6px] border border-dashed border-black/[.14] pr-2 pl-3.5 text-[13px] text-muted-foreground">
                  <span className="truncate">{stays.length ? "Poza noclegiem nic jeszcze nie zaplanowane" : "Pusty dzień · nic jeszcze nie zaplanowane"}</span>
                  <Button
                    id={`add-${day}`}
                    variant="outline"
                    aria-label={`Dodaj plan dnia: Dzień ${day}`}
                    className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-[13px] text-[#18181b] hover:bg-[#f6f6f6] has-[>svg]:px-3"
                    onClick={() => openForm(day)}
                  >
                    <Plus aria-hidden="true" className="size-[13px]" />
                    Dodaj plan dnia
                  </Button>
                </div>
              )}
              {isOpen && <AddPoint day={day} draft={adding.draft} onDraft={(draft) => onAdding({ day, draft })} currency={currency} bed={trip.stayAt !== null} onAdd={(p) => addPoint(day, adding.draft, p)} onCancel={() => close(day)} />}
            </div>
          );
        })}
      </div>

      <p className={cn(FOOT, "justify-between")}>
        <span>
          plan <b className="font-medium text-[#18181b]">{tripMoney(tripBudget(data).plan, currency)}</b>
          {trip.inCalendar ? ` · ${plPlural(blockCount, "blok", "bloki", "bloków")} w Kalendarzu, godziny lokalne${shift ? ` (${trip.title} ${shift})` : ""}` : " · wyjazd nie trafia do Kalendarza, włączysz to w Edytuj"}
        </span>
        <Link
          href={`/kalendarz?widok=tydzien&data=${trip.start}`}
          className="flex-none rounded-sm font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
        >
          Kalendarz →
        </Link>
      </p>
    </SectionCard>
  );
}

function Leg({ leg, title, wide, onTravel }: { leg: RouteLeg; title: string; wide: boolean; onTravel: (t: Travel) => void }) {
  const Icon = TRAVEL_ICON[leg.travel];
  return (
    <div className={cn("flex h-6 items-center", wide ? "pl-[152px]" : "pl-[112px]")}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Dojazd do: ${title}. ${legText(leg)}. Zmień sposób`}
          className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[4px] border-0 bg-transparent px-1.5 font-mono text-xs text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:shadow-focus"
        >
          <Icon aria-hidden="true" className="size-3 flex-none" />
          {legText(leg)}
          <ChevronDown aria-hidden="true" className="size-3 flex-none" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-auto">
          <DropdownMenuRadioGroup value={leg.travel} onValueChange={(v) => onTravel(v as Travel)}>
            {TRAVELS.map((t) => (
              <DropdownMenuRadioItem key={t} value={t}>
                {TRAVEL_NAME[t]}
                {t === "straight" && <span className="text-muted-foreground">pociąg, metro, prom</span>}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function AddPoint({ day, draft, onDraft, currency, bed, onAdd, onCancel }: { day: number; draft: PointDraft; onDraft: (d: PointDraft) => void; currency: string; bed: boolean; onAdd: (p: Extract<PointCheck, { ok: true }>) => void; onCancel: () => void }) {
  const [error, setError] = useState<Extract<PointCheck, { ok: false }> | null>(null);
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
    form.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  function submit() {
    const checked = checkPoint(draft);
    if (checked.ok) onAdd(checked);
    else {
      setError(checked);
      document.getElementById(`dp-${checked.field}`)?.focus();
    }
  }
  const fieldProps = (k: keyof PointDraft, label: string) => ({
    id: `dp-${k}`,
    "aria-label": `Dzień ${day}: ${label}`,
    "aria-invalid": error?.field === k,
    "aria-describedby": error?.field === k ? "dp-error" : undefined,
    value: draft[k],
    onChange: (e: { target: { value: string } }) => onDraft({ ...draft, [k]: e.target.value }),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      } else if (e.key === "Escape") onCancel();
    },
  });
  const FIELD = "h-8 rounded-[6px] border-black/10 px-2.5 text-[13.5px]";
  return (
    <div ref={form} className="scroll-my-20">
      <div className="mt-1.5 grid grid-cols-[72px_72px_minmax(0,1fr)_96px_auto_auto] items-center gap-2">
        <Input {...fieldProps("start", "godzina")} inputMode="numeric" placeholder="09:30" autoComplete="off" className={cn(FIELD, "font-mono")} />
        <Input {...fieldProps("end", "do godziny")} inputMode="numeric" placeholder="do" autoComplete="off" className={cn(FIELD, "font-mono")} />
        <Input {...fieldProps("title", "nowy punkt planu")} placeholder="Co i gdzie, np. Oceanarium" maxLength={120} autoComplete="off" className={FIELD} />
        <span className="relative">
          <Input {...fieldProps("cost", `koszt w ${currency}`)} inputMode="decimal" placeholder="0" autoComplete="off" className={cn(FIELD, "pr-8")} />
          <i className={SUFFIX}>{currency}</i>
        </span>
        <Button className="h-[30px] px-2.5 text-[13px] shadow-none" onClick={submit}>
          Dodaj
        </Button>
        <Button variant="ghost" className="h-[30px] px-2.5 text-[13px]" onClick={onCancel}>
          Anuluj
        </Button>
      </div>
      {error && (
        <p id="dp-error" role="alert" className={cn(FERR, "mt-1.5")}>
          {error.message}
        </p>
      )}
      <span className="mt-1.5 mb-1 block font-mono text-xs leading-4 text-muted-foreground">{`930 → 09:30 · bez „do” blok w Kalendarzu trwa godzinę${bed ? " · punkt bez adresu stanie przy noclegu" : ""}`}</span>
    </div>
  );
}
