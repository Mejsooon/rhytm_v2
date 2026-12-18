"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { weekdayOf } from "@/features/calendar/view-range";
import { ItemPopover, type HistoryActions } from "./item-popover";
import { STATUS } from "./missed-dialog";
import { monthGrid, sportStatus, type IsoDate, type SportClock, type SportItem } from "./model";
import type { SportDetails } from "./overview-model";
import { DayAddMenu } from "./sport-add-menu";
import { SportGlyph, sportColor } from "./sport-icon";
import { calendarWeek, matchesTabAndQuery, type HistoryFilter } from "./sport-table-model";
import { DAYS, ownSport, ownSports } from "./week-model";

const GRID = "grid grid-cols-[repeat(7,minmax(0,1fr))_128px]";

export function MonthCalendar({
  items,
  filter,
  data: details,
  clock,
  month,
  recordKeys,
  selectedKey,
  onSelect,
  busy,
  onAdd,
  ...actions
}: HistoryActions & {
  items: SportItem[];
  // Tab and search (the other filters concern only the list)
  filter: Pick<HistoryFilter, "tab" | "query">;
  data: SportDetails;
  clock: SportClock;
  month: string;
  recordKeys: Set<string>;
  selectedKey: string | null;
  onSelect: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  const { profile } = details;
  const matching = items.filter((i) => matchesTabAndQuery(i, filter));
  // A workout with an open popover is visible also when the tab or search leaves it out; it does not count in the
  // totals
  const visible = items.filter((i) => i.key === selectedKey || matchesTabAndQuery(i, filter));
  const weeks = monthGrid(month, profile.weekStart);
  const goal = profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null;
  // Own sport: the week column counts its sessions against the session goal
  const own = ownSport(profile.tracked);
  const ownList = ownSports(profile.tracked);
  const grid = useRef<HTMLDivElement>(null);

  // Popover opened from the address or the table: the calendar is at the bottom of the screen, so scroll to the workout
  useEffect(() => {
    if (selectedKey) grid.current?.querySelector("[aria-expanded=true]")?.scrollIntoView?.({ block: "nearest" });
  }, [selectedKey, month]);

  return (
    <div ref={grid} data-testid="sport-calendar" className="overflow-x-auto px-4 pb-2">
      <div className="min-w-[760px]">
        <div aria-hidden="true" className={cn(GRID, "text-xs leading-4 text-muted-foreground [&>span]:px-2 [&>span]:py-2.5")}>
          {weeks[0].map((d) => (
            <span key={d}>{DAYS[weekdayOf(d)]}</span>
          ))}
          <span>Tydzień</span>
        </div>
        {weeks.map((days, w) => {
          const totals = calendarWeek(matching, days[0], month, goal, clock, own ? { names: ownList, goal: own.goal } : undefined);
          return (
            <div key={days[0]} className={cn(GRID, "border-t border-[#f0f0f2]")}>
              {days.map((date, d) => {
                const inMonth = date.slice(0, 7) === month;
                const dayText = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
                return (
                  <div key={date} className="group/day relative flex min-h-[92px] min-w-0 flex-col gap-1 border-r border-[#f4f4f5] p-1.5">
                    <span
                      className={cn(
                        "grid h-6 w-max min-w-6 place-items-center rounded-md px-1 font-mono text-[12.5px] text-[#52525b] tabular-nums",
                        !inMonth && "text-muted-foreground",
                        date === clock.today && inMonth && "bg-[#18181b] font-semibold text-white",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    {inMonth && <DayAddMenu date={date} day={dayText} future={date > clock.today} column={d} row={w} onAdd={onAdd} />}
                    {inMonth &&
                      visible
                        .filter((i) => i.date === date)
                        .map((item) => {
                          const status = sportStatus(item, clock);
                          const { c, bg, ink } = sportColor(item.kind, item.color);
                          // A click on another workout first opens its popover and only then closes this one: leave the
                          // new one alone
                          const close = () => onSelect((k) => (k === item.key ? null : k));
                          return (
                            <Popover key={item.key} open={item.key === selectedKey} onOpenChange={(isOpen) => (isOpen ? onSelect(item.key) : close())}>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  data-workout={item.key}
                                  aria-label={`${item.title}, ${dayText}, ${STATUS[status]}`}
                                  className={cn(
                                    "flex h-6 w-full min-w-0 flex-none cursor-pointer items-center gap-[5px] rounded-[7px] border px-[7px] text-left text-xs font-medium transition-[box-shadow,transform] duration-150 outline-none hover:-translate-y-px hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:shadow-[0_0_0_2px_#18181b] aria-expanded:shadow-[0_0_0_2px_#18181b]",
                                    (status === "live" || status === "toConfirm") && "shadow-[0_0_0_1.5px_#3f7350]",
                                    status === "planned" && "border-dashed",
                                    status === "missed" && "border-dashed border-[#d4d4d8] bg-white text-muted-foreground line-through",
                                  )}
                                  style={
                                    status === "missed"
                                      ? undefined
                                      : {
                                          background: status === "planned" ? "#fff" : bg,
                                          color: ink,
                                          borderColor: `color-mix(in srgb, ${c} ${status === "planned" ? 50 : 25}%, transparent)`,
                                        }
                                  }
                                >
                                  <SportGlyph kind={item.kind} size={11} />
                                  <span className="truncate">{item.title}</span>
                                </button>
                              </PopoverTrigger>
                              <ItemPopover
                                item={item}
                                data={details}
                                clock={clock}
                                record={recordKeys.has(item.key)}
                                busy={busy}
                                side={d < 5 ? "right" : "left"}
                                align={w < 3 ? "start" : "end"}
                                onClose={close}
                                {...actions}
                              />
                            </Popover>
                          );
                        })}
                  </div>
                );
              })}
              <div
                className={cn(
                  "flex min-w-0 flex-col gap-[3px] border-l border-[#f0f0f2] bg-[#fafafa] px-2.5 py-2",
                  totals.state === "current" && "bg-[#f6faf7]",
                )}
              >
                <span className="text-[11px] leading-[22px] text-muted-foreground">{totals.label}</span>
                <b className={cn("font-mono text-[12.5px] leading-5 font-semibold tabular-nums", totals.state === "future" && "text-muted-foreground")}>{totals.value}</b>
                {totals.bar && (
                  <span aria-hidden="true" className="my-0.5 flex h-1 overflow-hidden rounded-full bg-[#ececef]">
                    <i className="h-full bg-[#c2410c]" style={{ width: `${totals.bar.done}%` }} />
                    <i className="h-full bg-[repeating-linear-gradient(45deg,#c2410c_0_2px,#fbd5bd_2px_4px)]" style={{ width: `${totals.bar.planned}%` }} />
                  </span>
                )}
                <span className="truncate font-mono text-[12.5px] leading-4 text-[#52525b] tabular-nums">{totals.caption}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
