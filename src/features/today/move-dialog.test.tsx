import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Busy } from "./slots-model";
import type { TodayBlock } from "./status-model";
import { MoveDialog } from "./move-dialog";

vi.mock("@/features/calendar/actions", () => ({ loadSlotBusy: vi.fn(async () => ({ ok: true, busy: [] })) }));

// Tuesday 2026-11-17, 21:30: an evening block to confirm
const TODAY = "2026-11-17";
const STUDY: TodayBlock = {
  key: "b1:2026-11-17",
  blockId: "b1",
  origDate: TODAY,
  day: TODAY,
  startMin: 18 * 60 + 30,
  durationMin: 90,
  title: "Nauka do kolokwium",
  categoryId: "c1",
  tasksDone: 2,
  tasksTotal: 4,
  habitsDone: 0,
  habitsTotal: 0,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
};

// Wed 18.11: free 15:00–16:30, 17:30–19:00, 20:00–21:30; Thu–Mon taken 18:00–20:00 (the same time is free nowhere)
const h = (g: number, m = 0) => g * 60 + m;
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

function renderDialog(o: Partial<Parameters<typeof MoveDialog>[0]> = {}) {
  const p = {
    block: STUDY,
    busy: BUSY,
    today: TODAY,
    nowMin: h(21, 30),
    clock: "24" as const,
    categoryName: "Studia",
    weekStart: "mon" as const,
    onLeave: vi.fn(() => Promise.resolve()),
    onMove: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...o,
  };
  render(<MoveDialog {...p} />);
  return p;
}

describe("MoveDialog", () => {
  it("title, description, by default open tasks move to the first proposal", () => {
    const p = renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Nauka do kolokwium — niezrobione?" });
    expect(within(dialog).getByText("Dziś 18:30–20:00 · Studia · 2/4 zadań")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Przenieś na inny termin/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Co przenieść?")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tylko niezrobione zadania (2)" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Jutro, śr 18.11 · 15:00–16:30 pierwsze wolne 1 h 30 min" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "rest");
  });

  it("\"Cały blok\" moves the whole block", () => {
    const p = renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Cały blok" }));
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "all");
  });

  it("a block without tasks: no \"Co przenieść?\", the whole block is saved; description without tasks and from yesterday", () => {
    const p = renderDialog({ block: { ...STUDY, day: "2026-11-16", tasksDone: 0, tasksTotal: 0 }, categoryName: null });
    expect(screen.getByText("Wczoraj 18:30–20:00")).toBeInTheDocument();
    expect(screen.queryByText("Co przenieść?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(15) }, "all");
  });

  it("leave with a reason; a second click clears the reason", () => {
    const p = renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    expect(screen.getByText("Zostanie w historii i w statystykach jako niezrobiony.")).toBeInTheDocument();
    expect(screen.getByText("Powód (opcjonalnie)")).toBeInTheDocument();
    expect(screen.queryByText("Co przenieść?")).not.toBeInTheDocument();
    const tired = within(screen.getByRole("radiogroup", { name: "Powód" })).getByRole("radio", { name: "Zmęczenie" });
    fireEvent.click(tired);
    expect(tired).toHaveAttribute("aria-checked", "true");
    const saveButton = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    expect(saveButton).toHaveAttribute("data-slot", "button");
    expect(screen.getByRole("button", { name: "Anuluj" })).toHaveAttribute("data-slot", "button");
    fireEvent.click(saveButton);
    expect(p.onLeave).toHaveBeenLastCalledWith("tired");
    fireEvent.click(tired);
    expect(tired).toHaveAttribute("aria-checked", "false");
  });

  it("leave without a reason → null", async () => {
    const p = renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Zmęczenie" }));
    fireEvent.click(screen.getByRole("radio", { name: "Zmęczenie" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zostaw jako niezrobiony" }));
    });
    expect(p.onLeave).toHaveBeenCalledWith(null);
  });

  it("\"Własny termin\" leads to \"Wybierz termin\" and keeps what to move; \"Anuluj\" goes back", async () => {
    const p = renderDialog();
    const openPicker = async () => {
      fireEvent.click(screen.getByRole("radio", { name: /Własny termin/ }));
      fireEvent.click(screen.getByRole("button", { name: "Wybierz termin" }));
      return within(await screen.findByRole("dialog", { name: "Przenieś „Nauka do kolokwium”" }));
    };
    fireEvent.click((await openPicker()).getByRole("button", { name: "Anuluj" }));
    const picker = await openPicker();
    // The same time tomorrow, because today it has passed
    fireEvent.click(await picker.findByRole("button", { name: "Przenieś na śr. 18.11, 18:30" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-18", startMin: h(18, 30) }, "rest");
  });

  it("the slot suggested by \"Wniosek\" keeps the question what to move and opens the picker on that slot", async () => {
    const p = renderDialog({ initial: { date: "2026-11-19", startMin: h(12) } });
    expect(screen.getByRole("radio", { name: /Tylko niezrobione zadania/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Wybierz termin" }));
    fireEvent.click(await screen.findByRole("button", { name: "Przenieś na czw. 19.11, 12:00" }));
    expect(p.onMove).toHaveBeenCalledWith({ date: "2026-11-19", startMin: h(12) }, "rest");
  });

  it("saving is blocked while onMove runs; two clicks in one frame → one save", () => {
    const onMove = vi.fn(() => new Promise<void>(() => {}));
    renderDialog({ onMove });
    const saveButton = screen.getByRole("button", { name: "Przenieś na śr 18.11, 15:00" });
    act(() => {
      saveButton.click();
      saveButton.click();
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(saveButton).toBeDisabled();
  });

  it("a rejected save unlocks the button", async () => {
    let reject: (e: Error) => void = () => {};
    const onLeave = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
    renderDialog({ onLeave });
    fireEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    const saveButton = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    fireEvent.click(saveButton);
    expect(saveButton).toBeDisabled();
    await act(async () => reject(new Error("sieć")));
    expect(saveButton).toBeEnabled();
  });

  it("\"Anuluj\" closes", () => {
    const p = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(p.onClose).toHaveBeenCalled();
  });
});
