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
import { run, sportData } from "./sport-test-data";

const BEFORE = { startLocal: "2026-11-21T09:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null };

// Tuesday 17.11 16:20: two easy runs and intervals done, a long run of 14 km on Saturday (1 km short of the 15 km goal)
function runData() {
  const d = sportData({ nowMin: 16 * 60 + 20 });
  d.profile.weeklyKmGoal = 15;
  d.items = [
    run("a1000000-0000-4000-8000-000000000101", "2026-11-03", { title: "Rozruch", distanceKm: 10, durationS: 3600 }),
    run("a1000000-0000-4000-8000-000000000102", "2026-11-10", { title: "Interwały", runKind: "intervals", distanceKm: 6, durationS: 1800 }),
    run("a1000000-0000-4000-8000-000000000103", "2026-11-12", { title: "Spokojny", distanceKm: 10, durationS: 3700 }),
    run("a1000000-0000-4000-8000-000000000104", "2026-11-21", { title: "Długi bieg", runKind: "long", startMin: 540, durationMin: 80, planned: true, distanceKm: 14 }),
  ];
  return d;
}
const renderView = (data = runData()) => render(<RunStats data={data} />);
const readout = (name: string) => screen.getByRole("group", { name });

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "nowy" });
  m.extendRun.mockResolvedValue({ ok: true, id: "a1000000-0000-4000-8000-000000000104", before: BEFORE });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("RunStats", () => {
  it("switching to \"Spokojne\" changes the average and caption, but not the number of runs", async () => {
    renderView();
    // 26 km in 9100 s: weighted average 5:50
    expect(within(readout("Śr. tempo")).getByText("z 3 biegów")).toBeInTheDocument();
    expect(within(readout("Śr. tempo")).getByText("5:50")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Spokojne" }));

    expect(screen.getByRole("button", { name: "Spokojne" })).toHaveAttribute("aria-pressed", "true");
    expect(within(readout("Śr. tempo")).getByText("z 2 spokojnych")).toBeInTheDocument();
    expect(within(readout("Śr. tempo")).getByText("6:05")).toBeInTheDocument();
    expect(within(readout("Biegi")).getByText("3 zrobione")).toBeInTheDocument();
  });

  it("\"Zapisz bieg\" opens the dialog and stays on this screen after saving", async () => {
    renderView();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    const dialog = screen.getByRole("dialog", { name: "Jaki bieg?" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Dystans" }), "8");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Czas" }), "48:00");
    await userEvent.click(within(dialog).getByRole("button", { name: "Dalej" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Dalej" }));
    await userEvent.click(within(dialog).getByRole("radio", { name: "5" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Zapisz bieg" }));

    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ distanceKm: 8, durationS: 2880 }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(m.refresh).toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it("\"Wydłuż do 15 km\" extends the run, shows a toast with \"Cofnij\" and refreshes", async () => {
    renderView();
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    expect(m.extendRun).toHaveBeenCalledWith("a1000000-0000-4000-8000-000000000104", 15);
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][0]).toContain("wydłużony do 15 km");
    await m.toast.mock.calls[0][1].action.onClick();
    expect(m.undoSession).toHaveBeenCalledWith("a1000000-0000-4000-8000-000000000104", BEFORE);
  });

  it("a failed \"Wydłuż\" shows an error, without \"Cofnij\"", async () => {
    m.extendRun.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    renderView();
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Nie udało się zapisać."));
    expect(m.toast).not.toHaveBeenCalled();
    expect(m.undoSession).not.toHaveBeenCalled();
  });

  it("cancelling the dialog does not refresh the screen", async () => {
    renderView();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("after a minute a live run turns into \"do potwierdzenia\" without a reload", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-17T15:20:30Z"));
    const d = runData();
    d.profile.timezone = "UTC";
    d.items.push(run("a1000000-0000-4000-8000-000000000105", "2026-11-17", { title: "Bieg 10 km", planned: true, distanceKm: 10, startMin: 15 * 60, durationMin: 30 }));
    d.nowMin = 15 * 60 + 20;
    renderView(d);
    const row = () => screen.getByText("Bieg 10 km").closest("tr")!;
    expect(within(row()).getByText("trwa")).toBeInTheDocument();
    act(() => {
      vi.setSystemTime(new Date("2026-11-17T15:31:00Z"));
      vi.advanceTimersByTime(60_000);
    });
    expect(within(row()).getByText("do potwierdzenia")).toBeInTheDocument();
  });

  it("a click on a row opens the run for editing; a live run has its plan and badge", async () => {
    const d = runData();
    d.items.push(run("a1000000-0000-4000-8000-000000000105", "2026-11-17", { title: "Bieg 10 km", planned: true, distanceKm: 10, startMin: 16 * 60, durationMin: 60 }));
    renderView(d);
    const table = screen.getByRole("region", { name: /Biegi.*listopad/ });
    const liveRow = within(table).getByText("Bieg 10 km").closest("tr")!;
    expect(within(liveRow).getByText("trwa")).toBeInTheDocument();
    expect(within(liveRow).getByText("plan 10 km")).toBeInTheDocument();
    await userEvent.click(within(table).getByText("Interwały"));
    expect(screen.getByRole("dialog", { name: "Edytuj bieg" })).toBeInTheDocument();
  });

  it("a missed run has a badge and shows no numbers", () => {
    const d = runData();
    d.items.push(run("a1000000-0000-4000-8000-000000000106", "2026-11-14", { title: "Pominięty", planned: true, distanceKm: 7 }));
    renderView(d);
    const row = screen.getByText("Pominięty").closest("tr")!;
    expect(within(row).getByText("niezrobiony")).toBeInTheDocument();
    expect(within(row).queryByText(/7,0|plan 7/)).not.toBeInTheDocument();
  });

  it("an account without runs shows an empty state with a single \"Zapisz bieg\" button", async () => {
    renderView({ ...runData(), items: [] });
    expect(screen.getByText("Nie ma jeszcze zapisanych biegów")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
  });

  it("one run in a month draws the pace chart without an error", () => {
    const d = runData();
    d.items = [d.items[0]];
    renderView(d);
    expect(screen.getByRole("img", { name: /Tempo biegów w miesiącu listopad: 3\.11 6:00/ })).toBeInTheDocument();
  });
});
