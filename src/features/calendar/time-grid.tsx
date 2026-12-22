"use client";

// The grid is the scrolled element itself and fills the height of its parent (the card in calendar-view); the day
// header and the all-day row are sticky at its top. Block positions are wall-clock times (startMin), so they do not
// depend on time zones.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, Check, CreditCard, Flag, Table2, X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { refOf } from "@/features/assistant/ref";
import { useAsk } from "@/features/assistant/ask/ask-provider";
import { formatMoney } from "@/features/pages/fields";
import {
  SPORT_COLOR,
  SPORT_STATUS_LABEL,
  sportItemHref,
  sportStatus,
  type SportItem,
} from "@/features/sport/model";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import type { TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import { layoutDay, nowLine } from "./day-layout";
import type { DragResult } from "./drag";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import type { Occurrence } from "./occurrences";
import { TripBars } from "./trip-bar";
import { TRIP_COLOR, type SkippedItem, type TripBar, type TripBlock } from "./trip-model";
import { useGridDrag } from "./use-grid-drag";
import { weekdayOf } from "./view-range";

const HOUR_HEIGHT = { week: 48, day: 52 };
const UNCATEGORIZED_COLOR = "#a3a3a3";
const INITIAL_SCROLL_HOUR = 7;
const RUNNING_COLOR = "#3f7350";
const SELECTED_COLOR = "#18181b";
const NOW_COLOR = "#d0682a";
const STATUS_LABEL: Record<OccStatus, string> = {
  done: "Zrobione",
  partial: "Częściowo",
  missed: "Niezrobione",
  pending: "Do potwierdzenia",
  running: "Trwa",
  planned: "Zaplanowane",
};

function utcOffset(timeZone: string, day: IsoDate): string {
  return (
    new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(new Date(`${day}T12:00:00Z`))
      .find((c) => c.type === "timeZoneName")?.value ?? ""
  );
}

// Two lines of the title fit from this height, together with the hours
const TWO_LINES = 58;
const titleRow = (height: number) =>
  `flex min-w-0 gap-[5px] text-xs leading-4 font-semibold ${height >= TWO_LINES ? "items-start [&>:not(:last-child)]:mt-1" : "items-center whitespace-nowrap"}`;
const titleText = (height: number) => `min-w-0 ${height >= TWO_LINES ? "line-clamp-2 hyphens-auto [overflow-wrap:anywhere]" : "truncate"}`;

// The category color as `tint` in the mockup: background = 8% of the color on white, border = 26%, text = 55% of the
// color on black
export function tint(hex: string): { background: string; border: string; text: string } {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : UNCATEGORIZED_COLOR.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const mixWhite = (share: number) => `rgb(${rgb.map((c) => Math.round(c + (255 - c) * share)).join(", ")})`;
  return {
    background: mixWhite(0.92),
    border: mixWhite(0.74),
    text: `rgb(${rgb.map((c) => Math.round(c * 0.55)).join(", ")})`,
  };
}

const WEEKDAYS_SHORT = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// For the accessible names of blocks
const askDay = (day: IsoDate) => `${WEEKDAYS_SHORT[weekdayOf(day)]} ${day.slice(8, 10)}.${day.slice(5, 7)}`;
const WEEKDAYS = ["", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];

export function TimeGrid({
  days,
  occurrences,
  sport = [],
  categories,
  statuses,
  clock,
  currency = "zł",
  today,
  nowMinutes,
  variant,
  selectedKey,
  activeSlot,
  onSlotAnchor,
  onSlotClick,
  onBlockClick,
  onRangeDrag,
  onBlockDrag,
  renewals = [],
  terms = [],
  openRenewalKey = null,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  timeZone,
  blockMin = 60,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
  onTripDrag,
}: {
  days: IsoDate[];
  occurrences: Occurrence[];
  sport?: SportItem[];
  categories: CategoryRow[];
  statuses: Map<string, TodayBlock>;
  clock: "24" | "12";
  currency?: string;
  today: IsoDate;
  nowMinutes: number;
  variant: "week" | "day";
  // The occurrence with an open popover
  selectedKey?: string | null;
  // The slot of the open "Nowy wpis" popover: its ghost stays there when the mouse moves
  activeSlot?: { date: IsoDate; startMin: number } | null;
  // The ghost of the active slot is the anchor of the "Nowy wpis" popover
  onSlotAnchor?: (el: HTMLElement | null) => void;
  onSlotClick: (date: IsoDate, startMin: number) => void;
  onBlockClick: (key: string, anchorEl: HTMLElement) => void;
  onRangeDrag?: (range: DragResult) => void;
  onBlockDrag?: (occurrence: Occurrence, result: DragResult) => void;
  renewals?: RenewalItem[];
  // Independent of the layer; the open one uses the same key as a renewal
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
  timeZone?: string;
  blockMin?: number;
  // The open popover is given by openRenewalKey
  tripBars?: TripBar[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (item: TripEvent | SkippedItem, anchorEl: HTMLElement) => void;
  // The parent decides whether to refuse
  onTripDrag?: (event: TripBlock, result: DragResult) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const askOn = useAsk()?.on ?? false;
  const hourHeight = HOUR_HEIGHT[variant];
  const gridHeight = 24 * hourHeight;
  const gridColumns = `64px repeat(${days.length}, minmax(0, 1fr))`;
  const todayLine = days.includes(today)
    ? nowLine({ date: today, minutes: nowMinutes }, today)
    : null;
  const [hoverSlot, setHoverSlot] = useState<{
    date: IsoDate;
    startMin: number;
  } | null>(null);
  const { preview, startDrag, suppressClick } = useGridDrag({
    scroller,
    hourHeight,
    onRange: onRangeDrag,
    onBlock: (entry: Occurrence | TripBlock, result) => ("blockId" in entry ? onBlockDrag?.(entry, result) : onTripDrag?.(entry, result)),
  });

  // Blocks enter (pop with a delay) only after the first mount of the grid. A block mounted later (dropped in another
  // column, Undo, a series split) appears at once. The flag goes off only after the animation: removing the class
  // halfway would cut the entrance.
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setEntering(false), 1500);
    return () => window.clearTimeout(id);
  }, []);
  const enteringClass = entering
    ? " animate-in fade-in-0 zoom-in-96 fill-mode-both duration-[450ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:animate-none"
    : "";

  // On mount: to the running block in today's column, otherwise to 07:00 or an earlier trip entry (a departure at
  // dawn). The landing of an overnight flight does not pull the view to the start of the day.
  useEffect(() => {
    const runningBlock = occurrences.find(
      (o) =>
        o.date === today &&
        o.startMin <= nowMinutes &&
        nowMinutes < o.startMin + o.durationMin,
    );
    const scrollToMin =
      runningBlock && days.includes(today) ? runningBlock.startMin : Math.min(INITIAL_SCROLL_HOUR * 60, ...tripBlocks.filter((b) => b.part !== "second" && days.includes(b.date)).map((b) => b.startMin));
    if (scroller.current) {
      scroller.current.scrollTop = Math.max(0, (scrollToMin / 60) * hourHeight);
      // The e2e tests wait for this scroll: a click or a drag before it would hit another hour
      scroller.current.dataset.ready = "true";
    }
    // Only on mount and when the days or the variant change, not every minute
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join(","), variant]);

  const halfHourAt = (e: React.MouseEvent<HTMLElement>) =>
    Math.max(
      0,
      Math.min(
        47,
        Math.floor(
          (e.clientY - e.currentTarget.getBoundingClientRect().top) /
            (hourHeight / 2),
        ),
      ),
    );

  const hours = Array.from({ length: 24 }, (_, h) => h);

  const hourLines = `repeating-linear-gradient(to bottom, #ececef 0 1px, transparent 1px ${hourHeight}px, rgba(0,0,0,.04) ${hourHeight}px ${hourHeight + 1}px, transparent ${hourHeight + 1}px ${2 * hourHeight}px)`;

  return (
    <div
      ref={scroller}
      data-testid="grid-scroll"
      className={`min-h-0 min-w-0 flex-1 overflow-auto${preview ? " select-none" : ""}`}
      style={
        preview
          ? {
              cursor:
                preview.kind === "resize"
                  ? "ns-resize"
                  : preview.kind === "move"
                    ? "grabbing"
                    : "crosshair",
            }
          : undefined
      }
    >
      <div className={variant === "week" ? "min-w-[760px]" : ""}>
        <div className="sticky top-0 z-20 bg-card">
          <div className="grid" style={{ gridTemplateColumns: gridColumns }}>
            <div className="flex items-end justify-end border-b border-black/[.07] px-2 pb-1.5 font-mono text-xs text-muted-foreground">
              {timeZone && utcOffset(timeZone, days[0])}
            </div>
            {days.map((day) => {
              const isToday = day === today;
              return (
                <div
                  key={day}
                  data-testid={`day-header-${day}`}
                  className={`flex h-[52px] items-center justify-center gap-1.5 border-b border-l border-black/[.07] font-mono text-xs tracking-[.06em] uppercase ${isToday ? "font-medium text-foreground" : "text-muted-foreground"}`}
                >
                  <span>{WEEKDAYS_SHORT[weekdayOf(day)]}</span>
                  <span
                    data-today={isToday || undefined}
                    className={`grid h-[30px] min-w-[30px] place-items-center rounded-[6px] px-[5px] text-sm font-semibold tracking-normal tabular-nums ${isToday ? "bg-[#18181b] text-white" : "text-foreground"}`}
                  >
                    {Number(day.split("-")[2])}
                  </span>
                </div>
              );
            })}
          </div>
          <TripBars bars={tripBars} columns={gridColumns} openKey={openRenewalKey} onClick={onTripClick} />
          {/* Above 5 entries the cell scrolls (half of the sixth is visible), so that the sticky row does not cover the grid */}
          <div className="grid" style={{ gridTemplateColumns: gridColumns }}>
            <div className="flex items-center justify-end border-b border-black/[.07] px-2 text-right font-mono text-xs leading-[1.2] tracking-[.06em] text-muted-foreground uppercase">
              dzień
            </div>
            {days.map((day) => (
              <div
                key={day}
                data-testid={`all-day-${day}`}
                className="flex max-h-[152px] min-h-[34px] min-w-0 flex-col gap-[3px] overflow-y-auto border-b border-l border-b-black/[.07] border-l-[#f0f0f2] p-1 [&>*]:flex-none"
              >
                {tripDues
                  .filter((e) => e.date === day)
                  .map((e) => (
                    <button
                      key={e.key}
                      type="button"
                      data-trip-key={e.key}
                      aria-expanded={openRenewalKey === e.key}
                      aria-haspopup="dialog"
                      title={e.title}
                      aria-label={e.title}
                      onClick={(ev) => onTripClick?.(e, ev.currentTarget)}
                      className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-[4px] border-0 px-2 text-left text-xs font-medium whitespace-nowrap outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-expanded:shadow-[0_0_0_2px_rgba(14,116,144,.3)]"
                      style={{ background: tint(TRIP_COLOR).background, color: tint(TRIP_COLOR).text }}
                    >
                      <span className="min-w-0 truncate">{`Zapłać ${e.rows[0].v}`}</span>
                    </button>
                  ))}
                {terms
                  .filter((t) => t.date === day)
                  .map((t) => {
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
                        className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#fdf6dc] px-2 text-left text-xs font-medium whitespace-nowrap text-[#7a5a06] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{ boxShadow: open ? "0 0 0 2px rgba(122,90,6,.3)" : undefined }}
                      >
                        <Flag size={12} aria-hidden="true" className="flex-none" />
                        <span className={`min-w-0 truncate ${t.done ? "line-through" : ""}`}>{t.name}</span>
                      </button>
                    );
                  })}
                {pageDates.filter((p) => p.date === day).map((p) => {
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
                      className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#eef2fd] px-2 text-left text-xs font-medium whitespace-nowrap text-[#2643a8] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      style={{ boxShadow: open ? "0 0 0 2px rgba(38,67,168,.3)" : undefined }}
                    >
                      <Table2 size={12} aria-hidden="true" className="flex-none" />
                      <span className="min-w-0 truncate">{p.title}</span>
                    </button>
                  );
                })}
                {renewals
                  .filter((r) => r.date === day)
                  .map((r) => {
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
                        className="box-border flex h-6 w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[4px] border-0 bg-[#f4f4f5] px-2 text-left text-xs font-medium whitespace-nowrap text-[#3f3f46] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{ boxShadow: open ? "0 0 0 2px rgba(63,63,70,.3)" : undefined }}
                      >
                        <CreditCard size={12} aria-hidden="true" className="flex-none" />
                        <span className="min-w-0 truncate">
                          {r.title +
                            (r.amount !== null ? ` · ${formatMoney(r.amount)} ${currency}` : "")}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>

        <div className="grid" style={{ gridTemplateColumns: gridColumns }}>
          <div className="relative">
            {hours.map((h) => (
              <div
                key={h}
                className="box-border -translate-y-[7px] px-2 text-right font-mono text-xs text-muted-foreground tabular-nums"
                style={{ height: hourHeight }}
              >
                {/* Midnight has no label (it touches the header). In the 12h mode formatClockTime would give "5:00 PM" instead of "5 PM". */}
                {h === 0
                  ? ""
                  : clock === "12"
                    ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`
                    : formatClockTime(h, 0, "24")}
              </div>
            ))}
            {todayLine !== null && (
              <span
                data-testid="now-label"
                className="pointer-events-none absolute right-1.5 z-[4] -translate-y-1/2 bg-card px-0.5 font-mono text-xs font-medium tabular-nums"
                style={{ top: (todayLine / 60) * hourHeight, color: "#b54708" }}
              >
                {formatClockTime(Math.floor(todayLine / 60), todayLine % 60, clock)}
              </span>
            )}
          </div>

          {days.map((day, dayIndex) => {
            const dayBlocks = occurrences.filter((o) => o.date === day);
            const dayWorkouts = sport.filter((i) => i.date === day);
            const dayTripEntries = [...tripBlocks.filter((e) => e.date === day), ...skipped.filter((s) => s.date === day)];
            const layout = layoutDay([...dayBlocks, ...dayWorkouts, ...dayTripEntries]);
            const line = day === today ? todayLine : null;
            const pastHeight =
              day < today
                ? gridHeight
                : day === today
                  ? (nowMinutes / 60) * hourHeight
                  : 0;
            const ghost = preview || askOn
              ? null
              : activeSlot?.date === day
                ? activeSlot
                : hoverSlot?.date === day
                  ? hoverSlot
                  : null;
            const isActiveSlot = ghost !== null && ghost === activeSlot;
            return (
              <div
                key={day}
                data-testid={`column-${day}`}
                data-column={day}
                className="relative cursor-pointer border-l border-[#f0f0f2]"
                style={{
                  height: gridHeight,
                  backgroundImage: hourLines,
                  backgroundColor: day === today ? "#fcfdfc" : undefined,
                }}
                // A click right after a drag opens no popover and selects no slot
                onClickCapture={suppressClick}
                onPointerDown={(e) => {
                  // Dragging on an empty place creates a range; blocks and buttons have their own gestures
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-resize-handle]",
                    )
                  )
                    return;
                  startDrag(e, "create");
                }}
                onClick={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-resize-handle]",
                    )
                  )
                    return;
                  onSlotClick(day, halfHourAt(e) * 30);
                }}
                onMouseMove={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      "button,a,[role=dialog],[data-resize-handle]",
                    )
                  ) {
                    if (hoverSlot) setHoverSlot(null);
                    return;
                  }
                  const startMin = halfHourAt(e) * 30;
                  if (
                    hoverSlot?.date !== day ||
                    hoverSlot.startMin !== startMin
                  ) {
                    setHoverSlot({ date: day, startMin });
                  }
                }}
                onMouseLeave={() => setHoverSlot(null)}
              >
                {askOn &&
                  Array.from({ length: 24 }, (_, hour) =>
                    day < today || (day === today && hour < Math.floor(nowMinutes / 60)) ? null : (
                      <div
                        key={hour}
                        data-ask="free"
                        data-ask-module="calendar"
                        data-ask-label="Wolne"
                        data-ask-detail={`${askDay(day)}, ${String(hour).padStart(2, "0")}:00`}
                        className="absolute right-0 left-0"
                        style={{ top: hour * hourHeight, height: hourHeight }}
                      />
                    ),
                  )}
                {pastHeight > 0 && (
                  <div
                    data-testid={`past-${day}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 right-0 left-0"
                    style={{
                      height: pastHeight,
                      background:
                        "repeating-linear-gradient(135deg, rgba(0,0,0,.018) 0 6px, transparent 6px 12px)",
                    }}
                  />
                )}

                {line !== null && (
                  <div
                    data-testid="now-line"
                    className="pointer-events-none absolute right-0 left-0 border-t-2"
                    style={{ top: (line / 60) * hourHeight, borderColor: NOW_COLOR }}
                  >
                    <span
                      className="absolute -top-[6px] -left-[5px] size-2.5 rounded-full"
                      style={{ background: NOW_COLOR }}
                    />
                  </div>
                )}

                {ghost && (
                  <div
                    ref={isActiveSlot ? onSlotAnchor : undefined}
                    aria-hidden="true"
                    className={`pointer-events-none absolute box-border border border-dashed font-medium text-soft-foreground tabular-nums ${variant === "week" ? "right-1 left-1 rounded-[6px] px-2 py-1 text-xs" : "right-1 left-1 rounded-[6px] px-3 py-[7px] text-[13px]"} ${isActiveSlot ? "border-black/[.45] bg-black/[.04]" : "border-black/[.24] bg-black/[.02]"}`}
                    style={{
                      top:
                        (ghost.startMin / 60) * hourHeight +
                        1,
                      height: (blockMin / 60) * hourHeight - 3,
                    }}
                  >
                    {`+ ${formatClockTime(Math.floor(ghost.startMin / 60), ghost.startMin % 60, clock)}–${formatClockTime(Math.floor(Math.min(ghost.startMin + blockMin, 1440) / 60), Math.min(ghost.startMin + blockMin, 1440) % 60, clock)}`}
                  </div>
                )}

                {preview?.date === day && (
                  <div
                    data-testid="drag-preview"
                    aria-hidden="true"
                    className={`pointer-events-none absolute z-10 box-border overflow-hidden border border-dashed border-black/[.45] bg-black/[.04] font-medium text-soft-foreground tabular-nums ${variant === "week" ? "right-1 left-1 rounded-[6px] px-2 py-1 text-xs" : "right-1 left-1 rounded-[6px] px-3 py-[7px] text-[13px]"}`}
                    style={{
                      top:
                        (preview.startMin / 60) * hourHeight +
                        1,
                      height:
                        (preview.durationMin / 60) * hourHeight -
                        3,
                    }}
                  >
                    {`${preview.kind === "create" ? "Nowy blok · " : ""}${formatClockTime(Math.floor(preview.startMin / 60), preview.startMin % 60, clock)}–${formatClockTime(Math.floor((preview.startMin + preview.durationMin) / 60), (preview.startMin + preview.durationMin) % 60, clock)}`}
                  </div>
                )}

                <div className="absolute inset-0">
                  {dayBlocks.map((o, blockIndex) => {
                    const placement = layout.find((item) => item.key === o.key);
                    const column = placement?.col ?? 0;
                    const columnCount = placement?.cols ?? 1;
                    const category = categories.find(
                      (c) => c.id === o.categoryId,
                    );
                    const color = tint(category?.color ?? UNCATEGORIZED_COLOR);
                    // A block does not go past the bottom edge of the grid
                    const duration = Math.min(o.durationMin, 1440 - o.startMin);
                    const end = o.startMin + duration;
                    const timeRange = `${formatClockTime(Math.floor(o.startMin / 60), o.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
                    // Without the 3 px gap: below 34 px one line with the title, from 40 px the times under it
                    const height = (duration / 60) * hourHeight - 3;
                    const compact = height < 34;
                    // A block shorter than 30 min has no top and bottom border, so that the line of text fits
                    const tight = duration < 30;
                    const isSelected = selectedKey === o.key;
                    // The key is `blockId:original date`
                    const status = statuses.get(o.key)?.status ?? "planned";
                    const isDone = status === "done";
                    const isRunning = status === "running";
                    const dimmed =
                      isDone || status === "missed" || status === "partial";
                    return (
                      <div
                        key={o.key}
                        data-testid={`block-${o.key}`}
                        data-ask="block"
                        data-ask-module="calendar"
                        data-ask-label={o.title}
                        data-ask-detail={`${askDay(day)} ${timeRange}${statuses.get(o.key)?.tasksTotal ? ` · ${statuses.get(o.key)!.tasksDone} z ${statuses.get(o.key)!.tasksTotal} zadań` : ""}`}
                        data-ask-ref={refOf(o.blockId)}
                        data-entering={entering || undefined}
                        className={`absolute box-border px-1 focus-within:z-[2]${enteringClass} ${isSelected ? "z-[1]" : ""}${compact ? "" : " pt-px pb-0.5"}${preview?.key === o.key ? " opacity-40" : ""}`}
                        style={{
                          top: (o.startMin / 60) * hourHeight,
                          height: (duration / 60) * hourHeight,
                          left: `${(column / columnCount) * 100}%`,
                          width: `${100 / columnCount}%`,
                          animationDelay: entering
                            ? `${dayIndex * 40 + blockIndex * 30}ms`
                            : undefined,
                        }}
                      >
                        <button
                          type="button"
                          data-occurrence-key={o.key}
                          data-status={status}
                          onClick={(e) => onBlockClick(o.key, e.currentTarget)}
                          // A move below 4 px stays a plain click
                          onPointerDown={(e) =>
                            startDrag(e, "move", { occurrence: o })
                          }
                          title={`${o.title} ${timeRange}`}
                          aria-label={`${o.title}, ${WEEKDAYS[weekdayOf(day)]} ${timeRange}, ${STATUS_LABEL[status]}${o.recurring ? ", cykliczny" : ""}`}
                          // The focus is an outline with an offset, which the inline boxShadow of the selection cannot
                          // cover
                          className={`box-border flex h-full w-full cursor-pointer flex-col items-stretch gap-px overflow-hidden rounded-[6px] px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${compact ? "justify-center py-0" : "py-[5px]"}${dimmed ? " opacity-[.82]" : ""}`}
                          style={{
                            background: color.background,
                            border: `1px solid ${color.border}`,
                            color: color.text,
                            ...(tight
                              ? { borderTopWidth: 0, borderBottomWidth: 0 }
                              : {}),
                            boxShadow: isSelected
                              ? `0 0 0 2px ${SELECTED_COLOR}`
                              : isRunning
                                ? `0 0 0 2px ${RUNNING_COLOR}`
                                : undefined,
                          }}
                        >
                          <span className={titleRow(height)}>
                            {isRunning && (
                              <span
                                aria-hidden="true"
                                className="size-[7px] flex-none rounded-full"
                                style={{ background: RUNNING_COLOR }}
                              />
                            )}
                            {isDone && (
                              <Check
                                size={11}
                                strokeWidth={3}
                                aria-hidden="true"
                                className="flex-none"
                              />
                            )}
                            {status === "missed" && (
                              <X
                                size={11}
                                strokeWidth={3}
                                color="#b42318"
                                aria-hidden="true"
                                className="flex-none"
                              />
                            )}
                            {status === "pending" && (
                              <span
                                aria-hidden="true"
                                className="size-[7px] flex-none rounded-full bg-[#e2b93b]"
                              />
                            )}
                            <span className={titleText(height)}>{o.title}</span>
                          </span>
                          {height >= 40 && (
                            <span className="block truncate font-mono text-xs leading-[14px] tabular-nums">
                              {timeRange}
                            </span>
                          )}
                        </button>
                        {/* Only for blocks ≥ 30 min, so that shorter ones can be clicked and grabbed; the keyboard uses editing in the popover */}
                        {duration >= 30 && (
                          <div
                            data-testid={`resize-handle-${o.key}`}
                            data-resize-handle
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startDrag(e, "resize", { occurrence: o })
                            }
                            className="absolute right-1 bottom-0 left-1 h-1.5 cursor-ns-resize"
                          />
                        )}
                      </div>
                    );
                  })}
                  {dayWorkouts.map((i, workoutIndex) => {
                    const placement = layout.find((item) => item.key === i.key);
                    const column = placement?.col ?? 0;
                    const columnCount = placement?.cols ?? 1;
                    const duration = Math.min(i.durationMin, 1440 - i.startMin);
                    const end = i.startMin + duration;
                    const timeRange = `${formatClockTime(Math.floor(i.startMin / 60), i.startMin % 60, clock)}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
                    const height = (duration / 60) * hourHeight - 3;
                    const compact = height < 34;
                    const tight = duration < 30;
                    const color = tint(SPORT_COLOR);
                    const workoutStatus = sportStatus(i, { today, nowMin: nowMinutes });
                    const isMissed = workoutStatus === "missed";
                    return (
                      <div
                        key={i.key}
                        data-testid={`sport-${i.key}`}
                        className={`absolute box-border px-1${enteringClass}${compact ? "" : " pt-px pb-0.5"}`}
                        style={{
                          top: (i.startMin / 60) * hourHeight,
                          height: (duration / 60) * hourHeight,
                          left: `${(column / columnCount) * 100}%`,
                          width: `${100 / columnCount}%`,
                          animationDelay: entering
                            ? `${dayIndex * 40 + (dayBlocks.length + workoutIndex) * 30}ms`
                            : undefined,
                        }}
                      >
                        {/* A link, not a button: the column does not start a drag on it, and a click opens the workout popover */}
                        <Link
                          href={sportItemHref(i)}
                          data-sport-key={i.key}
                          aria-haspopup="dialog"
                          aria-expanded={openSportKey === i.key}
                          onClick={(e) => onSportClick?.(i, e)}
                          data-planned={i.planned || undefined}
                          data-status={workoutStatus}
                          draggable={false}
                          title={`${i.title} ${timeRange}`}
                          aria-label={`${i.title}, ${WEEKDAYS[weekdayOf(day)]} ${timeRange}, ${SPORT_STATUS_LABEL[workoutStatus]}, trening`}
                          className={`box-border flex h-full w-full flex-col items-stretch gap-px overflow-hidden rounded-[6px] bg-background px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${compact ? "justify-center py-0" : "py-[5px]"}${workoutStatus === "done" || isMissed ? " opacity-[.82]" : ""}`}
                          style={{
                            border: `1px dashed ${isMissed ? "#a1a1aa" : SPORT_COLOR}`,
                            color: isMissed ? "#52525b" : color.text,
                            ...(tight
                              ? { borderTopWidth: 0, borderBottomWidth: 0 }
                              : {}),
                          }}
                        >
                          <span className={titleRow(height)}>
                            {isMissed ? (
                              <X size={11} strokeWidth={3} color="#b42318" aria-hidden="true" className="flex-none" />
                            ) : (
                              <Activity size={11} strokeWidth={2.5} aria-hidden="true" className="flex-none" />
                            )}
                            <span className={titleText(height)}>{i.title}</span>
                          </span>
                          {height >= 40 && (
                            <span className="block truncate font-mono text-xs leading-[14px] tabular-nums">
                              {timeRange}
                            </span>
                          )}
                        </Link>
                      </div>
                    );
                  })}
                  {dayTripEntries.map((tripEntry, tripIndex) => {
                    const placement = layout.find((item) => item.key === tripEntry.key);
                    const columnCount = placement?.cols ?? 1;
                    const isSkipped = "training" in tripEntry;
                    const isPoint = !isSkipped && tripEntry.kind === "point";
                    const baseColor = isSkipped ? (tripEntry.color ?? UNCATEGORIZED_COLOR) : TRIP_COLOR;
                    const color = tint(baseColor);
                    const duration = tripEntry.durationMin;
                    const timeRange = isSkipped
                      ? `${formatClockTime(Math.floor(tripEntry.startMin / 60), tripEntry.startMin % 60, clock)}–${formatClockTime(Math.floor(tripEntry.endMin / 60), tripEntry.endMin % 60, clock)}`
                      : tripEntry.time;
                    const height = (duration / 60) * hourHeight - 3;
                    const compact = height < 34;
                    const tight = duration < 30;
                    return (
                      <div
                        key={tripEntry.key}
                        data-testid={`trip-${tripEntry.key}`}
                        className={`absolute box-border px-1 focus-within:z-[2]${enteringClass}${compact ? "" : " pt-px pb-0.5"}${preview?.key === tripEntry.key ? " opacity-40" : ""}`}
                        style={{
                          top: (tripEntry.startMin / 60) * hourHeight,
                          height: (duration / 60) * hourHeight,
                          left: `${((placement?.col ?? 0) / columnCount) * 100}%`,
                          width: `${100 / columnCount}%`,
                          animationDelay: entering
                            ? `${dayIndex * 40 + (dayBlocks.length + dayWorkouts.length + tripIndex) * 30}ms`
                            : undefined,
                        }}
                      >
                        <button
                          type="button"
                          data-trip-key={tripEntry.key}
                          aria-haspopup="dialog"
                          aria-expanded={openRenewalKey === tripEntry.key}
                          onClick={(e) => onTripClick?.(tripEntry, e.currentTarget)}
                          // A skipped item cannot be dragged, and a gesture over it does not select a range
                          onPointerDown={isSkipped ? undefined : (e) => startDrag(e, "move", { occurrence: tripEntry })}
                          title={`${tripEntry.title} ${timeRange}`}
                          aria-label={`${tripEntry.title}, ${WEEKDAYS[weekdayOf(day)]} ${timeRange}, ${isSkipped ? "Pominięty" : "Wyjazd"}`}
                          className={`box-border flex h-full w-full cursor-pointer flex-col items-stretch gap-px overflow-hidden rounded-[6px] px-2 text-left outline-none transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(16,24,40,.1)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${compact ? "justify-center py-0" : "py-[5px]"}${isSkipped ? " opacity-60" : ""}`}
                          style={{
                            background: isSkipped ? "#fff" : color.background,
                            border: `1px ${isSkipped ? "dashed" : "solid"} ${isSkipped && tripEntry.training ? baseColor : color.border}`,
                            color: color.text,
                            ...(tight ? { borderTopWidth: 0, borderBottomWidth: 0 } : {}),
                            ...(isSkipped ? {} : { borderLeftWidth: 3 }),
                            boxShadow: openRenewalKey === tripEntry.key ? `0 0 0 2px ${SELECTED_COLOR}` : undefined,
                          }}
                        >
                          <span className="flex min-w-0 items-center gap-[5px] text-xs leading-4 font-semibold whitespace-nowrap">
                            {isSkipped && tripEntry.training && <Activity size={11} strokeWidth={2.5} aria-hidden="true" className="flex-none" />}
                            <span className={`min-w-0 truncate${isSkipped ? " line-through" : ""}`}>{tripEntry.title}</span>
                          </span>
                          {height >= 40 && (
                            <span className="block truncate font-mono text-xs leading-[14px] tabular-nums">
                              {timeRange}
                            </span>
                          )}
                        </button>
                        {isPoint && duration >= 30 && (
                          <div
                            data-testid={`resize-handle-${tripEntry.key}`}
                            data-resize-handle
                            aria-hidden="true"
                            title="Przeciągnij, żeby zmienić długość"
                            onPointerDown={(e) => startDrag(e, "resize", { occurrence: tripEntry })}
                            className="absolute right-1 bottom-0 left-1 h-[7px] cursor-ns-resize"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
