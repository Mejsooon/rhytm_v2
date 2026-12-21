import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { SportNow } from "./sport-now";
import { RecordsPanel, UpcomingPanel } from "./sport-panels";
import { run, sportData, BENCH_PRESS } from "./sport-test-data";

const RUN_TODAY = "a1000000-0000-4000-8000-000000000017";

// Tuesday 17.11: a 10 km run at 16:00 (60 min) and Push on Thursday
function renderNow(nowMin: number, change: (i: SportItem[]) => SportItem[] = (i) => i, busy = false) {
  const data = sportData();
  const items = change(data.items);
  const actions = { onResult: vi.fn(), onMissed: vi.fn() };
  const view = render(<SportNow items={items} queue={items} details={data} clock={{ today: data.today, nowMin }} busy={busy} {...actions} />);
  return { ...view, ...actions };
}
const bar = () => screen.getByRole("progressbar");

describe("the row of the current workout", () => {
  it("after the end time it asks for confirmation and keeps the same buttons", async () => {
    const { onResult, onMissed } = renderNow(18 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobiony" }));
    expect(onResult.mock.calls.map((c) => [c[0].title, c[1]])).toEqual([["Spokojny", "save"]]);
    expect(onMissed).toHaveBeenCalledOnce();
  });

  it("a minute before the end the workout is still live, in the minute of the end not any more", () => {
    const { unmount } = renderNow(16 * 60 + 59);
    expect(bar()).toHaveAttribute("aria-valuenow", "59");
    expect(bar()).toHaveAttribute("aria-valuemax", "60");
    unmount();
    renderNow(17 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("yesterday's workout past midnight counts progress from yesterday's time", () => {
    // 23:30–00:30, now 00:10
    renderNow(10, (i) => [...i, run("noc", "2026-11-16", { title: "Nocny", planned: true, startMin: 23 * 60 + 30, durationMin: 60 })]);
    expect(bar()).toHaveAccessibleName("Minęło 40 z 60 minut");
  });

  it("the planned pace appears only with a real end time", () => {
    const { unmount } = renderNow(16 * 60 + 20, (i) => i.map((x) => (x.sessionId === RUN_TODAY ? { ...x, endLocal: "2026-11-17T17:00:00" } : x)));
    expect(screen.getByText(/w tempie 6:00/)).toBeInTheDocument();
    unmount();
    renderNow(16 * 60 + 20);
    expect(screen.queryByText(/w tempie/)).toBeNull();
  });

  it("two live or to confirm: the first is live, the button switches to the next one and back", async () => {
    const { onResult } = renderNow(16 * 60 + 20, (i) => [...i, run("rano", "2026-11-17", { title: "Rano", planned: true, startMin: 8 * 60, durationMin: 60 })]);
    expect(bar()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pokaż kolejny (1)" }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    expect(onResult.mock.calls[0][0].title).toBe("Rano");
    await userEvent.click(screen.getByRole("button", { name: "Pokaż kolejny (1)" }));
    expect(bar()).toBeInTheDocument();
  });

  it("when nothing is live there is no row, and after saving a result it shows the saved workout", () => {
    const { container, unmount } = renderNow(12 * 60);
    expect(container).toBeEmptyDOMElement();
    unmount();
    renderNow(18 * 60, (i) =>
      i.map((x) => (x.sessionId === RUN_TODAY ? run(RUN_TODAY, "2026-11-17", { startMin: 16 * 60, durationMin: 60, distanceKm: 10, durationS: 3300, difficulty: 7 }) : x)),
    );
    expect(screen.getByRole("group", { name: "Dziś zrobione" })).toHaveTextContent("10,0 km · 5:30 /km");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("while saving, its buttons are disabled", () => {
    renderNow(16 * 60 + 20, undefined, true);
    for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
  });
});

async function openPanels(change: (i: SportItem[]) => SportItem[] = (i) => i, busy = false) {
  const data = sportData();
  const items = change(data.items);
  const clock = { today: data.today, nowMin: 720 };
  const actions = { onSkip: vi.fn(), onReschedule: vi.fn() };
  const panels = (list: SportItem[]) => (
    <>
      <UpcomingPanel items={list} data={data} clock={clock} busy={busy} {...actions} />
      <RecordsPanel items={list} data={list.length ? data : { ...data, setsHistory: [] }} clock={clock} />
    </>
  );
  const view = render(panels(items));
  return { ...actions, show: (list: SportItem[]) => view.rerender(panels(list)), items };
}
const button = (name: RegExp) => screen.getByRole("button", { name });
const upcoming = () => within(screen.getByRole("dialog", { name: "Nadchodzące" }));

describe("\"Nadchodzące\" and \"Rekordy\"", () => {
  it("shows all workouts of 14 days, as many as the number on the button", async () => {
    const plan = [18, 19, 20, 21, 22, 23, 24].map((d) => run(`p${d}`, `2026-11-${d}`, { title: `Plan ${d}`, planned: true, distanceKm: 5, startMin: 600 }));
    plan.push(run("daleko", "2026-12-20", { title: "Daleko", planned: true, startMin: 600 }));
    await openPanels((i) => [...i, ...plan]);
    expect(button(/^Nadchodzące/)).toHaveTextContent("9");
    await userEvent.click(button(/^Nadchodzące/));
    expect(upcoming().getAllByRole("listitem")).toHaveLength(9);
    expect(upcoming().queryByRole("button", { name: /Daleko/ })).toBeNull();
  });

  it("\"Edytuj\" closes the block, \"Pomiń\" leaves it open", async () => {
    const { onSkip, onReschedule } = await openPanels();
    await userEvent.click(button(/^Nadchodzące/));
    await userEvent.click(upcoming().getByRole("button", { name: "Pomiń: Push, czw. 19.11" }));
    expect(onSkip.mock.calls[0][0].title).toBe("Push");
    await userEvent.click(upcoming().getByRole("button", { name: "Edytuj: Push, czw. 19.11" }));
    expect(onReschedule.mock.calls[0][0].title).toBe("Push");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("after the last workout goes away the button is disabled, and \"Cofnij\" does not open the block again", async () => {
    const { show, items } = await openPanels();
    await userEvent.click(button(/^Nadchodzące/));
    show(items.filter((i) => !i.planned));
    expect(button(/^Nadchodzące/)).toBeDisabled();
    show(items);
    expect(button(/^Nadchodzące/)).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a run record leads to /sport/bieg, a gym one to the exercise; an acronym keeps its capitals", async () => {
    await openPanels();
    await userEvent.click(button(/^Rekordy/));
    const records = screen.getByRole("dialog", { name: "Rekordy" });
    expect(records.querySelector('a[href="/sport/bieg"]')).toHaveAttribute("title", expect.stringMatching(/ · najdłuższy bieg$/));
    expect(records.querySelector(`a[href="/sport/cwiczenia/${BENCH_PRESS}"]`)).toHaveAttribute("title", expect.stringMatching(/ · wyciskanie na ławce · 1RM$/));
  });

  it("without data both buttons are disabled and say why", async () => {
    await openPanels(() => []);
    expect(button(/^Nadchodzące/)).toBeDisabled();
    expect(button(/^Nadchodzące/)).toHaveAttribute("title", "Nic w planie na najbliższe 14 dni");
    expect(button(/^Rekordy/)).toHaveAttribute("title", "W tym miesiącu jeszcze bez rekordów");
  });
});
