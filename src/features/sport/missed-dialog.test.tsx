import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MissedDialog } from "./missed-dialog";
import { run } from "./sport-test-data";

const item = run("r1", "2026-11-17", { title: "Bieg 10 km", planned: true });
const days = [
  { date: "2026-11-18", free: false },
  { date: "2026-11-19", free: true },
  { date: "2026-11-20", free: true },
];

function renderDialog(onConfirm = vi.fn(async () => {}), onlyMove = false) {
  render(<MissedDialog item={item} status="live" days={days} today="2026-11-17" onlyMove={onlyMove} onConfirm={onConfirm} onClose={vi.fn()} onCloseAutoFocus={vi.fn()} />);
  return onConfirm;
}

describe("MissedDialog", () => {
  it("moves to the first free day by default, and a clicked day replaces it", async () => {
    const onConfirm = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na czw. 19.11" }));
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "move", date: "2026-11-19" });
    await userEvent.click(screen.getByRole("radio", { name: /18\.11/ }));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na śr. 18.11" }));
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "move", date: "2026-11-18" });
  });

  it("the reason is optional: a second click clears it", async () => {
    const onConfirm = renderDialog();
    await userEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    const saveButton = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(saveButton);
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "leave", reason: "weather" });
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(saveButton);
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "leave", reason: null });
  });

  it("the move-only variant does not allow leaving it as missed", () => {
    renderDialog(undefined, true);
    expect(screen.getByRole("dialog", { name: "Przenieś „Bieg 10 km”" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Zostaw jako niezrobiony/ })).toBeNull();
  });

  it("a double click saves once", async () => {
    const onConfirm = renderDialog(vi.fn(() => new Promise<void>(() => {})));
    await userEvent.dblClick(screen.getByRole("button", { name: /^Przenieś na/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
