import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { saveTalkSwitch } = vi.hoisted(() => ({ saveTalkSwitch: vi.fn() }));
vi.mock("@/features/assistant/actions", () => ({ saveTalkSwitch }));

import { TalkSwitches } from "./assistant-talk";

const ON = { habitReviewOn: true, returnsOn: true, memoryOn: true };
const review = () => screen.getByRole("switch", { name: "Przegląd nawyków raz w miesiącu" });
const returns = () => screen.getByRole("switch", { name: "Wracaj do ustaleń" });
const memory = () => screen.getByRole("switch", { name: "Pamiętaj wcześniejsze rozmowy" });
const saving = () => act(() => vi.advanceTimersByTimeAsync(600));

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  saveTalkSwitch.mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

it("each switch is saved on its own, and only a failed one goes back", async () => {
  saveTalkSwitch.mockImplementation(async (key: string) => (key === "returnsOn" ? { ok: false, message: "Nie udało się zapisać." } : { ok: true }));
  render(<TalkSwitches talk={ON} hasConsent readsHabits />);
  for (const toggle of [review(), returns(), memory()]) fireEvent.click(toggle);
  await saving();
  expect(saveTalkSwitch.mock.calls).toEqual([["habitReviewOn", false], ["returnsOn", false], ["memoryOn", false]]);
  expect(review()).not.toBeChecked();
  expect(returns()).toBeChecked();
  expect(memory()).not.toBeChecked();
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
});

it("they need a consent, and the review needs the habits", () => {
  const { rerender } = render(<TalkSwitches talk={{ habitReviewOn: false, returnsOn: false, memoryOn: false }} hasConsent={false} readsHabits={false} />);
  for (const toggle of screen.getAllByRole("switch")) expect(toggle).toBeDisabled();
  rerender(<TalkSwitches talk={ON} hasConsent readsHabits={false} />);
  expect(screen.getByText(/musi móc czytać Nawyki i sen/)).toBeInTheDocument();
  rerender(<TalkSwitches talk={ON} hasConsent readsHabits />);
  expect(screen.queryByText(/musi móc czytać Nawyki i sen/)).toBeNull();
});
