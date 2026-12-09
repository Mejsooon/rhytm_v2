"use client";

// Wiersz wykresów Sportu (CMSport .row2): „Czas wg sportu” (shadcn Pie Chart „Donut with Text”, legenda)
// i „Tempo biegu” (Line Chart „Dots” z gradientem, odwrócona oś, ToggleGroup Wszystkie / Spokojne).
// W wariancie „Twój sport” zamiast wykresów karta „Twój sport” z trzema kafelkami.
import { useId, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Area, CartesianGrid, ComposedChart, Line, Pie, PieChart, XAxis, YAxis, type DotItemDotProps } from "recharts";

import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { wejscie } from "@/features/today/wejscie";
import { formatPace, type SportItem } from "./model";
import { paceSeries, timeBySport } from "./overview-model";
import { sportColor } from "./sport-icon";
import type { ownTiles } from "./sport-table-model";

const RuchomaKarta = motion.create(Card);
const KARTA = "gap-0 rounded-[14px] border-[#ececef] bg-white py-0 shadow-[0_1px_2px_rgba(16,24,40,.04)]";
const SKROT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const ZIELONY = "#3f7350";

const configDonut: ChartConfig = { minuty: { label: "Czas" } };
const configTempa: ChartConfig = { paceS: { label: "Tempo", color: ZIELONY } };

export function SportCharts({ items, month, monthName }: { items: SportItem[]; month: string; monthName: string }) {
  const id = useId();
  const gradient = `tempo-${id.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [tryb, setTryb] = useState<"all" | "calm">("all");
  const czas = timeBySport(items, month);
  const tempo = paceSeries(items, month, tryb);
  const skrot = SKROT[Number(month.slice(5, 7)) - 1];

  const kawalki = czas.slices.map((s) => ({ ...s, fill: sportColor(s.kind, s.color).c }));
  // Oś Y odwrócona (szybciej u góry), podziałka co 30 s; jeden poziom tempa dostaje drugi pod sobą
  const szybko = tempo.domain?.fastS ?? 300;
  const wolno = Math.max(tempo.domain?.slowS ?? 390, szybko + 30);
  const podzialka = Array.from({ length: (wolno - szybko) / 30 + 1 }, (_, k) => szybko + k * 30);
  const opisTempa = `Tempo biegów, ${monthName}: ${tempo.points.map((p) => `${p.date.slice(8, 10)}.${p.date.slice(5, 7)} ${p.label}`).join(", ") || "brak biegów"}`;
  const opisDonuta = `Czas wg sportu, ${monthName}: ${czas.totalHours} godzin. ${czas.slices.map((s) => `${s.label} ${s.duration}, ${s.percent}%`).join("; ")}`;

  return (
    <div className="grid grid-cols-[270px_minmax(0,1fr)] gap-5 max-[1100px]:grid-cols-1">
      <RuchomaKarta
        role="region"
        aria-labelledby={`${id}-don`}
        className={`${KARTA} items-center gap-3.5 px-[18px] py-4`}
        {...wejscie(0.28)}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <h2 id={`${id}-don`} className="m-0 text-[15px] leading-5 font-semibold">
            Czas wg sportu
          </h2>
          <span className="text-xs text-muted-foreground">{monthName}</span>
        </div>
        <div role="img" aria-label={opisDonuta} className="relative size-[132px] flex-none">
          <ChartContainer config={configDonut} initialDimension={{ width: 132, height: 132 }} className="aspect-square size-[132px]">
            <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
              {/* Tło pierścienia (#f4f4f5), na nim kawałki sportów z przerwą 2 px */}
              <Pie data={[{ v: 1 }]} dataKey="v" innerRadius={47} outerRadius={61} fill="#f4f4f5" stroke="none" isAnimationActive={false} />
              <Pie
                data={kawalki}
                dataKey="minutes"
                nameKey="label"
                innerRadius={47}
                outerRadius={61}
                startAngle={90}
                endAngle={-270}
                paddingAngle={kawalki.length > 1 ? 2 : 0}
                stroke="none"
                isAnimationActive={false}
              />
            </PieChart>
          </ChartContainer>
          <div aria-hidden="true" className="absolute inset-0 grid place-content-center text-center">
            <b className="text-[26px] leading-7 font-semibold tracking-[-.02em] tabular-nums">{czas.totalHours}</b>
            <span className="text-xs text-muted-foreground">godzin</span>
          </div>
        </div>
        <ul className="m-0 flex w-full list-none flex-col gap-[7px] p-0">
          {kawalki.map((s) => (
            <li key={`${s.kind}:${s.label}`} className="grid grid-cols-[10px_minmax(0,1fr)_auto_34px] items-center gap-2 text-[13px]">
              <i aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: s.fill }} />
              <span className="truncate">{s.label}</span>
              <b className="text-xs font-medium tabular-nums">{s.duration}</b>
              <span className="text-right text-xs text-muted-foreground tabular-nums">{`${s.percent}%`}</span>
            </li>
          ))}
        </ul>
      </RuchomaKarta>

      <RuchomaKarta role="region" aria-labelledby={`${id}-tempo`} className={`${KARTA} flex flex-col`} {...wejscie(0.32)}>
        <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
          <div>
            <h2 id={`${id}-tempo`} className="m-0 text-[15px] leading-5 font-semibold">
              Tempo biegu
            </h2>
            <span className="block text-xs text-muted-foreground">min/km · wyżej = szybciej</span>
          </div>
          {/* .seg z makiety na ToggleGroup */}
          <ToggleGroup
            type="single"
            value={tryb}
            onValueChange={(v) => v && setTryb(v as "all" | "calm")}
            aria-label="Rodzaj biegu"
            className="gap-0.5 rounded-[9px] bg-[#f0f0f2] p-[3px]"
          >
            {(
              [
                ["all", "Wszystkie"],
                ["calm", "Spokojne"],
              ] as const
            ).map(([v, t]) => (
              <ToggleGroupItem
                key={v}
                value={v}
                className="h-7 rounded-[7px] px-3 text-sm font-medium text-[#52525b] data-[spacing=0]:rounded-[7px] data-[state=on]:bg-white data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,.08)]"
              >
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div role="img" aria-label={opisTempa} className="flex-1 px-[18px] pt-[18px] pb-3">
          {tempo.points.length === 0 ? (
            <p className="m-0 grid h-[200px] place-items-center text-sm text-muted-foreground">Brak biegów z czasem w tym miesiącu.</p>
          ) : (
            <ChartContainer config={configTempa} initialDimension={{ width: 460, height: 224 }} className="aspect-auto h-[224px] w-full">
              <ComposedChart data={tempo.points} margin={{ top: 22, right: 12, bottom: 0, left: 0 }} accessibilityLayer={false}>
                <defs>
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor={ZIELONY} stopOpacity={0.22} />
                    <stop offset="1" stopColor={ZIELONY} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="day"
                  type="number"
                  domain={[1, tempo.xTicks.at(-1) ?? 30]}
                  ticks={tempo.xTicks}
                  tickFormatter={(d: number) => `${d} ${skrot}`}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={12}
                  fontSize={12}
                />
                <YAxis
                  dataKey="paceS"
                  reversed
                  domain={[szybko, wolno]}
                  ticks={podzialka}
                  tickFormatter={(s: number) => formatPace(s)}
                  tickLine={false}
                  axisLine={false}
                  width={34}
                  fontSize={11}
                  allowDataOverflow
                />
                <CartesianGrid vertical={false} stroke="#f0f0f2" />
                <ChartTooltip
                  cursor={false}
                  content={({ active, payload }) =>
                    active && payload?.[0] ? (
                      <div className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                        {(payload[0].payload as (typeof tempo.points)[number]).tooltip}
                      </div>
                    ) : null
                  }
                />
                <Area
                  dataKey="paceS"
                  baseValue={wolno}
                  fill={`url(#${gradient})`}
                  stroke="none"
                  isAnimationActive={false}
                  className="motion-safe:animate-[rh-fade_.8s_ease_.7s_backwards]"
                />
                <Line
                  dataKey="paceS"
                  stroke={ZIELONY}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  isAnimationActive={false}
                  className="[&_.recharts-line-curve]:motion-safe:animate-[rh-draw_1.4s_cubic-bezier(.16,1,.3,1)_.3s_backwards]"
                  activeDot={false}
                  dot={(p: DotItemDotProps) => {
                    const punkt = tempo.points[p.index];
                    if (!punkt || p.cx == null || p.cy == null) return <g key={p.index} />;
                    const szer = punkt.label.length * 6.5 + 10;
                    return (
                      <g key={punkt.key}>
                        <title>{punkt.tooltip}</title>
                        <rect x={p.cx - szer / 2} y={p.cy - 27} width={szer} height={17} rx={5} fill={punkt.fastest ? "#fdf6dc" : "#fff"} />
                        <text x={p.cx} y={p.cy - 14} textAnchor="middle" fontSize={11} fontWeight={600} fill={punkt.fastest ? "#713f12" : "#2f5239"}>
                          {punkt.label}
                        </text>
                        <circle cx={p.cx} cy={p.cy} r={5} fill={punkt.fastest ? "#f6e7a6" : "#fff"} stroke={punkt.fastest ? "#8a6408" : ZIELONY} strokeWidth={2.5} />
                      </g>
                    );
                  }}
                />
              </ComposedChart>
            </ChartContainer>
          )}
        </div>
      </RuchomaKarta>
    </div>
  );
}

// Karta „Twój sport” (CMSport .polec) zamiast wykresów: trzy kafelki w kolorze sportu i notka
export function OwnSportCard({ name, color, tiles }: { name: string; color?: string; tiles: ReturnType<typeof ownTiles> }) {
  const id = useId();
  const k = sportColor("other", color);
  return (
    <RuchomaKarta role="region" aria-labelledby={`${id}-t`} className={KARTA} {...wejscie(0.28)}>
      <div className="flex items-center justify-between gap-2 px-[18px] pt-4">
        <h2 id={`${id}-t`} className="m-0 text-[15px] leading-5 font-semibold">
          {`Twój sport: ${name}`}
        </h2>
        <Link href="/ustawienia/ogolne" className="text-xs text-foreground underline underline-offset-2">
          Zmień w Ustawieniach → Twój sport
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-3 px-[18px] py-3.5">
        {[tiles.last, tiles.avgSession, tiles.avgEffort].map((t) => (
          <div key={t.label} className="flex min-w-0 flex-col gap-0.5 rounded-[12px] p-3" style={{ background: k.bg }}>
            <span className="text-xs text-muted-foreground">{t.label}</span>
            <b className="truncate text-base font-semibold tabular-nums" style={{ color: k.ink }}>
              {t.value}
            </b>
            <span className="text-xs text-muted-foreground tabular-nums">{t.caption}</span>
          </div>
        ))}
      </div>
      <p className="m-0 px-[18px] pb-4 text-sm text-muted-foreground">
        Bieg i siłownia są ukryte, bo nie zaznaczono ich w „Twój sport”. Wszystkie rodzaje treningów nadal są w filtrze tabeli.
      </p>
    </RuchomaKarta>
  );
}
