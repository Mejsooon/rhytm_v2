import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { setHabitCheck, setHabitProgress } = vi.hoisted(() => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("./actions", () => ({ setHabitCheck, setHabitProgress }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));

import type { HabitsPageData } from "./load-habits";
import { MHabits } from "./mobile/m-habits";

const nawyk = {
  id: "h1",
  name: "Woda",
  remindAt: null,
  showOnToday: true,
  createdAt: "2026-11-01T10:00:00Z",
  goalQty: 2,
  goalUnit: "l",
  schedules: [{ validFrom: "2026-11-01", type: "daily" as const, weekdays: [], timesPerWeek: null }],
};

describe("lista nawyków na telefonie — cel „Ilość”", () => {
  it("pole otwiera okienko; „Cały cel” zapisuje cały cel, bez przełączania odhaczenia", async () => {
    setHabitProgress.mockResolvedValue({ ok: true });
    const onToggle = vi.fn();
    render(
      <MHabits
        data={{ habits: [nawyk], checks: [], progress: [{ habitId: "h1", qty: 1 }], sleepLogs: [], today: "2026-11-17", weekStart: "mon", sleepGoalMin: 480, clock: "24" } as unknown as HabitsPageData}
        checks={new Map()}
        initialTab={null}
        onToggle={onToggle}
        onNewHabit={vi.fn()}
        onNewSleep={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Woda: 1 z 2 l" }));
    await userEvent.click(screen.getByRole("button", { name: "Cały cel" }));
    expect(setHabitProgress).toHaveBeenCalledWith("h1", "2026-11-17", 2);
    expect(onToggle).not.toHaveBeenCalled();
    expect(setHabitCheck).not.toHaveBeenCalled();
  });
});
