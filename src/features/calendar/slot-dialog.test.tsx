import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { SlotDialog } from "./slot-dialog";

const { loadSlotBusy } = vi.hoisted(() => ({ loadSlotBusy: vi.fn() }));
vi.mock("./actions", () => ({ loadSlotBusy }));

// Tuesday 2026-11-17, 18:20; the week starts on Monday 16.11
const WORKOUT = { key: "s:1", title: "Bieg", date: "2026-11-17", startMin: 1110, durationMin: 60, workout: true };
const PHYSICS = { key: "x", title: "Fizyka", color: "#112233", day: "2026-11-17", startMin: 1170, endMin: 1230 };

function renderDialog(o: Partial<Parameters<typeof SlotDialog>[0]> = {}) {
  render(<SlotDialog item={WORKOUT} today="2026-11-17" nowMin={1100} clock="24" weekStart="mon" onPick={vi.fn()} onClose={vi.fn()} {...o} />);
}
const timeField = () => screen.getByLabelText("Godzina startu");
const nextWeek = () => fireEvent.click(screen.getByRole("button", { name: "Następny tydzień" }));

beforeEach(() => {
  loadSlotBusy.mockReset().mockImplementation(async (_key: string | null, from: string) => ({ ok: true, busy: from === "2026-11-16" ? [PHYSICS] : [] }));
});

it("the clash warning stays when another week is on screen", async () => {
  renderDialog();
  await waitFor(() => expect(screen.getByText("Fizyka")).toBeInTheDocument());
  fireEvent.change(timeField(), { target: { value: "19:30" } });
  expect(screen.getByRole("status")).toHaveTextContent("Masz już „Fizyka”");
  nextWeek();
  nextWeek();
  await waitFor(() => expect(loadSlotBusy).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("status")).toHaveTextContent("Masz już „Fizyka”");
});

it("changing the week before the first answer still gives a proposal", async () => {
  let answer = (_: unknown) => {};
  loadSlotBusy.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  renderDialog({ duplicate: true });
  nextWeek();
  await waitFor(() => expect(loadSlotBusy).toHaveBeenCalledTimes(2));
  answer({ ok: true, busy: [] });
  expect(await screen.findByRole("button", { name: "Duplikuj na śr. 18.11, 18:30" })).toBeEnabled();
});

it("a refused arrow step does not take the focus from the time field later", async () => {
  renderDialog();
  fireEvent.keyDown(await screen.findByRole("button", { name: /Strzałki/ }), { key: "ArrowUp" });
  timeField().focus();
  fireEvent.change(timeField(), { target: { value: "20:00" } });
  expect(timeField()).toHaveFocus();
  expect(screen.getByRole("button", { name: "Przenieś na wt. 17.11, 20:00" })).toBeEnabled();
});

it("a workout may start at 23:50", () => {
  renderDialog();
  fireEvent.change(timeField(), { target: { value: "23:50" } });
  expect(screen.getByRole("button", { name: "Przenieś na wt. 17.11, 23:50" })).toBeEnabled();
});

it("a copy with its hour taken all week stays on that week and waits for a place, also from the keyboard", async () => {
  const days = Array.from({ length: 7 }, (_, i) => `2026-11-${16 + i}`);
  loadSlotBusy.mockResolvedValue({ ok: true, busy: days.map((day) => ({ ...PHYSICS, key: day, day, startMin: 1080, endMin: 1200 })) });
  renderDialog({ duplicate: true });
  expect(await screen.findByText("Kliknij miejsce w kalendarzu albo wpisz godzinę.")).toBeInTheDocument();
  expect(screen.getByText("16–22.11")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Duplikuj" })).toBeDisabled();
  fireEvent.change(timeField(), { target: { value: "20:30" } });
  expect(screen.getByRole("button", { name: "Duplikuj na wt. 17.11, 20:30" })).toBeEnabled();
});
