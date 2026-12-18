"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { Ellipsis } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { FOOTER } from "@/features/food/plate";
import { LINK } from "@/features/learn/courses-side";
import { HEADER, PANEL } from "@/features/projects/portfolio-side";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { amountText, laneText, nightsText, onAxis, shortTerm, termText, weekdaysText, yearAxis, type SplitTrips } from "./list-model";
import { dayText, tripMoney, whenText, type TripSummary } from "./model";

export const TILE = "grid size-8 flex-none place-items-center rounded-[6px] bg-(--tc) font-mono text-[11px] font-semibold tracking-[.04em] text-white";
export type TripTab = "up" | "past" | "all";

const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-[52px] border-t border-black/[.07] px-3 py-0 group-first/row:border-t-0 first:pl-6 last:pr-6 last:pl-0";
const NUMBER = "block truncate font-mono text-[12.5px] leading-5 font-normal tabular-nums";
const CAPTION = "block truncate text-xs leading-4 text-muted-foreground";
const monthText = (d: string) => `${MONTHS_GENITIVE[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

export function TripsTable({
  split,
  today,
  currency,
  tab,
  onTab,
  selected,
  onPick,
  onSelect,
  onDelete,
  onAdd,
}: {
  split: SplitTrips;
  today: string;
  currency: string;
  tab: TripTab;
  onTab: (t: TripTab) => void;
  selected: string | null;
  // Selects the trip and shows the tab it is in
  onPick: (t: TripSummary) => void;
  onSelect: (t: TripSummary) => void;
  onDelete: (t: TripSummary) => void;
  onAdd: () => void;
}) {
  const { all, up, past } = split;
  const rows = tab === "up" ? up : tab === "past" ? [...past].reverse() : all;
  const axis = yearAxis(today);

  return (
    <section aria-labelledby="tr-t" className={cn(PANEL, "min-w-0 [animation-delay:120ms]")}>
      <div className={HEADER}>
        <span id="tr-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Wyjazdy</b>
          {` · ${rows.length}`}
        </span>
        <Tabs value={tab} onValueChange={(v) => onTab(v as TripTab)}>
          <TabsList aria-label="Które wyjazdy" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {(
              [
                ["up", "Nadchodzące", up.length],
                ["past", "Minione", past.length],
                ["all", "Wszystkie", all.length],
              ] as const
            ).map(([k, label, n]) => (
              <TabsTrigger
                key={k}
                value={k}
                aria-controls="tr-list"
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {`${label} `}
                <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{n}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div role="group" aria-label={`Oś wyjazdów od ${monthText(axis.from)} do ${monthText(axis.last)}`} className="relative flex flex-col gap-1 border-b border-black/[.07] px-6 pt-3 pb-3.5">
        <div aria-hidden="true" className="relative mb-0.5 h-[22px] border-b border-black/[.07]">
          {axis.months.map((m) => (
            <span
              key={m.label}
              style={{ left: `${m.left}%` }}
              className={cn("absolute top-0 h-[22px] border-l border-black/[.07] pl-1.5 font-mono text-[11px] leading-4 tracking-[.04em] whitespace-nowrap uppercase", m.january ? "text-[#18181b]" : "text-muted-foreground")}
            >
              {m.label}
            </span>
          ))}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-3 bottom-3.5 z-1">
          <i className="absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-[#d0682a]" style={{ left: `${axis.pct(today)}%` }}>
            <b className="absolute top-[3px] left-1 bg-white px-0.5 font-mono text-[11px] leading-3 font-medium text-[#b54708]">dziś</b>
          </i>
        </div>
        {onAxis(all, axis).map((t) => {
          const [from, to] = [axis.pct(t.trip.start), axis.pct(t.trip.end)];
          return (
            <button
              key={t.trip.id}
              type="button"
              aria-pressed={selected === t.trip.id}
              aria-label={`Wybierz wyjazd: ${t.trip.title}, ${termText(t)}`}
              title={laneText(t)}
              onClick={() => onPick(t)}
              className={cn(
                "relative block h-6 w-full cursor-pointer rounded-[4px] border-0 bg-white p-0 text-left outline-none hover:bg-[#fafaf8] focus-visible:shadow-focus aria-pressed:bg-[#f4f4f3]",
                t.state === "past" ? "text-muted-foreground" : "text-[#18181b]",
              )}
            >
              <i className={cn("absolute top-[7px] h-2.5 rounded-[2px]", t.state === "past" && "opacity-80")} style={{ left: `${from}%`, width: `max(8px, ${to - from}%)`, background: t.trip.color }} />
              <span
                className="absolute top-0.5 z-2 truncate rounded-[3px] bg-inherit px-1 text-[12.5px] leading-5"
                style={to > 70 ? { right: `calc(${100 - from}% + 8px)`, maxWidth: `calc(${from}% - 8px)` } : { left: `calc(${to}% + 14px)`, maxWidth: `calc(${100 - to}% - 14px)` }}
              >
                {laneText(t)}
              </span>
            </button>
          );
        })}
      </div>

      <div id="tr-list" role="tabpanel" aria-labelledby="tr-t" className="overflow-x-auto">
        {rows.length > 0 ? (
          <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Wyjazd
                </th>
                <th scope="col" className={cn(TH, "w-[124px] min-[1600px]:w-[180px]")}>
                  Termin
                </th>
                <th scope="col" className={cn(TH, "w-[52px] text-right min-[1600px]:w-[80px]")}>
                  Noce
                </th>
                <th scope="col" className={cn(TH, "w-[64px] text-right min-[1600px]:w-[96px]")}>
                  Osoby
                </th>
                <th scope="col" className={cn(TH, "w-[134px] min-[1600px]:w-[22%]")}>
                  {`Budżet, ${currency}`}
                </th>
                <th scope="col" title="Do opłacenia" className={cn(TH, "w-[84px] text-right min-[1600px]:w-[120px]")}>
                  Do opł.
                </th>
                <th scope="col" className={cn(TH, "w-[108px] min-[1600px]:w-[150px]")}>
                  Do wyjazdu
                </th>
                <th scope="col" className={cn(TH, "w-[52px] pl-0")}>
                  <span className="sr-only">Menu</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const { trip, money } = t;
                const isSelected = selected === trip.id;
                return (
                  // A click on the row selects the trip on the map; the keyboard uses the list next to the map
                  <tr
                    key={trip.id}
                    onClick={() => onSelect(t)}
                    style={{ "--tc": trip.color } as CSSProperties}
                    className={cn("group/row cursor-pointer", isSelected ? "bg-[#f7f7f5]" : "hover:bg-[#fcfcfb]")}
                  >
                    <td className={cn(TD, isSelected && "shadow-[inset_3px_0_0_var(--tc)]")}>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn(TILE, t.state === "past" && "opacity-85")}>{t.code}</span>
                        <span className="flex min-w-0 flex-col">
                          <Link
                            href={`/podroze/${trip.id}`}
                            title={`Otwórz wyjazd: ${trip.title}`}
                            onClick={(e) => e.stopPropagation()}
                            className="truncate rounded-sm leading-5 font-medium text-[#18181b] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
                          >
                            {trip.title}
                          </Link>
                          <small className={CAPTION}>{trip.country || "—"}</small>
                        </span>
                      </div>
                    </td>
                    <td className={TD}>
                      <b title={termText(t)} className={NUMBER}>{shortTerm(t)}</b>
                      <small className={CAPTION}>{weekdaysText(trip.start, trip.end)}</small>
                    </td>
                    <td className={TD}>
                      <span className={cn(NUMBER, "text-right")}>{t.nights}</span>
                    </td>
                    <td className={TD}>
                      <span className={cn(NUMBER, "text-right")}>{trip.people}</span>
                    </td>
                    <td className={TD}>
                      <span aria-hidden="true" className="mb-1.5 block h-2 overflow-hidden rounded-full bg-black/[.06]">
                        <i className="block h-full rounded-full bg-(--tc)" style={{ width: `${Math.max(0, Math.min(100, (money.total / trip.budget) * 100))}%` }} />
                      </span>
                      <b title={`${amountText(money.total)} / ${amountText(trip.budget)}`} className={cn(NUMBER, "text-xs leading-5")}>
                        {`${amountText(money.total)} `}
                        <em className="text-muted-foreground not-italic">{`/ ${amountText(trip.budget)}`}</em>
                      </b>
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <b className={NUMBER}>{t.bookings.length ? tripMoney(money.due, currency) : "—"}</b>
                      <small className={cn(CAPTION, "font-mono text-[11px]")}>{t.bookings.length ? `${t.bookings.length} rezerw.` : "brak"}</small>
                    </td>
                    <td className={TD}>
                      <span className={cn(NUMBER, t.state === "past" ? "text-muted-foreground" : "font-medium")}>{whenText(trip, today)}</span>
                      <small className={CAPTION}>
                        {t.state === "soon" ? dayText(trip.start) : t.state === "now" ? "w trakcie" : `${plPlural(-t.daysTo - t.nights, "dzień", "dni", "dni")} temu`}
                      </small>
                    </td>
                    <td className={TD} onClick={(e) => e.stopPropagation()}>
                      <span className="flex justify-end">
                        {/* modal={false}: a modal menu would block the delete dialog opened from it */}
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button data-remove={trip.id} variant="ghost" size="icon-sm" aria-label={`Więcej: ${trip.title}`} className="rounded-md text-[#18181b]">
                              <Ellipsis aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[200px]")}>
                            <DropdownMenuItem asChild className={MENU_ITEM}>
                              <Link href={`/podroze/${trip.id}`}>Otwórz wyjazd</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild className={MENU_ITEM}>
                              <Link href={`/kalendarz?widok=tydzien&data=${trip.start}`}>Pokaż w Kalendarzu</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onDelete(t)}>
                              Usuń wyjazd
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="m-0 px-6 py-7 text-center text-[13px] leading-5 text-muted-foreground">Brak wyjazdów w tym widoku.</p>
        )}
      </div>
      <p className={FOOTER}>
        {`${plPlural(rows.length, "wyjazd", "wyjazdy", "wyjazdów")} · ${nightsText(rows.reduce((a, t) => a + t.nights, 0))} · budżet ${tripMoney(rows.reduce((a, t) => a + t.trip.budget, 0), currency)}`}
        <button type="button" className={cn(LINK, "ml-auto")} onClick={onAdd}>
          Nowy wyjazd →
        </button>
      </p>
    </section>
  );
}
