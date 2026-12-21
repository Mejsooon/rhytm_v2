"use client";

import { KpiRow, type Kpi } from "@/components/kpi-row";
import { addDays } from "@/features/calendar/view-range";
import { archivedSince } from "@/features/habits/model";
import { sleepMinutes } from "@/features/habits/sleep";
import { rowsForm } from "@/features/pages/rows-label";
import { dayCounts } from "./flow-model";
import type { TodayData } from "./load-today";
import { todayHabits } from "./model";
import type { TodayBlock } from "./status-model";

const h1 = (min: number) => (min / 60).toFixed(1).replace(".", ",");
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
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
  const { today, profile } = data;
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
        ? [c.running && `${c.running} trwa`, c.planned && `${c.planned} przed Tobą`].filter(Boolean).join(", ")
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

  const items: Kpi[] = [
    {
      name: "Zrobione bloki",
      value: c.total ? `${c.done} z ${c.total}` : "0",
      text: empty ? (c.total === 0 ? "brak planu" : next ? `następny o ${time(next.startMin)}` : "na dziś koniec") : blocksHint,
      tip: {
        rows: blockRows,
        note: onTrip ? "Bloki wyjazdu i pominięte stałe bloki się tu nie liczą." : blockRows.length ? undefined : "Na dziś nie ma bloków.",
      },
    },
    {
      name: "Czas w blokach",
      value: `${h1(c.doneMin)} h`,
      text: empty
        ? c.planMin
          ? `w planie ${h1(c.planMin)} h`
          : "tylko zrobione bloki"
        : c.planMin
          ? `z ${h1(c.planMin)} h w planie`
          : onTrip
            ? "dziś tylko wyjazd"
            : "wolny dzień",
      tip: {
        rows: [
          ["Zrobione", `${h1(c.doneMin)} h`],
          ["W planie", `${h1(c.planMin)} h`],
          ...(pendingMin ? [["Do potwierdzenia", `+${h1(pendingMin)} h · ${joined(pendingTitles)}`] as [string, string]] : []),
        ],
        note: "Liczą się tylko zrobione bloki.",
      },
    },
    {
      name: "Nawyki na dziś",
      value: habits.length ? `${doneHabits.length} z ${habits.length}` : "—",
      text: !habits.length
        ? data.habits.some((h) => h.showOnToday && archivedSince(h, today) === null)
          ? "dziś wolne"
          : "dodaj pierwszy nawyk"
        : !remaining
          ? "wszystkie odhaczone"
          : empty
            ? "do odhaczenia dziś"
            : remaining === 1
            ? "został 1"
            : `${rowsForm(remaining) === "few" ? "zostały" : "zostało"} ${remaining}`,
      tip: habits.length
        ? {
            rows: [
              ...(doneHabits.length ? [["Zrobione", joined(doneHabits.map((h) => h.name))] as [string, string]] : []),
              ...habits.filter((h) => !h.done).map((h): [string, string] => [h.name, habitTime(h.id) ?? "bez godziny"]),
            ],
          }
        : undefined,
    },
    {
      name: "Sen ostatniej nocy",
      value: sleepMin === null ? "—" : `${hm(sleepMin)} h`,
      text:
        sleepMin === null
          ? data.sleepLogs.length
            ? "brak wpisu"
            : "zapisz pierwszą noc"
          : sleepMin < goal
            ? `${goal - sleepMin} min poniżej celu`
            : sleepMin === goal
              ? "cel osiągnięty"
              : `${sleepMin - goal} min powyżej celu`,
      tri:
        sleepDiff === null
          ? undefined
          : {
              dir: sleepDiffAbs < 5 ? "eq" : sleepDiff > 0 ? "up" : "dn",
              h: sleepDiffAbs < 5 ? "Tyle samo co średnio" : `${sleepDiffAbs < 60 ? `${sleepDiffAbs} min` : `${hm(sleepDiffAbs)} h`} ${sleepDiff > 0 ? "więcej" : "mniej"} niż średnia`,
              d: `Ostatnia noc ${hm(sleepMin!)} h, średnia z ${nights.length} nocy ${hm(average!)} h.`,
            },
      tip: {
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
      },
    },
  ];

  // A new account has nothing to put in the tooltips yet
  return <KpiRow label="Odczyt dnia" items={empty ? items.map((kpi) => ({ ...kpi, tip: undefined })) : items} />;
}
