import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadQuickAddData, push, refresh, sciezka, saveRun } = vi.hoisted(() => ({
  loadQuickAddData: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  sciezka: { v: "/kalendarz" },
  saveRun: vi.fn(),
}));
vi.mock("@/features/today/quick-add-data", () => ({ loadQuickAddData }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }), usePathname: () => sciezka.v }));
vi.mock("@/features/sport/actions", () => ({ saveRun, planGymSession: vi.fn() }));
vi.mock("@/features/sport/gym-actions", () => ({ openGymLog: vi.fn() }));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({ createBlock: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ createHabit: vi.fn(), saveSleepLog: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/plan/limits", () => ({ showLimit: vi.fn() }));

import { activityKinds } from "@/features/sport/activities";
import { QuickAddHost } from "./quick-add-host";

const DANE = { ok: true, today: "2026-11-17", nowMin: 620, templates: [], kinds: activityKinds([]), sleepLogs: [] };
const skrot = () => fireEvent.keyDown(window, { key: "K", ctrlKey: true, shiftKey: true });

beforeEach(() => {
  vi.clearAllMocks();
  sciezka.v = "/kalendarz";
  loadQuickAddData.mockResolvedValue(DANE);
  saveRun.mockResolvedValue({ ok: true });
});

describe("QuickAddHost", () => {
  it("Ctrl ⇧ K otwiera okno bez zmiany trasy", async () => {
    render(<QuickAddHost />);
    skrot();
    expect(await screen.findByRole("dialog", { name: "Szybkie dodawanie" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(loadQuickAddData).toHaveBeenCalledTimes(1);
  });

  it("zdarzenie rhytm:szybko z tekstem wypełnia pole", async () => {
    render(<QuickAddHost />);
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:szybko", { detail: { tekst: "bieg 10 km" } }));
    });
    expect(await screen.findByDisplayValue("bieg 10 km")).toBeInTheDocument();
  });

  it("Ctrl ⇧ K na /dzis otwiera jedno okno", async () => {
    sciezka.v = "/dzis";
    render(<QuickAddHost />);
    skrot();
    await screen.findByRole("dialog");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("pełny formularz poza Dziś przechodzi pod quickHref(typ)", async () => {
    render(<QuickAddHost />);
    skrot();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg jutro");
    await userEvent.click(screen.getByRole("button", { name: "Otwórz pełny formularz" }));
    expect(push).toHaveBeenCalledWith("/dzis?szybko=bieg");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("zapis odświeża trasę i zamyka okno", async () => {
    render(<QuickAddHost />);
    skrot();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 10 km jutro 18:00{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "18:00", distanceKm: 10 }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("drugie otwarcie ładuje świeże dane", async () => {
    render(<QuickAddHost />);
    skrot();
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    let oddaj: (d: unknown) => void = () => {};
    loadQuickAddData.mockReturnValueOnce(new Promise((r) => (oddaj = r)));
    skrot();
    // Bez starych danych: zapis czeka na świeże
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeDisabled();
    await act(async () => oddaj({ ...DANE, today: "2026-11-20" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 5 km jutro 18:00{Enter}");
    expect(loadQuickAddData).toHaveBeenCalledTimes(2);
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-21" }));
  });

  it("okno widać od razu, zapis zablokowany do przyjścia danych", async () => {
    let oddaj: (d: unknown) => void = () => {};
    loadQuickAddData.mockReturnValueOnce(new Promise((r) => (oddaj = r)));
    render(<QuickAddHost />);
    skrot();
    const pole = screen.getByRole("textbox", { name: "Co chcesz dodać?" });
    await userEvent.type(pole, "bieg 10 km jutro 18:00{Enter}");
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeDisabled();
    expect(saveRun).not.toHaveBeenCalled();
    await act(async () => oddaj(DANE));
    // Wpisany tekst zostaje, po danych Enter zapisuje
    expect(screen.getByRole("textbox", { name: "Co chcesz dodać?" })).toHaveValue("bieg 10 km jutro 18:00");
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeEnabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", distanceKm: 10 }));
  });

  it("ponowne Ctrl ⇧ K przy otwartym oknie nie kasuje tekstu", async () => {
    render(<QuickAddHost />);
    skrot();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 5 km");
    skrot();
    expect(screen.getByRole("textbox", { name: "Co chcesz dodać?" })).toHaveValue("bieg 5 km");
    expect(loadQuickAddData).toHaveBeenCalledTimes(1);
  });

  it("rhytm:szybko przy otwartym oknie podmienia tekst", async () => {
    render(<QuickAddHost />);
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:szybko", { detail: { tekst: "nawyk woda" } }));
    });
    await screen.findByDisplayValue("nawyk woda");
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:szybko", { detail: { tekst: "bieg 10 km" } }));
    });
    expect(await screen.findByDisplayValue("bieg 10 km")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("błąd ładowania danych: komunikat w oknie, bez zapisu", async () => {
    loadQuickAddData.mockResolvedValue({ ok: false, message: "Nie udało się wczytać danych." });
    render(<QuickAddHost />);
    skrot();
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać danych.");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(saveRun).not.toHaveBeenCalled();
  });
});
