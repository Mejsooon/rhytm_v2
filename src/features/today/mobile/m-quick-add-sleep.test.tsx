import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/calendar/actions", () => ({ createBlock: vi.fn() }));
vi.mock("@/features/sport/actions", () => ({ saveRun: vi.fn(), createGymSession: vi.fn() }));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ createHabit: vi.fn(), saveSleepLog: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { MQuickAdd } from "./m-quick-add";

describe("szybki wpis snu", () => {
  it("zaczyna od dzisiejszego wpisu i ma klawiaturę z dwukropkiem", async () => {
    render(
      <MQuickAdd
        today="2026-11-17"
        nowMin={600}
        weekStart="mon"
        categories={[]}
        templates={[]}
        kinds={[]}
        sleepLogs={[{ date: "2026-11-17", sleptAt: "01:15", wokeAt: "08:30", feeling: null } as never]}
        onFullActivity={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("radio", { name: "Sen" }));
    const zasnalem = screen.getByLabelText("Zasnąłem");
    expect(zasnalem).toHaveValue("01:15");
    expect(screen.getByLabelText("Wstałem")).toHaveValue("08:30");
    expect(zasnalem).toHaveAttribute("inputmode", "text");
  });
});
