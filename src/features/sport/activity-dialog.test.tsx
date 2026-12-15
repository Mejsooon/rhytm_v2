import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveActivity: vi.fn(),
  undoSession: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity }));
vi.mock("./session-actions", () => ({ undoSession: m.undoSession }));

import { ActivityDialog } from "./activity-dialog";
import { bieg, daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();
const ZAPISANY = bieg("t1", today, { kind: "other", runKind: null, title: "Tenis", durationS: 3600, difficulty: 5 });
function okno(zmiany: Partial<Parameters<typeof ActivityDialog>[0]> = {}) {
  const onClose = vi.fn();
  const { unmount } = render(<ActivityDialog item={ZAPISANY} date={today} start="16:00" today={today} profile={profile} kinds={[]} onClose={onClose} {...zmiany} />);
  return { onClose, unmount };
}
const klik = (nazwa: string, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());

beforeEach(() => {
  vi.clearAllMocks();
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("ActivityDialog", () => {
  it("przyszła data blokuje zapis; błąd daty z serwera też jest widoczny", async () => {
    m.saveActivity.mockResolvedValue({ ok: false, message: "Zrobiony trening nie może być w przyszłości.", field: "date" });
    const { unmount } = okno({ date: "2026-11-20" });
    await klik("Zapisz zmiany");
    expect(screen.getByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    expect(m.saveActivity).not.toHaveBeenCalled();
    unmount();
    okno();
    await klik("Zapisz zmiany");
    expect(await screen.findByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    expect(screen.getByRole("button", { name: "Data: wt. 17.11" })).toBeInvalid();
  });

  it("edycja zmienia sport i zachowuje wybór Kalendarza, bez Cofnij", async () => {
    okno({ item: { ...ZAPISANY, showInCalendar: false } });
    await klik("Rower", "radio");
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "20");
    await klik("Zapisz zmiany");
    expect(m.saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1", kind: "Rower", done: true, durationS: 3600, distanceKm: 20, difficulty: 5, showInCalendar: false }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][1]).toBeUndefined();
  });

  it("wynik planu bierze czas z bloku, a Cofnij oddaje plan", async () => {
    const plan = bieg("r1", today, {
      kind: "other", title: "Rower", runKind: null, planned: true, startMin: 960, durationMin: 80, distanceKm: 25,
      startLocal: "2026-11-17T16:00:00", endLocal: "2026-11-17T17:20:00",
    });
    okno({ item: plan });
    await klik("Zapisz trening");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(m.saveActivity).not.toHaveBeenCalled();
    await klik("6", "radio");
    await klik("Zapisz trening");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", kind: "Rower", done: true, durationS: 4800, distanceKm: 25 }));
    await cofnij();
    expect(m.saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ id: "r1", done: false, durationS: null, distanceKm: 25 }));
    expect(m.undoSession).toHaveBeenCalledWith("r1", expect.objectContaining({ endLocal: "2026-11-17T17:20:00", skippedAt: null }));
  });
});
