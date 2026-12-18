"use client";

// Widok „Kalendarz” historii (CMSport .mcal2): sześć tygodni z przyciskami treningów w kolorach sportów,
// kolumna „Tydzień” z kilometrami biegu, dymek treningu i „+” w każdym dniu. Dni spoza miesiąca są puste.
import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { weekdayOf } from "@/features/calendar/view-range";
import { ItemPopover, type HistoryActions } from "./item-popover";
import { STAN } from "./missed-dialog";
import { monthGrid, sportStatus, type IsoDate, type SportClock, type SportItem } from "./model";
import type { SportDetails } from "./overview-model";
import { DayAddMenu } from "./sport-add-menu";
import { SportGlyph, sportColor } from "./sport-icon";
import { calendarWeek, matchesTabAndQuery, type HistoryFilter } from "./sport-table-model";
import { DAYS, ownSport, ownSports } from "./week-model";

const SIATKA = "grid grid-cols-[repeat(7,minmax(0,1fr))_128px]";

export function MonthCalendar({
  items,
  filter,
  dane,
  clock,
  month,
  recordKeys,
  selectedKey,
  onSelect,
  busy,
  onAdd,
  ...akcje
}: HistoryActions & {
  items: SportItem[];
  // Zakładka i szukanie (reszta filtrów dotyczy tylko listy)
  filter: Pick<HistoryFilter, "tab" | "query">;
  dane: SportDetails;
  clock: SportClock;
  month: string;
  recordKeys: Set<string>;
  // Trening z otwartym dymkiem
  selectedKey: string | null;
  onSelect: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  // „+” w dniu: rodzaj treningu i wybrany dzień
  onAdd: (kind: SportItem["kind"], date: IsoDate) => void;
}) {
  const { profile } = dane;
  const pasujace = items.filter((i) => matchesTabAndQuery(i, filter));
  // Trening z otwartym dymkiem widać także wtedy, gdy zakładka albo szukanie go pomija; do sum nie wchodzi
  const widoczne = items.filter((i) => i.key === selectedKey || matchesTabAndQuery(i, filter));
  const tygodnie = monthGrid(month, profile.weekStart);
  const cel = profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null;
  // „Twój sport”: kolumna tygodnia liczy jego sesje względem celu sesji
  const wlasny = ownSport(profile.tracked);
  const wlasne = ownSports(profile.tracked);
  const siatka = useRef<HTMLDivElement>(null);

  // Dymek otwarty z adresu albo z tabeli: kalendarz jest na dole ekranu, więc przewijamy do treningu
  useEffect(() => {
    if (selectedKey) siatka.current?.querySelector("[aria-expanded=true]")?.scrollIntoView?.({ block: "nearest" });
  }, [selectedKey, month]);

  return (
    <div ref={siatka} data-testid="kalendarz-sportu" className="overflow-x-auto px-4 pb-2">
      <div className="min-w-[760px]">
        <div aria-hidden="true" className={cn(SIATKA, "text-xs leading-4 text-muted-foreground [&>span]:px-2 [&>span]:py-2.5")}>
          {tygodnie[0].map((d) => (
            <span key={d}>{DAYS[weekdayOf(d)]}</span>
          ))}
          <span>Tydzień</span>
        </div>
        {tygodnie.map((dni, w) => {
          const suma = calendarWeek(pasujace, dni[0], month, cel, clock, wlasny ? { names: wlasne, goal: wlasny.goal } : undefined);
          return (
            <div key={dni[0]} className={cn(SIATKA, "border-t border-[#f0f0f2]")}>
              {dni.map((date, d) => {
                const wMiesiacu = date.slice(0, 7) === month;
                const dzien = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
                return (
                  <div key={date} className="group/dzien relative flex min-h-[92px] min-w-0 flex-col gap-1 border-r border-[#f4f4f5] p-1.5">
                    <span
                      className={cn(
                        "grid h-6 w-max min-w-6 place-items-center rounded-md px-1 font-mono text-[12.5px] text-[#52525b] tabular-nums",
                        !wMiesiacu && "text-muted-foreground",
                        date === clock.today && wMiesiacu && "bg-[#18181b] font-semibold text-white",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    {wMiesiacu && <DayAddMenu date={date} day={dzien} future={date > clock.today} column={d} row={w} onAdd={onAdd} />}
                    {wMiesiacu &&
                      widoczne
                        .filter((i) => i.date === date)
                        .map((item) => {
                          const status = sportStatus(item, clock);
                          const { c, bg, ink } = sportColor(item.kind, item.color);
                          // Klik w inny trening najpierw otwiera jego dymek, a dopiero potem zamyka ten: nie ruszamy nowego
                          const zamknij = () => onSelect((k) => (k === item.key ? null : k));
                          return (
                            <Popover key={item.key} open={item.key === selectedKey} onOpenChange={(otwarty) => (otwarty ? onSelect(item.key) : zamknij())}>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  data-trening={item.key}
                                  aria-label={`${item.title}, ${dzien}, ${STAN[status]}`}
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
                                dane={dane}
                                clock={clock}
                                record={recordKeys.has(item.key)}
                                busy={busy}
                                side={d < 5 ? "right" : "left"}
                                align={w < 3 ? "start" : "end"}
                                onClose={zamknij}
                                {...akcje}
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
                  suma.state === "current" && "bg-[#f6faf7]",
                )}
              >
                <span className="text-[11px] leading-[22px] text-muted-foreground">{suma.label}</span>
                <b className={cn("font-mono text-[12.5px] leading-5 font-semibold tabular-nums", suma.state === "future" && "text-muted-foreground")}>{suma.value}</b>
                {suma.bar && (
                  <span aria-hidden="true" className="my-0.5 flex h-1 overflow-hidden rounded-full bg-[#ececef]">
                    <i className="h-full bg-[#c2410c]" style={{ width: `${suma.bar.done}%` }} />
                    <i className="h-full bg-[repeating-linear-gradient(45deg,#c2410c_0_2px,#fbd5bd_2px_4px)]" style={{ width: `${suma.bar.planned}%` }} />
                  </span>
                )}
                <span className="truncate font-mono text-[12.5px] leading-4 text-[#52525b] tabular-nums">{suma.caption}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
