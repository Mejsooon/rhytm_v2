import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TodayData } from "./load-today";
import type { OccStatus, TodayBlock } from "./status-model";
import { KpiCards } from "./kpi-cards";

// Wtorek 2026-12-08; tydzień pn 12-07 … nd 12-13
const DZIS = "2026-12-08";
let n = 0;
function blok(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
  n += 1;
  return {
    key: `b${n}:${day}`,
    blockId: `b${n}`,
    origDate: day,
    day,
    startMin: 600,
    durationMin: 60,
    title: `Blok ${n}`,
    categoryId: null,
    tasksDone: 0,
    tasksTotal: 0,
    status,
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
    ...o,
  };
}

function dane(nadpisz: Partial<TodayData> = {}): TodayData {
  return {
    templates: [],
    firstSteps: { hidden: true, done: { profil: true, blok: true, nawyk: true, trening: true, push: true, strona: true } },
    hasStats: true,
    activityKinds: [],
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      displayName: null,
      avatarPath: null,
      sleepGoalMin: 480,
      kmGoalOn: false,
      weeklyKmGoal: 25,
      workoutsGoalOn: false,
      weeklyWorkoutsGoal: 3,
      weightKg: null,
      sleepBedtime: "23:30",
    },
    today: DZIS,
    nowMin: 16 * 60,
    weekStartDate: "2026-12-07",
    statuses: [],
    statusSince: "2026-01-01",
    blocks: [],
    occurrences: [],
    occurrencesToday: [],
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    categories: [],
    tasks: [],
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    sportItems: [],
    ...nadpisz,
  };
}

const ile = (k: number, day: string, s: OccStatus, o: Partial<TodayBlock> = {}) =>
  Array.from({ length: k }, () => blok(day, s, o));

const karta = (nazwa: string) => screen.getByRole("region", { name: nazwa });

describe("KpiCards", () => {
  // Pn: 3 zrobione po 60 min + 5 niezrobionych; wt: 6 zrobionych po 15 min (1,5 h); zeszły odcinek: 9 z 16
  const tydzien = [
    ...ile(3, "2026-12-07", "done"),
    ...ile(5, "2026-12-07", "missed"),
    ...ile(6, DZIS, "done", { durationMin: 15 }),
    ...ile(9, "2026-11-30", "done"),
    ...ile(7, "2026-12-01", "missed"),
  ];

  it("bloki zrobione i skupienie dziś", () => {
    render(<KpiCards data={dane()} blocks={tydzien} nowMin={16 * 60} empty={false} />);
    const bloki = karta("Bloki zrobione");
    expect(within(bloki).getByText("64%")).toBeInTheDocument();
    expect(within(bloki).getByText("▲ 8 pkt")).toBeInTheDocument();
    expect(within(bloki).getByText("tydzień: 9 z 14 minionych")).toBeInTheDocument();
    const skupienie = karta("Skupienie dziś");
    expect(within(skupienie).getByText("1,5")).toBeInTheDocument();
    expect(within(skupienie).getByText("▼ 1,5 h")).toBeInTheDocument();
    expect(within(skupienie).getByText("średnio 3 h dziennie")).toBeInTheDocument();
  });

  it("delta skupienia poniżej godziny w minutach", () => {
    const bl = [blok("2026-12-07", "done"), blok(DZIS, "done", { durationMin: 100 })];
    render(<KpiCards data={dane()} blocks={bl} nowMin={16 * 60} empty={false} />);
    expect(within(karta("Skupienie dziś")).getByText("▲ 40 min")).toBeInTheDocument();
  });

  it("sen bez wpisu i z wpisem", () => {
    const { unmount } = render(<KpiCards data={dane()} blocks={[]} nowMin={16 * 60} empty={false} />);
    const sen = karta("Sen, ostatnia noc");
    expect(within(sen).getByText("—")).toBeInTheDocument();
    expect(within(sen).getByText("cel 8:00")).toBeInTheDocument();
    expect(within(sen).getByText("zapisz pierwszą noc")).toBeInTheDocument();
    unmount();
    const log = { date: DZIS, sleptAt: "23:40", wokeAt: "06:50", feeling: null, tags: [], note: null };
    render(
      <KpiCards
        data={dane({ sleepLogs: [log], profile: { ...dane().profile, sleepGoalMin: 450 } })}
        blocks={[]}
        nowMin={16 * 60}
        empty={false}
      />,
    );
    const sen2 = karta("Sen, ostatnia noc");
    expect(within(sen2).getByText("▼ 20 min")).toBeInTheDocument();
    expect(within(sen2).getByText("cel 7:30 h · 23:40–06:50")).toBeInTheDocument();
  });

  it("tylko pole dance śledzone", () => {
    const tracked = { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 3 } };
    render(<KpiCards data={dane({ tracked })} blocks={[]} nowMin={16 * 60} empty={false} />);
    const sport = karta("Pole dance w tygodniu");
    expect(within(sport).getByText("tren.")).toBeInTheDocument();
    expect(within(sport).getByText("cel 3")).toBeInTheDocument();
    expect(within(sport).getByText("bez treningu dziś")).toBeInTheDocument();
  });

  it("skupienie zawsze z jednym miejscem po przecinku: „0,0 h”", () => {
    render(<KpiCards data={dane()} blocks={[]} nowMin={16 * 60} empty={false} />);
    expect(within(karta("Skupienie dziś")).getByText("0,0")).toBeInTheDocument();
  });

  it("bez śledzonego sportu trzy karty wypełniają wiersz (3 kolumny, 2 poniżej 1180 px)", () => {
    const tracked = { run: { on: false, goal: null }, gym: { on: false, goal: null } };
    render(<KpiCards data={dane({ tracked })} blocks={[]} nowMin={16 * 60} empty={false} />);
    const siatka = karta("Bloki zrobione").parentElement!;
    expect(siatka.children).toHaveLength(3);
    expect(siatka).toHaveClass("grid-cols-3", "max-[1180px]:grid-cols-2");
    expect(siatka).not.toHaveClass("grid-cols-4");
  });

  it("bieg: zapisz pierwszy bieg", () => {
    render(<KpiCards data={dane()} blocks={[]} nowMin={16 * 60} empty={false} />);
    expect(within(karta("Bieg w tygodniu")).getByText("zapisz pierwszy bieg")).toBeInTheDocument();
    expect(within(karta("Bloki zrobione")).getByText("po pierwszym bloku")).toBeInTheDocument();
  });
});
