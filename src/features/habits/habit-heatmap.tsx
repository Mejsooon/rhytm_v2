"use client";

// Karta „Heatmapa nawyków”: 13 / 26 / 52 kolumny tygodni (NWHabits; widok miesiąca usunięty decyzją z 2026-12-04)
import { useState } from "react";

import {
  CardDescription,
  CardHeader,
  CardTitle,
  Segment,
} from "@/components/controls";
import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { ChartTooltip } from "./chart-tooltip";
import {
  heatmapWeeks,
  type Checks,
  type DayCell,
  type Habit,
} from "./model";

type Tryb = "13" | "26" | "52";

const SKROTY_DNI = ["pn", "wt", "śr", "cz", "pt", "sb", "nd"];

// Kolor komórki i treść dymka; przyszłość bez dymka.
// Progi z makiety: 0% → najjaśniejszy, ≤ 40% → 1, ≤ 80% → 2, powyżej → najciemniejszy.
// Paleta poziomów (CHabits): active → heat-1 → heat-2 → success.
// Dzień bez planu ma własny wygląd (jaśniejsze tło i przerywana ramka), żeby nie mylił się z 0%
function wyglad(
  cell: DayCell,
  today: IsoDate,
): { kolor: string; data: string; tekst: string | null; szary: boolean } {
  const data = formatDatePl(cell.date);
  if (cell.date > today) {
    return {
      kolor: "border border-dashed border-input bg-white text-faint-foreground",
      data,
      tekst: null,
      szary: false,
    };
  }
  if (cell.percent === null) {
    return {
      kolor:
        "border border-dashed border-border-strong bg-panel text-soft-foreground",
      data,
      tekst: "brak zaplanowanych",
      szary: true,
    };
  }
  const kolor =
    cell.percent === 0
      ? "bg-active text-soft-foreground"
      : cell.percent <= 40
        ? "bg-[#e3ede5] text-soft-foreground"
        : cell.percent <= 80
          ? "bg-[#a7c4ae] text-soft-foreground"
          : "bg-[#3f7350] text-white";
  return {
    kolor,
    data,
    tekst: `${cell.done} z ${cell.planned} nawyków`,
    szary: false,
  };
}

export function HabitHeatmap({
  habits,
  checks,
  today,
  weekStart,
}: {
  habits: Habit[];
  checks: Checks;
  today: IsoDate;
  weekStart: "mon" | "sun";
}) {
  const [tryb, setTryb] = useState<Tryb>("13");
  // Komórka pod myszą albo z fokusem: data, element (do pozycji dymka) i jej wygląd
  const [najechany, setNajechany] = useState<{
    date: IsoDate;
    el: HTMLElement;
    w: ReturnType<typeof wyglad>;
  } | null>(null);

  // Kolejność dni w tygodniu od dnia z profilu
  const kolejnoscDni =
    weekStart === "mon"
      ? SKROTY_DNI
      : [SKROTY_DNI[6], ...SKROTY_DNI.slice(0, 6)];

  const tygodnie = heatmapWeeks(habits, checks, Number(tryb) as 13 | 26 | 52, today, weekStart);
  // Średnia z dni z planem (bez przyszłości i dni bez planu) — do podpisu pod mapą
  const zPlanem = tygodnie.flat().filter((c) => c.percent !== null);
  const srednia = zPlanem.length === 0 ? null : Math.round(zPlanem.reduce((a, c) => a + (c.percent ?? 0), 0) / zPlanem.length);
  const zakresTekst = `Ostatnie ${tryb} tygodni · śr. ${srednia === null ? "—" : `${srednia}%`}`;
  const status = najechany
    ? najechany.w.tekst === null
      ? `${najechany.w.data} · jeszcze przed Tobą`
      : `${najechany.w.data}: ${najechany.w.tekst}`
    : "Najedź na dzień, żeby zobaczyć szczegóły.";

  return (
    // .card jako <section> (te same klasy co Card)
    <section className="relative flex min-w-0 flex-col rounded-xl border border-border bg-white bg-clip-padding shadow-card">
      <CardHeader className="flex-wrap items-center px-5 pb-1">
        <div>
          <CardTitle as="h2">Heatmapa nawyków</CardTitle>
          <CardDescription>% nawyków zrobionych danego dnia</CardDescription>
        </div>
        <Segment
          ariaLabel="Zakres heatmapy"
          value={tryb}
          onChange={(v) => {
            setTryb(v);
            setNajechany(null);
          }}
          options={[
            { value: "13", label: "3 mies." },
            { value: "26", label: "6 mies." },
            { value: "52", label: "12 mies." },
          ]}
        />
      </CardHeader>

      <div className="overflow-x-auto px-5 py-5">
        <div className="mx-auto flex w-max gap-2">
          <div className="grid grid-rows-[repeat(7,14px)] gap-1 text-[10px] font-medium text-muted-foreground">
            {kolejnoscDni.map((d, i) => (
              <span key={d} className="leading-[14px]">
                {i % 2 === 0 ? d : ""}
              </span>
            ))}
          </div>
          <div
            className="grid grid-flow-col grid-rows-[repeat(7,14px)] gap-1"
            onMouseLeave={() => setNajechany(null)}
          >
            {tygodnie.flat().map((cell) => {
              const w = wyglad(cell, today);
              return (
                <span
                  key={cell.date}
                  data-heat-cell
                  role="img"
                  tabIndex={0}
                  aria-label={
                    w.tekst === null ? w.data : `${w.data} · ${w.tekst}`
                  }
                  onMouseEnter={(e) =>
                    setNajechany({ date: cell.date, el: e.currentTarget, w })
                  }
                  onFocus={(e) =>
                    setNajechany({ date: cell.date, el: e.currentTarget, w })
                  }
                  onBlur={() => setNajechany(null)}
                  // Zaznaczenie to pierścień w style; fokus klawiatury — osobny obrys (outline)
                  className={cn(
                    "box-border size-3.5 cursor-default rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring focus-visible:outline-solid",
                    w.kolor,
                  )}
                  style={
                    najechany?.date === cell.date
                      ? { boxShadow: "0 0 0 2px var(--foreground)" }
                      : undefined
                  }
                />
              );
            })}
          </div>
        </div>

        {/* Dymek dnia (przyszłość go nie ma): data pogrubiona, pod nią „x z y nawyków” szarym;
            „ · ” zostaje dla czytników ekranu, na ekranie dzieli to nowa linia */}
        {najechany && najechany.w.tekst !== null && (
          <ChartTooltip anchor={najechany.el}>
            <span className="block font-semibold">{najechany.w.data}</span>
            <span className="sr-only">{" · "}</span>
            <span
              className={cn(
                "mt-0.5 block tabular-nums",
                najechany.w.szary
                  ? "text-faint-foreground"
                  : "text-muted-foreground",
              )}
            >
              {najechany.w.tekst}
            </span>
          </ChartTooltip>
        )}

        <p role="status" className="m-0 mt-2 min-h-5 text-xs text-muted-foreground">{status}</p>
        <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
          <span>{zakresTekst}</span>
          {/* Legenda poziomów: te same kolory co komórki */}
          <span className="flex items-center gap-1">
            mniej
            <span className="size-3 rounded-[3px] bg-active" />
            <span className="size-3 rounded-[3px] bg-[#e3ede5]" />
            <span className="size-3 rounded-[3px] bg-[#a7c4ae]" />
            <span className="size-3 rounded-[3px] bg-[#3f7350]" />
            więcej
          </span>
        </div>
      </div>
    </section>
  );
}
