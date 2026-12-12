import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MissedDialog } from "./missed-dialog";
import { bieg } from "./sport-test-data";

const item = bieg("r1", "2026-11-17", { title: "Bieg 10 km", planned: true });
const days = [
  { date: "2026-11-18", free: false },
  { date: "2026-11-19", free: true },
  { date: "2026-11-20", free: true },
];

function okno(onConfirm = vi.fn(async () => {}), onlyMove = false) {
  render(<MissedDialog item={item} status="live" days={days} today="2026-11-17" onlyMove={onlyMove} onConfirm={onConfirm} onClose={vi.fn()} onCloseAutoFocus={vi.fn()} />);
  return onConfirm;
}

describe("MissedDialog", () => {
  it("domyślnie przenosi na pierwszy wolny dzień, a kliknięty dzień go zastępuje", async () => {
    const onConfirm = okno();
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na czw. 19.11" }));
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "move", date: "2026-11-19" });
    await userEvent.click(screen.getByRole("radio", { name: /18\.11/ }));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na śr. 18.11" }));
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "move", date: "2026-11-18" });
  });

  it("powód jest opcjonalny: drugi klik go odznacza", async () => {
    const onConfirm = okno();
    await userEvent.click(screen.getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    const zapisz = screen.getByRole("button", { name: "Zostaw jako niezrobiony" });
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(zapisz);
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "leave", reason: "weather" });
    await userEvent.click(screen.getByRole("radio", { name: "Pogoda" }));
    await userEvent.click(zapisz);
    expect(onConfirm).toHaveBeenLastCalledWith({ kind: "leave", reason: null });
  });

  it("wariant przeniesienia nie pozwala zostawić jako niezrobiony", () => {
    okno(undefined, true);
    expect(screen.getByRole("dialog", { name: "Przenieś „Bieg 10 km”" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Zostaw jako niezrobiony/ })).toBeNull();
  });

  it("podwójny klik zapisuje raz", async () => {
    const onConfirm = okno(vi.fn(() => new Promise<void>(() => {})));
    await userEvent.dblClick(screen.getByRole("button", { name: /^Przenieś na/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
