import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { run, sportData, BENCH_PRESS } from "./sport-test-data";
import { SportSide } from "./sport-side";

const RUN_TODAY = "a1000000-0000-4000-8000-000000000017";

// Tuesday 17.11: a 10 km run at 16:00 (60 min) and Push on Thursday
function renderCard(nowMin: number, items?: (i: SportItem[]) => SportItem[], busy = false) {
  const data = sportData();
  const actions = { onResult: vi.fn(), onMissed: vi.fn(), onSkip: vi.fn(), onReschedule: vi.fn() };
  render(<SportSide items={items ? items(data.items) : data.items} data={data} clock={{ today: data.today, nowMin }} busy={busy} {...actions} />);
  return { data, ...actions };
}
const bar = () => screen.getByRole("progressbar");

describe("the \"Teraz\" card", () => {
  it("after the end time the card asks for confirmation and keeps the same buttons", async () => {
    const { onResult, onMissed } = renderCard(18 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobiony" }));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako niezrobiony" }));
    expect(onResult.mock.calls.map((c) => [c[0].title, c[1]])).toEqual([["Spokojny", "save"], ["Spokojny", "done"]]);
    expect(onMissed).toHaveBeenCalledOnce();
  });

  it("a minute before the end the workout is still live", () => {
    renderCard(16 * 60 + 59);
    expect(bar()).toHaveAttribute("aria-valuenow", "59");
    expect(bar()).toHaveAttribute("aria-valuemax", "60");
  });

  it("in the minute of the end there is no progress any more", () => {
    renderCard(17 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: "Oznacz jako zrobiony" })).toBeInTheDocument();
  });

  it("yesterday's workout past midnight counts progress from yesterday's time", () => {
    // 23:30–00:30, now 00:10
    renderCard(10, (i) => [...i, run("noc", "2026-11-16", { title: "Nocny", planned: true, startMin: 23 * 60 + 30, durationMin: 60 })]);
    expect(bar()).toHaveAttribute("aria-valuenow", "40");
    expect(bar()).toHaveAttribute("aria-valuemax", "60");
    expect(bar()).toHaveAccessibleName("Minęło 40 z 60 minut");
  });

  it("the planned pace appears only with a real end time", () => {
    renderCard(16 * 60 + 20, (i) => i.map((x) => (x.sessionId === RUN_TODAY ? { ...x, endLocal: "2026-11-17T17:00:00" } : x)));
    expect(screen.getByText(/w tempie 6:00/)).toBeInTheDocument();
  });

  it("without an end time there is no pace", () => {
    renderCard(16 * 60 + 20);
    expect(screen.queryByText(/w tempie/)).toBeNull();
  });

  it("two live or to confirm: the first is live, the button switches to the next one", async () => {
    const { onResult } = renderCard(16 * 60 + 20, (i) => [...i, run("rano", "2026-11-17", { title: "Rano", planned: true, startMin: 8 * 60, durationMin: 60 })]);
    // the first is live (with progress)
    expect(bar()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jeszcze 1 do potwierdzenia" }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    expect(onResult.mock.calls[0][0].title).toBe("Rano");
    // another click returns to the live one
    await userEvent.click(screen.getByRole("button", { name: "Jeszcze 1 do potwierdzenia" }));
    expect(bar()).toBeInTheDocument();
  });

  it("with one workout there is no switch button", () => {
    renderCard(16 * 60 + 20);
    expect(screen.queryByRole("button", { name: /^Jeszcze/ })).toBeNull();
  });

  it("when nothing is live, the card shows the next workout", async () => {
    const { onReschedule, onSkip } = renderCard(12 * 60);
    expect(screen.getByRole("heading", { name: "Następny trening" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Teraz" })).toBeNull();
    await userEvent.click(screen.getAllByRole("button", { name: /^Edytuj/ })[0]);
    await userEvent.click(screen.getAllByRole("button", { name: /^Pomiń/ })[0]);
    expect(onReschedule.mock.calls[0][0].title).toBe("Spokojny");
    expect(onSkip.mock.calls[0][0].title).toBe("Spokojny");
  });

  it("after saving a result the card shows \"Dziś zrobione\"", () => {
    renderCard(18 * 60, (i) =>
      i.map((x) => (x.sessionId === RUN_TODAY ? run(RUN_TODAY, "2026-11-17", { startMin: 16 * 60, durationMin: 60, distanceKm: 10, durationS: 3300, difficulty: 7 }) : x)),
    );
    expect(screen.getByRole("heading", { name: "Dziś zrobione" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Następny trening" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Teraz" })).toBeNull();
  });

  it("while saving, all buttons of the cards and lists are disabled", () => {
    renderCard(16 * 60 + 20, undefined, true);
    const buttons = [
      ...within(screen.getByRole("region", { name: "Teraz" })).getAllByRole("button"),
      ...within(screen.getByRole("region", { name: /Nadchodzące/ })).getAllByRole("button"),
    ];
    expect(buttons.length).toBeGreaterThanOrEqual(5);
    for (const p of buttons) expect(p).toBeDisabled();
  });
});

describe("\"Nadchodzące\" and \"Rekordy\"", () => {
  it("shows at most 5 workouts of 14 days, and the counter all in the range", () => {
    const plan = [18, 19, 20, 21, 22, 23, 24].map((d) => run(`p${d}`, `2026-11-${d}`, { title: `Plan ${d}`, planned: true, distanceKm: 5, startMin: 600 }));
    plan.push(run("daleko", "2026-12-20", { title: "Daleko", planned: true, startMin: 600 }));
    renderCard(12 * 60, (i) => [...i, ...plan]);
    const list = screen.getByRole("region", { name: /Nadchodzące/ });
    expect(list).toHaveTextContent(/Nadchodzące\s*9/);
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).queryByRole("button", { name: /Daleko/ })).toBeNull();
  });

  it("buttons in the list have the workout and day in their name", () => {
    renderCard(12 * 60);
    const list = screen.getByRole("region", { name: /Nadchodzące/ });
    expect(within(list).getByRole("button", { name: "Edytuj: Push, czw. 19.11" })).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Pomiń: Push, czw. 19.11" })).toBeInTheDocument();
  });

  it("a run record leads to /sport/bieg, a gym one to the exercise", () => {
    renderCard(12 * 60);
    const records = screen.getByRole("region", { name: /Rekordy/ });
    expect(records.querySelector('a[href="/sport/bieg"]')).not.toBeNull();
    expect(records.querySelector(`a[href="/sport/cwiczenia/${BENCH_PRESS}"]`)).not.toBeNull();
  });

  it("a record name starts with a lowercase letter, but an acronym stays", () => {
    renderCard(12 * 60);
    const records = screen.getByRole("region", { name: /Rekordy/ });
    const runLink = records.querySelector('a[href="/sport/bieg"]')!;
    const gymLink = records.querySelector(`a[href="/sport/cwiczenia/${BENCH_PRESS}"]`)!;
    expect(runLink.getAttribute("title")).toMatch(/ · najdłuższy bieg$/);
    expect(gymLink.getAttribute("title")).toMatch(/ · wyciskanie na ławce · 1RM$/);
  });

  it("an empty account does not break the cards", () => {
    const data = sportData({ items: [], exercises: [], setsHistory: [], templates: [] });
    render(<SportSide items={[]} data={data} clock={{ today: data.today, nowMin: 720 }} busy={false} onResult={vi.fn()} onMissed={vi.fn()} onSkip={vi.fn()} onReschedule={vi.fn()} />);
    expect(within(screen.getByRole("region", { name: /Rekordy/ })).queryAllByRole("link")).toHaveLength(0);
    expect(within(screen.getByRole("region", { name: /Nadchodzące/ })).queryAllByRole("listitem")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/NaN/);
  });
});
