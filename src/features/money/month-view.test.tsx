import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { unarchiveAccount: vi.fn(), undoAccount: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);

import { MonthView } from "./month-view";
import { moneyData } from "./test-data";

beforeEach(() => vi.clearAllMocks());

describe("MonthView", () => {
  it("strzałka w przód jest zablokowana w bieżącym miesiącu", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("button", { name: "To bieżący miesiąc" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bieżący" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: październik" })).toHaveAttribute("href", "/pieniadze?miesiac=2026-10");

    // W październiku obie strony działają, a pierwszy miesiąc zatrzymuje strzałkę wstecz
    rerender(<MonthView data={moneyData("2026-10")} />);
    expect(screen.getByRole("link", { name: "Następny miesiąc: listopad" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Bieżący" })).toHaveAttribute("href", "/pieniadze");
    expect(screen.getByRole("link", { name: "Poprzedni miesiąc: wrzesień" })).toBeInTheDocument();
    rerender(<MonthView data={moneyData("2026-10", { firstMonth: "2026-10" })} />);
    expect(screen.getByRole("button", { name: "To pierwszy miesiąc z transakcjami" })).toBeDisabled();
  });

  it("zamknięty miesiąc pokazuje opłacone płatności zamiast najbliższych", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("region", { name: /Najbliższe płatności/ })).toHaveTextContent("jutro · miesięcznie");
    rerender(<MonthView data={moneyData("2026-10")} />);
    const oplacone = screen.getByRole("region", { name: /Opłacone płatności · październik/ });
    expect(oplacone).toHaveTextContent("z konta Karta");
    expect(oplacone).toHaveTextContent("razem 416,96 zł");
    expect(screen.queryByRole("region", { name: /Najbliższe płatności/ })).toBeNull();
  });

  it("bez limitów nie ma linii limitu ani tempa", () => {
    const { rerender } = render(<MonthView data={moneyData()} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).toHaveAccessibleName(/Limit dzienny bez stałych: 57\s/);
    expect(screen.getByText(/mniej niż zakłada plan/)).toBeInTheDocument();
    rerender(<MonthView data={moneyData("2026-11", { limits: [] })} />);
    expect(screen.getByRole("img", { name: /^Wydatki dziennie/ })).not.toHaveAccessibleName(/Limit/);
    expect(screen.queryByText(/niż zakłada plan|niż plan|ponad limit/)).toBeNull();
  });

  it("konto z archiwum można przywrócić i cofnąć", async () => {
    const user = userEvent.setup();
    const undo = { id: "oszczednosci" };
    akcje.unarchiveAccount.mockResolvedValue({ ok: true, undo });
    akcje.undoAccount.mockResolvedValue({ ok: true });
    const accounts = moneyData().accounts.map((a) => ({ ...a, archived: a.id === "oszczednosci" }));
    render(<MonthView data={moneyData("2026-11", { accounts })} />);
    await user.click(screen.getByRole("button", { name: "Zarchiwizowane (1)" }));
    await user.click(screen.getByRole("button", { name: "Przywróć konto Oszczędności" }));
    expect(akcje.unarchiveAccount).toHaveBeenCalledWith("oszczednosci");
    const opcje = toast.mock.calls[0][1] as { action: { onClick: () => Promise<void> } };
    await act(() => opcje.action.onClick());
    expect(akcje.undoAccount).toHaveBeenCalledWith(undo);
  });
});
