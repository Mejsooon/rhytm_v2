import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { DaySummaryDialog } from "./day-summary-dialog";

// Tuesday 2026-11-17, 22:05: 4 blocks to confirm
const TODAY = "2026-11-17";
const h = (g: number, m = 0) => g * 60 + m;
const block = (o: Partial<TodayBlock> & { blockId: string; title: string; startMin: number }): TodayBlock => ({
  key: `${o.blockId}:${TODAY}`,
  origDate: TODAY,
  day: TODAY,
  durationMin: 60,
  categoryId: null,
  tasksDone: 0,
  tasksTotal: 0,
  habitsDone: 0,
  habitsTotal: 0,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});
const LECTURE = block({ blockId: "w", title: "Wykład — Systemy operacyjne", startMin: h(13), durationMin: 90 });
const WORKOUT = block({ blockId: "r", title: "Trening", startMin: h(16), tasksDone: 2, tasksTotal: 3 });
const STUDY = block({ blockId: "n", title: "Nauka do kolokwium", startMin: h(18, 30), durationMin: 90, tasksDone: 2, tasksTotal: 4 });
const READING = block({ blockId: "c", title: "Czytanie", startMin: h(21, 30), durationMin: 30, tasksDone: 0, tasksTotal: 1 });
// A planned block is not listed
const TOMORROW = block({ blockId: "j", title: "Jutro", startMin: h(9), day: "2026-11-18", status: "planned" });

// Wed 18.11 is free 15:00–16:30, 17:30–19:00, 20:00–21:30; Thu–Mon is taken 18:00–20:00
const BUSY: Busy[] = [
  { day: "2026-11-18", startMin: h(7), endMin: h(15) },
  { day: "2026-11-18", startMin: h(16, 30), endMin: h(17, 30) },
  { day: "2026-11-18", startMin: h(19), endMin: h(20) },
  { day: "2026-11-18", startMin: h(21, 30), endMin: h(23) },
  ...["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"].map((day) => ({
    day,
    startMin: h(18),
    endMin: h(20),
  })),
];

function renderDialog(o: Partial<Parameters<typeof DaySummaryDialog>[0]> = {}) {
  const p = {
    blocks: [READING, TOMORROW, STUDY, LECTURE, WORKOUT],
    busy: BUSY,
    today: TODAY,
    nowMin: h(22, 5),
    clock: "24" as const,
    evening: true,
    onSave: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...o,
  };
  render(<DaySummaryDialog {...p} />);
  return p;
}

const status = (title: string) => screen.getByRole("radiogroup", { name: `Status: ${title}` });
const selectedIn = (title: string) => within(status(title)).getByRole("radio", { checked: true }).textContent;

describe("DaySummaryDialog", () => {
  it("\"Resztę oznacz jako zrobione\" does not save; \"Później\" closes", () => {
    const p = renderDialog();
    for (const n of ["Resztę oznacz jako zrobione", "Później", "Zapisz (4)"]) {
      expect(screen.getByRole("button", { name: n })).toHaveAttribute("data-slot", "button");
    }
    fireEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
    for (const t of ["Wykład — Systemy operacyjne", "Trening", "Nauka do kolokwium", "Czytanie"]) {
      expect(selectedIn(t)).toBe("Zrobione");
    }
    expect(p.onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Później" }));
    expect(p.onClose).toHaveBeenCalled();
  });

  it("\"Zapisz (4)\" → onSave with 4 items", async () => {
    const p = renderDialog();
    const tired = within(screen.getByRole("radiogroup", { name: "Powód: Czytanie" })).getByRole("radio", { name: "Zmęczenie" });
    // The second click clears the reason, the third selects it again
    fireEvent.click(tired);
    fireEvent.click(tired);
    expect(tired).toHaveAttribute("aria-checked", "false");
    fireEvent.click(tired);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (4)" }));
    });
    expect(p.onSave).toHaveBeenCalledWith([
      { blockId: "w", date: TODAY, status: "done" },
      { blockId: "r", date: TODAY, status: "done" },
      { blockId: "n", date: TODAY, status: "move", to: { date: "2026-11-18", startMin: h(15) } },
      { blockId: "c", date: TODAY, status: "missed", reason: "tired" },
    ], []);
  });

  it("meals have no default choice; an untouched one is not saved, \"Resztę oznacz…\" selects the rest", async () => {
    const meals = [
      { id: "m1", meal: "Przekąska", name: "Skyr", kcal: 310 },
      { id: "m2", meal: "Kolacja", name: "Sałatka", kcal: 378 },
    ];
    const p = renderDialog({ blocks: [TOMORROW], meals });
    expect(screen.getByText(/posiłki do potwierdzenia: 2$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz (0 z 2)" })).toBeDisabled();
    const choose = (meal: string, option: string) => fireEvent.click(within(screen.getByRole("radiogroup", { name: `Posiłek: ${meal}` })).getByRole("radio", { name: option }));
    choose("Skyr", "Pominięte");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (1 z 2)" }));
    });
    expect(p.onSave).toHaveBeenLastCalledWith([], [{ id: "m1", status: "skipped" }]);
    choose("Sałatka", "Zjedzone");
    choose("Sałatka", "Zjedzone");
    expect(screen.getByRole("button", { name: "Zapisz (1 z 2)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resztę oznacz jako zrobione" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (2)" }));
    });
    expect(p.onSave).toHaveBeenLastCalledWith([], [{ id: "m1", status: "skipped" }, { id: "m2", status: "eaten" }]);
  });

  it("saving is blocked while in progress; two clicks in one frame → one save", () => {
    const onSave = vi.fn(() => new Promise<void>(() => {}));
    renderDialog({ onSave });
    const saveButton = screen.getByRole("button", { name: "Zapisz (4)" });
    act(() => {
      saveButton.click();
      saveButton.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveButton).toBeDisabled();
  });

  it("a rejected save unlocks the button", async () => {
    let reject: (e: Error) => void = () => {};
    const onSave = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
    renderDialog({ onSave });
    const saveButton = screen.getByRole("button", { name: "Zapisz (4)" });
    fireEvent.click(saveButton);
    expect(saveButton).toBeDisabled();
    await act(async () => reject(new Error("sieć")));
    expect(saveButton).toBeEnabled();
  });

  it("\"Zmień termin\" → the second proposal → the move is saved to it", async () => {
    const p = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Zmień termin" }));
    const slots = within(screen.getByRole("group", { name: "Wolne terminy: Nauka do kolokwium" })).getAllByRole("button");
    fireEvent.click(slots[1]);
    expect(screen.queryByRole("group", { name: "Wolne terminy: Nauka do kolokwium" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz (4)" }));
    });
    const study = ((p.onSave as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as unknown as [{ blockId: string; to?: unknown }[]])[0].find((i) => i.blockId === "n");
    expect(study).toMatchObject({ status: "move" });
    expect(study?.to).not.toEqual({ date: "2026-11-18", startMin: h(15) });
  });

  it("empty: \"Nic nie czeka na potwierdzenie.\"", () => {
    renderDialog({ blocks: [TOMORROW] });
    expect(screen.getByText("Nic nie czeka na potwierdzenie.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
  });
});
