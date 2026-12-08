"use client";

// Karta „Bloki w tym tygodniu” (CMToday: .don, .don-c, .don-l, .don-f, .mini): pierścień statusów tygodnia,
// „Najczęściej przesuwane” i „Najlepsza pora”. Pusty tydzień jak w CMEmptyToday.
// shadcn Charts: ChartContainer + PieChart (donut), liczba bloków w środku.
import { motion } from "motion/react";
import { useId } from "react";
import { Cell, Pie, PieChart } from "recharts";

import type { IsoDate } from "@/components/controls/calendar-math";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { addDays } from "@/features/calendar/view-range";
import { mostMoved, timeWindows } from "./insight-model";
import { blocksCountLabel } from "./model";
import type { TodayBlock } from "./status-model";
import { weekCounts } from "./today-stats";

// Kolory statusów z makiety; zrobione to zieleń marki (--chart-1)
const CONFIG = {
  zrobione: { label: "Zrobione", color: "var(--chart-1)" },
  doPotwierdzenia: { label: "Do potwierdzenia", color: "#e2b93b" },
  niezrobione: { label: "Niezrobione", color: "#c2410c" },
  zaplanowane: { label: "Zaplanowane", color: "#e4e4e7" },
} satisfies ChartConfig;
// Pusty pierścień przerywany (makieta: kreska 6, przerwa 6 na obwodzie r = 62): 32 równe wycinki z odstępem
const KRESKI = Array.from({ length: 32 }, () => ({ v: 1 }));
// Pierścień 18 / 160 makiety w karcie 132 px: promienie 44–59
const PROMIENIE = { innerRadius: 44, outerRadius: 59, cx: "50%", cy: "50%", startAngle: 90, endAngle: -270 } as const;

export function BlocksDonut({
  blocks,
  weekStartDate,
  today,
}: {
  blocks: TodayBlock[];
  weekStartDate: IsoDate;
  today: IsoDate;
}) {
  const id = useId();
  const koniec = addDays(weekStartDate, 6);
  const w = weekCounts(blocks, weekStartDate, koniec);
  const okno = timeWindows(blocks, today);
  const przesuwane = mostMoved(blocks, weekStartDate, koniec);
  const pusty = w.total === 0;

  const legenda = [
    { klucz: "zrobione", v: w.done },
    { klucz: "doPotwierdzenia", v: w.pending },
    { klucz: "niezrobione", v: w.missed },
    { klucz: "zaplanowane", v: w.planned },
  ] as const;
  const kafelki = [
    { nazwa: "Najczęściej przesuwane", v: przesuwane ?? "—" },
    { nazwa: "Najlepsza pora", v: okno ? `${okno.best.from}–${okno.best.to}` : "—" },
  ];

  return (
    <motion.section
      aria-labelledby={id}
      className="flex min-w-0 flex-col rounded-[14px] border border-[#ececef] bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.28 }}
    >
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <h2 id={id} className="m-0 text-[15px] leading-5 font-semibold">
          Bloki w tym tygodniu
        </h2>
        <span className="text-xs leading-4 text-[#52525b]">pn–nd</span>
      </div>
      <div className="flex flex-col items-center gap-4 px-[18px] py-4">
        <div className="relative size-[132px] flex-none">
          {/* Animacja recharts wyłączona: startuje od zera tylko na kliencie i rozjeżdża hydratację */}
          <ChartContainer config={CONFIG} initialDimension={{ width: 132, height: 132 }} className="aspect-square size-[132px]" aria-hidden="true">
            <PieChart accessibilityLayer={false}>
              {pusty ? (
                <Pie data={KRESKI} dataKey="v" {...PROMIENIE} paddingAngle={5.625} fill="#f0f0f2" stroke="none" isAnimationActive={false} />
              ) : (
                <Pie data={[...legenda]} dataKey="v" nameKey="klucz" {...PROMIENIE} stroke="none" isAnimationActive={false}>
                  {legenda.map((l) => (
                    <Cell key={l.klucz} fill={`var(--color-${l.klucz})`} />
                  ))}
                </Pie>
              )}
            </PieChart>
          </ChartContainer>
          <div data-testid="donut-srodek" className="absolute inset-0 grid place-content-center text-center">
            <b className="text-[28px] leading-[30px] font-semibold tracking-[-.02em] tabular-nums">{w.total}</b>
            <span className="text-xs leading-4 text-[#52525b]">{blocksCountLabel(w.total).split(" ")[1]}</span>
          </div>
        </div>
        {pusty ? (
          <p className="m-0 text-center text-[13px] leading-[18px] text-[#52525b]">
            Zrobione, przeniesione i pominięte bloki zobaczysz tutaj.
          </p>
        ) : (
          <ul className="m-0 flex w-full min-w-0 list-none flex-col gap-[9px] p-0">
            {legenda.map((l) => (
              <li key={l.klucz} className="flex items-center gap-2 text-[13px] whitespace-nowrap text-[#3f3f46]">
                <i className="size-2 flex-none rounded-[2px]" style={{ background: CONFIG[l.klucz].color }} />
                <span>{CONFIG[l.klucz].label}</span>
                <span className="ml-auto pl-2 font-semibold text-[#18181b] tabular-nums">{l.v}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!pusty && (
        <div className="mt-auto grid grid-cols-2 gap-2 px-3.5 pb-3.5">
          {kafelki.map((k) => (
            <div key={k.nazwa} className="min-w-0 rounded-[10px] border border-[#f0f0f2] bg-[#fafafa] px-3 py-2.5">
              <span className="text-xs leading-4 text-[#52525b]">{k.nazwa}</span>
              <b className="block truncate text-lg leading-6 font-semibold tabular-nums">{k.v}</b>
            </div>
          ))}
        </div>
      )}
    </motion.section>
  );
}
