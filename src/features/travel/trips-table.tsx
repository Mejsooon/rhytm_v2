"use client";

// :: 03 Wyjazdy (CMTravel .tv-tl i .tv-tb): oś roku i tabela z menu
import type { CSSProperties } from "react";
import Link from "next/link";
import { Ellipsis } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MIESIACE_DOP } from "@/features/calendar/pl";
import { FOOTER } from "@/features/food/plate";
import { LINK } from "@/features/learn/courses-side";
import { HEADER, PANEL } from "@/features/projects/portfolio-side";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { kwota, laneText, nocy, onAxis, shortTerm, termText, weekdaysText, yearAxis, type SplitTrips } from "./list-model";
import { dayText, tripZl, whenText, type TripSummary } from "./model";

// Kwadrat z kodem miasta w kolorze wyjazdu (--tc)
export const TILE = "grid size-8 flex-none place-items-center rounded-[6px] bg-(--tc) font-mono text-[11px] font-semibold tracking-[.04em] text-white";
export type TripTab = "up" | "past" | "all";

const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-[52px] border-t border-black/[.07] px-3 py-0 group-first/w:border-t-0 first:pl-6 last:pr-6 last:pl-0";
const LICZBA = "block truncate font-mono text-[12.5px] leading-5 font-normal tabular-nums";
const PODPIS = "block truncate text-xs leading-4 text-muted-foreground";
const miesiac = (d: string) => `${MIESIACE_DOP[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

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
  // Klik na osi: wybiera wyjazd i pokazuje zakładkę, w której jest
  onPick: (t: TripSummary) => void;
  onSelect: (t: TripSummary) => void;
  onDelete: (t: TripSummary) => void;
  onAdd: () => void;
}) {
  const { all, up, past } = split;
  const wiersze = tab === "up" ? up : tab === "past" ? [...past].reverse() : all;
  const os = yearAxis(today);

  return (
    <section aria-labelledby="tr-t" className={cn(PANEL, "min-w-0 [animation-delay:120ms]")}>
      <div className={HEADER}>
        <span id="tr-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Wyjazdy</b>
          {` · ${wiersze.length}`}
        </span>
        <Tabs value={tab} onValueChange={(v) => onTab(v as TripTab)}>
          <TabsList aria-label="Które wyjazdy" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {(
              [
                ["up", "Nadchodzące", up.length],
                ["past", "Minione", past.length],
                ["all", "Wszystkie", all.length],
              ] as const
            ).map(([k, nazwa, n]) => (
              <TabsTrigger
                key={k}
                value={k}
                aria-controls="tr-lista"
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {`${nazwa} `}
                <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{n}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div role="group" aria-label={`Oś wyjazdów od ${miesiac(os.from)} do ${miesiac(os.last)}`} className="relative flex flex-col gap-1 border-b border-black/[.07] px-6 pt-3 pb-3.5">
        <div aria-hidden="true" className="relative mb-0.5 h-[22px] border-b border-black/[.07]">
          {os.months.map((m) => (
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
          <i className="absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-[#d0682a]" style={{ left: `${os.pct(today)}%` }}>
            <b className="absolute top-[3px] left-1 bg-white px-0.5 font-mono text-[11px] leading-3 font-medium text-[#b54708]">dziś</b>
          </i>
        </div>
        {onAxis(all, os).map((t) => {
          const [od, doo] = [os.pct(t.trip.start), os.pct(t.trip.end)];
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
              <i className={cn("absolute top-[7px] h-2.5 rounded-[2px]", t.state === "past" && "opacity-80")} style={{ left: `${od}%`, width: `max(8px, ${doo - od}%)`, background: t.trip.color }} />
              <span
                className="absolute top-0.5 z-2 truncate rounded-[3px] bg-inherit px-1 text-[12.5px] leading-5"
                style={doo > 70 ? { right: `calc(${100 - od}% + 8px)`, maxWidth: `calc(${od}% - 8px)` } : { left: `calc(${doo}% + 14px)`, maxWidth: `calc(${100 - doo}% - 14px)` }}
              >
                {laneText(t)}
              </span>
            </button>
          );
        })}
      </div>

      <div id="tr-lista" role="tabpanel" aria-labelledby="tr-t" className="overflow-x-auto">
        {wiersze.length > 0 ? (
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
              {wiersze.map((t) => {
                const { trip, money } = t;
                const wybrany = selected === trip.id;
                return (
                  // Klik w wiersz zaznacza wyjazd na mapie; z klawiatury robi to lista obok mapy
                  <tr
                    key={trip.id}
                    onClick={() => onSelect(t)}
                    style={{ "--tc": trip.color } as CSSProperties}
                    className={cn("group/w cursor-pointer", wybrany ? "bg-[#f7f7f5]" : "hover:bg-[#fcfcfb]")}
                  >
                    <td className={cn(TD, wybrany && "shadow-[inset_3px_0_0_var(--tc)]")}>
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
                          <small className={PODPIS}>{trip.country || "—"}</small>
                        </span>
                      </div>
                    </td>
                    <td className={TD}>
                      <b title={termText(t)} className={LICZBA}>{shortTerm(t)}</b>
                      <small className={PODPIS}>{weekdaysText(trip.start, trip.end)}</small>
                    </td>
                    <td className={TD}>
                      <span className={cn(LICZBA, "text-right")}>{t.nights}</span>
                    </td>
                    <td className={TD}>
                      <span className={cn(LICZBA, "text-right")}>{trip.people}</span>
                    </td>
                    <td className={TD}>
                      <span aria-hidden="true" className="mb-1.5 block h-2 overflow-hidden rounded-full bg-black/[.06]">
                        <i className="block h-full rounded-full bg-(--tc)" style={{ width: `${Math.max(0, Math.min(100, (money.total / trip.budget) * 100))}%` }} />
                      </span>
                      <b title={`${kwota(money.total)} / ${kwota(trip.budget)}`} className={cn(LICZBA, "text-xs leading-5")}>
                        {`${kwota(money.total)} `}
                        <em className="text-muted-foreground not-italic">{`/ ${kwota(trip.budget)}`}</em>
                      </b>
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <b className={LICZBA}>{t.bookings.length ? tripZl(money.due, currency) : "—"}</b>
                      <small className={cn(PODPIS, "font-mono text-[11px]")}>{t.bookings.length ? `${t.bookings.length} rezerw.` : "brak"}</small>
                    </td>
                    <td className={TD}>
                      <span className={cn(LICZBA, t.state === "past" ? "text-muted-foreground" : "font-medium")}>{whenText(trip, today)}</span>
                      <small className={PODPIS}>
                        {t.state === "soon" ? dayText(trip.start) : t.state === "now" ? "w trakcie" : `${plPlural(-t.daysTo - t.nights, "dzień", "dni", "dni")} temu`}
                      </small>
                    </td>
                    <td className={TD} onClick={(e) => e.stopPropagation()}>
                      <span className="flex justify-end">
                        {/* modal={false}: menu modalne blokowałoby okno usuwania, które się z niego otwiera */}
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button data-usun={trip.id} variant="ghost" size="icon-sm" aria-label={`Więcej: ${trip.title}`} className="rounded-md text-[#18181b]">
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
        {`${plPlural(wiersze.length, "wyjazd", "wyjazdy", "wyjazdów")} · ${nocy(wiersze.reduce((a, t) => a + t.nights, 0))} · budżet ${tripZl(wiersze.reduce((a, t) => a + t.trip.budget, 0), currency)}`}
        <button type="button" className={cn(LINK, "ml-auto")} onClick={onAdd}>
          Nowy wyjazd →
        </button>
      </p>
    </section>
  );
}
