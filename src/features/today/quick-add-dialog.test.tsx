import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveActivity, saveRun, createBlock, refresh } = vi.hoisted(() => ({
  saveActivity: vi.fn(),
  saveRun: vi.fn(),
  createBlock: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity }));
vi.mock("@/features/sport/actions", () => ({ saveRun, createGymSession: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({ createBlock }));
vi.mock("@/features/habits/actions", () => ({ createHabit: vi.fn(), saveSleepLog: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/plan/limits", () => ({ showLimit: vi.fn() }));

import { activityKinds } from "@/features/sport/activities";
import { QuickAddDialog } from "./quick-add-dialog";

// Wtorek 17.11.2026
const props = {
  today: "2026-11-17" as const,
  nowMin: 620,
  templates: [],
  kinds: activityKinds([]),
  sleepLogs: [],
  onClose: vi.fn(),
  onFullForm: vi.fn(),
};

describe("QuickAddDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveActivity.mockResolvedValue({ ok: true });
    saveRun.mockResolvedValue({ ok: true });
  });

  it("rozpoznaje sport z listy: typ, dzień, godziny i czas trwania", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co dodać?" }), "pole dance sob 18:00–19:30");
    const rozumiem = screen.getByTestId("rozumiem");
    expect(within(rozumiem).getByText("Pole dance")).toBeInTheDocument();
    expect(within(rozumiem).getByText("21.11")).toBeInTheDocument();
    expect(within(rozumiem).getByText("18:00–19:30")).toBeInTheDocument();
    expect(within(rozumiem).getByText("1 h 30 min")).toBeInTheDocument();
    expect(screen.getByText("Zapiszemy jako trening „Pole dance” w Sporcie, w jej kolorze.")).toBeInTheDocument();
  });

  it("Enter zapisuje sport istniejącą akcją aktywności i odświeża stronę", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co dodać?" }), "tenis sob 10–12{Enter}");
    expect(saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "Tenis", date: "2026-11-21", start: "10:00", durationS: 7200, done: false }),
    );
    expect(refresh).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });

  it("bieg z dystansem zapisuje zaplanowany bieg", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co dodać?" }), "bieg 10 km jutro 18:00{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "18:00", distanceKm: 10 }));
  });

  it("puste pole: komunikat zamiast „Rozpoznane”, „Zapisz” wyłączony, pełny formularz przekazuje typ", async () => {
    render(<QuickAddDialog {...props} />);
    expect(screen.queryByText("Rozpoznane")).not.toBeInTheDocument();
    expect(screen.getByText("Napisz, co chcesz dodać: bieg, trening, blok, sen albo nawyk. Dzień i godzinę rozpoznamy z tekstu.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Otwórz pełny formularz" }));
    expect(props.onFullForm).toHaveBeenCalledWith("block");
  });

  it("pełne dane: sekcja „Rozpoznane”, „Zapisz bieg”, bez listy braków", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co dodać?" }), "bieg 10 km jutro 18:00");
    expect(screen.getByText("Rozpoznane")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz bieg" })).toBeEnabled();
    expect(screen.queryByText(/Nie rozpoznano/)).not.toBeInTheDocument();
    expect(screen.getByText(/^Zapiszemy jako zaplanowany bieg/)).toHaveClass("text-brand-foreground");
  });

  it("braki: szare „—” i lista „Nie rozpoznano”; nawyk nie zgłasza godziny", async () => {
    render(<QuickAddDialog {...props} />);
    const pole = screen.getByRole("textbox", { name: "Co dodać?" });
    await userEvent.type(pole, "bieg jutro");
    const rozumiem = screen.getByTestId("rozumiem");
    expect(within(rozumiem).getAllByText("—")).toHaveLength(2);
    expect(within(rozumiem).getAllByText("—")[0]).toHaveClass("text-[#a1a1aa]");
    expect(screen.getByText("Nie rozpoznano: godzina, dystans. Dopisz w tekście albo uzupełnij w pełnym formularzu.")).toBeInTheDocument();
    await userEvent.clear(pole);
    await userEvent.type(pole, "nawyk woda");
    expect(screen.queryByText(/Nie rozpoznano/)).not.toBeInTheDocument();
  });

  it("wybrany przykład ma zielone tło marki", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "tenis sob 10–12" }));
    expect(screen.getByRole("button", { name: "tenis sob 10–12" })).toHaveClass("bg-brand-soft", "border-brand-border", "text-brand-foreground");
  });

  it("blok bez nazwy pokazuje błąd i nic nie zapisuje", async () => {
    render(<QuickAddDialog {...props} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Co dodać?" }), "blok jutro 9:00{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Dopisz nazwę.");
    expect(createBlock).not.toHaveBeenCalled();
  });
});
