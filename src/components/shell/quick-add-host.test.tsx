import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadQuickAddData, push, refresh, pathname, saveRun } = vi.hoisted(() => ({
  loadQuickAddData: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  pathname: { v: "/kalendarz" },
  saveRun: vi.fn(),
}));
vi.mock("@/features/today/quick-add-data", () => ({ loadQuickAddData }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }), usePathname: () => pathname.v }));
vi.mock("@/features/sport/actions", () => ({ saveRun, planGymSession: vi.fn() }));
vi.mock("@/features/sport/gym-actions", () => ({ openGymLog: vi.fn() }));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({ createBlock: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ createHabit: vi.fn(), saveSleepLog: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/plan/limits", () => ({ showLimit: vi.fn() }));

import { activityKinds } from "@/features/sport/activities";
import { QuickAddHost } from "./quick-add-host";

const DATA = { ok: true, today: "2026-11-17", nowMin: 620, templates: [], kinds: activityKinds([]), sleepLogs: [] };
const shortcut = () => fireEvent.keyDown(window, { key: "K", ctrlKey: true, shiftKey: true });

beforeEach(() => {
  vi.clearAllMocks();
  pathname.v = "/kalendarz";
  loadQuickAddData.mockResolvedValue(DATA);
  saveRun.mockResolvedValue({ ok: true });
});

describe("QuickAddHost", () => {
  it("Ctrl ⇧ K opens the dialog without changing the route", async () => {
    render(<QuickAddHost />);
    shortcut();
    expect(await screen.findByRole("dialog", { name: "Szybkie dodawanie" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(loadQuickAddData).toHaveBeenCalledTimes(1);
  });

  it("a rhytm:quick-add event with text fills the field", async () => {
    render(<QuickAddHost />);
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: "bieg 10 km" } }));
    });
    expect(await screen.findByDisplayValue("bieg 10 km")).toBeInTheDocument();
  });

  it("Ctrl ⇧ K on /dzis opens one dialog", async () => {
    pathname.v = "/dzis";
    render(<QuickAddHost />);
    shortcut();
    await screen.findByRole("dialog");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("the full form outside the today screen goes to quickHref(kind)", async () => {
    render(<QuickAddHost />);
    shortcut();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg jutro");
    await userEvent.click(screen.getByRole("button", { name: "Otwórz pełny formularz" }));
    expect(push).toHaveBeenCalledWith("/dzis?szybko=bieg");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("saving refreshes the route and closes the dialog", async () => {
    render(<QuickAddHost />);
    shortcut();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 10 km jutro 18:00{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "18:00", distanceKm: 10 }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opening it again loads fresh data", async () => {
    render(<QuickAddHost />);
    shortcut();
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    let respond: (d: unknown) => void = () => {};
    loadQuickAddData.mockReturnValueOnce(new Promise((r) => (respond = r)));
    shortcut();
    // No old data: saving waits for fresh data
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeDisabled();
    await act(async () => respond({ ...DATA, today: "2026-11-20" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 5 km jutro 18:00{Enter}");
    expect(loadQuickAddData).toHaveBeenCalledTimes(2);
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-21" }));
  });

  it("the dialog shows right away, saving is blocked until the data arrives", async () => {
    let respond: (d: unknown) => void = () => {};
    loadQuickAddData.mockReturnValueOnce(new Promise((r) => (respond = r)));
    render(<QuickAddHost />);
    shortcut();
    const field = screen.getByRole("textbox", { name: "Co chcesz dodać?" });
    await userEvent.type(field, "bieg 10 km jutro 18:00{Enter}");
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeDisabled();
    expect(saveRun).not.toHaveBeenCalled();
    await act(async () => respond(DATA));
    // The typed text stays, and Enter saves once the data is there
    expect(screen.getByRole("textbox", { name: "Co chcesz dodać?" })).toHaveValue("bieg 10 km jutro 18:00");
    expect(screen.getByRole("button", { name: /^Dodaj/ })).toBeEnabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Co chcesz dodać?" }), "{Enter}");
    expect(saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", distanceKm: 10 }));
  });

  it("Ctrl ⇧ K again with the dialog open keeps the text", async () => {
    render(<QuickAddHost />);
    shortcut();
    await userEvent.type(await screen.findByRole("textbox", { name: "Co chcesz dodać?" }), "bieg 5 km");
    shortcut();
    expect(screen.getByRole("textbox", { name: "Co chcesz dodać?" })).toHaveValue("bieg 5 km");
    expect(loadQuickAddData).toHaveBeenCalledTimes(1);
  });

  it("rhytm:quick-add with the dialog open replaces the text", async () => {
    render(<QuickAddHost />);
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: "nawyk woda" } }));
    });
    await screen.findByDisplayValue("nawyk woda");
    act(() => {
      window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: "bieg 10 km" } }));
    });
    expect(await screen.findByDisplayValue("bieg 10 km")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("data loading error: a message in the dialog, no saving", async () => {
    loadQuickAddData.mockResolvedValue({ ok: false, message: "Nie udało się wczytać danych." });
    render(<QuickAddHost />);
    shortcut();
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać danych.");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(saveRun).not.toHaveBeenCalled();
  });
});
