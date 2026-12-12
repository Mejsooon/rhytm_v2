"use client";

// „04 · Historia nawyków” (CMHabits .hm): 26 tygodni w kwadratach dla wszystkich nawyków albo jednego.
// Zakładki mają trzy nawyki (najpierw przypięte), pozostałe są pod „Więcej”.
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
import { SKROTY_DNI } from "./text";

const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const POZIOMY = ["bg-[#f0f0f2]", "bg-[#cfe3d5]", "bg-[#93bb9e]", "bg-[#5b8c69]", "bg-[#2f5239]"];
const ZAKLADKA =
  "h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!";

export function HabitHeatmap({
  habits,
  checks,
  today,
  weekStart,
}: {
  // Razem z archiwum: jego przeszłe dni liczą się do „Wszystkie”
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}) {
  const [wybor, setWybor] = useState("all");
  const [najechany, setNajechany] = useState<IsoDate | null>(null);

  const aktywne = habits.filter((h) => archivedSince(h, today) === null);
  const kolejno = [...aktywne.filter((h) => h.pinned), ...aktywne.filter((h) => !h.pinned)];
  const reszta = kolejno.slice(3);
  // Nawyk usunięty albo zarchiwizowany w międzyczasie wraca do „Wszystkie”
  const wybrany = aktywne.find((h) => h.id === wybor) ?? null;
  const zMenu = reszta.find((h) => h.id === wybrany?.id);
  const wybierz = (id: string) => {
    setWybor(id);
    setNajechany(null);
  };

  const { percent, weeks } = habitHistory({ habits, habit: wybrany, checks, today, weekStart });
  const dni = weeks.flat();
  const dymek = dni.find((d) => d.date === najechany)?.text ?? "Najedź na dzień, żeby zobaczyć szczegóły.";
  // Podpis miesiąca stoi nad pierwszym tygodniem, którego większość dni leży w tym miesiącu
  const miesiace = weeks.flatMap((t, i) => {
    const m = t[3].date.slice(5, 7);
    return i > 0 && m !== weeks[i - 1][3].date.slice(5, 7) ? [{ i, t: MIESIACE[Number(m) - 1] }] : [];
  });
  const opis = wybrany ? "dni z odhaczonym nawykiem" : "średnio zrobionych nawyków dziennie";
  const skroty = weekStart === "mon" ? SKROTY_DNI : [SKROTY_DNI[6], ...SKROTY_DNI.slice(0, 6)];

  return (
    <section aria-labelledby="hist-t" className="min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      {/* Ręczna aktywacja: samo wejście Tabem na listę nie zmienia nawyku wybranego z „Więcej” */}
      <Tabs activationMode="manual" value={wybrany?.id ?? "all"} onValueChange={wybierz} className="gap-0">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/[.07] px-6 py-2.5">
          <span id="hist-t" className="kk whitespace-nowrap">
            {`:: 04 · `}
            <b>Historia nawyków</b>
            {` · 26 tygodni`}
          </span>
          <div className="flex gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]">
            <TabsList aria-label="Nawyk" className="h-auto! gap-0.5 bg-transparent p-0">
              <TabsTrigger value="all" className={ZAKLADKA}>
                Wszystkie
              </TabsTrigger>
              {kolejno.slice(0, 3).map((h) => (
                <TabsTrigger key={h.id} value={h.id} title={h.name} className={cn(ZAKLADKA, "max-w-[86px] px-2")}>
                  <span className="truncate">{h.name}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            {reszta.length > 0 && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger
                  title={zMenu?.name}
                  aria-label={zMenu ? `Więcej nawyków, wybrany: ${zMenu.name}` : undefined}
                  className={cn(
                    "inline-flex h-7 max-w-[86px] flex-none cursor-pointer items-center gap-1 rounded-[7px] px-2 text-sm font-medium text-[#52525b] outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    zMenu && "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,.08)]",
                  )}
                >
                  <span className="truncate">{zMenu?.name ?? "Więcej"}</span>
                  <ChevronDown size={14} aria-hidden="true" className="flex-none" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  className="max-w-[260px] rounded-lg border-black/[.07] p-1.5 shadow-lg data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                >
                  <DropdownMenuRadioGroup value={wybrany?.id ?? ""} onValueChange={wybierz}>
                    {reszta.map((h) => (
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
        <TabsContent value={wybrany?.id ?? "all"}>
          <div className="flex items-baseline gap-2 px-6 pt-4 pb-1">
            <b className="font-mono text-[26px] leading-8 font-semibold tabular-nums">{percent === null ? "—" : `${percent}%`}</b>
            <span className="text-[13px] leading-[18px] text-[#52525b]">{opis}</span>
          </div>
          <div className="px-6 pt-3 pb-4 font-mono text-[10.5px] text-[#52525b]" onMouseLeave={() => setNajechany(null)}>
            <div aria-hidden="true" className="relative ml-7 h-4 leading-4">
              {miesiace.map((m) => (
                <span key={m.i} className="absolute top-0" style={{ left: `${(m.i / 26) * 100}%` }}>
                  {m.t}
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <div aria-hidden="true" className="grid w-[22px] flex-none grid-rows-7 leading-none">
                {skroty.map((d, i) => (
                  <span key={d} className="flex items-center">
                    {i % 2 === 0 && d}
                  </span>
                ))}
              </div>
              <div
                role="img"
                aria-label={`Mapa nawyków z 26 tygodni: ${percent === null ? "brak dni z planem" : `${percent}% ${opis}`}`}
                className="grid flex-1 auto-cols-fr grid-flow-col grid-rows-7 gap-[3px]"
              >
                {dni.map((d) => (
                  <i
                    key={d.date}
                    onMouseEnter={() => setNajechany(d.date)}
                    className={cn(
                      "aspect-square max-h-7 w-full rounded-[3px] transition-[scale] duration-100 hover:scale-[1.3] hover:outline-[1.5px] hover:outline-[#18181b]",
                      d.level !== null ? POZIOMY[d.level] : d.date <= today && "shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]",
                    )}
                  />
                ))}
              </div>
            </div>
            <div className="mt-2.5 flex justify-between gap-2.5 leading-4">
              <span>{dymek}</span>
              <span className="inline-flex items-center gap-[3px]">
                mniej
                {POZIOMY.map((k) => (
                  <i key={k} aria-hidden="true" className={cn("size-[11px] rounded-[3px]", k)} />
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
