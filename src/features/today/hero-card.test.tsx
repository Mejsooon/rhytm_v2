import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TodayData } from "./load-today";
import type { OccStatus, TodayBlock } from "./status-model";
import { HeroCard } from "./hero-card";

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

function dane(): TodayData {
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
    categories: [
      { id: "c1", name: "Studia", color: "#1D4ED8", hidden: false, is_system: false, position: 1, user_id: "u", created_at: null },
    ],
    tasks: [],
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    sportItems: [],
  };
}

const dzien = [
  blok(DZIS, "done", { startMin: 480, categoryId: "c1" }),
  blok(DZIS, "done", { startMin: 600 }),
  blok(DZIS, "planned", { startMin: 18 * 60 + 30, title: "Nauka" }),
  blok(DZIS, "planned", { startMin: 20 * 60 }),
  blok(DZIS, "planned", { startMin: 21 * 60 }),
  blok(DZIS, "planned", { startMin: 22 * 60 }),
  blok("2026-12-07", "done", { durationMin: 120, categoryId: "c1" }),
];

describe("HeroCard", () => {
  // jsdom nie liczy układu: ResponsiveContainer wykresu (recharts) dostaje wymiary z zamockowanego getBoundingClientRect
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 600, height: 196 } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  it("Ten tydzień: tytuł, pasek dnia, Następny", () => {
    render(<HeroCard data={dane()} blocks={dzien} nowMin={16 * 60} range="week" empty={false} onAddBlock={() => {}} />);
    const sekcja = screen.getByRole("region", { name: "2 z 6 bloków za Tobą" });
    expect(within(sekcja).getByRole("heading", { level: 2 })).toHaveTextContent("2 z 6 bloków za Tobą");
    expect(screen.getByRole("img", { name: "Bloki dziś: 2 z 6 zrobione" })).toBeInTheDocument();
    expect(screen.getByText("2 zrobione · 4 przed Tobą")).toBeInTheDocument();
    expect(screen.getByText("tydzień 7–13 gru")).toBeInTheDocument();
    expect(screen.getByText("Następny")).toBeInTheDocument();
    expect(screen.getByText("18:30")).toBeInTheDocument();
    expect(screen.getByText("Nauka")).toBeInTheDocument();
    expect(screen.getByText("Najwięcej czasu w tym tygodniu idzie na studia — 3 h.")).toBeInTheDocument();
    expect(screen.getByText("plan")).toBeInTheDocument();
  });

  it("po 18:00 bez bloków: Sen, pora snu, cel na dziś", () => {
    render(<HeroCard data={dane()} blocks={[]} nowMin={19 * 60} range="week" empty={false} onAddBlock={() => {}} />);
    expect(screen.getByText("Sen")).toBeInTheDocument();
    expect(screen.getByText("23:30")).toBeInTheDocument();
    expect(screen.getByText("cel na dziś")).toBeInTheDocument();
  });

  it("Poprzedni: godziny zeszłego tygodnia, bez legendy „plan”", () => {
    const zeszly = [blok("2026-12-01", "done", { durationMin: 1830 }), blok("2026-12-02", "missed")];
    render(<HeroCard data={dane()} blocks={zeszly} nowMin={16 * 60} range="prev" empty={false} onAddBlock={() => {}} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Zeszły tydzień: 30,5 h w blokach");
    expect(screen.getByText("Ukończone")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.queryByText("plan")).not.toBeInTheDocument();
  });

  it("fokus na dniu pokazuje dymek z kategoriami", () => {
    render(<HeroCard data={dane()} blocks={dzien} nowMin={16 * 60} range="week" empty={false} onAddBlock={() => {}} />);
    const pn = screen.getByRole("button", { name: "pn 7: 2 h" });
    expect(screen.getByRole("button", { name: "śr 9: 0 h (plan)" })).toBeInTheDocument();
    fireEvent.focus(pn);
    const dymek = screen.getByTestId("dymek");
    expect(dymek).toHaveTextContent("pn 7 · 2 h");
    expect(within(dymek).getByText("Studia")).toBeInTheDocument();
    fireEvent.blur(pn);
    expect(screen.queryByTestId("dymek")).not.toBeInTheDocument();
  });

  it("przyszłe dni kreskowane jako plan (wzór <pattern> w defs wykresu)", () => {
    const plan = [blok("2026-12-10", "planned", { categoryId: "c1", durationMin: 120 })];
    const { container } = render(
      <HeroCard data={dane()} blocks={plan} nowMin={16 * 60} range="week" empty={false} onAddBlock={() => {}} />,
    );
    const wzor = container.querySelector("defs pattern[id^='kreski-']");
    expect(wzor).toBeInTheDocument();
    expect(container.querySelector(`path[fill='url(#${wzor!.id})']`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "czw 10: 2 h (plan)" })).toBeInTheDocument();
  });

  it("seria z odmianą: 1 dzień, 2 dni", () => {
    const { unmount } = render(
      <HeroCard data={dane()} blocks={[blok(DZIS, "done")]} nowMin={16 * 60} range="week" empty={false} onAddBlock={() => {}} />,
    );
    expect(screen.getByText("1 dzień")).toBeInTheDocument();
    unmount();
    render(
      <HeroCard
        data={dane()}
        blocks={[blok(DZIS, "done"), blok("2026-12-07", "done")]}
        nowMin={16 * 60}
        range="week"
        empty={false}
        onAddBlock={() => {}}
      />,
    );
    expect(screen.getByText("2 dni")).toBeInTheDocument();
  });

  it("pusty: zachęta i „Dodaj pierwszy blok”", async () => {
    const onAddBlock = vi.fn();
    render(<HeroCard data={dane()} blocks={[]} nowMin={10 * 60} range="week" empty onAddBlock={onAddBlock} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Tu zobaczysz rytm swojego tygodnia");
    expect(screen.getByRole("img", { name: "Brak bloków na dziś" })).toBeInTheDocument();
    expect(screen.getByText("brak planu")).toBeInTheDocument();
    expect(screen.getByText("zacznij dziś")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj pierwszy blok" })).toHaveAttribute("data-slot", "button");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj pierwszy blok" }));
    expect(onAddBlock).toHaveBeenCalledOnce();
  });
});
