import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MonthCalendar } from "./month-calendar";
import { NO_FILTER } from "./sport-table-model";
import { sportData } from "./sport-test-data";

function TestCalendar({ changes }: { changes?: Partial<Parameters<typeof MonthCalendar>[0]> }) {
  const [selected, setSelected] = useState<string | null>(null);
  const data = sportData();
  const noop = vi.fn();
  return (
    <MonthCalendar
      items={data.items}
      filter={NO_FILTER}
      data={data}
      clock={{ today: data.today, nowMin: data.nowMin }}
      month={data.month}
      recordKeys={new Set()}
      selectedKey={selected}
      onSelect={setSelected}
      busy={false}
      onAdd={noop}
      onOpen={noop}
      onDelete={noop}
      onResult={noop}
      onReschedule={noop}
      onSkip={noop}
      onMissed={noop}
      onMove={noop}
      onDuplicate={noop}
      onRestore={noop}
      {...changes}
    />
  );
}
const chip = (name: RegExp) => screen.getByRole("button", { name });

describe("Sport month calendar", () => {
  it("Esc closes the popover and gives focus back to the workout", async () => {
    render(<TestCalendar />);
    await userEvent.click(chip(/^Długi bieg, 15 listopada/));
    expect(screen.getByRole("dialog", { name: "Długi bieg" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(chip(/^Długi bieg, 15 listopada/)).toHaveFocus());
  });

  it("a click on another workout opens its popover and does not close it by returning focus", async () => {
    render(<TestCalendar />);
    await userEvent.click(chip(/^Długi bieg, 15 listopada/));
    await userEvent.click(chip(/^Interwały, 10 listopada/));
    await new Promise((r) => setTimeout(r, 50));
    const dialog = screen.getByRole("dialog", { name: "Interwały" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("click alone (the browser closes the previous popover before it notices the click beside it) keeps the new popover too", async () => {
    render(<TestCalendar />);
    fireEvent.click(chip(/^Długi bieg, 15 listopada/));
    fireEvent.click(chip(/^Interwały, 10 listopada/));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByRole("dialog", { name: "Interwały" })).toBeInTheDocument();
  });

  it("days outside the month have no workouts, and a week from Sunday starts on 25.10", () => {
    const data = sportData();
    data.profile.weekStart = "sun";
    const outside = { ...data.items[0], key: "s:outside", date: "2026-10-31", title: "Obcy" };
    render(<TestCalendar changes={{ data, items: [...data.items, outside] }} />);
    expect(screen.queryByRole("button", { name: /^Obcy/ })).toBeNull();
    expect(within(screen.getByTestId("sport-calendar")).getAllByText(/^tydz\. /)).toHaveLength(6);
  });

  it("a workout with a popover is visible despite the tab, but the \"Tydzień\" column does not count it", () => {
    render(<TestCalendar changes={{ filter: { ...NO_FILTER, tab: "gym" }, selectedKey: "s:a1000000-0000-4000-8000-000000000015" }} />);
    expect(screen.getByRole("dialog", { name: "Długi bieg" })).toBeInTheDocument();
    expect(screen.queryByText(/12,0 km$/, { selector: "b" })).toBeNull();
    expect(screen.queryByText("2 treningi")).toBeNull();
  });
});
