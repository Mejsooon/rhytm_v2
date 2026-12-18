"use client";

// The six number cards of Today. A card has tabIndex, so its tooltip also opens from the keyboard and is linked by
// aria-describedby.
import { useState } from "react";

import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DNI_PELNE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { sleepMinutes } from "@/features/habits/sleep";
import { sportStatus } from "@/features/sport/model";
import { ChangeBadge } from "@/features/sport/sport-readouts";
import { cn } from "@/lib/utils";
import { dayCounts } from "./flow-model";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import type { TodayBlock } from "./status-model";
import { weekPlanKpi } from "./today-stats";

type ReadoutCard = {
  k: string;
  v: string;
  u: string;
  p: number;
  d: string;
  dc: "" | "dn" | "ac" | "up";
  rows: [string, string][];
  note?: string;
  tri?: { dir: "up" | "dn" | "eq"; h: string; d: string };
  aria: string;
};

const TONE = { "": "text-[#52525b]", dn: "text-[#b42318]", ac: "text-[#b54708]", up: "text-[#2f5239]" };

const h1 = (min: number) => (min / 60).toFixed(1).replace(".", ",");
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const km = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const joined = (xs: string[]) => xs.join(", ");

export function Readouts({
  data,
  blocks,
  empty,
}: {
  data: TodayData;
  blocks: TodayBlock[];
  empty: boolean;
}) {
  const { today, profile, weekStartDate } = data;
  // Over the change badge, which has its own tooltip, the card's tooltip stays closed
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [overBadge, setOverBadge] = useState(false);
  const onTrip = data.trip?.trip.mode === "on";
  const c = dayCounts(blocks, today);
  const todayBlocks = blocks.filter((b) => b.day === today).sort((a, b) => a.startMin - b.startMin);
  const titlesOf = (s: TodayBlock["status"][]) => todayBlocks.filter((b) => s.includes(b.status)).map((b) => b.title);
  const time = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const titlesWithTime = (s: TodayBlock["status"][]) =>
    todayBlocks.filter((b) => s.includes(b.status)).map((b) => `${b.title} ${time(b.startMin)}`);

  const next = todayBlocks.find((b) => b.status === "planned");
  const blocksHint =
    c.total === 0
      ? onTrip
        ? "dziś tylko wyjazd"
        : "wolny dzień"
      : c.running || c.planned
        ? `${c.running ? `${c.running} trwa · ` : ""}${c.planned} przed Tobą`
        : c.pending
          ? `${c.pending} do potwierdzenia`
          : "wszystko za Tobą";
  const blockRows = (
    [
      ["Zrobione", titlesOf(["done", "partial"])],
      ["Trwa", titlesOf(["running"])],
      ["Do potwierdzenia", titlesWithTime(["pending"])],
      ["Przed Tobą", titlesOf(["planned"])],
    ] as [string, string[]][]
  )
    .filter(([, t]) => t.length > 0)
    .map(([n, t]): [string, string] => [n, joined(t)]);

  const pendingMin = todayBlocks.filter((b) => b.status === "pending").reduce((s, b) => s + b.durationMin, 0);
  const pendingTitles = titlesWithTime(["pending"]);

  const habits = todayHabits({ today, weekStart: profile.weekStart, habits: data.habits, checks: data.checks });
  const doneHabits = habits.filter((h) => h.done);
  const habitTime = (id: string) => data.habits.find((h) => h.id === id)?.remindAt?.slice(0, 5);
  const remaining = habits.length - doneHabits.length;

  const night = data.sleepLogs.find((l) => l.date === today);
  const sleepMin = night ? sleepMinutes(night.sleptAt, night.wokeAt) : null;
  const goal = profile.sleepGoalMin;
  const nights = data.sleepLogs
    .filter((l) => l.date > addDays(today, -14) && l.date <= today)
    .map((l) => sleepMinutes(l.sleptAt, l.wokeAt))
    .filter((m): m is number => m !== null);
  const average = nights.length ? Math.round(nights.reduce((s, m) => s + m, 0) / nights.length) : null;
  // The first night has nothing to compare with; under 5 minutes it is the same sleep
  const sleepDiff = sleepMin === null || average === null || nights.length < 2 ? null : sleepMin - average;
  const sleepDiffAbs = Math.abs(sleepDiff ?? 0);

  // Run → gym → the first other tracked activity
  const { tracked } = data;
  const otherSport = Object.entries(tracked).find(([key, sportSettings]) => sportSettings.on && key !== "run" && key !== "gym");
  const sport = tracked.run?.on ? "run" : tracked.gym?.on ? "gym" : (otherSport?.[0] ?? null);
  const thisWeek = data.sportItems.filter(
    (i) => !i.planned && i.date >= weekStartDate && i.date <= addDays(weekStartDate, 6),
  );
  let sportCard: ReadoutCard | null = null;
  if (sport === "run") {
    const runs = thisWeek.filter((i) => i.kind === "run");
    const totalKm = runs.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const todayKm = runs.filter((i) => i.date === today).reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const kmGoal = profile.kmGoalOn ? profile.weeklyKmGoal : null;
    const plan = data.sportItems.filter(
      (i) =>
        i.planned &&
        i.kind === "run" &&
        i.date >= today &&
        i.date <= addDays(weekStartDate, 6) &&
        sportStatus(i, { today, nowMin: data.nowMin }) !== "missed",
    );
    const planKm = plan.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    sportCard = {
      k: "Bieg · tydz.",
      v: km(totalKm),
      u: kmGoal ? `/${kmGoal} km` : "km",
      p: kmGoal ? Math.min(100, Math.round((100 * totalKm) / kmGoal)) : 0,
      d: empty ? "zapisz pierwszy bieg" : todayKm > 0 ? `+${km(todayKm)} km dziś` : onTrip && kmGoal && totalKm < kmGoal ? `zostało ${km(kmGoal - totalKm)} km` : "bez biegu dziś",
      dc: empty || (onTrip && todayKm === 0) ? "" : "ac",
      rows: [
        ...(kmGoal ? [["Cel tygodnia", `${kmGoal} km`] as [string, string]] : []),
        ["Przebiegnięte", `${km(totalKm)} km`],
        ...plan.map((i): [string, string] => [
          i.date === today ? "Dziś" : DNI_PELNE[weekdayOf(i.date)],
          i.distanceKm ? `${i.title} ${km(i.distanceKm)} km` : i.title,
        ]),
      ],
      note: !kmGoal
        ? undefined
        : totalKm >= kmGoal
          ? "Cel osiągnięty."
          : totalKm + planKm >= kmGoal
            ? "Zaplanowane biegi pokrywają cel."
            : `Po zaplanowanych biegach do celu brakuje ${km(kmGoal - totalKm - planKm)} km.`,
      aria: `${km(totalKm)}${kmGoal ? ` z ${kmGoal}` : ""} km`,
    };
  } else if (sport !== null) {
    const workouts = thisWeek.filter((i) =>
      sport === "gym" ? i.kind === "gym" : i.kind === "other" && i.title.toLowerCase() === sport,
    );
    const workoutsGoal = sport === "gym" ? (profile.workoutsGoalOn ? profile.weeklyWorkoutsGoal : null) : tracked[sport].goal;
    const name = sport === "gym" ? "Siłownia" : sport.charAt(0).toUpperCase() + sport.slice(1);
    sportCard = {
      k: `${name} · tydz.`,
      v: String(workouts.length),
      u: workoutsGoal ? `/${workoutsGoal} tren.` : "tren.",
      p: workoutsGoal ? Math.min(100, Math.round((100 * workouts.length) / workoutsGoal)) : 0,
      d: empty ? "zapisz pierwszy trening" : workouts.some((i) => i.date === today) ? "dziś trening" : "bez treningu dziś",
      dc: empty ? "" : "ac",
      rows: [
        ...(workoutsGoal ? [["Cel tygodnia", `${workoutsGoal} tren.`] as [string, string]] : []),
        ["Zrobione", String(workouts.length)],
        ["Dziś", workouts.some((i) => i.date === today) ? "trening" : "bez treningu"],
      ],
      aria: `${workouts.length}${workoutsGoal ? ` z ${workoutsGoal}` : ""} treningów`,
    };
  }

  const plan = weekPlanKpi(blocks, weekStartDate, today);
  const delta = plan.deltaPoints;

  const cards: ReadoutCard[] = [
    {
      k: "Bloki dziś",
      v: c.total ? `${c.done}/${c.total}` : "0",
      u: "",
      p: c.total ? Math.round((100 * c.done) / c.total) : 0,
      d: empty ? (c.total === 0 ? "brak planu" : next ? `następny o ${time(next.startMin)}` : "na dziś koniec") : blocksHint,
      dc: "",
      rows: blockRows,
      note: onTrip ? "Bloki wyjazdu i pominięte stałe bloki się tu nie liczą." : blockRows.length ? undefined : "Na dziś nie ma bloków.",
      aria: `${c.done} z ${c.total} bloków`,
    },
    {
      k: "Czas w blokach",
      v: h1(c.doneMin),
      u: "h",
      p: c.planMin ? Math.round((100 * c.doneMin) / c.planMin) : 0,
      d: empty ? (c.planMin ? `w planie ${h1(c.planMin)} h` : "tylko zrobione bloki") : c.planMin ? `z ${h1(c.planMin)} h w planie` : onTrip ? "dziś tylko wyjazd" : "wolny dzień",
      dc: "",
      rows: [
        ["Zrobione", `${h1(c.doneMin)} h`],
        ["W planie", `${h1(c.planMin)} h`],
        ...(pendingMin ? [["Do potwierdzenia", `+${h1(pendingMin)} h · ${joined(pendingTitles)}`] as [string, string]] : []),
      ],
      note: "Liczą się tylko zrobione bloki.",
      aria: `${h1(c.doneMin)} z ${h1(c.planMin)} godziny`,
    },
    {
      k: "Nawyki",
      v: habits.length ? `${doneHabits.length}/${habits.length}` : "—",
      u: "",
      p: habits.length ? Math.round((100 * doneHabits.length) / habits.length) : 0,
      d: !habits.length ? "dodaj pierwszy nawyk" : remaining ? (empty ? "do odhaczenia dziś" : `${remaining} zostały na dziś`) : "komplet",
      dc: "",
      rows: [
        ...(doneHabits.length ? [["Zrobione", joined(doneHabits.map((h) => h.name))] as [string, string]] : []),
        ...habits.filter((h) => !h.done).map((h): [string, string] => [h.name, habitTime(h.id) ?? "bez godziny"]),
      ],
      aria: `${doneHabits.length} z ${habits.length} nawyków`,
    },
    {
      k: "Sen",
      v: sleepMin === null ? "—" : hm(sleepMin),
      u: sleepMin === null ? "" : "h",
      p: sleepMin === null ? 0 : Math.min(100, Math.round((100 * sleepMin) / goal)),
      d:
        sleepMin === null
          ? "zapisz pierwszą noc"
          : sleepMin < goal
            ? `${goal - sleepMin} min poniżej celu`
            : sleepMin === goal
              ? "cel osiągnięty"
              : `${sleepMin - goal} min powyżej celu`,
      dc: sleepMin !== null && sleepMin < goal ? "dn" : "",
      tri:
        sleepDiff === null
          ? undefined
          : {
              dir: sleepDiffAbs < 5 ? "eq" : sleepDiff > 0 ? "up" : "dn",
              h: sleepDiffAbs < 5 ? "Tyle samo co średnio" : `${sleepDiffAbs < 60 ? `${sleepDiffAbs} min` : `${hm(sleepDiffAbs)} h`} ${sleepDiff > 0 ? "więcej" : "mniej"} niż średnia`,
              d: `Ostatnia noc ${hm(sleepMin!)} h, średnia z ${nights.length} nocy ${hm(average!)} h.`,
            },
      rows: [
        ...(night
          ? [
              ["Zaśnięcie", night.sleptAt.slice(0, 5)] as [string, string],
              ["Pobudka", night.wokeAt.slice(0, 5)] as [string, string],
            ]
          : []),
        ["Cel", `${hm(goal)} h`],
        ...(average !== null
          ? [
              [`Średnia z ${nights.length} nocy`, `${hm(average)} h`] as [string, string],
              ["Cel osiągnięty", `${nights.filter((m) => m >= goal).length} z ${nights.length} nocy`] as [string, string],
            ]
          : []),
      ],
      aria: sleepMin === null ? "brak wpisu snu" : `${Math.floor(sleepMin / 60)} godzin ${sleepMin % 60} minut snu`,
    },
    ...(sportCard ? [sportCard] : []),
    {
      k: "Plan tygodnia",
      v: plan.percent === null ? "—" : String(plan.percent),
      u: plan.percent === null ? "" : "%",
      p: plan.percent ?? 0,
      d:
        plan.percent === null
          ? "po pierwszym zrobionym bloku"
          : delta === null
            ? `${plan.done} z ${plan.ended} zrobione`
            : "",
      dc: "",
      tri:
        plan.percent === null || delta === null || plan.avgPercent === null
          ? undefined
          : {
              dir: delta > 0 ? "up" : delta < 0 ? "dn" : "eq",
              h: delta === 0 ? "Tyle samo co średnia" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} pkt ${delta > 0 ? "więcej" : "mniej"} niż średnia`,
              d: `Ten tydzień ${plan.percent}%, średnia z 4 tygodni ${plan.avgPercent}%.`,
            },
      rows:
        plan.percent === null
          ? []
          : [
              ["Zrobione", `${plan.done} z ${plan.ended} bloków`],
              ["Ten tydzień", `${plan.percent}%`],
              ...(plan.avgPercent !== null ? [["Średnia z 4 tygodni", `${plan.avgPercent}%`] as [string, string]] : []),
            ],
      note: "Liczone z bloków, których termin już minął.",
      aria: `${plan.percent ?? 0} procent planu`,
    },
  ];

  return (
    <TooltipProvider>
      <section
        aria-label="Odczyt dnia"
        className="grid rounded-[12px] border border-black/[.07] bg-white shadow-xs max-[1180px]:grid-cols-3!"
        style={{ gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))` }}
      >
        {cards.map((r) => {
          const content = (
            <div
              tabIndex={empty ? undefined : 0}
              className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 outline-none first:border-l-0 hover:bg-[#fafaf8] focus-visible:bg-[#fafaf8] focus-visible:shadow-[inset_0_0_0_2px_#1f3a2b]"
            >
              <span className="kk">{r.k}</span>
              <span className="flex items-baseline text-[34px] leading-9 font-semibold tracking-[-.04em] whitespace-nowrap tabular-nums">
                {r.v}
                {r.u && <small className="ml-[3px] font-mono text-xs font-normal tracking-normal text-muted-foreground">{r.u}</small>}
                {r.tri && (
                  <span
                    className="ml-2 flex self-center tracking-normal"
                    onPointerEnter={() => setOverBadge(true)}
                    onPointerLeave={() => setOverBadge(false)}
                    onFocus={() => setOverBadge(true)}
                    onBlur={() => setOverBadge(false)}
                  >
                    <ChangeBadge tri={r.tri} />
                  </span>
                )}
              </span>
              <Progress
                value={r.p}
                aria-label={r.aria}
                className="bg-[rgba(63,115,80,.2)] *:data-[slot=progress-indicator]:bg-[#3f7350]"
              />
              {r.d && <span className={cn("text-[13px] leading-[18px] font-medium", TONE[r.dc])}>{r.d}</span>}
            </div>
          );
          if (empty) return <div key={r.k} className="contents">{content}</div>;
          return (
            <Tooltip
              key={r.k}
              {...(r.tri ? { open: openCard === r.k && !overBadge, onOpenChange: (o: boolean) => setOpenCard((openKey) => (o ? r.k : openKey === r.k ? null : openKey)) } : {})}
            >
              <TooltipTrigger asChild>{content}</TooltipTrigger>
              <TooltipContent side="bottom" align="start" className="flex max-w-[300px] min-w-[220px] flex-col gap-0.5 text-xs leading-[17px]">
                <b className="mb-1 font-mono text-[11px] font-medium tracking-[.06em] text-[#a1a1aa] uppercase">{r.k}</b>
                {r.rows.map(([k, v], i) => (
                  <span key={`${i}-${k}`} className="flex items-baseline justify-between gap-5 py-0.5">
                    <span className="whitespace-nowrap text-[#a1a1aa]">{k}</span>
                    <em className="text-right font-medium text-[#fafafa] not-italic tabular-nums">{v}</em>
                  </span>
                ))}
                {r.note && <span className="mt-1.5 border-t border-white/[.14] pt-1.5 text-[#a1a1aa]">{r.note}</span>}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </section>
    </TooltipProvider>
  );
}
