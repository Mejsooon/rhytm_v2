"use client";

// Karta „Nawyki · ostatni rok” (CMToday: .hm-w, .hmg, .hm-f, .scale): 52 tygodnie wszystkich nawyków,
// plakietka najdłuższej serii, podpisy miesięcy i skala. Bez odhaczeń zachęta z CMEmptyToday (.heat-msg).
// Siatka i legenda: Kibo UI ContributionGraph (podpisy po polsku, tydzień od dnia z profilu).
import { motion } from "motion/react";
import { useId } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import {
  ContributionGraph,
  ContributionGraphBlock,
  ContributionGraphCalendar,
  ContributionGraphLegend,
} from "@/components/ui/contribution-graph";
import { heatmapWeeks, longestStreak, type Checks, type Habit } from "@/features/habits/model";
import { rowsForm } from "@/features/pages/rows-label";
import { cn } from "@/lib/utils";

const POZIOMY = ["#f0f0f2", "#cfe2d4", "#97c2a2", "#5c9469", "#2f5239"];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
// Pełny zestaw podpisów Kibo (scalanie jest płytkie); miesiące i dni tygodnia Kibo nie rysuje, bo podpisy są pod siatką
const PODPISY = {
  title: "Nawyki z ostatniego roku",
  months: MIESIACE,
  weekdays: ["nd", "pn", "wt", "śr", "cz", "pt", "sb"],
  totalCount: "{{count}} odhaczeń w {{year}}",
  legend: { less: "mniej", more: "więcej" },
};

export function HabitsYear({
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
  const id = useId();
  const tygodnie = heatmapWeeks(habits, checks, 52, today, weekStart);
  const komorki = tygodnie.flat();
  const pusto = komorki.every((c) => c.done === 0);
  // Progi jak habit-heatmap.tsx (0 / ≤ 40 / ≤ 80 %), powyżej 80 % jeszcze podział: < 100 i 100 %
  const dane = komorki.map((c) => {
    const p = c.percent ?? 0;
    return { date: c.date, count: c.done, level: p === 0 ? 0 : p <= 40 ? 1 : p <= 80 ? 2 : p < 100 ? 3 : 4 };
  });
  // Najdłuższa seria w dniach; serie tygodniowe × 7
  const seria = Math.max(
    0,
    ...habits.map((h) => {
      const s = longestStreak(h, checks, today, weekStart);
      return s.unit === "weeks" ? s.value * 7 : s.value;
    }),
  );
  // Siedem podpisów miesięcy rozłożonych równo po kolumnach
  const podpisy = Array.from({ length: 7 }, (_, i) => MIESIACE[Number(tygodnie[Math.round((i * 51) / 6)][0].date.slice(5, 7)) - 1]);

  return (
    <motion.section
      aria-labelledby={id}
      className="min-w-0 rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.36 }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
          Nawyki · ostatni rok
        </h2>
        <span
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-xs font-medium whitespace-nowrap",
            seria > 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#f4f4f5] text-[#52525b]",
          )}
        >
          <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {`Najdłuższa seria: ${seria} ${rowsForm(seria) === "one" ? "dzień" : "dni"}`}
        </span>
      </div>
      <div className="relative px-[18px] pt-3.5 pb-[18px]">
        {/* fontSize -8: Kibo rezerwuje nad siatką fontSize + 8 na podpisy miesięcy, a te są pod siatką (makieta);
            rozmiar tekstu ustawia style */}
        <ContributionGraph
          data={dane}
          weekStart={weekStart === "mon" ? 1 : 0}
          blockSize={12}
          blockMargin={3}
          blockRadius={3}
          fontSize={-8}
          labels={PODPISY}
          className="w-full max-w-none gap-0"
          style={{ fontSize: 12 }}
        >
          {/* Siatka rozciąga się na szerokość karty (viewBox skaluje komórki), bez przewijania */}
          <ContributionGraphCalendar
            hideMonthLabels
            role="img"
            aria-label="Mapa ciepła wykonanych nawyków z ostatniego roku"
            className="overflow-visible [&_svg]:h-auto [&_svg]:w-full"
          >
            {({ activity, dayIndex, weekIndex }) => {
              const przyszly = activity.date > today;
              const c = komorki[weekIndex * 7 + dayIndex];
              return (
                <ContributionGraphBlock
                  activity={activity}
                  dayIndex={dayIndex}
                  weekIndex={weekIndex}
                  style={przyszly ? { fill: "transparent", stroke: "#ececef", strokeWidth: 1 } : { fill: POZIOMY[activity.level] }}
                >
                  <title>
                    {`${Number(c.date.slice(8))} ${MIESIACE[Number(c.date.slice(5, 7)) - 1]}${przyszly ? "" : `: ${c.done} z ${c.planned}`}`}
                  </title>
                </ContributionGraphBlock>
              );
            }}
          </ContributionGraphCalendar>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717a]">
            {podpisy.map((m, i) => (
              <span key={i}>{m}</span>
            ))}
            <ContributionGraphLegend className="ml-0 [&>span]:mx-0 [&>span]:text-[#71717a]">
              {({ level }) => <i aria-hidden="true" className="size-3 rounded-[3px]" style={{ background: POZIOMY[level] }} />}
            </ContributionGraphLegend>
          </div>
        </ContributionGraph>
        {pusto && (
          <div className="pointer-events-none absolute inset-[14px_18px_36px] grid place-items-center">
            <span className="rounded-full bg-white px-3.5 py-2 text-[13px] text-[#3f3f46] shadow-[0_2px_10px_rgba(16,24,40,.08)]">
              Odhaczaj nawyki, a ten rok zacznie się zazieleniać.
            </span>
          </div>
        )}
      </div>
    </motion.section>
  );
}
