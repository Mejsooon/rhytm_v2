import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { workout } from "@/features/calendar/fixtures";
import { Readouts } from "./readouts";
import type { TodayData } from "./load-today";

// Thursday 19.11.2026, 12:00; the week from Monday 16.11
function todayData(sportItems: TodayData["sportItems"]): TodayData {
  return {
    profile: { kmGoalOn: true, weeklyKmGoal: 25, workoutsGoalOn: false, weeklyWorkoutsGoal: 3, sleepGoalMin: 480 },
    today: "2026-11-19",
    nowMin: 12 * 60,
    weekStartDate: "2026-11-16",
    tracked: { run: { on: true, goal: null }, gym: { on: true, goal: null } },
    habits: [],
    checks: new Map(),
    sleepLogs: [],
    occurrences: [],
    tasks: [],
    sportItems,
  } as unknown as TodayData;
}

describe("Readouts", () => {
  it("a workout missed today does not count in the planned km on Today", async () => {
    const run = (key: string, date: string, skippedAt: string | null) =>
      workout({ key, date, planned: true, distanceKm: 8, startMin: 18 * 60, durationMin: 60, skippedAt });
    render(
      <Readouts
        data={todayData([run("s:a", "2026-11-19", "2026-11-19T08:00:00Z"), run("s:b", "2026-11-21", null)])}
        blocks={[]}
        empty={false}
      />,
    );
    await userEvent.click(screen.getByText("Bieg · tydz.").closest("[tabindex]")!);
    await userEvent.tab({ shift: true });
    await userEvent.tab();
    // 25 − 0 run − 8 planned (the missed one is left out)
    expect((await screen.findAllByText(/do celu brakuje 17 km/))[0]).toBeInTheDocument();
  });
});
