"use client";

// Karty KPI na Dziś (CMToday: .stats, .st, .d): bloki zrobione, skupienie dziś, sen i sport w tygodniu.
// shadcn dashboard-01 „section cards” (Card, CardHeader, CardAction, Badge) z liczbami w Magic UI NumberTicker.
import { useId } from "react";
import { motion } from "motion/react";

import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { addDays } from "@/features/calendar/view-range";
import { sleepMinutes } from "@/features/habits/sleep";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { TodayData } from "./load-today";
import type { TodayBlock } from "./status-model";
import { doneKpi, focusToday } from "./today-stats";

// Card z wejściem przez motion (makieta CMToday: .rise .6s, opóźnienia kolejnych kart)
const RuchomaKarta = motion.create(Card);

type Delta = { text: string; tone: "up" | "dn" | "eq" } | null;

const TON = {
  up: "bg-[#ecf5ee] text-brand-foreground",
  dn: "bg-[#fdecec] text-[#b42318]",
  eq: "bg-[#f4f4f5] text-[#52525b]",
};

// 1,5 → „1,5”, 3 → „3”
const liczba = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
// Formaty liczb w NumberTicker (stałe, żeby licznik nie subskrybował się co render)
const procent = (v: number) => `${Math.round(v)}%`;
const jednoMiejsce = (v: number) => v.toFixed(1).replace(".", ",");
const godziny = (v: number) => hm(Math.round(v));
const calkowita = (v: number) => String(Math.round(v));
// Różnica w minutach: < 60 min w minutach, inaczej w godzinach; zero → „bez zmian”
const roznica = (min: number): Delta =>
  min === 0
    ? { text: "bez zmian", tone: "eq" }
    : {
        text: `${min > 0 ? "▲" : "▼"} ${Math.abs(min) < 60 ? `${Math.abs(min)} min` : `${liczba(Math.abs(min) / 60)} h`}`,
        tone: min > 0 ? "up" : "dn",
      };

function Karta({
  id,
  delay,
  label,
  value,
  format,
  unit,
  delta,
  sub,
  muted,
}: {
  id: string;
  delay: number;
  label: string;
  // null → „—”
  value: number | null;
  format: (v: number) => string;
  unit?: string;
  delta: Delta;
  sub: string;
  muted: boolean;
}) {
  return (
    <RuchomaKarta
      role="region"
      aria-labelledby={id}
      className="gap-1.5 rounded-[14px] border-[#ececef] bg-white px-4 py-[14px] shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: delay / 1000 }}
    >
      <CardHeader className="flex flex-col gap-1.5 px-0">
        <CardDescription
          id={id}
          role="heading"
          aria-level={2}
          className="m-0 max-w-full overflow-hidden text-[13px] font-normal text-ellipsis whitespace-nowrap text-[#52525b]"
        >
          {label}
        </CardDescription>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className={cn("text-2xl leading-[30px] font-semibold tracking-[-.02em] tabular-nums", muted && "text-[#a1a1aa]")}>
            {value === null ? "—" : <NumberTicker value={value} format={format} decimalPlaces={1} />}
            {unit && <small className="ml-0.5 text-[13px] font-medium text-[#71717a]">{unit}</small>}
          </CardTitle>
          {delta && (
            <CardAction className="col-auto row-auto self-center justify-self-auto">
              <Badge className={cn("h-5 gap-[3px] rounded-[6px] border-0 px-1.5 py-0 text-xs font-medium", TON[delta.tone])}>
                {delta.text}
              </Badge>
            </CardAction>
          )}
        </div>
      </CardHeader>
      <CardFooter className="px-0 text-xs leading-4 text-[#52525b]">{sub}</CardFooter>
    </RuchomaKarta>
  );
}

export function KpiCards({
  data,
  blocks,
  nowMin,
  empty,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  nowMin: number;
  empty: boolean;
}) {
  const id = useId();
  const { today, weekStartDate, profile, tracked } = data;
  const koniecTygodnia = addDays(weekStartDate, 6);

  // 1. Bloki zrobione wśród zakończonych w tygodniu
  const k = doneKpi(blocks, weekStartDate, today, nowMin);
  const kDelta: Delta =
    k.deltaPoints === null
      ? null
      : k.deltaPoints === 0
        ? { text: "bez zmian", tone: "eq" }
        : { text: `${k.deltaPoints > 0 ? "▲" : "▼"} ${Math.abs(k.deltaPoints)} pkt`, tone: k.deltaPoints > 0 ? "up" : "dn" };

  // 2. Skupienie dziś; pierwszy dzień tygodnia (i nowe konto) bez delty
  const f = focusToday(blocks, today, weekStartDate);
  const bezSredniej = empty || f.avgH === null || f.deltaMin === null;

  // 3. Sen z dzisiejszą pobudką
  const noc = data.sleepLogs.find((l) => l.date === today && sleepMinutes(l.sleptAt, l.wokeAt) !== null);
  const senMin = noc ? sleepMinutes(noc.sleptAt, noc.wokeAt) : null;
  const godzina = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return formatClockTime(h, m, profile.clock);
  };

  // 4. Sport: bieg → siłownia → pierwsza inna śledzona aktywność
  const inna = Object.entries(tracked).find(([klucz, w]) => w.on && klucz !== "run" && klucz !== "gym");
  const sport = tracked.run?.on ? "run" : tracked.gym?.on ? "gym" : (inna?.[0] ?? null);
  const wTygodniu = data.sportItems.filter((i) => !i.planned && i.date >= weekStartDate && i.date <= koniecTygodnia);
  let sportKarta: { label: string; value: number; format: (v: number) => string; unit: string; delta: Delta; sub: string } | null =
    null;
  if (sport === "run") {
    const biegi = wTygodniu.filter((i) => i.kind === "run");
    const km = biegi.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const kmDzis = biegi.filter((i) => i.date === today).reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    sportKarta = {
      label: "Bieg w tygodniu",
      value: km,
      format: liczba,
      unit: "km",
      delta: profile.kmGoalOn ? { text: `cel ${profile.weeklyKmGoal}`, tone: "eq" } : null,
      sub: kmDzis > 0 ? `+${liczba(kmDzis)} km po dzisiejszym biegu` : km === 0 ? "zapisz pierwszy bieg" : "bez biegu dziś",
    };
  } else if (sport !== null) {
    const treningi = wTygodniu.filter((i) =>
      sport === "gym" ? i.kind === "gym" : i.kind === "other" && i.title.toLowerCase() === sport,
    );
    const cel = sport === "gym" ? (profile.workoutsGoalOn ? profile.weeklyWorkoutsGoal : null) : tracked[sport].goal;
    const doDzis = treningi.filter((i) => i.date <= today).length;
    sportKarta = {
      label: `${sport === "gym" ? "Siłownia" : sport.charAt(0).toUpperCase() + sport.slice(1)} w tygodniu`,
      value: treningi.length,
      format: calkowita,
      unit: "tren.",
      delta: cel !== null ? { text: `cel ${cel}`, tone: "eq" } : null,
      sub: treningi.some((i) => i.date === today) ? `dziś ${doDzis}. trening w tygodniu` : "bez treningu dziś",
    };
  }

  return (
    <div className={cn("grid gap-3 max-[1180px]:grid-cols-2", sportKarta ? "grid-cols-4" : "grid-cols-3")}>
      <Karta
        id={`${id}-bloki`}
        delay={empty ? 160 : 120}
        label="Bloki zrobione"
        value={k.percent}
        format={procent}
        delta={k.percent === null ? null : kDelta}
        sub={k.percent === null ? "po pierwszym bloku" : `tydzień: ${k.done} z ${k.ended} minionych`}
        muted={empty || k.percent === null}
      />
      <Karta
        id={`${id}-skupienie`}
        delay={empty ? 190 : 160}
        label="Skupienie dziś"
        value={f.hours}
        format={jednoMiejsce}
        unit="h"
        delta={bezSredniej ? null : roznica(f.deltaMin ?? 0)}
        sub={bezSredniej ? "czas w zrobionych blokach" : `średnio ${liczba(f.avgH ?? 0)} h dziennie`}
        muted={empty}
      />
      <Karta
        id={`${id}-sen`}
        delay={empty ? 220 : 200}
        label="Sen, ostatnia noc"
        value={senMin}
        format={godziny}
        unit={senMin === null ? undefined : "h"}
        delta={senMin === null ? { text: `cel ${hm(profile.sleepGoalMin)}`, tone: "eq" } : roznica(senMin - profile.sleepGoalMin)}
        sub={
          noc
            ? `cel ${hm(profile.sleepGoalMin)} h · ${godzina(noc.sleptAt)}–${godzina(noc.wokeAt)}`
            : "zapisz pierwszą noc"
        }
        muted={empty || senMin === null}
      />
      {sportKarta && <Karta id={`${id}-sport`} delay={empty ? 250 : 240} {...sportKarta} muted={empty} />}
    </div>
  );
}
