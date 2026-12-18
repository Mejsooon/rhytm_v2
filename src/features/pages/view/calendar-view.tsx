"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { calendarDays, dateField, rowTitle, type CellValue, type PageTree } from "../page-model";
import { TOOL } from "./parts";

const WEEKDAYS = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MONTHS = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];

export function CalendarView({ store, tree, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; panelRowId: string | null; onOpen: (id: string) => void; onNew: (values: Record<string, CellValue>) => void }) {
  const { fields, settings, today } = store;
  const [month, setMonth] = useState(today.slice(0, 7));
  const field = dateField(fields, settings);
  if (!field) return null;
  const { days, undated } = calendarDays(month, field, tree);
  const [year, m] = month.split("-").map(Number);
  const shiftMonth = (o: number) => setMonth(new Date(Date.UTC(year, m - 1 + o, 1)).toISOString().slice(0, 7));

  return (
    <div className="pt-1">
      <div className="flex min-h-10 items-center gap-3">
        <b aria-live="polite" className="text-[15px] leading-5 font-semibold">{`${MONTHS[m - 1]} ${year}`}</b>
        {undated > 0 && <span className="text-[12px] leading-4 text-[#52525b]">Bez daty: {undated}</span>}
        <span className="ml-auto flex items-center gap-0.5">
          <button type="button" aria-label="Poprzedni miesiąc" title="Poprzedni miesiąc" onClick={() => shiftMonth(-1)} className={TOOL}>
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <Button variant="ghost" className="h-8 rounded-[6px] px-3 text-[13.5px] font-normal" onClick={() => setMonth(today.slice(0, 7))}>
            Dziś
          </Button>
          <button type="button" aria-label="Następny miesiąc" title="Następny miesiąc" onClick={() => shiftMonth(1)} className={TOOL}>
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 border-l border-black/[.07]">
        {WEEKDAYS.map((d) => (
          <span key={d} aria-hidden="true" className="-ml-px border-b border-black/[.07] px-2 py-1.5 text-right font-mono text-[11px] leading-5 tracking-[.06em] text-[#6b6b73] uppercase">
            {d}
          </span>
        ))}
        {days.map((d) => {
          const dateLabel = d.iso.split("-").reverse().join(".");
          return (
            <div
              key={d.iso}
              role="group"
              aria-label={dateLabel}
              className={cn("group/day relative flex min-h-[98px] min-w-0 flex-col gap-[3px] border-r border-b border-black/[.07] px-[5px] pt-[30px] pb-1.5", d.weekend && "bg-black/[.015]")}
            >
              <span
                aria-hidden="true"
                className={cn("absolute top-[5px] right-2 h-[22px] min-w-[22px] rounded-[6px] px-1 text-center font-mono text-[12px] leading-[22px]", d.outside && "text-[#737373]", d.iso === today && "bg-[#18181b] font-semibold text-white")}
              >
                {d.day}
              </span>
              <button
                type="button"
                aria-label={`Nowy wiersz: ${dateLabel}`}
                title="Nowy wiersz tego dnia"
                onClick={() => onNew({ [field.id]: d.iso })}
                className="absolute top-[5px] left-[5px] grid size-[22px] cursor-pointer place-items-center rounded-[5px] border border-black/10 bg-white p-0 text-[#52525b] opacity-0 outline-none group-hover/day:opacity-100 after:absolute after:-inset-[3px] focus-visible:opacity-100 focus-visible:shadow-focus"
              >
                <Plus aria-hidden="true" className="size-[13px]" />
              </button>
              {d.rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  data-row={r.id}
                  data-focus=""
                  title={rowTitle(r, fields)}
                  onClick={() => onOpen(r.id)}
                  className={cn(
                    "h-[26px] flex-none cursor-pointer truncate rounded-[5px] border border-black/[.07] bg-white px-2 text-left text-[14px] leading-5 text-[#18181b] shadow-xs outline-none hover:bg-[#fafafa] focus-visible:shadow-focus",
                    panelRowId === r.id && "border-[#3f7350]/50 bg-[#f1f6f2] hover:bg-[#f1f6f2]",
                  )}
                >
                  {rowTitle(r, fields)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
