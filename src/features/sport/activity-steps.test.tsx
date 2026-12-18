import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveActivity: vi.fn(),
  saveKindColor: vi.fn(),
  deleteItems: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity, saveKindColor: m.saveKindColor }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems }));

import { ActivitySteps } from "./activity-steps";
import { sportData } from "./sport-test-data";

const { profile, today } = sportData();
function renderDialog(changes: Partial<Parameters<typeof ActivitySteps>[0]> = {}) {
  const onClose = vi.fn();
  render(<ActivitySteps date={today} start="16:00" today={today} profile={profile} kinds={[]} items={[]} onClose={onClose} {...changes} />);
  return { onClose };
}
const click = (name: string, role = "button") => userEvent.click(screen.getByRole(role, { name }));
async function save() {
  await click("Dalej");
  await click("6", "radio");
  await click("Zapisz trening");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.saveKindColor.mockResolvedValue({ ok: true });
  m.deleteItems.mockResolvedValue({ ok: true });
});

describe("Another sport in steps", () => {
  it("a click on a sport goes on, saving requires difficulty, and \"Cofnij\" removes the workout", async () => {
    const { onClose } = renderDialog();
    await click("Tenis", "radio");
    await click("1 h 15 min", "radio");
    await click("Dalej");
    await click("Zapisz trening");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność");
    expect(m.saveActivity).not.toHaveBeenCalled();
    expect(screen.getByText("≈ 570 kcal ponad spoczynek")).toBeInTheDocument();
    await click("6", "radio");
    await click("Zapisz trening");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(m.saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "Tenis", done: true, durationS: 4500, distanceKm: null, difficulty: 6, color: "#2f5fd0" }),
    );
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["a1"], occurrences: [] });
  });

  it("a bad duration stops at the second step", async () => {
    renderDialog();
    await click("Tenis", "radio");
    await userEvent.clear(screen.getByRole("textbox", { name: "Czas trwania" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Czas trwania" }), "1:75");
    expect(screen.getByRole("alert")).toHaveTextContent("Czas trwania jako g:mm");
    await click("Dalej");
    expect(screen.getByRole("dialog", { name: "Kiedy i jak długo?" })).toBeInTheDocument();
  });

  it("a custom sport is listed at once, and the workout is saved with its name and color", async () => {
    renderDialog();
    await click("Własny sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa" }), "Kalistenika");
    await click("Kolor 3", "radio");
    await click("Dodaj sport");
    expect(m.saveKindColor).toHaveBeenCalledWith("Kalistenika", "#be185d", false);
    await save();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Kalistenika", color: "#be185d", hasDistance: false }));
  });

  it("a listed name typed as a custom sport keeps the saved color and distance", async () => {
    renderDialog({ kinds: [{ name: "Rower", color: "#be185d", has_distance: true }] });
    await click("Własny sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa" }), "rower");
    await click("Dodaj sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "20");
    await save();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", color: "#be185d", hasDistance: true, distanceKm: 20 }));
  });

  it("\"Zmień kolory\" saves the color without a workout, and the previous one comes back after an error", async () => {
    m.saveKindColor.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    renderDialog();
    await click("Zmień kolory");
    await click("Kolor 2", "radio");
    expect(m.saveKindColor).toHaveBeenCalledWith("Tenis", "#0e7490");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Kolor 1" })).toBeChecked());
    expect(m.toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
    expect(m.saveActivity).not.toHaveBeenCalled();
  });
});
