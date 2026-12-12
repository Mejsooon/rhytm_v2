import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  deleteItems: vi.fn(),
  undoSession: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./actions", () => ({ saveRun: m.saveRun }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems, undoSession: m.undoSession }));

import { RunDialog } from "./run-dialog";
import { bieg, daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();

function okno(zmiany: Partial<Parameters<typeof RunDialog>[0]> = {}) {
  const onClose = vi.fn();
  render(<RunDialog item={null} date={today} start="07:30" today={today} profile={profile} onClose={onClose} {...zmiany} />);
  return { onClose };
}
const wpisz = async (pole: string, tekst: string) => {
  const p = screen.getByRole("textbox", { name: pole });
  await userEvent.clear(p);
  if (tekst) await userEvent.type(p, tekst);
};
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());

beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "nowy" });
  m.deleteItems.mockResolvedValue({ ok: true });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("RunDialog", () => {
  it("pusty czas zapisuje bieg jako plan", async () => {
    const { onClose } = okno();
    await wpisz("Dystans", "8");
    await userEvent.click(screen.getByRole("button", { name: "Zaplanuj bieg" }));
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ distanceKm: 8, durationS: null, plannedMin: null, feeling: null, difficulty: null, date: today, start: "07:30" }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("nowy", null);
  });

  it("czas 45:5 i dystans 0 pokazują błąd i nie zapisują", async () => {
    okno();
    await wpisz("Dystans", "8");
    await wpisz("Czas", "45:5");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Czas wpisz jako mm:ss");
    await wpisz("Czas", "45:52");
    await wpisz("Dystans", "0");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Dystans musi być między 0,1 a 100 km.");
    expect(m.saveRun).not.toHaveBeenCalled();
  });

  it("zapis z czasem wysyła wynik, a Cofnij usuwa nowy bieg", async () => {
    okno();
    await wpisz("Dystans", "8");
    await wpisz("Czas", "45:52");
    expect(screen.getByTestId("tempo")).toHaveTextContent("5:44 /km");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ distanceKm: 8, durationS: 2752 }));
    await cofnij();
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["nowy"], occurrences: [] });
  });

  it("edycja zachowuje samopoczucie i nie oferuje Cofnij", async () => {
    okno({ item: bieg("b1", today, { distanceKm: 10, durationS: 3300, difficulty: 7, feeling: "great", note: "las" }) });
    await wpisz("Dystans", "11");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", distanceKm: 11, durationS: 3300, difficulty: 7, feeling: "great", note: "las" }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][1]).toBeUndefined();
  });

  it("edycja planu wysyła długość bloku i zmienia ją razem z dystansem", async () => {
    okno({ item: bieg("b1", today, { planned: true, distanceKm: 10, durationMin: 55, endLocal: "2026-11-17T16:55:00" }) });
    await wpisz("Dystans", "12");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ id: "b1", distanceKm: 12, durationS: null, plannedMin: 66 }));
  });

  it("błąd serwera przy polu zostawia okno otwarte, a nieudane usunięcie nie zapisuje", async () => {
    m.saveRun.mockResolvedValue({ ok: false, message: "Czas musi być krótszy niż 24 h.", field: "durationS" });
    const flush = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { onClose } = okno({ flush });
    await wpisz("Dystans", "8");
    await wpisz("Czas", "45:52");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.saveRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Czas musi być krótszy niż 24 h.");
    expect(screen.getByRole("textbox", { name: "Czas" })).toBeInvalid();
    expect(onClose).not.toHaveBeenCalled();
  });
});
