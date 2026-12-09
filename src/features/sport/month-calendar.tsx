"use client";

// Widok „Kalendarz” tabeli treningów (CMSport, `.mcal2`): 6 tygodni wg początku tygodnia, chipy treningów
// w stanach (zrobiony / zaplanowany / pominięty / trwa), kolumna „Tydzień” (km, pasek celu, podpis),
// dymek treningu z akcjami wg stanu i legenda. Dni spoza miesiąca są wyszarzone i bez wpisów.
import { useEffect, useRef } from "react";

import { weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { GymSessionInput } from "./actions";
import { ItemPopover } from "./item-popover";
import type { SportMonthData } from "./load-sport";
import { monthGrid, type SportItem } from "./model";
import { SCIEZKA, sportColor } from "./sport-icon";
import { calendarWeekSummary, ownSport, sportStatus } from "./sport-table-model";

// Kolory danych telefonu (MSport): bieg = token warning, siłownia #525252
export const BIEG = "#f59e0b";
export const SILA = "#525252";
const DNI = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];
const NAGLOWEK_PON = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const NAGLOWEK_ND = ["niedz.", "pon.", "wt.", "śr.", "czw.", "pt.", "sob."];
const SIATKA = "grid grid-cols-[repeat(7,minmax(0,1fr))_128px]";

export function MonthCalendar({
  data,
  items,
  nowMin,
  recordKeys,
  selectedKey,
  onSelect,
  onEdit,
  onResult,
  onStartGym,
  onReschedule,
  onSkip,
  onRestore,
  onDelete,
}: {
  data: SportMonthData;
  // Treningi po zakładce i szukaniu (z planami)
  items: SportItem[];
  nowMin: number;
  recordKeys: Set<string>;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onEdit: (item: SportItem) => void;
  onResult: (item: SportItem) => void;
  onStartGym: (input: GymSessionInput) => void;
  onReschedule: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onRestore: (item: SportItem) => void;
  onDelete: (item: SportItem) => void;
}) {
  const { profile, month, today } = data;
  const wiersze = monthGrid(month, profile.weekStart);
  const kontener = useRef<HTMLDivElement>(null);
  // Cel tygodnia kolumny „Tydzień”: km biegu albo sesje „Twojego sportu”
  const wlasny = ownSport(profile.tracked);
  const cel = wlasny !== null ? (profile.tracked?.[wlasny]?.goal ?? null) : profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null;
  const dane = { exercises: data.exercises, setsHistory: data.setsHistory, templates: data.templates, profile };

  // Otwarty dymek zamyka Esc i klik poza kalendarzem
  const otwarty = selectedKey !== null;
  useEffect(() => {
    if (!otwarty) return;
    function naKlawisz(e: KeyboardEvent) {
      if (e.key === "Escape") onSelect(null);
    }
    function naKlik(e: PointerEvent) {
      if (e.target instanceof Node && !kontener.current?.contains(e.target)) onSelect(null);
    }
    document.addEventListener("keydown", naKlawisz);
    document.addEventListener("pointerdown", naKlik);
    return () => {
      document.removeEventListener("keydown", naKlawisz);
      document.removeEventListener("pointerdown", naKlik);
    };
  }, [otwarty, onSelect]);

  return (
    <>
      <div ref={kontener} data-testid="kalendarz-sportu" className="px-4 pb-2">
        <div className="min-w-[760px]">
          <div aria-hidden="true" className={cn(SIATKA, "text-xs text-[#71717a]")}>
            {(profile.weekStart === "mon" ? NAGLOWEK_PON : NAGLOWEK_ND).map((d) => (
              <span key={d} className="px-2 py-2.5">
                {d}
              </span>
            ))}
            <span className="py-2.5 pl-2.5">Tydzień</span>
          </div>

          {wiersze.map((dni, r) => {
            const suma = calendarWeekSummary(items, dni[0], today, nowMin, { month, goal: cel, own: wlasny !== null });
            return (
              <div key={dni[0]} className={cn(SIATKA, "border-t border-[#f0f0f2]")}>
                {dni.map((date, c) => {
                  const wMiesiacu = date.slice(0, 7) === month;
                  const naDzien = wMiesiacu ? items.filter((i) => i.date === date) : [];
                  const wybrany = naDzien.find((i) => i.key === selectedKey);
                  const etykieta = `${DNI[weekdayOf(date)]} ${date.slice(8, 10)}.${date.slice(5, 7)}`;
                  return (
                    <div
                      key={date}
                      data-testid={`dzien-${date}`}
                      className="relative flex min-h-[92px] min-w-0 flex-col gap-1 border-r border-[#f4f4f5] p-1.5"
                    >
                      <span
                        className={cn(
                          "grid size-[22px] place-items-center rounded-full text-xs tabular-nums",
                          !wMiesiacu ? "text-[#d4d4d8]" : date === today ? "bg-[#18181b] font-semibold text-white" : "text-[#52525b]",
                        )}
                      >
                        {Number(date.slice(8, 10))}
                      </span>
                      {naDzien.map((item) => {
                        const stan = sportStatus(item, today, nowMin);
                        const k = sportColor(item.kind, item.color);
                        const otwarty = item.key === selectedKey;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-haspopup="dialog"
                            aria-expanded={otwarty}
                            aria-label={`${item.title}, ${etykieta}`}
                            onClick={() => onSelect(otwarty ? null : item.key)}
                            className={cn(
                              "flex h-6 w-full min-w-0 cursor-pointer items-center gap-[5px] rounded-[7px] border px-[7px] text-left text-xs font-medium transition-[box-shadow,transform] duration-150 outline-none hover:-translate-y-px hover:shadow-[0_2px_8px_rgba(16,24,40,.1)] focus-visible:shadow-[0_0_0_2px_#18181b]",
                              stan === "planned" && "border-dashed bg-white",
                              stan === "skipped" && "border-dashed border-[#d4d4d8] bg-white text-[#a1a1aa] line-through",
                              stan === "in_progress" && "shadow-[0_0_0_1.5px_#3f7350]",
                              otwarty && "shadow-[0_0_0_2px_#18181b] hover:shadow-[0_0_0_2px_#18181b]",
                            )}
                            style={
                              stan === "skipped"
                                ? undefined
                                : stan === "planned"
                                  ? { color: k.ink, borderColor: `color-mix(in srgb, ${k.c} 50%, transparent)` }
                                  : { background: k.bg, color: k.ink, borderColor: `color-mix(in srgb, ${k.c} 25%, transparent)` }
                            }
                          >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
                              <path d={SCIEZKA[item.kind]} />
                            </svg>
                            <span className="truncate">{item.title}</span>
                          </button>
                        );
                      })}
                      {wybrany && (
                        <ItemPopover
                          item={wybrany}
                          dane={dane}
                          today={today}
                          nowMin={nowMin}
                          record={recordKeys.has(wybrany.key)}
                          openLeft={c >= 5}
                          openUp={r >= 3}
                          onClose={() => onSelect(null)}
                          onEdit={onEdit}
                          onResult={onResult}
                          onStartGym={onStartGym}
                          onReschedule={onReschedule}
                          onSkip={onSkip}
                          onRestore={onRestore}
                          onDelete={onDelete}
                        />
                      )}
                    </div>
                  );
                })}
                <div
                  data-testid={`tydzien-${dni[0]}`}
                  className={cn(
                    "flex min-w-0 flex-col items-stretch gap-[3px] border-l border-[#f0f0f2] px-2.5 py-2",
                    suma.state === "current" ? "bg-[#f6faf7]" : "bg-[#fafafa]",
                  )}
                >
                  <span className="text-[11px] leading-[22px] text-[#a1a1aa]">{suma.label}</span>
                  <b className={cn("text-[15px] leading-5 font-semibold tabular-nums", suma.state === "future" && "text-[#a1a1aa]")}>{suma.value}</b>
                  {suma.bar && (
                    <span aria-hidden="true" className="my-0.5 flex h-1 overflow-hidden rounded-full bg-[#ececef]">
                      <i className="block h-full bg-[#c2410c]" style={{ width: `${suma.bar.donePct}%` }} />
                      <i
                        className="block h-full bg-[repeating-linear-gradient(45deg,#c2410c_0_2px,#fbd5bd_2px_4px)]"
                        style={{ width: `${suma.bar.planPct}%` }}
                      />
                    </span>
                  )}
                  <span className="truncate text-xs text-[#52525b] tabular-nums">{suma.caption}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-[#f0f0f2] px-4 py-2.5 text-xs text-[#52525b]">
        <span className="inline-flex gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="h-2.5 w-3 rounded-[3px] border border-[#f3c6a8] bg-[#fff1e8]" />
            zrobiony
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="h-2.5 w-3 rounded-[3px] border border-dashed border-[#c2410c]" />
            zaplanowany
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className="h-2.5 w-3 rounded-[3px] border border-dashed border-[#d4d4d8]" />
            pominięty
          </span>
        </span>
        <span>Kolumna „Tydzień” sumuje kilometry biegu.</span>
      </div>
    </>
  );
}
