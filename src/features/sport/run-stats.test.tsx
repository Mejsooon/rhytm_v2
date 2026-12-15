import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  saveRun: vi.fn(),
  extendRun: vi.fn(),
  undoSession: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, replace: m.replace, refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./actions", () => ({ saveRun: m.saveRun }));
vi.mock("./session-actions", () => ({ extendRun: m.extendRun, undoSession: m.undoSession, deleteItems: vi.fn() }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import { RunStats } from "./run-stats";
import { bieg, daneSportu } from "./sport-test-data";

const PRZED = { startLocal: "2026-11-21T09:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null };

// Wtorek 17.11 16:20: dwa spokojne i interwały zrobione, w sobotę długi bieg 14 km (do celu 15 km brakuje 1 km)
function dane() {
  const d = daneSportu({ nowMin: 16 * 60 + 20 });
  d.profile.weeklyKmGoal = 15;
  d.items = [
    bieg("a1000000-0000-4000-8000-000000000101", "2026-11-03", { title: "Rozruch", distanceKm: 10, durationS: 3600 }),
    bieg("a1000000-0000-4000-8000-000000000102", "2026-11-10", { title: "Interwały", runKind: "intervals", distanceKm: 6, durationS: 1800 }),
    bieg("a1000000-0000-4000-8000-000000000103", "2026-11-12", { title: "Spokojny", distanceKm: 10, durationS: 3700 }),
    bieg("a1000000-0000-4000-8000-000000000104", "2026-11-21", { title: "Długi bieg", runKind: "long", startMin: 540, durationMin: 80, planned: true, distanceKm: 14 }),
  ];
  return d;
}
const widok = (data = dane()) => render(<RunStats data={data} />);
const odczyt = (nazwa: string) => screen.getByRole("group", { name: nazwa });

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "nowy" });
  m.extendRun.mockResolvedValue({ ok: true, id: "a1000000-0000-4000-8000-000000000104", before: PRZED });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("RunStats", () => {
  it("przełączenie na Spokojne zmienia średnią i podpis, ale nie liczbę biegów", async () => {
    widok();
    // 26 km w 9100 s: średnia ważona 5:50
    expect(within(odczyt("Śr. tempo")).getByText("z 3 biegów")).toBeInTheDocument();
    expect(within(odczyt("Śr. tempo")).getByText("5:50")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Spokojne" }));

    expect(screen.getByRole("button", { name: "Spokojne" })).toHaveAttribute("aria-pressed", "true");
    expect(within(odczyt("Śr. tempo")).getByText("z 2 spokojnych")).toBeInTheDocument();
    expect(within(odczyt("Śr. tempo")).getByText("6:05")).toBeInTheDocument();
    expect(within(odczyt("Biegi")).getByText("3 zrobione")).toBeInTheDocument();
  });

  it("Zapisz bieg otwiera okno i po zapisie zostaje na tym ekranie", async () => {
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    const okno = screen.getByRole("dialog", { name: "Jaki bieg?" });
    await userEvent.type(within(okno).getByRole("textbox", { name: "Dystans" }), "8");
    await userEvent.type(within(okno).getByRole("textbox", { name: "Czas" }), "48:00");
    await userEvent.click(within(okno).getByRole("button", { name: "Dalej" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Dalej" }));
    await userEvent.click(within(okno).getByRole("radio", { name: "5" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zapisz bieg" }));

    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ distanceKm: 8, durationS: 2880 }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(m.refresh).toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it("Wydłuż do 15 km wydłuża bieg, pokazuje toast z Cofnij i odświeża", async () => {
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    expect(m.extendRun).toHaveBeenCalledWith("a1000000-0000-4000-8000-000000000104", 15);
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][0]).toContain("wydłużony do 15 km");
    await m.toast.mock.calls[0][1].action.onClick();
    expect(m.undoSession).toHaveBeenCalledWith("a1000000-0000-4000-8000-000000000104", PRZED);
  });

  it("nieudane Wydłuż pokazuje błąd, bez Cofnij", async () => {
    m.extendRun.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Nie udało się zapisać."));
    expect(m.toast).not.toHaveBeenCalled();
    expect(m.undoSession).not.toHaveBeenCalled();
  });

  it("anulowanie okna nie odświeża ekranu", async () => {
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("po upływie minuty trwający bieg przechodzi w „do potwierdzenia” bez przeładowania", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-17T15:20:30Z"));
    const d = dane();
    d.profile.timezone = "UTC";
    d.items.push(bieg("a1000000-0000-4000-8000-000000000105", "2026-11-17", { title: "Bieg 10 km", planned: true, distanceKm: 10, startMin: 15 * 60, durationMin: 30 }));
    d.nowMin = 15 * 60 + 20;
    widok(d);
    const wiersz = () => screen.getByText("Bieg 10 km").closest("tr")!;
    expect(within(wiersz()).getByText("trwa")).toBeInTheDocument();
    act(() => {
      vi.setSystemTime(new Date("2026-11-17T15:31:00Z"));
      vi.advanceTimersByTime(60_000);
    });
    expect(within(wiersz()).getByText("do potwierdzenia")).toBeInTheDocument();
  });

  it("klik w wiersz otwiera edycję biegu; trwający bieg ma plan i plakietkę", async () => {
    const d = dane();
    d.items.push(bieg("a1000000-0000-4000-8000-000000000105", "2026-11-17", { title: "Bieg 10 km", planned: true, distanceKm: 10, startMin: 16 * 60, durationMin: 60 }));
    widok(d);
    const tabela = screen.getByRole("region", { name: /Biegi.*listopad/ });
    const trwa = within(tabela).getByText("Bieg 10 km").closest("tr")!;
    expect(within(trwa).getByText("trwa")).toBeInTheDocument();
    expect(within(trwa).getByText("plan 10 km")).toBeInTheDocument();
    await userEvent.click(within(tabela).getByText("Interwały"));
    expect(screen.getByRole("dialog", { name: "Edytuj bieg" })).toBeInTheDocument();
  });

  it("niezrobiony bieg ma plakietkę i nie pokazuje liczb", () => {
    const d = dane();
    d.items.push(bieg("a1000000-0000-4000-8000-000000000106", "2026-11-14", { title: "Pominięty", planned: true, distanceKm: 7 }));
    widok(d);
    const wiersz = screen.getByText("Pominięty").closest("tr")!;
    expect(within(wiersz).getByText("niezrobiony")).toBeInTheDocument();
    expect(within(wiersz).queryByText(/7,0|plan 7/)).not.toBeInTheDocument();
  });

  it("konto bez biegów pokazuje pusty stan z jednym przyciskiem Zapisz bieg", async () => {
    widok({ ...dane(), items: [] });
    expect(screen.getByText("Nie ma jeszcze zapisanych biegów")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
  });

  it("jeden bieg w miesiącu rysuje wykres tempa bez błędu", () => {
    const d = dane();
    d.items = [d.items[0]];
    widok(d);
    expect(screen.getByRole("img", { name: /Tempo biegów w miesiącu listopad: 3\.11 6:00/ })).toBeInTheDocument();
  });
});
