"use client";

import Link from "next/link";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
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
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import type { TripEvent } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { CategoryRow, PageDate, RenewalItem, TermItem } from "./load-calendar";
import { WEEKDAYS, MONTHS_GENITIVE } from "./pl";
import type { Occurrence } from "./occurrences";
import { TRIP_COLOR, type SkippedItem, type TripBlock } from "./trip-model";
import { weekdayOf } from "./view-range";

const UNCATEGORIZED_COLOR = "#a3a3a3";
const BADGE = {
  green: "bg-[#ecf5ee] text-[#2f5239]",
  amber: "bg-[#fbf3e2] text-[#8a6a1f]",
  red: "bg-[#fdecec] text-[#b42318]",
  yellow: "bg-[#fdf4d7] text-[#7a5a06]",
  gray: "bg-[#f4f4f5] text-[#52525b]",
  workout: "bg-[#fff1e8] text-[#9a3412]",
  renewal: "bg-[#f4f4f5] text-[#3f3f46]",
  trip: "bg-[#e7f1f4] text-[#155e75]",
  skipped: "bg-[#f4f4f5] text-muted-foreground",
};
const STATUS: Record<OccStatus, { name: string; className: string }> = {
  done: { name: "Zrobione", className: BADGE.green },
  partial: { name: "Częściowo", className: BADGE.amber },
  missed: { name: "Niezrobione", className: BADGE.red },
  pending: { name: "Do potwierdzenia", className: BADGE.yellow },
  running: { name: "Trwa", className: BADGE.green },
  planned: { name: "Zaplanowane", className: BADGE.gray },
};
const ROW =
  "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-[8px] border-0 bg-transparent px-2.5 py-[7px] text-left text-sm text-foreground no-underline outline-none hover:bg-[#fafafa] aria-expanded:bg-[#f4f4f5] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring";

export function AgendaView({
  days,
  occurrences,
  sport,
  renewals,
  terms = [],
  categories,
  tasks,
  statuses,
  today,
  nowMinutes,
  clock,
  currency = "zł",
  selectedKey,
  openRenewalKey,
  onBlockClick,
  onRenewalClick,
  onTermClick,
  pageDates = [],
  onPageDateClick,
  openSportKey = null,
  onSportClick,
  tripBars = [],
  tripBlocks = [],
  tripDues = [],
  skipped = [],
  onTripClick,
}: {
  days: IsoDate[];
  occurrences: Occurrence[];
  sport: SportItem[];
  renewals: RenewalItem[];
  terms?: TermItem[];
  categories: CategoryRow[];
  tasks: TaskRow[];
  statuses: Map<string, TodayBlock>;
  today: IsoDate;
  nowMinutes: number;
  clock: "24" | "12";
  currency?: string;
  selectedKey: string | null;
  openRenewalKey: string | null;
  onBlockClick: (key: string, anchor: HTMLElement) => void;
  onRenewalClick: (item: RenewalItem, anchor: HTMLElement) => void;
  onTermClick?: (item: TermItem, anchor: HTMLElement) => void;
  // Pages dates sit between terms and renewals; the open one uses the same key as a renewal
  pageDates?: PageDate[];
  onPageDateClick?: (item: PageDate, anchor: HTMLElement) => void;
  // A click on a workout opens its popover (in the parent); without it the row is a plain link to /sport
  openSportKey?: string | null;
  onSportClick?: (item: SportItem, e: React.MouseEvent) => void;
  tripBars?: TripEvent[];
  tripBlocks?: TripBlock[];
  tripDues?: TripEvent[];
  skipped?: SkippedItem[];
  onTripClick?: (item: { key: string }, anchor: HTMLElement) => void;
}) {
  const timeText = (min: number) =>
    formatClockTime(Math.floor(min / 60), min % 60, clock);
  const sections = days
    .map((day) => ({
      day,
      // The bar key includes the day: one trip has several rows here, and only one of them is open
      dayTrips: [
        ...tripBars.filter((e) => e.date <= day && e.endDate >= day).map((e) => ({ key: `${e.key}|${day}`, title: e.title, state: "Wyjazd" })),
        ...tripDues.filter((e) => e.date === day).map((e) => ({ key: e.key, title: e.title, state: "Płatność" })),
      ],
      dayTerms: terms.filter((t) => t.date === day),
      dayPageDates: pageDates.filter((p) => p.date === day),
      dayRenewals: renewals.filter((r) => r.date === day),
      entries: [
        ...occurrences.filter((o) => o.date === day).map((o) => ({ type: "block" as const, o, startMin: o.startMin })),
        ...sport.filter((i) => i.date === day).map((i) => ({ type: "sport" as const, i, startMin: i.startMin })),
        ...[...tripBlocks, ...skipped].filter((tripEntry) => tripEntry.date === day).map((tripEntry) => ({ type: "trip" as const, tripEntry, startMin: tripEntry.startMin })),
      ].sort((a, b) => a.startMin - b.startMin),
    }));
  const isEmpty = sections.every((s) => s.dayTrips.length === 0 && s.dayTerms.length === 0 && s.dayPageDates.length === 0 && s.dayRenewals.length === 0 && s.entries.length === 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-[12px] border border-black/[.07] bg-card py-2 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
      {isEmpty && (
        <p className="m-0 px-5 py-10 text-center text-sm text-muted-foreground">
          Brak bloków w tym tygodniu. Kliknij „Dodaj blok”, żeby coś zaplanować.
        </p>
      )}
      {sections.map(({ day, dayTrips, dayTerms, dayPageDates, dayRenewals, entries }) => {
        const [y, m, d] = day.split("-").map(Number);
        const isToday = day === today;
        const longDate = `${d} ${MONTHS_GENITIVE[m - 1]}`;
        return (
          <section
            key={day}
            data-testid={`agenda-${day}`}
            data-ask="row"
            data-ask-module="calendar"
            data-ask-label={`${WEEKDAYS[weekdayOf(day)]}, ${longDate}`}
            data-ask-detail={plPlural(entries.length, "wpis", "wpisy", "wpisów")}
            aria-current={isToday ? "date" : undefined}
            className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 border-b border-[#f4f4f5] px-5 py-3 last:border-b-0"
          >
            <div>
              <h3 className={`m-0 font-mono text-xs font-medium tracking-[.07em] uppercase ${isToday ? "text-[#2f5239]" : "text-muted-foreground"}`}>
                {`${WEEKDAYS[weekdayOf(day)]}${isToday ? " · dziś" : ""}`}
              </h3>
              <span className="text-xs text-[#52525b] tabular-nums">
                {`${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`}
              </span>
            </div>
            <div>
              {dayTrips.map((tripEntry) => (
                <button
                  key={tripEntry.key}
                  type="button"
                  data-trip-key={tripEntry.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === tripEntry.key}
                  onClick={(e) => onTripClick?.(tripEntry, e.currentTarget)}
                  className={ROW}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: TRIP_COLOR }} />
                  <b className="min-w-0 flex-1 truncate font-medium">{tripEntry.title}</b>
                  <Badge className={`h-[22px] px-2 ${BADGE.trip}`}>{tripEntry.state}</Badge>
                </button>
              ))}
              {dayTerms.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  data-term-key={t.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === t.key}
                  onClick={(e) => onTermClick?.(t, e.currentTarget)}
                  className={ROW}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">
                    {t.startMin === null ? "cały dzień" : timeText(t.startMin)}
                  </span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#7a5a06]" />
                  <b className={`min-w-0 flex-1 truncate font-medium ${t.done ? "line-through" : ""}`}>{t.name}</b>
                  <Badge className="h-[22px] bg-[#fdf6dc] px-2 text-[#7a5a06]">Termin kursu</Badge>
                </button>
              ))}
              {dayPageDates.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  data-page-key={p.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === p.key}
                  onClick={(e) => onPageDateClick?.(p, e.currentTarget)}
                  className={ROW}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#2643a8]" />
                  <b className="min-w-0 flex-1 truncate font-medium">{p.title}</b>
                  <Badge className="h-[22px] bg-[#eef2fd] px-2 text-[#2643a8]">Data ze Stron</Badge>
                </button>
              ))}
              {dayRenewals.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  data-renewal-key={r.key}
                  aria-haspopup="dialog"
                  aria-expanded={openRenewalKey === r.key}
                  onClick={(e) => onRenewalClick(r, e.currentTarget)}
                  className={ROW}
                >
                  <span className="w-24 flex-none font-mono text-xs text-[#52525b]">cały dzień</span>
                  <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-[#71717a]" />
                  <b className="min-w-0 flex-1 truncate font-medium">
                    {r.title + (r.amount !== null ? ` · ${formatMoney(r.amount)} ${currency}` : "")}
                  </b>
                  <Badge className={`h-[22px] px-2 ${BADGE.renewal}`}>Odnowienie</Badge>
                </button>
              ))}
              {entries.map((entry) => {
                if (entry.type === "trip") {
                  const tripEntry = entry.tripEntry;
                  const isSkipped = "training" in tripEntry;
                  const timeRange = isSkipped ? `${timeText(tripEntry.startMin)}–${timeText(tripEntry.endMin)}` : tripEntry.time;
                  return (
                    <button
                      key={tripEntry.key}
                      type="button"
                      data-trip-key={tripEntry.key}
                      aria-haspopup="dialog"
                      aria-expanded={openRenewalKey === tripEntry.key}
                      aria-label={`${tripEntry.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${timeRange}, ${isSkipped ? "Pominięty" : "Wyjazd"}`}
                      onClick={(e) => onTripClick?.(tripEntry, e.currentTarget)}
                      className={ROW}
                    >
                      <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{timeRange}</span>
                      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: isSkipped ? (tripEntry.color ?? UNCATEGORIZED_COLOR) : TRIP_COLOR }} />
                      <b className={`min-w-0 flex-1 truncate font-medium${isSkipped ? " line-through" : ""}`}>{tripEntry.title}</b>
                      <Badge className={`h-[22px] px-2 ${isSkipped ? BADGE.skipped : BADGE.trip}`}>{isSkipped ? "Pominięty" : "Wyjazd"}</Badge>
                    </button>
                  );
                }
                if (entry.type === "sport") {
                  const i = entry.i;
                  const workoutStatus = sportStatus(i, { today, nowMin: nowMinutes });
                  const timeRange = `${timeText(i.startMin)}–${timeText(Math.min(i.startMin + i.durationMin, 1440))}`;
                  return (
                    <Link
                      key={i.key}
                      href={sportItemHref(i)}
                      data-sport-key={i.key}
                      aria-haspopup="dialog"
                      aria-expanded={openSportKey === i.key}
                      onClick={(e) => onSportClick?.(i, e)}
                      aria-label={`${i.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${timeRange}, ${SPORT_STATUS_LABEL[workoutStatus]}, trening`}
                      className={ROW}
                    >
                      <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{timeRange}</span>
                      <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: SPORT_COLOR }} />
                      <b className="min-w-0 flex-1 truncate font-medium">{i.title}</b>
                      {workoutStatus === "missed" ? (
                        <Badge className={`h-[22px] px-2 ${BADGE.red}`}>Niezrobione</Badge>
                      ) : (
                        <Badge className={`h-[22px] px-2 ${BADGE.workout}`}>Trening</Badge>
                      )}
                    </Link>
                  );
                }
                const o = entry.o;
                const color = categories.find((c) => c.id === o.categoryId)?.color ?? UNCATEGORIZED_COLOR;
                const timeRange = `${timeText(o.startMin)}–${timeText(Math.min(o.startMin + o.durationMin, 1440))}`;
                // The key holds the original date of the occurrence (the block may have been moved)
                const progress = occurrenceProgress(tasks, o.blockId, o.key.slice(o.blockId.length + 1));
                const block = statuses.get(o.key);
                const state = STATUS[block?.status ?? "planned"];
                const doneCount = progress.done + (block?.habitsDone ?? 0);
                const totalCount = progress.total + (block?.habitsTotal ?? 0);
                return (
                  <button
                    key={o.key}
                    type="button"
                    data-occurrence-key={o.key}
                    data-ask="block"
                    data-ask-module="calendar"
                    data-ask-label={o.title}
                    data-ask-detail={`${longDate} ${timeRange}`}
                    data-ask-ref={refOf(o.blockId)}
                    aria-expanded={selectedKey === o.key}
                    aria-label={`${o.title}, ${WEEKDAYS[weekdayOf(day)]} ${longDate} ${timeRange}, ${state.name}${o.recurring ? ", cykliczny" : ""}${totalCount > 0 ? `, ${block?.habitsTotal ? "zadania i nawyki" : "zadania"} ${doneCount}/${totalCount}` : ""}`}
                    onClick={(e) => onBlockClick(o.key, e.currentTarget)}
                    className={ROW}
                  >
                    <span className="w-24 flex-none font-mono text-xs text-[#52525b] tabular-nums">{timeRange}</span>
                    <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: color }} />
                    <b className="min-w-0 flex-1 truncate font-medium">{o.title}</b>
                    {totalCount > 0 && (
                      <span className="flex-none text-xs text-[#52525b] tabular-nums">{`${doneCount}/${totalCount}`}</span>
                    )}
                    <Badge className={`h-[22px] px-2 ${state.className}`}>{state.name}</Badge>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
