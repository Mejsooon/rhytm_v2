"use client";

// Hero Dziś (CMToday: .hero, .sg, .hm, .plot, .hbar, .tip): postęp dnia, trzy liczby i godziny w blokach z 7 dni.
// shadcn Card + Progress (segmenty dnia) + Charts BarChart (słupki skumulowane, dymek ChartTooltip).
// Wariant pusty z CMEmptyToday: zachęta, szkic słupków i „Dodaj pierwszy blok”.
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { Bar, BarChart, BarStack, CartesianGrid, Cell, Rectangle, XAxis, YAxis, type BarShapeProps } from "recharts";
import { motion } from "motion/react";

import { Button } from "@/components/controls";
import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { rowsForm } from "@/features/pages/rows-label";
import { cn } from "@/lib/utils";
import type { TodayData } from "./load-today";
import type { TodayBlock } from "./status-model";
import { PASTEL, blockStreak, dayHero, nextUp, topCategory, weekBars, weekCounts } from "./today-stats";

// Card z wejściem przez motion (makieta CMToday: .rise .6s, opóźnienia kolejnych kart)
const RuchomaKarta = motion.create(Card);

const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
// „od środy plan”
const DNI_DOPELNIACZ = ["poniedziałku", "wtorku", "środy", "czwartku", "piątku", "soboty", "niedzieli"];
const PUSTE_SLUPKI = [46, 62, 38, 54, 70, 30, 22];

// 30,5 → „30,5”, 3 → „3”
const liczba = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const fh = (v: number) => `${liczba(v)} h`;

export function HeroCard({
  data,
  blocks,
  nowMin,
  range,
  empty,
  onAddBlock,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  nowMin: number;
  range: "week" | "prev";
  empty: boolean;
  onAddBlock: () => void;
}) {
  const id = useId();
  const [hov, setHov] = useState<number | null>(null);
  const { today, weekStartDate, profile } = data;
  const prev = range === "prev";
  const od = prev ? addDays(weekStartDate, -7) : weekStartDate;
  const doo = addDays(od, 6);
  const m1 = MIESIACE[Number(od.slice(5, 7)) - 1];
  const m2 = MIESIACE[Number(doo.slice(5, 7)) - 1];
  const zakres = `tydzień ${Number(od.slice(8))}${m1 === m2 ? "" : ` ${m1}`}–${Number(doo.slice(8))} ${m2}`;
  const zegar = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, profile.clock);

  const wykres = weekBars(blocks, data.categories, od, today, range);
  const naglowekWykresu = "text-xs tracking-[.06em] uppercase font-semibold text-[#bcd3c2]";
  const podpisyDni = (
    <div className="mt-2 grid grid-cols-7 text-center text-xs text-[#c5d6ca]" aria-hidden="true">
      {wykres.days.map((d) => (
        <span key={d.day} className={cn(d.state === "today" && "font-semibold text-[#f6e7a6]", d.state === "plan" && "text-[#8eab97]")}>
          {d.label}
        </span>
      ))}
    </div>
  );
  const kropka = "size-2 rounded-[2px]";
  // Card shadcn dopasowana do .hero z makiety (bez ramki i cienia, ciemna zieleń)
  const sekcja =
    "relative grid grid-cols-[270px_minmax(0,1fr)] gap-7 overflow-hidden rounded-[16px] border-0 bg-[#1d3527] p-6 text-[#f4f7f4] shadow-none max-[860px]:grid-cols-1";
  const etykieta = (
    <span className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[.06em] text-[#bcd3c2] uppercase">
      <span className="rounded-[6px] bg-[rgba(246,231,166,.16)] px-[7px] py-0.5 tracking-[.04em] text-[#f6e7a6]">rytm</span>
      {zakres}
    </span>
  );
  const tytulKlasa = "mt-3 mb-3.5 text-[26px] leading-8 font-semibold tracking-[-.02em] text-white";
  const liczbaKlasa = "mt-0.5 ml-0 text-[22px] leading-7 font-semibold tracking-[-.02em] whitespace-nowrap tabular-nums";
  const podpisLiczby = "block overflow-hidden text-xs text-ellipsis whitespace-nowrap text-[#8eab97]";

  if (empty) {
    const kategorie = data.categories.filter((c) => !c.hidden).slice(0, 4);
    return (
      <RuchomaKarta role="region" aria-labelledby={id} className={sekcja} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.12 }}>
        <div className="flex min-w-0 flex-col">
          {etykieta}
          <h2 id={id} className={tytulKlasa}>Tu zobaczysz rytm swojego tygodnia</h2>
          <div className="grid grid-cols-6 gap-1" role="img" aria-label="Brak bloków na dziś">
            {Array.from({ length: 6 }, (_, i) => (
              <Progress key={i} value={0} aria-hidden="true" className="bg-transparent shadow-[inset_0_0_0_1px_rgba(255,255,255,.16)]" />
            ))}
          </div>
          <span className="mt-2 text-xs text-[#a9c2b0]">Brak bloków na dziś</span>
          <p className="mt-3.5 mb-4 text-[13px] leading-[18px] text-[#c5d6ca]">
            Dodaj pierwszy blok, a tu pojawi się postęp dnia i wykres tygodnia.
          </p>
          <div>
            <Button
              onClick={onAddBlock}
              className="h-[34px] rounded-[8px] border-[#ecd77d] bg-[#f6e7a6] px-3 text-[#3d3206] hover:bg-[#f1dd86] hover:text-[#3d3206]"
            >
              <Plus size={15} aria-hidden="true" />
              Dodaj pierwszy blok
            </Button>
          </div>
          <dl className="mx-0 mt-5 mb-0 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
            {[
              ["Następny", "—", "brak planu"],
              ["W blokach", "0 h", "ten tydzień"],
              ["Seria", "0 dni", "zacznij dziś"],
            ].map(([k, v, p]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-[#a9c2b0]">{k}</dt>
                <dd className={cn(liczbaKlasa, "text-white/35")}>{v}</dd>
                <span className={podpisLiczby}>{p}</span>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex min-w-0 flex-col">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className={naglowekWykresu}>Godziny w blokach · 7 dni</h3>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#d3e0d7]">
              {kategorie.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1.5">
                  <i className={kropka} style={{ background: PASTEL[c.color.toLowerCase()] ?? "#c4c4cc" }} />
                  {c.name}
                </span>
              ))}
            </div>
          </div>
          <div className="relative h-[196px] flex-[1_0_196px]">
            <div aria-hidden="true" className="absolute inset-0">
              {[25, 50, 75].map((t) => (
                <span key={t} className="absolute inset-x-0 border-t border-dashed border-white/10" style={{ top: `${t}%` }} />
              ))}
              <div className="absolute inset-0 grid grid-cols-7 items-end">
                {wykres.days.map((d, i) => (
                  <div key={d.day} className="flex h-full items-end justify-center">
                    <div
                      className={cn(
                        "w-[min(46px,60%)] origin-bottom rounded-[7px] border-[1.5px] border-dashed motion-safe:animate-[rh-grow_.9s_cubic-bezier(.16,1,.3,1)_both]",
                        d.state === "today" ? "border-[#f6e7a6] bg-[rgba(246,231,166,.06)]" : "border-white/[.22] bg-white/[.03]",
                      )}
                      style={{ height: `${PUSTE_SLUPKI[i]}%`, animationDelay: `${120 + i * 60}ms` }}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="absolute top-[22%] left-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2b4636] px-2.5 py-1 text-xs tracking-[.04em] text-[#c5d6ca] shadow-[0_0_0_4px_#1d3527]">
              brak danych
            </div>
          </div>
          {podpisyDni}
        </div>
      </RuchomaKarta>
    );
  }

  // Lewa część: zakres „Ten tydzień” albo „Poprzedni”
  const godzinyDone = (from: IsoDate, to: IsoDate) =>
    blocks.filter((b) => b.status === "done" && b.day >= from && b.day <= to).reduce((s, b) => s + b.durationMin, 0) / 60;
  const seria = blockStreak(blocks, today);
  const top = topCategory(blocks, data.categories, od, doo);
  let tytul: string;
  let segmenty: ("ok" | "lv" | "")[];
  let podpis: string;
  let opisPaska: string;
  let zdanie: string;
  let liczby: { k: string; v: string; p: string; y?: boolean }[];

  if (prev) {
    const w = weekCounts(blocks, od, doo);
    const zakonczone = w.done + w.missed + w.pending;
    const procent = zakonczone > 0 ? Math.round((100 * w.done) / zakonczone) : null;
    const a = Math.round(w.done / 7);
    const b = Math.round(w.total / 7);
    const nSeg = Math.min(b, 12);
    const ok = b > 0 ? Math.round((a * nSeg) / b) : 0;
    tytul = `Zeszły tydzień: ${liczba(godzinyDone(od, doo))} h w blokach`;
    segmenty = Array.from({ length: nSeg }, (_, i) => (i < ok ? "ok" : ""));
    podpis = `${a} z ${b} ${b === 1 ? "bloku" : "bloków"} średnio dziennie`;
    opisPaska = `Średnio ${a} z ${b} ${b === 1 ? "bloku" : "bloków"} dziennie`;
    zdanie = [
      top && `Najwięcej czasu poszło na ${top.name.toLowerCase()} — ${fh(top.hours)}.`,
      procent !== null && `Ukończone ${procent}% bloków.`,
    ]
      .filter(Boolean)
      .join(" ");
    liczby = [
      { k: "Ukończone", v: procent === null ? "—" : `${procent}%`, p: "z planu" },
      { k: "W blokach", v: fh(godzinyDone(od, doo)), p: "cały tydzień" },
    ];
  } else {
    const h = dayHero(blocks, today);
    tytul = h.title;
    segmenty = h.segments;
    podpis = h.label;
    opisPaska = `Bloki dziś: ${h.done} z ${h.total} zrobione`;
    zdanie =
      (top ? `Najwięcej czasu w tym tygodniu idzie na ${top.name.toLowerCase()} — ${fh(top.hours)}.` : "") +
      (h.pending > 0 && h.planned === 0 && h.running === 0 ? `${top ? " " : ""}Zostało podsumować dzień.` : "");
    // Następny: planowany dziś; bez niego po 18:00 pora snu, wcześniej pierwszy blok jutra
    const nastepny = nextUp(blocks, today);
    const [hs, ms] = profile.sleepBedtime.split(":").map(Number);
    const pierwsza =
      nastepny && nastepny.day === today
        ? { k: "Następny", v: zegar(nastepny.startMin), p: nastepny.title }
        : nowMin >= 18 * 60
          ? { k: "Sen", v: formatClockTime(hs, ms, profile.clock), p: "cel na dziś" }
          : nastepny
            ? { k: "Następny", v: zegar(nastepny.startMin), p: `jutro · ${nastepny.title}` }
            : { k: "Następny", v: "—", p: "brak planu" };
    liczby = [pierwsza, { k: "W blokach", v: fh(godzinyDone(od, doo)), p: "ten tydzień" }];
  }
  liczby.push({ k: "Seria", v: `${seria} ${rowsForm(seria) === "one" ? "dzień" : "dni"}`, p: "bez przerwy", y: true });

  // Prawa część: słupki skumulowane po kategoriach, dymek na najechanie i fokus
  const nazwy = wykres.legend.map((l) => l.name);
  const wPodziale = nazwy.length > 1 ? `${nazwy.slice(0, -1).join(", ")} i ${nazwy.at(-1)}` : nazwy[0];
  const pierwszyPlan = wykres.days.find((d) => d.state === "plan");
  const opisWykresu =
    "Godziny w blokach dzień po dniu" +
    (wPodziale ? `, w podziale na ${wPodziale}` : "") +
    (pierwszyPlan ? `; od ${DNI_DOPELNIACZ[weekdayOf(pierwszyPlan.day) - 1]} plan` : "");
  const dymek = hov === null ? null : wykres.days[hov];
  // Dane wykresu: wiersz na dzień, kolumna na kategorię; „szczyt” (0) kończy stos i niesie podpis nad słupkiem
  const wiersze = wykres.days.map((d) => ({ dzien: d.label, szczyt: 0, ...Object.fromEntries(d.segs.map((s) => [s.key, s.hours])) }));
  const config: ChartConfig = Object.fromEntries(wykres.legend.map((l) => [l.key, { label: l.name, color: l.color }]));
  // Identyfikator wzoru kresek bez znaków, których nie lubi url(#…)
  const wzor = (key: string) => `kreski-${id.replace(/[^a-zA-Z0-9]/g, "")}-${key}`;

  return (
    <RuchomaKarta role="region" aria-labelledby={id} className={sekcja} data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}>
      <div className="flex min-w-0 flex-col">
        {etykieta}
        <h2 id={id} className={tytulKlasa}>{tytul}</h2>
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(segmenty.length, 1)}, minmax(0, 1fr))` }}
          role="img"
          aria-label={opisPaska}
        >
          {segmenty.map((s, i) => (
            <Progress
              key={i}
              aria-hidden="true"
              value={s === "ok" ? 100 : s === "lv" ? 50 : 0}
              className={cn(
                "origin-left bg-white/[.12] motion-safe:animate-[rh-sgin_.6s_cubic-bezier(.16,1,.3,1)_both] [&>*]:transition-none",
                s === "ok" && "[&>*]:bg-[#86cfa0]",
                s === "lv" && "bg-[rgba(246,231,166,.28)] [&>*]:bg-[#f6e7a6]",
              )}
              style={{ animationDelay: `${150 + i * 70}ms` }}
            />
          ))}
        </div>
        <span className="mt-2 text-xs text-[#a9c2b0]">{podpis}</span>
        <p className="mt-3.5 mb-[18px] text-[13px] leading-[18px] text-[#c5d6ca]">{zdanie}</p>
        <dl className="mx-0 mt-auto mb-0 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
          {liczby.map((l) => (
            <div key={l.k} className="min-w-0">
              <dt className="text-xs text-[#a9c2b0]">{l.k}</dt>
              <dd className={cn(liczbaKlasa, l.y ? "text-[#f6e7a6]" : "text-white")}>{l.v}</dd>
              <span className={podpisLiczby}>{l.p}</span>
            </div>
          ))}
        </dl>
      </div>
      <div className="min-w-0">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className={naglowekWykresu}>Godziny w blokach · 7 dni</h3>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#d3e0d7]">
            {wykres.legend.map((l) => (
              <span key={l.key} className="inline-flex items-center gap-1.5">
                <i className={kropka} style={{ background: l.color }} />
                {l.name}
              </span>
            ))}
            {!prev && (
              <span className="inline-flex items-center gap-1.5">
                <i className={cn(kropka, "bg-[repeating-linear-gradient(135deg,#8eab97_0_2px,transparent_2px_4px)] shadow-[inset_0_0_0_1px_#8eab97]")} />
                plan
              </span>
            )}
          </div>
        </div>
        <div className="relative h-[196px]">
          <div role="img" aria-label={opisWykresu} className="absolute inset-0">
            {/* Słupki rosną od podstawy wykresu (y = 196) tylko przy dozwolonym ruchu; animacja recharts wyłączona,
                bo startuje od zera tylko na kliencie i rozjeżdża hydratację */}
            <ChartContainer
              config={config}
              initialDimension={{ width: 600, height: 196 }}
              className="aspect-auto h-[196px] w-full motion-safe:[&_.recharts-bar:not(.szczyt)]:origin-[50%_196px] motion-safe:[&_.recharts-bar:not(.szczyt)]:animate-[rh-grow_.9s_cubic-bezier(.16,1,.3,1)_both]"
            >
              <BarChart data={wiersze} margin={{ top: 24, right: 0, bottom: 0, left: 0 }} barCategoryGap="20%" accessibilityLayer={false}>
                <defs>
                  {wykres.legend.map((l) => (
                    <pattern key={l.key} id={wzor(l.key)} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width={7} height={7} fill={l.color} />
                      <rect width={3} height={7} fill="rgba(29,53,39,.55)" />
                    </pattern>
                  ))}
                </defs>
                <CartesianGrid vertical={false} horizontalPoints={[49, 98, 147]} stroke="rgba(255,255,255,.1)" strokeDasharray="4 4" />
                <XAxis dataKey="dzien" hide />
                <YAxis hide domain={[0, wykres.max]} />
                {/* Dymek sterowany przyciskami dni (najechanie i fokus), nie myszą nad wykresem */}
                <ChartTooltip
                  active={hov !== null}
                  defaultIndex={hov ?? undefined}
                  cursor={false}
                  isAnimationActive={false}
                  position={{ y: 8 }}
                  wrapperStyle={{ zIndex: 3 }}
                  content={() =>
                    dymek && (
                      <div
                        data-testid="dymek"
                        className="pointer-events-none w-[190px] rounded-[10px] bg-white px-3 py-2.5 text-[#18181b] shadow-[0_10px_30px_rgba(0,0,0,.25)]"
                      >
                        <b className="mb-1.5 block text-[13px] tabular-nums">
                          {`${dymek.label} · ${fh(dymek.total)}${dymek.state === "plan" ? " · plan" : ""}`}
                        </b>
                        {wykres.legend.map((l) => (
                          <div key={l.key} className="flex items-center gap-2 text-xs leading-5 text-[#3f3f46]">
                            <i className={kropka} style={{ background: l.color }} />
                            {l.name}
                            <span className="ml-auto font-semibold text-[#18181b] tabular-nums">
                              {fh(dymek.segs.find((s) => s.key === l.key)?.hours ?? 0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  }
                />
                {/* Cały stos zaokrąglony jak jeden słupek; między kategoriami 2 px tła (.hbar>i+i) */}
                <BarStack stackId="h" radius={7}>
                  {wykres.legend.map((l) => (
                    <Bar
                      key={l.key}
                      dataKey={l.key}
                      maxBarSize={46}
                      isAnimationActive={false}
                      shape={(p: BarShapeProps) => (
                        <Rectangle {...p} height={wykres.days[p.index]?.segs[0]?.key === l.key ? p.height : Math.max(0, p.height - 2)} />
                      )}
                    >
                      {/* Przyszłe dni jako plan: kreski z <pattern> i przygaszenie (.hbar.fu) */}
                      {wykres.days.map((d) => (
                        <Cell
                          key={d.day}
                          fill={d.state === "plan" ? `url(#${wzor(l.key)})` : `var(--color-${l.key})`}
                          opacity={d.state === "plan" ? 0.5 : 1}
                        />
                      ))}
                    </Bar>
                  ))}
                </BarStack>
                {/* Szczyt stosu: liczba godzin nad słupkiem i obwódka dzisiejszego dnia (.hbar.td) */}
                <Bar
                  dataKey="szczyt"
                  stackId="h"
                  maxBarSize={46}
                  isAnimationActive={false}
                  className="szczyt"
                  shape={(p: BarShapeProps) => {
                    const d = wykres.days[p.index];
                    const podstawa = (p.background?.y ?? p.y) + (p.background?.height ?? 0);
                    return (
                      <g>
                        {d.state === "today" && d.total > 0 && (
                          <rect x={p.x - 1} y={p.y - 1} width={p.width + 2} height={podstawa - p.y + 2} rx={8} fill="none" stroke="#f6e7a6" strokeWidth={2} />
                        )}
                        <text
                          x={p.x + p.width / 2}
                          y={p.y - 6}
                          textAnchor="middle"
                          fontSize={11}
                          fill={d.state === "plan" ? "#8eab97" : "#d3e0d7"}
                          className="tabular-nums"
                        >
                          {d.total ? liczba(d.total) : "–"}
                        </text>
                      </g>
                    );
                  }}
                />
              </BarChart>
            </ChartContainer>
          </div>
          <div className="absolute inset-0 grid grid-cols-7">
            {wykres.days.map((d, i) => (
              <button
                key={d.day}
                type="button"
                aria-label={`${d.label}: ${fh(d.total)}${d.state === "plan" ? " (plan)" : ""}`}
                onMouseEnter={() => setHov(i)}
                onFocus={() => setHov(i)}
                onMouseLeave={() => setHov(null)}
                onBlur={() => setHov(null)}
                className="cursor-crosshair border-0 bg-transparent p-0 hover:bg-[linear-gradient(to_bottom,rgba(255,255,255,0),rgba(255,255,255,.06))] focus-visible:bg-[linear-gradient(to_bottom,rgba(255,255,255,0),rgba(255,255,255,.06))]"
              />
            ))}
          </div>
        </div>
        {podpisyDni}
      </div>
    </RuchomaKarta>
  );
}
