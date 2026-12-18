import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import { tripEvents } from "@/features/travel/model";
import { lisbon } from "@/features/travel/test-data";

import type { CategoryRow, RenewalItem } from "./load-calendar";
import { templatePlan, workout } from "./fixtures";
import type { Occurrence } from "./occurrences";
import { TimeGrid } from "./time-grid";
import { tripBlocks } from "./trip-model";
import { viewRange } from "./view-range";

function occurrence(overrides: Partial<Occurrence>): Occurrence {
  const blockId = overrides.blockId ?? "b1";
  const date = overrides.date ?? "2026-11-17";
  return {
    key: `${blockId}:${date}`,
    blockId,
    date,
    startMin: 480,
    durationMin: 60,
    title: "Blok",
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
    ...overrides,
  };
}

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

const WEEK = [
  "2026-11-16",
  "2026-11-17",
  "2026-11-18",
  "2026-11-19",
  "2026-11-20",
  "2026-11-21",
  "2026-11-22",
];

function renderUi(over: Partial<Parameters<typeof TimeGrid>[0]> = {}) {
  const onSlotClick = vi.fn();
  const onBlockClick = vi.fn();
  const result = render(
    <TimeGrid
      days={WEEK}
      occurrences={[]}
      categories={categories}
      statuses={new Map()}
      clock="24"
      today="2026-11-17"
      nowMinutes={600}
      variant="week"
      onSlotClick={onSlotClick}
      onBlockClick={onBlockClick}
      {...over}
    />,
  );
  return { ...result, onSlotClick, onBlockClick };
}

// Statuses as from buildTodayBlocks: only the fields the grid uses
function statuses(entries: [string, OccStatus][]): Map<string, TodayBlock> {
  return new Map(
    entries.map(([key, status]) => [key, { key, status } as TodayBlock]),
  );
}

describe("TimeGrid: statuses", () => {
  it("missed and done blocks are marked (aria) by status", () => {
    renderUi({
      occurrences: [
        occurrence({ blockId: "n1", title: "Gotowe" }),
        occurrence({ blockId: "n2", title: "Pominięte", startMin: 600 }),
        occurrence({ blockId: "n3", title: "Czeka", startMin: 720 }),
        occurrence({ blockId: "n4", title: "Połowa", startMin: 840 }),
        occurrence({ blockId: "n5", title: "Potem", date: "2026-11-18" }),
      ],
      statuses: statuses([
        ["n1:2026-11-17", "done"],
        ["n2:2026-11-17", "missed"],
        ["n3:2026-11-17", "pending"],
        ["n4:2026-11-17", "partial"],
        ["n5:2026-11-18", "planned"],
      ]),
    });
    expect(screen.getByRole("button", { name: "Gotowe, Wtorek 08:00–09:00, Zrobione" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pominięte, Wtorek 10:00–11:00, Niezrobione" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Czeka, Wtorek 12:00–13:00, Do potwierdzenia" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Połowa, Wtorek 14:00–15:00, Częściowo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Potem, Środa 08:00–09:00, Zaplanowane" })).toBeInTheDocument();
  });
});

describe("TimeGrid: block entrance", () => {
  it("blocks from the first render enter with an animation, and a block mounted later (for example after a drop) does not", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = renderUi({ occurrences: [occurrence({ blockId: "a1" })] });
      expect(screen.getByTestId("block-a1:2026-11-17")).toHaveAttribute("data-entering", "true");
      act(() => vi.advanceTimersByTime(2000));
      rerender(
        <TimeGrid
          days={WEEK}
          occurrences={[occurrence({ blockId: "a1" }), occurrence({ blockId: "a2", date: "2026-11-18" })]}
          categories={categories}
          statuses={new Map()}
          clock="24"
          today="2026-11-17"
          nowMinutes={600}
          variant="week"
          onSlotClick={vi.fn()}
          onBlockClick={vi.fn()}
        />,
      );
      expect(screen.getByTestId("block-a2:2026-11-18")).not.toHaveAttribute("data-entering");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("TimeGrid", () => {
  it("a 08:00–09:30 block has top = 8 hours and a height of 1.5 h (48 px per hour in the week)", () => {
    renderUi({
      occurrences: [occurrence({ title: "Algebra", durationMin: 90 })],
    });
    const box = screen.getByTestId("block-b1:2026-11-17");
    expect(box.style.top).toBe("384px");
    expect(box.style.height).toBe("72px");
  });

  it("the selected block is above its neighbours (z-[1]), focus raises it higher (z-[2]), a workout plan has bg-background", () => {
    renderUi({
      occurrences: [
        occurrence({ blockId: "a", title: "A", durationMin: 30 }),
        occurrence({
          blockId: "b",
          title: "B",
          startMin: 510,
          durationMin: 30,
        }),
      ],
      selectedKey: "a:2026-11-17",
      sport: [templatePlan()],
    });
    const selected = screen.getByTestId("block-a:2026-11-17");
    expect(selected).toHaveClass("z-[1]", "focus-within:z-[2]");
    const other = screen.getByTestId("block-b:2026-11-17");
    expect(other).not.toHaveClass("z-[1]");
    expect(other).toHaveClass("focus-within:z-[2]");
    const planned = screen.getByRole("link", { name: /Push/ });
    expect(planned).toHaveClass("bg-background");
    expect(planned.style.background).toBe("");
  });

  it("in the day view an hour is 52 px", () => {
    renderUi({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [occurrence({ title: "Algebra", durationMin: 90 })],
    });
    const box = screen.getByTestId("block-b1:2026-11-17");
    expect(box.style.top).toBe("416px");
    expect(box.style.height).toBe("78px");
  });

  it("three overlapping blocks split the width into 3", () => {
    renderUi({
      occurrences: [
        occurrence({ blockId: "a", title: "A" }),
        occurrence({ blockId: "b", title: "B" }),
        occurrence({ blockId: "c", title: "C" }),
      ],
    });
    for (const id of ["a", "b", "c"]) {
      expect(
        parseFloat(screen.getByTestId(`block-${id}:2026-11-17`).style.width),
      ).toBeCloseTo(100 / 3, 3);
    }
    expect(
      parseFloat(screen.getByTestId("block-b:2026-11-17").style.left),
    ).toBeCloseTo(100 / 3, 3);
  });

  it("a 23:00–24:00 block ends at the bottom edge of the grid", () => {
    renderUi({
      occurrences: [occurrence({ startMin: 23 * 60, durationMin: 60 })],
    });
    const box = screen.getByTestId("block-b1:2026-11-17");
    const column = screen.getByTestId("column-2026-11-17");
    expect(parseInt(box.style.top) + parseInt(box.style.height)).toBe(
      24 * 48,
    );
    expect(column.style.height).toBe(`${24 * 48}px`);
  });

  it("the now line is only in today's column", () => {
    renderUi();
    const lines = screen.getAllByTestId("now-line");
    expect(lines).toHaveLength(1);
    expect(screen.getByTestId("column-2026-11-17")).toContainElement(lines[0]);
    expect(lines[0].style.top).toBe(`${(600 / 60) * 48}px`);
  });

  it("a week with today also has the now label, a week without today does not", () => {
    const { unmount } = renderUi();
    expect(screen.getByTestId("now-label")).toHaveTextContent("10:00");
    unmount();
    renderUi({ days: ["2026-11-23", "2026-11-24"] });
    expect(screen.queryByTestId("now-label")).not.toBeInTheDocument();
  });

  it("a week without today has no now line", () => {
    renderUi({ days: ["2026-11-23", "2026-11-24"] });
    expect(screen.queryByTestId("now-line")).not.toBeInTheDocument();
  });

  it("clock 12 shows \"5 PM\" labels", () => {
    renderUi({ clock: "12" });
    expect(screen.getByText("5 PM")).toBeInTheDocument();
    expect(screen.getByText("1 AM")).toBeInTheDocument();
    // Midnight has no label (it touches the sticky header)
    expect(screen.queryByText("12 AM")).not.toBeInTheDocument();
  });

  it("clock 24 shows \"17:00\" labels", () => {
    renderUi();
    expect(screen.getByText("17:00")).toBeInTheDocument();
  });

  it("the accessible name of a block as in the mockup: title, day and times, status, \"cykliczny\" for a series", () => {
    renderUi({
      nowMinutes: 8 * 60 + 30,
      occurrences: [
        occurrence({ blockId: "n1", title: "Teraz", recurring: true, recurrence: { freq: "weekly" } }),
        occurrence({ blockId: "n2", title: "Gotowe", startMin: 720 }),
        occurrence({ blockId: "n3", title: "Później", date: "2026-11-18" }),
      ],
      statuses: statuses([
        ["n1:2026-11-17", "running"],
        ["n2:2026-11-17", "done"],
      ]),
      sport: [workout(), templatePlan()],
    });
    expect(
      screen.getByRole("button", { name: "Teraz, Wtorek 08:00–09:00, Trwa, cykliczny" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gotowe, Wtorek 12:00–13:00, Zrobione" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Później, Środa 08:00–09:00, Zaplanowane" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Spokojny, Wtorek 07:00–07:58, Zrobione, trening" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Push, Czwartek 18:30–20:00, Zaplanowane, trening" }),
    ).toBeInTheDocument();
  });

  it("the workout status comes from one source: running, to confirm, missed", () => {
    renderUi({
      nowMinutes: 8 * 60 + 30,
      sport: [
        workout({ key: "s:a", title: "Teraz", planned: true, startMin: 8 * 60, durationMin: 60 }),
        workout({ key: "s:b", title: "Po", planned: true, startMin: 6 * 60, durationMin: 60 }),
        workout({ key: "s:c", title: "Pominięty", planned: true, startMin: 9 * 60, durationMin: 60, skippedAt: "2026-11-17T06:00:00Z" }),
      ],
    });
    expect(screen.getByRole("link", { name: /^Teraz, .*, Trwa, trening$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Po, .*, Do potwierdzenia, trening$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Pominięty, .*, Niezrobione, trening$/ })).toBeInTheDocument();
  });

  it("a block without a category is gray", () => {
    renderUi({ occurrences: [occurrence({ categoryId: null })] });
    // #a3a3a3: a 26% border on white
    expect(
      screen.getByRole("button", { name: /Blok/ }).style.borderTop,
    ).toContain("231, 231, 231");
  });

  it("a click on a block calls onBlockClick with the key and element, not onSlotClick", async () => {
    const { onBlockClick, onSlotClick } = renderUi({
      occurrences: [occurrence({ title: "Algebra" })],
    });
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(onBlockClick).toHaveBeenCalledWith(
      "b1:2026-11-17",
      expect.any(HTMLElement),
    );
    expect(onSlotClick).not.toHaveBeenCalled();
  });

  it("a click on the empty part of a column calls onSlotClick with the day and the half-hour", () => {
    const { onSlotClick } = renderUi();
    const column = screen.getByTestId("column-2026-11-18");
    // jsdom returns top = 0, so clientY is the offset itself: 100 px / 24 px = the 4th half-hour = 02:00
    fireEvent.click(column, { clientY: 100 });
    expect(onSlotClick).toHaveBeenCalledWith("2026-11-18", 120);
  });

  it("hovering over an empty column shows a ghost with the time and an hour range", () => {
    renderUi();
    // 100 px / 24 px = the 4th half-hour = 02:00
    fireEvent.mouseMove(screen.getByTestId("column-2026-11-18"), {
      clientY: 100,
    });
    expect(screen.getByText("+ 02:00–03:00")).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByTestId("column-2026-11-18"));
    expect(screen.queryByText("+ 02:00–03:00")).not.toBeInTheDocument();
  });

  it("the active slot keeps its ghost after leaving the column and passes the element as the anchor", () => {
    const onSlotAnchor = vi.fn();
    renderUi({
      activeSlot: { date: "2026-11-18", startMin: 600 },
      onSlotAnchor,
    });
    expect(screen.getByText("+ 10:00–11:00")).toBeInTheDocument();
    expect(onSlotAnchor).toHaveBeenCalledWith(expect.any(HTMLElement));
    fireEvent.mouseLeave(screen.getByTestId("column-2026-11-18"));
    expect(screen.getByText("+ 10:00–11:00")).toBeInTheDocument();
  });

  it("scrolls the grid to 07:00 on mount", () => {
    renderUi();
    expect(screen.getByTestId("grid-scroll").scrollTop).toBe(7 * 48);
  });

  it("the whole day has a fixed hour height (week 48 px, day 52 px) and scrolls instead of stretching to the screen", () => {
    renderUi();
    expect(screen.getByTestId("column-2026-11-17").style.height).toBe(`${24 * 48}px`);
    expect(screen.getByText("07:00")).toBeInTheDocument();
    expect(screen.getByText("23:00")).toBeInTheDocument();
    // The ready mark for e2e: set after the initial scroll
    expect(screen.getByTestId("grid-scroll")).toHaveAttribute("data-ready", "true");
  });

  it("day view: an hour is 52 px and the scroll starts at 07:00", () => {
    renderUi({ days: ["2026-11-17"], variant: "day" });
    expect(screen.getByTestId("column-2026-11-17").style.height).toBe(`${24 * 52}px`);
    expect(screen.getByTestId("grid-scroll").scrollTop).toBe(7 * 52);
  });

  it("an earlier trip entry moves the scroll start, and the second part of an overnight flight does not", () => {
    const flights = tripBlocks(tripEvents(lisbon(), "2027-02-12", "2027-02-17", { timezone: "Europe/Warsaw", currency: "zł", clock: "24" }));
    const weekDays = (d: string) => viewRange("tydzien", d, "mon").days;
    const { unmount } = renderUi({ days: weekDays("2027-02-12"), tripBlocks: flights.filter((b) => b.date < "2027-02-15") });
    // Departure at 06:35
    expect(screen.getByTestId("grid-scroll").scrollTop).toBeCloseTo((395 / 60) * 48);
    unmount();
    renderUi({ days: weekDays("2027-02-17"), tripBlocks: flights.filter((b) => b.date >= "2027-02-15") });
    expect(screen.getByTestId("grid-scroll").scrollTop).toBe(7 * 48);
  });

  it("scrolls to the running block instead of 07:00", () => {
    renderUi({
      nowMinutes: 14 * 60 + 30,
      occurrences: [occurrence({ startMin: 14 * 60, durationMin: 120 })],
    });
    expect(screen.getByTestId("grid-scroll").scrollTop).toBe(14 * 48);
  });

  it("the past is hatched: a whole past day, today up to now, the future not at all", () => {
    renderUi();
    expect(screen.getByTestId("past-2026-11-16").style.height).toBe(`${24 * 48}px`);
    expect(screen.getByTestId("past-2026-11-17").style.height).toBe(`${10 * 48}px`);
    expect(screen.queryByTestId("past-2026-11-18")).not.toBeInTheDocument();
  });

  it("the day header and the all-day row are sticky inside the scrolled grid", () => {
    renderUi();
    const scroller = screen.getByTestId("grid-scroll");
    const sticky = screen
      .getByTestId("day-header-2026-11-17")
      .closest(".sticky");
    expect(sticky).not.toBeNull();
    expect(scroller.contains(sticky)).toBe(true);
    expect(sticky).toHaveTextContent(/dzień/);
  });

  it("day view: the same \"wt. 17\" header and a block with the title and times", () => {
    renderUi({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [occurrence({ title: "Algebra" })],
    });
    const header = screen.getByTestId("day-header-2026-11-17");
    expect(header).toHaveTextContent("wt.17");
    expect(header.querySelector("[data-today]")).toBeInTheDocument();
    expect(screen.getByTestId("all-day-2026-11-17")).toBeInTheDocument();
    expect(screen.getByTestId("block-b1:2026-11-17")).toHaveTextContent(
      "Algebra08:00–09:00",
    );
  });

  it("an empty day in the day view has no \"Brak bloków w tym dniu\" box and no \"Dodaj blok\" button in the grid", () => {
    renderUi({
      days: ["2026-11-17"],
      variant: "day",
    });
    expect(screen.queryByText(/Brak bloków w tym dniu/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dodaj blok" })).not.toBeInTheDocument();
  });

  it("short blocks (15 and 30 min) have only the title in one line and the title attribute", () => {
    renderUi({
      occurrences: [
        occurrence({
          blockId: "k1",
          title: "Kwadrans",
          startMin: 600,
          durationMin: 15,
        }),
        occurrence({
          blockId: "k2",
          title: "Pół godziny",
          startMin: 720,
          durationMin: 30,
        }),
      ],
    });
    const quarterBlock = screen.getByRole("button", { name: /Kwadrans/ });
    expect(quarterBlock).toHaveTextContent(/^Kwadrans$/);
    expect(quarterBlock).toHaveClass("justify-center");
    expect(quarterBlock).toHaveAttribute("title", "Kwadrans 10:00–10:15");
    expect(screen.getByRole("button", { name: /Pół godziny/ })).toHaveAttribute(
      "title",
      "Pół godziny 12:00–12:30",
    );
  });

  it("a one-line title is cut with an ellipsis; times from a height of 40 px", () => {
    renderUi({
      occurrences: [
        occurrence({
          blockId: "t1",
          title: "Trzy kwadranse",
          startMin: 600,
          durationMin: 45,
        }),
        occurrence({
          blockId: "t2",
          title: "Godzina",
          startMin: 720,
          durationMin: 60,
        }),
      ],
    });
    // 45 min in the week = 33 px: only the title
    expect(
      screen.getByRole("button", { name: /Trzy kwadranse/ }),
    ).toHaveTextContent(/^Trzy kwadranse$/);
    const hourBlock = screen.getByRole("button", { name: /Godzina/ });
    expect(hourBlock).toHaveTextContent("Godzina12:00–13:00");
    const titleLine = hourBlock.firstElementChild as HTMLElement;
    expect(titleLine.className).toContain("whitespace-nowrap");
    expect(titleLine.lastElementChild?.className).toContain("truncate");
    expect((hourBlock.querySelector(".tabular-nums") as HTMLElement).className).toContain("leading-[14px]");
  });

  it("day: a 45 min block (36 px) is not compact but has no times yet (the 40 px threshold)", () => {
    renderUi({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [
        occurrence({
          title: "Trzy kwadranse",
          startMin: 600,
          durationMin: 45,
        }),
      ],
    });
    expect(
      screen.getByRole("button", { name: /Trzy kwadranse/ }),
    ).toHaveTextContent(/^Trzy kwadranse$/);
    expect(screen.getByRole("button", { name: /Trzy kwadranse/ })).toHaveClass("py-[5px]");
  });

  it("dragging on the empty grid shows a preview of the range, and releasing calls onRangeDrag", () => {
    const onRangeDrag = vi.fn();
    renderUi({ onRangeDrag });
    // In jsdom the scrolled grid has an empty rectangle (releasing would be outside the grid)
    const scroller = screen.getByTestId("grid-scroll");
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 800, 2000);
    const column = screen.getByTestId("column-2026-11-18");
    // Without layout in jsdom all columns have left = 0, so the last one picks the day; only the preview and the call
    // are checked
    fireEvent.pointerDown(column, {
      clientX: 10,
      clientY: 480,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(column, {
      buttons: 1,
      clientX: 10,
      clientY: 528,
      pointerId: 1,
    });
    expect(screen.getByTestId("drag-preview")).toHaveTextContent(
      "Nowy blok · 10:00–11:00",
    );
    fireEvent.pointerUp(column, { clientX: 10, clientY: 528, pointerId: 1 });
    expect(onRangeDrag).toHaveBeenCalledWith(
      expect.objectContaining({ startMin: 600, durationMin: 60 }),
    );
    expect(
      screen.queryByTestId("drag-preview"),
    ).not.toBeInTheDocument();
  });

  it("a block has a bottom resize handle, and block buttons still work", async () => {
    const { onBlockClick } = renderUi({
      occurrences: [occurrence({ title: "Algebra" })],
    });
    expect(screen.getByTestId("resize-handle-b1:2026-11-17")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(onBlockClick).toHaveBeenCalled();
  });

  describe("workouts", () => {
    it("a workout has a dashed border in the Sport color, a white background and an icon; a done one is faded", () => {
      renderUi({ sport: [workout(), templatePlan()] });
      const run = screen.getByRole("link", { name: /Spokojny/ });
      expect(run.style.borderTop).toBe("1px dashed rgb(194, 65, 12)");
      expect(run).toHaveClass("bg-background", "opacity-[.82]");
      expect(run.querySelector("svg.lucide-activity")).not.toBeNull();
      expect(run).not.toHaveAttribute("data-planned");
      const planned = screen.getByRole("link", { name: /Push/ });
      expect(planned.style.borderTop).toBe("1px dashed rgb(194, 65, 12)");
      expect(planned).not.toHaveClass("opacity-[.82]");
      expect(planned).toHaveAttribute("data-planned", "true");
      expect(planned).toHaveTextContent("18:30–20:00");
      // 18:30 in the week (48 px / h) and 1.5 h
      const box = screen.getByTestId("sport-t:t1:2026-11-19");
      expect(box.style.top).toBe("888px");
      expect(box.style.height).toBe("72px");
    });

    it("a workout links to /sport", () => {
      renderUi({ sport: [templatePlan()] });
      expect(screen.getByRole("link", { name: /Push/ })).toHaveAttribute(
        "href",
        "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19",
      );
    });

    it("a workout does not open \"Nowy wpis\" and cannot be dragged", () => {
      const onBlockDrag = vi.fn();
      const onRangeDrag = vi.fn();
      const { onSlotClick } = renderUi({
        sport: [workout()],
        onBlockDrag,
        onRangeDrag,
      });
      const scroller = screen.getByTestId("grid-scroll");
      scroller.getBoundingClientRect = () => new DOMRect(0, 0, 800, 2000);
      const link = screen.getByRole("link", { name: /Spokojny/ });
      fireEvent.pointerDown(link, {
        clientX: 10,
        clientY: 340,
        button: 0,
        pointerId: 1,
      });
      fireEvent.pointerMove(link, {
        buttons: 1,
        clientX: 10,
        clientY: 480,
        pointerId: 1,
      });
      expect(
        screen.queryByTestId("drag-preview"),
      ).not.toBeInTheDocument();
      fireEvent.pointerUp(link, { clientX: 10, clientY: 480, pointerId: 1 });
      expect(onBlockDrag).not.toHaveBeenCalled();
      expect(onRangeDrag).not.toHaveBeenCalled();
      expect(screen.queryByTestId("resize-handle-s:s1")).not.toBeInTheDocument();
      // jsdom does not navigate to another document: block the default navigation of the link
      link.addEventListener("click", (e) => e.preventDefault());
      fireEvent.click(link);
      expect(onSlotClick).not.toHaveBeenCalled();
    });

    it("a day with only a workout shows it in the grid", () => {
      renderUi({
        days: ["2026-11-17"],
        variant: "day",
        sport: [workout()],
      });
      expect(screen.getByRole("link", { name: /Spokojny/ })).toHaveTextContent(
        "07:00–07:58",
      );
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

describe("TimeGrid: subscription renewals", () => {
  it("week: \"Netflix · 43,00 zł\" in Saturday's all-day row; a click calls onRenewalClick with the anchor", async () => {
    const onRenewalClick = vi.fn();
    renderUi({ renewals: [NETFLIX], onRenewalClick });
    const saturday = screen.getByTestId("all-day-2026-11-21");
    const entry = within(saturday).getByRole("button", {
      name: "Netflix · 43,00 zł",
    });
    expect(entry).toHaveAttribute(
      "title",
      "Odnowienie ze strony Subscriptions — tylko podgląd",
    );
    expect(entry).toHaveAttribute("aria-expanded", "false");
    expect(entry.querySelector("svg.lucide-credit-card")).not.toBeNull();
    expect(
      within(screen.getByTestId("all-day-2026-11-20")).queryByRole("button"),
    ).toBeNull();
    await userEvent.click(entry);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, entry);
  });

  it("only the title without an amount; the open one has aria-expanded", () => {
    renderUi({
      renewals: [{ ...NETFLIX, amount: null }],
      openRenewalKey: NETFLIX.key,
    });
    const entry = screen.getByRole("button", { name: "Netflix" });
    expect(entry).toHaveAttribute("aria-expanded", "true");
  });

  it("day: an entry in the all-day row as in the week", () => {
    renderUi({
      days: ["2026-11-21"],
      variant: "day",
      renewals: [NETFLIX],
    });
    expect(
      within(screen.getByTestId("all-day-2026-11-21")).getByRole("button", {
        name: "Netflix · 43,00 zł",
      }),
    ).toBeInTheDocument();
  });
});
