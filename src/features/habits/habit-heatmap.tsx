"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { archivedSince, type Checks, type Habit } from "./model";
import { habitHistory } from "./overview-model";
import { WEEKDAYS_SHORT } from "./text";

const MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const LEVELS = ["bg-[#f0f0f2]", "bg-[#cfe3d5]", "bg-[#93bb9e]", "bg-[#5b8c69]", "bg-[#2f5239]"];
const TAB =
  "h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!";

export function HabitHeatmap({
  habits,
  checks,
  today,
  weekStart,
}: {
  // Together with the archive: its past days count in the view of all habits
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}) {
  const [choice, setChoice] = useState("all");
  const [hovered, setHovered] = useState<IsoDate | null>(null);

  const active = habits.filter((h) => archivedSince(h, today) === null);
  const ordered = [...active.filter((h) => h.pinned), ...active.filter((h) => !h.pinned)];
  const rest = ordered.slice(3);
  // A habit deleted or archived in the meantime falls back to all habits
  const selected = active.find((h) => h.id === choice) ?? null;
  const menuHabit = rest.find((h) => h.id === selected?.id);
  const choose = (id: string) => {
    setChoice(id);
    setHovered(null);
  };

  const { percent, weeks } = habitHistory({ habits, habit: selected, checks, today, weekStart });
  const days = weeks.flat();
  const tooltip = days.find((d) => d.date === hovered)?.text ?? "Najedź na dzień, żeby zobaczyć szczegóły.";
  // A month label stands over the first week that has most of its days in that month
  const monthLabels = weeks.flatMap((week, i) => {
    const m = week[3].date.slice(5, 7);
    return i > 0 && m !== weeks[i - 1][3].date.slice(5, 7) ? [{ i, label: MONTHS_SHORT[Number(m) - 1] }] : [];
  });
  const description = selected ? "dni z odhaczonym nawykiem" : "średnio zrobionych nawyków dziennie";
  const weekdayLabels = weekStart === "mon" ? WEEKDAYS_SHORT : [WEEKDAYS_SHORT[6], ...WEEKDAYS_SHORT.slice(0, 6)];

  return (
    <section aria-labelledby="hist-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      {/* Manual activation: entering the list with Tab must not change a habit chosen from the menu */}
      <Tabs activationMode="manual" value={selected?.id ?? "all"} onValueChange={choose} className="gap-0">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
          <span id="hist-t" className="kk whitespace-nowrap">
            {`:: 04 · `}
            <b>Historia nawyków</b>
            {` · 26 tygodni`}
          </span>
          <div className="flex gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]">
            <TabsList aria-label="Nawyk" className="h-auto! gap-0.5 bg-transparent p-0">
              <TabsTrigger value="all" className={TAB}>
                Wszystkie
              </TabsTrigger>
              {ordered.slice(0, 3).map((h) => (
                <TabsTrigger key={h.id} value={h.id} title={h.name} className={cn(TAB, "max-w-[86px] px-2")}>
                  <span className="truncate">{h.name}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            {rest.length > 0 && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger
                  title={menuHabit?.name}
                  aria-label={menuHabit ? `Więcej nawyków, wybrany: ${menuHabit.name}` : undefined}
                  className={cn(
                    "inline-flex h-7 max-w-[86px] flex-none cursor-pointer items-center gap-1 rounded-[7px] px-2 text-sm font-medium text-[#52525b] outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    menuHabit && "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,.08)]",
                  )}
                >
                  <span className="truncate">{menuHabit?.name ?? "Więcej"}</span>
                  <ChevronDown size={14} aria-hidden="true" className="flex-none" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  className="max-w-[260px] rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                >
                  <DropdownMenuRadioGroup value={selected?.id ?? ""} onValueChange={choose}>
                    {rest.map((h) => (
                      <DropdownMenuRadioItem key={h.id} value={h.id} className="rounded-lg text-[13px] leading-5 font-medium focus:bg-[#f4f4f5]">
                        {h.name}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        <TabsContent value={selected?.id ?? "all"}>
          <div className="flex items-baseline gap-2 px-6 pt-4 pb-1">
            <b className="font-mono text-[26px] leading-8 font-semibold tabular-nums">{percent === null ? "—" : `${percent}%`}</b>
            <span className="text-[13px] leading-[18px] text-[#52525b]">{description}</span>
          </div>
          <div className="px-6 pt-3 pb-4 font-mono text-[11px] text-[#52525b]" onMouseLeave={() => setHovered(null)}>
            <div aria-hidden="true" className="relative ml-7 h-4 leading-4">
              {monthLabels.map((m) => (
                <span key={m.i} className="absolute top-0" style={{ left: `${(m.i / 26) * 100}%` }}>
                  {m.label}
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <div aria-hidden="true" className="grid w-[22px] flex-none grid-rows-7 leading-none">
                {weekdayLabels.map((d, i) => (
                  <span key={d} className="flex items-center">
                    {i % 2 === 0 && d}
                  </span>
                ))}
              </div>
              <div
                role="img"
                aria-label={`Mapa nawyków z 26 tygodni: ${percent === null ? "brak dni z planem" : `${percent}% ${description}`}`}
                className="grid flex-1 auto-cols-fr grid-flow-col grid-rows-7 gap-[3px]"
              >
                {days.map((d) => (
                  <i
                    key={d.date}
                    onMouseEnter={() => setHovered(d.date)}
                    className={cn(
                      "aspect-square max-h-7 w-full rounded-[3px] transition-[scale] duration-100 hover:scale-[1.3] hover:outline-[1.5px] hover:outline-[#18181b]",
                      d.level !== null ? LEVELS[d.level] : d.date <= today && "shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]",
                    )}
                  />
                ))}
              </div>
            </div>
            <div className="mt-2.5 flex justify-between gap-2.5 leading-4">
              <span>{tooltip}</span>
              <span className="inline-flex items-center gap-[3px]">
                mniej
                {LEVELS.map((shade) => (
                  <i key={shade} aria-hidden="true" className={cn("size-[11px] rounded-[3px]", shade)} />
                ))}
                więcej
              </span>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
