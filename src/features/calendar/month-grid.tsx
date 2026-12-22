"use client";

import { CreditCard, Flag, Plus, Table2 } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { refOf } from "@/features/assistant/ref";
import { formatMoney } from "@/features/pages/fields";
import {
  plPlural,
  SPORT_COLOR,
  SPORT_STATUS_LABEL,
  sportItemHref,
  sportStatus,
  type SportItem,
} from "@/features/sport/model";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import { rangeText, type TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import { monthSummary } from "./month-summary";
import { WEEKDAYS, MONTHS_GENITIVE } from "./pl";
import type { Occurrence } from "./occurrences";
import { tint } from "./time-grid";
import { TRIP_COLOR, type SkippedItem, type TripBlock } from "./trip-model";
import { isoWeekNumber, weekdayOf } from "./view-range";

const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const UNCATEGORIZED_COLOR = "#a3a3a3";
const STATUS_LABEL: Record<OccStatus, string> = {
  done: "Zrobione",
  partial: "Częściowo",
  missed: "Niezrobione",
  pending: "Do potwierdzenia",
  running: "Trwa",
  planned: "Zaplanowane",
};

export function MonthGrid({
  days,
  month0,
  occurrences,
  sport = [],
  categories,
  statuses,
  today,
  nowMinutes,
  clock,
  currency = "zł",
  activeEntryKey,
  activeDay,
  onDayClick,
  onEntryClick,
  onMoreClick,
  renewals = [],
  terms = [],
  openRenewalKey = null,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  weekNumbers = false,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
}: {
  days: IsoDate[];
  month0: number;
  occurrences: Occurrence[];
  sport?: SportItem[];
  categories: CategoryRow[];
  statuses: Map<string, TodayBlock>;
  today: IsoDate;
  nowMinutes: number;
  clock: "24" | "12";
  currency?: string;
  activeEntryKey?: string | null;
  activeDay?: IsoDate | null;
  onDayClick: (date: IsoDate, anchor: HTMLElement) => void;
  onEntryClick: (key: string, anchor: HTMLElement) => void;
  onMoreClick?: () => void;
  // The "Numery tygodni" setting
  weekNumbers?: boolean;
  renewals?: RenewalItem[];
  terms?: TermItem[];
  openRenewalKey?: string | null;
  onRenewalClick?: (item: RenewalItem, anchorEl: HTMLElement) => void;
  onTermClick?: (item: TermItem, anchorEl: HTMLElement) => void;
  // The open one uses the same key as a renewal
  pageDates?: PageDate[];
  onPageDateClick?: (item: PageDate, anchorEl: HTMLElement) => void;
  // A click on a workout opens its popover (in the parent); without it the entry is a plain link to /sport
  openSportKey?: string | null;
  onSportClick?: (item: SportItem, e: React.MouseEvent) => void;
  // Trip entries are links to the week; a click (without Ctrl) also opens the entry's popover there
  tripBars?: TripEvent[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (key: string) => void;
}) {
  type Entry =
    | { type: "block"; o: Occurrence; startMin: number }
    | { type: "sport"; i: SportItem; startMin: number }
    | { type: "trip"; tripEntry: TripBlock | SkippedItem; startMin: number };
  const byDay = new Map<IsoDate, Entry[]>();
  for (const o of occurrences) {
    const list = byDay.get(o.date) ?? [];
    list.push({ type: "block", o, startMin: o.startMin });
    byDay.set(o.date, list);
  }
  for (const i of sport) {
    const list = byDay.get(i.date) ?? [];
    list.push({ type: "sport", i, startMin: i.startMin });
    byDay.set(i.date, list);
  }
  for (const tripEntry of [...tripBlocks, ...skipped]) {
    const list = byDay.get(tripEntry.date) ?? [];
    list.push({ type: "trip", tripEntry, startMin: tripEntry.startMin });
    byDay.set(tripEntry.date, list);
  }
  const weekLinkProps = (day: IsoDate, key: string) => ({
    href: `/kalendarz?widok=tydzien&data=${day}`,
    "data-trip-key": key,
    onClick: (e: React.MouseEvent) => {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) onTripClick?.(key);
    },
  });
  for (const list of byDay.values()) {
    list.sort((a, b) => a.startMin - b.startMin);
  }
  const categoryColors = new Map(categories.map((c) => [c.id, c.color]));
  const gridStyle = weekNumbers ? { gridTemplateColumns: "32px repeat(7, minmax(0, 1fr))" } : undefined;
  const todayRow = Math.floor(days.indexOf(today) / 7);
  const timeRange = (start: number, duration: number) => {
    const end = Math.min(start + duration, 1440);
    return `${formatClockTime(Math.floor(start / 60), start % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
  };

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px] rounded-[12px] border border-black/[.07] bg-card shadow-[0_1px_2px_rgba(0,0,0,.05)]">
        <div className="grid grid-cols-7 border-b border-black/[.07]" style={gridStyle}>
          {weekNumbers && <span />}
          {days.slice(0, 7).map((day) => (
            <span
              key={day}
              data-testid="weekday-name"
              className="px-3 py-2.5 text-xs font-medium text-muted-foreground"
            >
              {WEEKDAYS_SHORT[weekdayOf(day)]}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 auto-rows-[minmax(132px,auto)]" style={gridStyle}>
          {days.map((day, i) => {
            const [, m, d] = day.split("-").map(Number);
            const inThisMonth = m - 1 === month0;
            const entries = byDay.get(day) ?? [];
            const dayRenewals = renewals.filter((r) => r.date === day);
            const dayTerms = terms.filter((t) => t.date === day);
            // A trip and a due payment are at the top of the day and count towards the limit like renewals
            const dayTrips = [...tripBars.filter((e) => e.date <= day && e.endDate >= day), ...tripDues.filter((e) => e.date === day)];
            const dayPageDates = pageDates.filter((p) => p.date === day);
            const limit = dayRenewals.length || dayTerms.length || dayPageDates.length || dayTrips.length ? 2 : 3;
            const moreCount = Math.max(0, entries.length - limit) + Math.max(0, dayPageDates.length - 2);
            const shortDate = `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
            const longDate = `${d} ${MONTHS_GENITIVE[m - 1]}`;
            const summary = monthSummary(
              day,
              today,
              entries.flatMap((entry) => (entry.type === "block" ? [statuses.get(entry.o.key)?.status ?? "planned"] : [])),
            );

            return (
              <Fragment key={day}>
              {weekNumbers && i % 7 === 0 && (
                <span
                  data-testid={`week-number-${day}`}
                  className="border-b border-[#f0f0f2] pt-2.5 text-center text-xs text-muted-foreground tabular-nums"
                >
                  {isoWeekNumber(days[i + 3])}
                </span>
              )}
              <div
                data-testid={`cell-${day}`}
                data-day={day}
                data-ask="row"
                data-ask-module="calendar"
                data-ask-label={`${WEEKDAYS[weekdayOf(day)]}, ${longDate}`}
                data-ask-detail={plPlural(entries.length, "wpis", "wpisy", "wpisów")}
                onClick={(e) => {
                  if (
                    e.target instanceof Element &&
                    e.target.closest("button, a")
                  )
                    return;
                  onDayClick(day, e.currentTarget);
                }}
                className={`group relative flex min-w-0 cursor-pointer flex-col gap-[3px] border-b border-[#f0f0f2] px-1.5 pt-1.5 pb-2 ${i % 7 < 6 ? "border-r" : ""} ${!inThisMonth ? "bg-[#fafafa]" : Math.floor(i / 7) === todayRow ? "bg-[#fcfdfc]" : ""} ${i === 35 && !weekNumbers ? "rounded-bl-[14px]" : ""} ${i === 41 ? "rounded-br-[14px]" : ""} ${activeDay === day ? "ring-2 ring-ring ring-inset" : ""}`}
              >
                <Link
                  href={`/kalendarz?widok=dzien&data=${day}`}
                  data-testid={`day-number-${day}`}
                  aria-label={`Pokaż dzień ${longDate}`}
                  onClick={onMoreClick}
                  className={`mb-0.5 grid h-6 min-w-6 place-items-center self-start rounded-full px-1 text-xs font-semibold tabular-nums no-underline outline-none focus-visible:shadow-focus ${
                    day === today
                      ? "bg-[#18181b] text-white"
                      : `hover:bg-[#f4f4f5] ${inThisMonth ? "text-[#18181b]" : "text-muted-foreground"}`
                  }`}
                >
                  {d}
                </Link>
                <button
                  type="button"
                  aria-label={`Nowy wpis ${shortDate}`}
                  onClick={(e) => {
                    const cell =
                      e.currentTarget.closest<HTMLElement>("[data-day]");
                    if (cell) onDayClick(day, cell);
                  }}
                  className="absolute top-1.5 right-1.5 flex size-[22px] after:absolute after:-inset-[3px] cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent text-muted-foreground opacity-0 outline-none group-hover:bg-active group-hover:opacity-100 focus-visible:bg-active focus-visible:opacity-100 focus-visible:shadow-focus"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
                {summary && (
                  <span
                    data-testid={`day-summary-${day}`}
                    title={`Zrobione ${summary.done} z ${summary.total} bloków`}
                    aria-label={`Zrobione ${summary.done} z ${summary.total} bloków`}
                    className={`absolute top-[9px] right-2 font-mono text-xs font-medium tabular-nums ${summary.done === summary.total ? "text-[#2f5239]" : "text-muted-foreground"}`}
                  >
                    {`${summary.done}/${summary.total}`}
                  </span>
                )}
                {dayTrips.map((e) => {
                  const isBar = e.kind === "bar";
                  const color = tint(TRIP_COLOR);
                  return (
                    <Link
                      key={e.key}
                      {...weekLinkProps(day, e.key)}
                      title={e.title}
                      aria-label={isBar ? `Wyjazd ${e.title}, ${longDate}` : `${e.title}, ${longDate}`}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none items-center rounded-[4px] px-2 text-xs font-medium no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={isBar ? { background: TRIP_COLOR, color: "#fff" } : { background: color.background, color: color.text }}
                    >
                      <span className="min-w-0 truncate">
                        {!isBar ? `Zapłać ${e.rows[0].v}` : day === e.date || i === 0 ? `${e.title}, ${rangeText(e.date, e.endDate)}` : e.title}
                      </span>
                    </Link>
                  );
                })}
                {dayTerms.map((t) => {
                  const open = openRenewalKey === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      data-term-key={t.key}
                      aria-expanded={open}
                      aria-haspopup="dialog"
                      title={`Termin kursu ${t.courseTitle} — tylko podgląd`}
                      onClick={(e) => onTermClick?.(t, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#fdf6dc] px-2 text-left text-xs font-medium whitespace-nowrap text-[#7a5a06] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: open ? "0 0 0 2px rgba(122,90,6,.3)" : undefined }}
                    >
                      <Flag size={12} aria-hidden="true" className="flex-none" />
                      <span className={`min-w-0 truncate ${t.done ? "line-through" : ""}`}>{t.name}</span>
                    </button>
                  );
                })}
                {/* At most 2: a table can have many dates on one day */}
                {dayPageDates.slice(0, 2).map((p) => {
                  const open = openRenewalKey === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      data-page-key={p.key}
                      aria-expanded={open}
                      aria-haspopup="dialog"
                      title={p.title}
                      onClick={(e) => onPageDateClick?.(p, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#eef2fd] px-2 text-left text-xs font-medium whitespace-nowrap text-[#2643a8] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: open ? "0 0 0 2px rgba(38,67,168,.3)" : undefined }}
                    >
                      <Table2 size={12} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">{p.title}</span>
                    </button>
                  );
                })}
                {dayRenewals.map((r) => {
                  const open = openRenewalKey === r.key;
                  return (
                    <button
                      key={r.key}
                      type="button"
                      data-renewal-key={r.key}
                      aria-expanded={open}
                      aria-haspopup="dialog"
                      title={`Odnowienie ze strony ${r.pageTitle} — tylko podgląd`}
                      onClick={(e) => onRenewalClick?.(r, e.currentTarget)}
                      className="box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#f4f4f5] px-2 text-left text-xs font-medium whitespace-nowrap text-[#3f3f46] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: open ? "0 0 0 2px rgba(63,63,70,.3)" : undefined }}
                    >
                      <CreditCard size={11} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">
                        {r.title +
                          (r.amount !== null ? ` · ${formatMoney(r.amount)} ${currency}` : "")}
                      </span>
                    </button>
                  );
                })}
                {entries.slice(0, limit).map((entry) => {
                  if (entry.type === "trip") {
                    const tripEntry = entry.tripEntry;
                    const isSkipped = "training" in tripEntry;
                    const baseColor = isSkipped ? (tripEntry.color ?? UNCATEGORIZED_COLOR) : TRIP_COLOR;
                    const color = tint(baseColor);
                    const start = formatClockTime(Math.floor(tripEntry.startMin / 60), tripEntry.startMin % 60, clock);
                    return (
                      <Link
                        key={tripEntry.key}
                        {...weekLinkProps(day, tripEntry.key)}
                        title={`${start} ${tripEntry.title}`}
                        aria-label={`${tripEntry.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${isSkipped ? timeRange(tripEntry.startMin, tripEntry.durationMin) : tripEntry.time}, ${isSkipped ? "Pominięty" : "Wyjazd"}`}
                        className={`box-border flex h-[22px] w-full min-w-0 flex-none items-center gap-1.5 rounded-[4px] px-1.5 text-xs font-medium no-underline outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring${isSkipped ? " opacity-60" : ""}`}
                        style={{ background: isSkipped ? "#fff" : color.background, border: `1px ${isSkipped ? "dashed" : "solid"} ${color.border}`, color: color.text }}
                      >
                        <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: baseColor }} />
                        <span className="flex-none font-mono text-xs font-normal tabular-nums">{start}</span>
                        <span className={`min-w-0 flex-1 truncate${isSkipped ? " line-through" : ""}`}>{tripEntry.title}</span>
                      </Link>
                    );
                  }
                  if (entry.type === "sport") {
                    const i = entry.i;
                    const color = tint(SPORT_COLOR);
                    const workoutStatus = sportStatus(i, { today, nowMin: nowMinutes });
                    const isMissed = workoutStatus === "missed";
                    return (
                      <Link
                        key={i.key}
                        href={sportItemHref(i)}
                        data-sport-key={i.key}
                        aria-haspopup="dialog"
                        aria-expanded={openSportKey === i.key}
                        onClick={(e) => onSportClick?.(i, e)}
                        data-planned={i.planned || undefined}
                        data-status={workoutStatus}
                        title={`${formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)} ${i.title}`}
                        aria-label={`${i.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${timeRange(i.startMin, i.durationMin)}, ${SPORT_STATUS_LABEL[workoutStatus]}, trening`}
                        style={{ border: `1px dashed ${isMissed ? "#a1a1aa" : SPORT_COLOR}`, color: isMissed ? "#52525b" : color.text }}
                        className={`box-border flex h-[22px] w-full min-w-0 flex-none items-center gap-1.5 rounded-[4px] bg-background px-1.5 text-left text-xs font-medium no-underline outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${workoutStatus === "done" || isMissed ? "opacity-[.82]" : ""}`}
                      >
                        {isMissed ? (
                          <span aria-hidden="true" className="flex-none text-xs leading-none font-semibold text-[#b42318]">×</span>
                        ) : (
                          <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: SPORT_COLOR }} />
                        )}
                        <span className="flex-none text-xs font-normal tabular-nums">
                          {formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{i.title}</span>
                      </Link>
                    );
                  }
                  const o = entry.o;
                  const baseColor =
                    (o.categoryId && categoryColors.get(o.categoryId)) ||
                    UNCATEGORIZED_COLOR;
                  const color = tint(baseColor);
                  const isSelected = activeEntryKey === o.key;
                  const status = statuses.get(o.key)?.status ?? "planned";
                  const mark = status === "done" || status === "partial" ? "✓" : status === "missed" ? "×" : null;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      data-occurrence-key={o.key}
                      data-ask="block"
                      data-ask-module="calendar"
                      data-ask-label={o.title}
                      data-ask-detail={`${longDate} ${timeRange(o.startMin, o.durationMin)}`}
                      data-ask-ref={refOf(o.blockId)}
                      data-status={status}
                      aria-expanded={isSelected}
                      title={`${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)} ${o.title}`}
                      aria-label={`${o.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${timeRange(o.startMin, o.durationMin)}, ${STATUS_LABEL[status]}${o.recurring ? ", cykliczny" : ""}`}
                      onClick={(e) => onEntryClick(o.key, e.currentTarget)}
                      // The open popover is a black ring in inline boxShadow, so the focus is an outline with an
                      // offset, which the ring does not cover
                      style={{
                        background: color.background,
                        border: `1px solid ${color.border}`,
                        color: color.text,
                        boxShadow: isSelected ? "0 0 0 2px #18181b" : undefined,
                      }}
                      className={`box-border flex h-[22px] w-full min-w-0 flex-none cursor-pointer items-center gap-1.5 rounded-[4px] px-1.5 text-left text-xs font-medium outline-none transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${status === "done" || status === "partial" ? "opacity-[.82]" : ""}`}
                    >
                      {mark ? (
                        <span aria-hidden="true" className={`w-2.5 flex-none text-center text-xs leading-none font-bold ${status === "partial" ? "text-[#8a6a1f]" : mark === "✓" ? "text-[#2f5239]" : "text-[#b42318]"}`}>
                          {mark}
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="size-[7px] flex-none rounded-full"
                          style={{ background: status === "pending" ? "#e2b93b" : baseColor, boxShadow: status === "pending" ? "0 0 0 2px #fdf4d7" : undefined }}
                        />
                      )}
                      <span className="flex-none font-mono text-xs font-normal tabular-nums">
                        {formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}
                      </span>
                      <span className={`min-w-0 flex-1 truncate ${status === "missed" ? "line-through decoration-[#b42318]/55" : ""}`}>{o.title}</span>
                    </button>
                  );
                })}
                {moreCount > 0 && (
                  <Link
                    href={`/kalendarz?widok=dzien&data=${day}`}
                    onClick={onMoreClick}
                    className="self-start rounded-[6px] px-1.5 text-xs font-medium text-[#52525b] no-underline outline-none hover:bg-[#f4f4f5] hover:text-[#18181b] focus-visible:shadow-focus"
                  >
                    {`+${moreCount} więcej`}
                  </Link>
                )}
              </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
