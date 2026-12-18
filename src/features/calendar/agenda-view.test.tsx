import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { TaskRow } from "@/features/tasks/model";
import { AgendaView } from "./agenda-view";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { workout } from "./fixtures";
import type { Occurrence } from "./occurrences";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import { addDays } from "./view-range";

const days = Array.from({ length: 7 }, (_, i) => addDays("2026-11-16", i));

const categories: CategoryRow[] = [
  {
    id: "c1",
    name: "Studia",
    color: "#0070f3",
    hidden: false,
    is_system: false,
    position: 1,
    user_id: "u1",
    created_at: null,
  },
];

function occurrence(id: string, date: string, startMin: number): Occurrence {
  return {
    key: `${id}:${date}`,
    blockId: id,
    date,
    startMin,
    durationMin: 90,
    title: `Wpis ${id}`,
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

function task(id: string, done: boolean): TaskRow {
  return {
    id,
    block_id: "b1",
    occurrence_date: "2026-11-17",
    title: id,
    done,
    done_at: null,
    due_date: null,
    position: 1,
    user_id: "u1",
    created_at: null,
    project_task_id: null,
  };
}

const NETFLIX: RenewalItem = {
  key: "f-ren:r1:2026-11-21",
  fieldId: "f-ren",
  pageId: "p1",
  pageTitle: "Subscriptions",
  rowId: "r1",
  date: "2026-11-21",
  next: "2026-12-21",
  title: "Netflix",
  amount: 43,
  cycle: "month",
  categoryName: "Kategoria",
  categoryLabel: "Rozrywka",
};

function renderUi(overrides: Partial<Parameters<typeof AgendaView>[0]> = {}) {
  const onBlockClick = vi.fn();
  const onRenewalClick = vi.fn();
  const result = render(
    <AgendaView
      days={days}
      occurrences={[]}
      sport={[]}
      renewals={[]}
      categories={categories}
      tasks={[]}
      statuses={new Map()}
      today="2026-11-17"
      nowMinutes={12 * 60}
      clock="24"
      selectedKey={null}
      openRenewalKey={null}
      onBlockClick={onBlockClick}
      onRenewalClick={onRenewalClick}
      {...overrides}
    />,
  );
  return { ...result, onBlockClick, onRenewalClick };
}

describe("AgendaView", () => {
  it("shows the 7 days of the visible week; an empty week → empty state", () => {
    const { unmount } = renderUi({
      occurrences: [occurrence("b1", "2026-11-17", 540), occurrence("b2", "2026-11-22", 600)],
    });
    expect(screen.getAllByTestId(/^agenda-/)).toHaveLength(7);
    expect(within(screen.getByTestId("agenda-2026-11-17")).getByRole("heading", { name: "Wtorek · dziś" })).toBeInTheDocument();
    expect(screen.queryByText(/Brak bloków/)).toBeNull();
    unmount();
    renderUi();
    expect(screen.getByText(/Brak bloków w tym tygodniu/)).toBeInTheDocument();
  });

  it("the row badge follows the status from buildTodayBlocks", () => {
    const statuses: [string, OccStatus][] = [["b1:2026-11-16", "missed"], ["b2:2026-11-16", "pending"], ["b3:2026-11-16", "done"]];
    renderUi({
      occurrences: [occurrence("b1", "2026-11-16", 480), occurrence("b2", "2026-11-16", 600), occurrence("b3", "2026-11-16", 720)],
      statuses: new Map(statuses.map(([key, status]) => [key, { key, status } as TodayBlock])),
    });
    expect(screen.getByRole("button", { name: /^Wpis b1/ })).toHaveAccessibleName(/, Niezrobione$/);
    expect(screen.getByRole("button", { name: /^Wpis b2/ })).toHaveAccessibleName(/, Do potwierdzenia$/);
    expect(screen.getByRole("button", { name: /^Wpis b3/ })).toHaveTextContent("Zrobione");
  });

  it("a row has times, the category dot, title, task progress and status; a click calls onBlockClick with the key and the row", async () => {
    const { onBlockClick } = renderUi({
      occurrences: [occurrence("b1", "2026-11-17", 540)],
      tasks: [task("t1", true), task("t2", false), task("t3", false)],
    });
    const row = screen.getByRole("button", { name: /^Wpis b1/ });
    expect(row).toHaveTextContent("Wpis b11/3Zaplanowane");
    expect(row).toHaveAccessibleName("Wpis b1, Wtorek 17 listopada 09:00–10:30, Zaplanowane, zadania 1/3");
    expect(row).toHaveAttribute("data-occurrence-key", "b1:2026-11-17");
    expect(row.querySelector("span[aria-hidden]")).toHaveStyle({ background: "#0070f3" });
    await userEvent.click(row);
    expect(onBlockClick).toHaveBeenCalledWith("b1:2026-11-17", row);
  });

  it("the row progress counts tasks and habits", () => {
    const key = "b1:2026-11-17";
    renderUi({
      occurrences: [occurrence("b1", "2026-11-17", 540)],
      tasks: [task("t1", true), task("t2", false)],
      statuses: new Map([[key, { key, status: "planned", habitsDone: 1, habitsTotal: 1 } as TodayBlock]]),
    });
    expect(screen.getByRole("button", { name: /zadania i nawyki 2\/3$/ })).toHaveTextContent("2/3");
  });

  it("rows of a day are sorted by time; a workout has the \"Trening\" badge and a link to /sport", () => {
    renderUi({
      occurrences: [occurrence("b1", "2026-11-17", 600)],
      sport: [workout()],
    });
    const section = screen.getByTestId("agenda-2026-11-17");
    const rows = Array.from(section.querySelectorAll("a, button"));
    expect(rows[0]).toHaveAccessibleName(/^Spokojny/);
    expect(rows[0]).toHaveTextContent("Trening");
    expect(rows[0]).toHaveAttribute("href", "/sport?miesiac=2026-11&wybrany=s:s1");
    expect(rows[1]).toHaveAccessibleName(/^Wpis b1/);
  });

  it("a renewal is an all-day row at the top of the day; a click calls onRenewalClick", async () => {
    const { onRenewalClick } = renderUi({
      renewals: [NETFLIX],
      occurrences: [occurrence("b1", "2026-11-21", 360)],
      openRenewalKey: NETFLIX.key,
    });
    const rows = within(screen.getByTestId("agenda-2026-11-21")).getAllByRole("button");
    expect(rows[0]).toHaveTextContent("cały dzieńNetflix · 43,00 złOdnowienie");
    expect(rows[0]).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(rows[0]);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, rows[0]);
  });
});
