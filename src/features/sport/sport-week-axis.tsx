"use client";

// Karta „Cel tygodnia” (CMSport, wariant hero `axis`): tag z zakresem, tytuł i opis; pasek celu (Progress)
// z segmentami zrobione / w planie (kreski) / brak (pomarańczowe kreski) i plakietką „brakuje …”;
// słupki dzienne (shadcn Charts BarChart, kreski przez <pattern>) z kropkami treningów bez km;
// kolumny dni z treningami. Klik w trwający trening → onRunning, w pozostałe → onOther.
import { useId } from "react";
import { motion } from "motion/react";
import { Bar, BarChart, BarStack, Rectangle, XAxis, YAxis, type BarShapeProps } from "recharts";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Progress } from "@/components/ui/progress";
import { wejscie } from "@/features/today/wejscie";
import { cn } from "@/lib/utils";
import type { AxisDay, AxisTraining, weekGoal } from "./sport-table-model";
import { SportIcon, sportColor } from "./sport-icon";

const RuchomaKarta = motion.create(Card);

// Wysokość wykresu: 28 px na podpis nad słupkiem + 92 px na słupek (maks. z modelu)
const WYS = 120;
const SLUPEK = 92;
const ZIELONY = "#3f7350";

const config: ChartConfig = { zrob: { label: "Zrobione", color: ZIELONY }, plan: { label: "W planie", color: ZIELONY } };

// 1,5 → „1,5”, 3 → „3” (stała, żeby licznik nie subskrybował się co render)
const liczba = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");

// Kreski planu z makiety (.gp): repeating-linear-gradient 45°, 3 px mocniej, 4 px słabiej
const KRESKI = "repeating-linear-gradient(45deg,rgba(63,115,80,.45) 0 3px,rgba(63,115,80,.1) 3px 7px)";
const BRAK = "repeating-linear-gradient(45deg,#fdba74 0 3px,#fff7ed 3px 7px)";

export function SportWeekAxis({
  goal,
  days,
  own,
  onRunning,
  onOther,
}: {
  goal: ReturnType<typeof weekGoal>;
  days: AxisDay[];
  // „Twój sport”: słupki to sesje
  own: boolean;
  onRunning: (t: AxisTraining) => void;
  onOther: (t: AxisTraining) => void;
}) {
  const id = useId();
  const wzor = `kreski-${id.replace(/[^a-zA-Z0-9]/g, "")}`;
  const bar = goal.bar;
  // „0 / 25 km” → „ / 25 km”; „Pole dance 0 / 2 sesje” → „ / 2 sesje”
  const zCelu = bar ? bar.counterText.slice(bar.counterText.indexOf(" / ")) : "";
  // Wiersze wykresu w pikselach: dół zrobiony, góra w planie (proporcje z modelu)
  const wiersze = days.map((d) => {
    const suma = d.doneValue + d.plannedValue;
    return {
      dzien: d.weekday,
      zrob: suma ? (d.heightPx * d.doneValue) / suma : 0,
      plan: suma ? (d.heightPx * d.plannedValue) / suma : 0,
      szczyt: 0,
    };
  });
  const opisWykresu =
    `${own ? "Sesje" : "Kilometry"} w kolejnych dniach tygodnia: ` +
    days.map((d) => `${d.weekday} ${liczba(d.doneValue + d.plannedValue)}`).join(", ");

  return (
    <RuchomaKarta
      role="region"
      aria-labelledby={`${id}-t`}
      className="gap-[18px] rounded-[14px] border-[#ececef] bg-white px-[22px] pt-5 pb-4 shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      {...wejscie(0.06)}
    >
      <div className="min-w-0">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[.06em] text-muted-foreground uppercase tabular-nums">
          <span className="rounded-[6px] bg-[#fdf6dc] px-[7px] py-0.5 tracking-[.04em] text-[#7a5a06]">cel tygodnia</span>
          {goal.range}
        </span>
        <h2 id={`${id}-t`} className="mt-1.5 mb-1.5 text-xl leading-[26px] font-semibold tracking-[-.02em]">
          {goal.title}
        </h2>
        <p className="m-0 text-sm text-muted-foreground">{goal.description}</p>
      </div>

      {(bar || goal.workouts) && (
        <div className="flex flex-col gap-2 rounded-[12px] border border-[#ececee] bg-[#fcfcfb] px-3.5 py-3">
          <div className="flex flex-wrap items-baseline gap-2.5 text-[13px] text-[#52525b]">
            {bar && (
              <>
                <span>{bar.label}</span>
                <b className="text-xl leading-6 font-semibold text-foreground tabular-nums">
                  <NumberTicker value={bar.done} format={liczba} decimalPlaces={1} />
                  <small className="ml-0.5 text-xs font-medium text-[#8a8a93]">{zCelu}</small>
                </b>
                <span className="text-xs text-brand-foreground tabular-nums">{bar.withPlanText}</span>
                {bar.missingBadge && (
                  <Badge className="h-auto rounded-full border-0 bg-[#fff7ed] px-2 py-px text-[11px] font-semibold text-[#9a3412] tabular-nums">
                    {bar.missingBadge}
                  </Badge>
                )}
              </>
            )}
            {goal.workouts && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{goal.workouts.text}</span>}
          </div>
          {bar && (
            <div className="relative h-3 origin-left motion-safe:animate-[rh-sgin_.8s_cubic-bezier(.16,1,.3,1)_both]">
              <Progress
                value={Math.round(bar.donePct)}
                aria-label={bar.aria}
                className="h-3 bg-[#f0f0f1] [&>*]:bg-[#3f7350] [&>*]:transition-none"
              />
              <i
                aria-hidden="true"
                className="absolute inset-y-0"
                style={{ left: `${bar.donePct}%`, width: `${bar.planPct}%`, background: KRESKI }}
              />
              {bar.missingBadge && (
                <i
                  aria-hidden="true"
                  title={bar.missingBadge}
                  className="absolute inset-y-0 rounded-r-full"
                  style={{ left: `${bar.donePct + bar.planPct}%`, width: `${bar.missingPct}%`, background: BRAK }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Słupki rosną od podstawy (y = 120) z opóźnieniem 150 + 60·i ms; animacja recharts wyłączona (hydratacja) */}
      <div role="img" aria-label={opisWykresu} className="-mb-3.5">
        <ChartContainer config={config} initialDimension={{ width: 640, height: WYS }} className="aspect-auto h-[120px] w-full">
          <BarChart data={wiersze} margin={{ top: WYS - SLUPEK, right: 0, bottom: 0, left: 0 }} barCategoryGap={6} accessibilityLayer={false}>
            <defs>
              <pattern id={wzor} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={7} height={7} fill="rgba(63,115,80,.1)" />
                <rect width={3} height={7} fill="rgba(63,115,80,.45)" />
              </pattern>
            </defs>
            <XAxis dataKey="dzien" hide />
            <YAxis hide domain={[0, SLUPEK]} />
            <BarStack stackId="d" radius={[7, 7, 3, 3]}>
              {(["zrob", "plan"] as const).map((k) => (
                <Bar
                  key={k}
                  dataKey={k}
                  maxBarSize={44}
                  isAnimationActive={false}
                  fill={k === "zrob" ? ZIELONY : `url(#${wzor})`}
                  shape={(p: BarShapeProps) => (
                    <Rectangle
                      {...p}
                      className="origin-[50%_120px] motion-safe:animate-[rh-grow_.8s_cubic-bezier(.16,1,.3,1)_backwards]"
                      style={{ animationDelay: `${150 + p.index * 60}ms` }}
                    />
                  )}
                />
              ))}
            </BarStack>
            {/* Szczyt: podpis nad słupkiem, czerwony obrys dziś (.hb-col.td), kropki treningów bez km */}
            <Bar
              dataKey="szczyt"
              stackId="d"
              maxBarSize={44}
              isAnimationActive={false}
              shape={(p: BarShapeProps) => {
                const d = days[p.index];
                if (!d) return <g />;
                const srodek = p.x + p.width / 2;
                const maSlupek = d.label !== null;
                const yKropek = maSlupek ? p.y - 30 : WYS - 9;
                return (
                  <g>
                    {maSlupek && d.isToday && (
                      <rect x={p.x - 3.5} y={p.y - 3.5} width={p.width + 7} height={WYS - p.y + 3.5} rx={9} fill="none" stroke="#dc2626" strokeWidth={1.5} />
                    )}
                    {maSlupek && (
                      <text x={srodek} y={p.y - (d.isToday ? 10 : 6)} textAnchor="middle" fontSize={11} fontWeight={600} fill={d.isToday ? "#dc2626" : "#52525b"}>
                        {d.label}
                      </text>
                    )}
                    {d.dots.map((o, k) => {
                      const c = sportColor(o.kind, o.color).c;
                      const x = srodek + (k - (d.dots.length - 1) / 2) * 14;
                      return o.planned ? (
                        <circle key={o.key} cx={x} cy={yKropek} r={4} fill="#fff" stroke={c} strokeWidth={2}>
                          <title>{o.title}</title>
                        </circle>
                      ) : (
                        <circle key={o.key} cx={x} cy={yKropek} r={5} fill={c}>
                          <title>{o.title}</title>
                        </circle>
                      );
                    })}
                  </g>
                );
              }}
            />
          </BarChart>
        </ChartContainer>
      </div>

      <div role="list" aria-label="Treningi w tym tygodniu" className="grid grid-cols-7 border-t border-input">
        {days.map((d) => (
          <div key={d.date} role="listitem" className="flex min-w-0 flex-col gap-1.5 border-l border-dashed border-[#f0f0f1] px-1.5 pt-2 pb-1 first:border-l-0">
            <span className={cn("text-[11px] text-[#8a8a93] tabular-nums", d.isToday && "text-[#dc2626]")}>
              <b className={cn("font-semibold text-[#52525b]", d.isToday && "text-[#dc2626]")}>{d.weekday}</b> {d.dayNum}
            </span>
            {d.trainings.map((t) => (
              <button
                key={t.key}
                type="button"
                title={t.title}
                onClick={() => (t.status === "in_progress" ? onRunning(t) : onOther(t))}
                className="flex min-w-0 cursor-pointer items-start gap-1.5 rounded-[6px] border-0 bg-transparent p-0 text-left text-foreground outline-none focus-visible:shadow-focus"
              >
                <SportIcon kind={t.kind} color={t.color} size={13} planned={t.status === "planned"} className="size-[26px]" />
                <span className="flex min-w-0 flex-col">
                  <b className={cn("text-xs leading-[15px] font-medium", t.status === "in_progress" && "text-[#dc2626]")}>{t.title}</b>
                  <em className="text-[11px] text-[#8a8a93] not-italic tabular-nums">{t.subtitle}</em>
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </RuchomaKarta>
  );
}
