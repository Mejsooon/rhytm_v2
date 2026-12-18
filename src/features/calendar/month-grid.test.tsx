import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { buildMonthGrid } from "@/components/controls/calendar-math";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { templatePlan, workout } from "./fixtures";
import { MonthGrid } from "./month-grid";
import type { Occurrence } from "./occurrences";

const days = buildMonthGrid(2026, 10, "mon").map((c) => c.date);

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

function occurrence(
  id: string,
  date: string,
  startMin: number,
  overrides: Partial<Occurrence> = {},
): Occurrence {
  return {
    key: `${id}:${date}`,
    blockId: id,
    date,
    startMin,
    durationMin: 60,
    title: `Wpis ${id}`,
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
    ...overrides,
  };
}

function renderUi(
  occurrences: Occurrence[],
  overrides: Partial<Parameters<typeof MonthGrid>[0]> = {},
) {
  const onDayClick = vi.fn();
  const onEntryClick = vi.fn();
  render(
    <MonthGrid
      days={days}
      month0={10}
      occurrences={occurrences}
      categories={categories}
      statuses={new Map()}
      today="2026-11-17"
      nowMinutes={12 * 60}
      clock="24"
      onDayClick={onDayClick}
      onEntryClick={onEntryClick}
      {...overrides}
    />,
  );
  return { onDayClick, onEntryClick };
}

describe("MonthGrid", () => {
  it("shows day headers from Monday (with a dot, as in the mockup) and 42 cells", () => {
    renderUi([]);
    const headers = screen
      .getAllByTestId("weekday-name")
      .map((e) => e.textContent);
    expect(headers).toEqual(["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."]);
    expect(screen.getAllByTestId(/^cell-/)).toHaveLength(42);
  });

  it("a week from Sunday: the first column is Sunday", () => {
    renderUi([], { days: buildMonthGrid(2026, 10, "sun").map((c) => c.date) });
    expect(screen.getAllByTestId("weekday-name")[0]).toHaveTextContent("niedz.");
    expect(screen.getAllByTestId(/^cell-/)[0]).toHaveAttribute("data-day", "2026-11-01");
  });

  it("the day number links to the day view; today is in a black circle", () => {
    renderUi([]);
    const todayNumber = screen.getByTestId("day-number-2026-11-17");
    expect(todayNumber).toHaveAttribute("href", "/kalendarz?widok=dzien&data=2026-11-17");
    expect(todayNumber).toHaveAccessibleName("Pokaż dzień 17 listopada");
    expect(todayNumber).toHaveClass("bg-[#18181b]", "text-white", "rounded-full");
    expect(screen.getByTestId("day-number-2026-11-18")).not.toHaveClass("bg-[#18181b]");
  });

  it("a cell with 3 entries shows all 3 and no \"więcej\"", () => {
    const occurrences = [1, 2, 3].map((i) =>
      occurrence(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    renderUi(occurrences);
    const cell = screen.getByTestId("cell-2026-11-18");
    expect(
      within(cell).getAllByRole("button", { name: /Wpis/ }),
    ).toHaveLength(3);
    expect(within(cell).queryByRole("link", { name: /więcej/ })).toBeNull();
  });

  it("a cell with 5 entries shows 3 and \"+2 więcej\"", () => {
    const occurrences = [1, 2, 3, 4, 5].map((i) =>
      occurrence(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    renderUi(occurrences);
    const cell = screen.getByTestId("cell-2026-11-18");
    expect(
      within(cell).getAllByRole("button", { name: /Wpis/ }),
    ).toHaveLength(3);
    expect(
      within(cell).getByRole("link", { name: "+2 więcej" }),
    ).toBeInTheDocument();
  });

  it("\"+2 więcej\" leads to the day view", () => {
    const occurrences = [1, 2, 3, 4, 5].map((i) =>
      occurrence(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    renderUi(occurrences);
    expect(screen.getByRole("link", { name: "+2 więcej" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=dzien&data=2026-11-18",
    );
  });

  it("an entry has the time in the profile clock, the occurrence key and an accessible name with the date and status", () => {
    renderUi([occurrence("b1", "2026-11-18", 13 * 60 + 30, { recurring: true })], {
      clock: "12",
    });
    const entry = screen.getByRole("button", { name: /Wpis b1/ });
    expect(entry).toHaveAttribute("data-occurrence-key", "b1:2026-11-18");
    expect(entry).toHaveAttribute("title", "1:30 PM Wpis b1");
    expect(entry).toHaveTextContent("1:30 PMWpis b1");
    expect(entry).toHaveAccessibleName("Wpis b1, Środa 18 listopada 1:30 PM–2:30 PM, Zaplanowane, cykliczny");
  });

  it("the selected entry has aria-expanded", () => {
    renderUi([occurrence("b1", "2026-11-18", 480)], {
      activeEntryKey: "b1:2026-11-18",
    });
    const entry = screen.getByRole("button", { name: /Wpis b1/ });
    expect(entry).toHaveAttribute("aria-expanded", "true");
  });

  it("✓/× on entries by status and the done/total summary only on past days", () => {
    const statuses: [string, OccStatus][] = [
      ["b1:2026-11-10", "done"],
      ["b2:2026-11-10", "missed"],
      ["b3:2026-11-10", "partial"],
      ["b4:2026-11-10", "planned"],
      ["b5:2026-11-17", "done"],
      ["b6:2026-11-18", "planned"],
    ];
    const occurrences = [
      occurrence("b1", "2026-11-10", 480),
      occurrence("b2", "2026-11-10", 540),
      occurrence("b3", "2026-11-10", 600),
      occurrence("b4", "2026-11-10", 420),
      occurrence("b5", "2026-11-17", 480),
      occurrence("b6", "2026-11-18", 480),
    ];
    renderUi(occurrences, {
      statuses: new Map(statuses.map(([key, status]) => [key, { key, status } as TodayBlock])),
    });
    // A past day: 2 of 3 decided (planned does not count); today and the future have no summary
    expect(screen.getByTestId("day-summary-2026-11-10")).toHaveTextContent("2/3");
    expect(screen.queryByTestId("day-summary-2026-11-17")).toBeNull();
    expect(screen.queryByTestId("day-summary-2026-11-18")).toBeNull();
    expect(screen.queryByTestId("day-summary-2026-10-27")).toBeNull();
    const doneEntry = screen.getByRole("button", { name: /^Wpis b1/ });
    expect(doneEntry).toHaveTextContent("✓");
    expect(doneEntry).toHaveAccessibleName(/, Zrobione$/);
    expect(screen.getByRole("button", { name: /^Wpis b2/ })).toHaveTextContent("×");
    expect(screen.getByRole("button", { name: /^Wpis b4/ })).not.toHaveTextContent(/[✓×]/);
  });

  it("a click on \"+2 więcej\" calls onMoreClick", async () => {
    const onMoreClick = vi.fn();
    const occurrences = [1, 2, 3, 4, 5].map((i) =>
      occurrence(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    renderUi(occurrences, { onMoreClick });
    await userEvent.click(screen.getByRole("link", { name: "+2 więcej" }));
    expect(onMoreClick).toHaveBeenCalled();
  });

  it("a click on an entry calls onEntryClick with the key and the element and does not open \"Nowy wpis\"", async () => {
    const { onEntryClick, onDayClick } = renderUi([
      occurrence("b1", "2026-11-18", 480),
    ]);
    const entry = screen.getByRole("button", { name: /Wpis b1/ });
    await userEvent.click(entry);
    expect(onEntryClick).toHaveBeenCalledWith("b1:2026-11-18", entry);
    expect(onDayClick).not.toHaveBeenCalled();
  });

  it("a click on the empty part of a cell calls onDayClick with the date and the cell", () => {
    const { onDayClick } = renderUi([]);
    const cell = screen.getByTestId("cell-2026-11-19");
    fireEvent.click(cell);
    expect(onDayClick).toHaveBeenCalledWith("2026-11-19", cell);
  });

  it("the \"+\" button of a cell works from the keyboard and calls onDayClick", async () => {
    const { onDayClick } = renderUi([]);
    await userEvent.click(
      screen.getByRole("button", { name: "Nowy wpis 19.11" }),
    );
    expect(onDayClick).toHaveBeenCalledTimes(1);
    expect(onDayClick.mock.calls[0][0]).toBe("2026-11-19");
  });

  it("grays out days outside the month", () => {
    renderUi([]);
    expect(screen.getByTestId("cell-2026-10-26")).toHaveClass("bg-[#fafafa]");
    expect(screen.getByTestId("day-number-2026-10-26")).toHaveClass("text-muted-foreground");
    expect(screen.getByTestId("cell-2026-11-10")).not.toHaveClass("bg-[#fafafa]");
    expect(screen.getByTestId("day-number-2026-11-10")).not.toHaveClass("text-muted-foreground");
  });

  describe("workouts", () => {
    it("a done run is faded, a template plan is dashed; a click leads to /sport", async () => {
      const { onDayClick, onEntryClick } = renderUi([], {
        sport: [workout(), templatePlan()],
      });
      const run = within(screen.getByTestId("cell-2026-11-17")).getByRole(
        "link",
        { name: /^Spokojny/ },
      );
      expect(run.style.border).toBe("1px dashed rgb(194, 65, 12)");
      expect(run).toHaveClass("opacity-[.82]");
      expect(run).toHaveAttribute(
        "href",
        "/sport?miesiac=2026-11&wybrany=s:s1",
      );
      const planned = within(screen.getByTestId("cell-2026-11-19")).getByRole(
        "link",
        { name: /^Push/ },
      );
      expect(planned.style.border).toBe("1px dashed rgb(194, 65, 12)");
      expect(planned).toHaveAttribute("data-planned", "true");
      // jsdom does not navigate to another document: block the default navigation of the link
      planned.addEventListener("click", (e) => e.preventDefault());
      fireEvent.click(planned);
      expect(onDayClick).not.toHaveBeenCalled();
      expect(onEntryClick).not.toHaveBeenCalled();
    });

    it("a workout counts towards the limit of 3 entries and is sorted by time", () => {
      renderUi(
        [
          occurrence("a", "2026-11-17", 360),
          occurrence("b", "2026-11-17", 480),
          occurrence("c", "2026-11-17", 600),
          occurrence("d", "2026-11-17", 720),
        ],
        { sport: [workout()] },
      );
      const cell = within(screen.getByTestId("cell-2026-11-17"));
      // The 07:00 workout goes between 06:00 and 08:00, the last two blocks go to "+2 więcej"
      expect(cell.getByRole("button", { name: /^Wpis a/ })).toBeVisible();
      expect(cell.getByRole("link", { name: /^Spokojny/ })).toBeVisible();
      expect(cell.queryByText("Wpis c")).not.toBeInTheDocument();
      expect(cell.getByText("+2 więcej")).toBeInTheDocument();
    });
  });
});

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

describe("MonthGrid: subscription renewals", () => {
  it("\"Netflix · 43,00 zł\" is at the top of the day; with a renewal there are 2 entries and the rest goes to \"+N więcej\"", async () => {
    const onRenewalClick = vi.fn();
    const occurrences = [1, 2, 3, 4].map((i) =>
      occurrence(`b${i}`, "2026-11-21", 480 + i * 60),
    );
    renderUi(occurrences, { renewals: [NETFLIX], onRenewalClick });
    const cell = screen.getByTestId("cell-2026-11-21");
    const buttons = within(cell)
      .getAllByRole("button")
      .filter((b) => !b.getAttribute("aria-label")?.startsWith("Nowy wpis"));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Netflix · 43,00 zł",
      "09:00Wpis b1",
      "10:00Wpis b2",
    ]);
    expect(
      within(cell).getByRole("link", { name: "+2 więcej" }),
    ).toBeInTheDocument();
    await userEvent.click(buttons[0]);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, buttons[0]);
  });

  it("an open renewal has aria-expanded", () => {
    renderUi([], { renewals: [NETFLIX], openRenewalKey: NETFLIX.key });
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("the renewal amount has the profile currency", () => {
    renderUi([], { renewals: [NETFLIX], currency: "€" });
    expect(screen.getByRole("button", { name: "Netflix · 43,00 €" })).toBeInTheDocument();
  });
});
