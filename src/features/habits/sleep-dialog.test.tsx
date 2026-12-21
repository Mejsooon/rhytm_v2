import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveSleepLog: vi.fn(), deleteSleepLog: vi.fn() }));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("./actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import type { SleepLog } from "./sleep";
import { SleepDialog } from "./sleep-dialog";

const MONDAY: SleepLog = {
  date: "2026-11-16",
  sleptAt: "22:30",
  wokeAt: "06:30",
  wakeups: null,
  feeling: 5,
  tags: ["Trening"],
  note: "późny bieg",
};

function renderDialog(props: Partial<Parameters<typeof SleepDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  render(
    <SleepDialog open onOpenChange={onOpenChange} date="2026-11-17" logs={[MONDAY]} goalMin={450} clock="24" today="2026-11-17" {...props} />,
  );
  return { onOpenChange, u: userEvent.setup() };
}
const next = (u: ReturnType<typeof userEvent.setup>) => u.click(screen.getByRole("button", { name: "Dalej" }));
const back = (u: ReturnType<typeof userEvent.setup>) => u.click(screen.getByRole("button", { name: "← Wstecz" }));
const clickUndo = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
});

describe("SleepDialog", () => {
  it("the undo after the first sleep entry deletes it", async () => {
    const { u, onOpenChange } = renderDialog();
    await next(u);
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(actions.saveSleepLog).toHaveBeenCalledWith({
      date: "2026-11-17",
      sleptAt: "23:30",
      wokeAt: "07:00",
      feeling: null,
      tags: [],
      note: null,
      wakeups: 0,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await clickUndo();
    expect(actions.deleteSleepLog).toHaveBeenCalledWith("2026-11-17");
  });

  it("changing the night loads its saved entry and keeps the note, and the undo returns the previous entry", async () => {
    const { u } = renderDialog();
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    expect(screen.getByLabelText("Zaśnięcie")).toHaveValue("22:30");
    await u.click(screen.getByRole("button", { name: "Pobudka: 15 minut później" }));
    await next(u);
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("późny bieg");
    expect(screen.getByRole("button", { name: "Trening wieczorem" })).toHaveAttribute("aria-pressed", "true");
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    // Wakeups were not given and nobody touched them: still not given, not 0
    expect(actions.saveSleepLog).toHaveBeenCalledWith({ ...MONDAY, wokeAt: "06:45" });
    await clickUndo();
    expect(actions.saveSleepLog).toHaveBeenLastCalledWith(MONDAY);
    expect(actions.deleteSleepLog).not.toHaveBeenCalled();
  });

  it("unsaved changes of a night come back on returning to it, and saving another night does not include them", async () => {
    const { u } = renderDialog();
    await next(u);
    await u.type(screen.getByLabelText(/Notatka/), "burza");
    await u.click(screen.getByRole("button", { name: "Stres" }));
    await back(u);
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    await next(u);
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("późny bieg");
    await back(u);
    await u.click(screen.getByRole("radio", { name: /17\.11/ }));
    await next(u);
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("burza");
    expect(screen.getByRole("button", { name: "Stres" })).toHaveAttribute("aria-pressed", "true");
    await back(u);
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    await next(u);
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.saveSleepLog).toHaveBeenCalledWith(MONDAY);
  });

  it("moving between nights without an entry carries the entered values to the new night", async () => {
    const { u } = renderDialog();
    await next(u);
    await u.type(screen.getByLabelText(/Notatka/), "burza");
    await back(u);
    await u.click(screen.getByRole("radio", { name: /15\.11/ }));
    await next(u);
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("burza");
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(actions.saveSleepLog).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-15", note: "burza" }));
  });

  it("25:00 and equal times block the next step", async () => {
    const { u } = renderDialog();
    const sleptField = screen.getByLabelText("Zaśnięcie");
    for (const bad of ["25:00", "07:00"]) {
      await u.clear(sleptField);
      await u.type(sleptField, bad);
      // Not announced while typing, only after an attempt to save
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await next(u);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(sleptField).toBeInTheDocument();
    }
  });

  it("Enter goes to the second step and does not choose a feeling there", async () => {
    const { u } = renderDialog();
    await u.type(screen.getByLabelText("Pobudka"), "{Enter}{Enter}");
    for (const feeling of screen.getAllByRole("radio")) expect(feeling).not.toBeChecked();
  });

  it("editing an entry is one dialog without steps", async () => {
    const { u } = renderDialog({ date: "2026-11-16" });
    expect(screen.getByLabelText("Zaśnięcie")).toHaveValue("22:30");
    await u.clear(screen.getByLabelText(/Notatka/));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(actions.saveSleepLog).toHaveBeenCalledWith({ ...MONDAY, note: null });
  });

  it("an older night has a fourth button, and sleep across midnight counts towards the profile goal", async () => {
    const { u } = renderDialog({ date: "2026-11-05" });
    expect(screen.getAllByRole("radio", { name: /\d+\.\d+/ })).toHaveLength(4);
    expect(screen.getByText(/osiągnięty/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Zaśnięcie: 15 minut później" }));
    expect(screen.getByText(/0:15 h do celu/)).toBeInTheDocument();
  });

  it("a save error stays in the dialog", async () => {
    actions.saveSleepLog.mockResolvedValue({ ok: false, message: "Brak połączenia" });
    const { u, onOpenChange } = renderDialog();
    await next(u);
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
