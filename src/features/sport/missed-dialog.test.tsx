import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MissedDialog } from "./missed-dialog";
import { run } from "./sport-test-data";

const item = run("r1", "2026-11-17", { title: "Bieg 10 km", planned: true });

function renderDialog(onLeave = vi.fn(async () => {})) {
  const onMove = vi.fn();
  render(<MissedDialog item={item} status="live" onLeave={onLeave} onMove={onMove} onClose={vi.fn()} onCloseAutoFocus={vi.fn()} />);
  return { onLeave, onMove };
}

describe("MissedDialog", () => {
  it("moving goes on in \"Wybierz termin\"", async () => {
    const { onLeave, onMove } = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Wybierz termin" }));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("the reason is optional: a second click clears it", async () => {
    const { onLeave } = renderDialog();
    await userEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    const saveButton = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(saveButton);
    expect(onLeave).toHaveBeenLastCalledWith("weather");
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(saveButton);
    expect(onLeave).toHaveBeenLastCalledWith(null);
  });

  it("a double click saves once", async () => {
    const { onLeave } = renderDialog(vi.fn(() => new Promise<void>(() => {})));
    await userEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    await userEvent.dblClick(screen.getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
