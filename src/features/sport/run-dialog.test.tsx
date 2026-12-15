import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  undoSession: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./actions", () => ({ saveRun: m.saveRun }));
vi.mock("./session-actions", () => ({ undoSession: m.undoSession }));

import { RunDialog } from "./run-dialog";
import { bieg, daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();
const ZAPISANY = bieg("b1", today, { distanceKm: 8, durationS: 2760, difficulty: 5 });

function okno(zmiany: Partial<Parameters<typeof RunDialog>[0]> = {}) {
  const onClose = vi.fn();
  render(<RunDialog item={ZAPISANY} date={today} start="07:30" today={today} profile={profile} onClose={onClose} {...zmiany} />);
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
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("RunDialog", () => {
  it("czas 45:5 i dystans 0 pokazują błąd i nie zapisują", async () => {
    okno();
    await wpisz("Czas", "45:5");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Czas wpisz jako mm:ss");
    await wpisz("Czas", "45:52");
    await wpisz("Dystans", "0");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Dystans musi być między 0,1 a 100 km.");
    expect(m.saveRun).not.toHaveBeenCalled();
  });

  it("edycja pokazuje zapisane kcal, a po zmianie dystansu liczy z wagi z dnia biegu", async () => {
    okno({ item: bieg("b1", today, { distanceKm: 8, durationS: 2760, kcal: 650, weightKg: 80 }) });
    expect(screen.getByTestId("kcal")).toHaveTextContent("≈ 650");
    expect(screen.getByText("ponad spoczynek, waga 80 kg")).toBeInTheDocument();
    await wpisz("Dystans", "10");
    expect(screen.getByTestId("kcal")).toHaveTextContent("≈ 800");
  });

  it("edycja zachowuje samopoczucie i nie oferuje Cofnij", async () => {
    okno({ item: bieg("b1", today, { distanceKm: 10, durationS: 3300, difficulty: 7, feeling: "great", note: "las", showInCalendar: false }) });
    await wpisz("Dystans", "11");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", distanceKm: 11, durationS: 3300, difficulty: 7, feeling: "great", note: "las", showInCalendar: false }),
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

  it("Escape i Anuluj w trakcie zapisu nie zamykają okna, a błąd jest widoczny", async () => {
    let zakoncz: (w: unknown) => void = () => {};
    m.saveRun.mockReturnValueOnce(new Promise((r) => (zakoncz = r)));
    const { onClose } = okno();
    await wpisz("Dystans", "8");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(screen.getByRole("button", { name: "Anuluj" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => zakoncz({ ok: false, message: "Brak sieci." }));
    expect(screen.getByRole("alert")).toHaveTextContent("Brak sieci.");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("błąd serwera pola spoza okna trafia do stopki, a zmiana daty albo notatki go czyści", async () => {
    m.saveRun.mockResolvedValue({ ok: false, message: "Bieg może trwać maksymalnie 24 godziny.", field: "plannedMin" });
    okno();
    await wpisz("Dystans", "8");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bieg może trwać maksymalnie 24 godziny.");
    await wpisz("Notatka opcjonalnie", "las");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("niezmieniony dystans ponad 100 km nie blokuje edycji", async () => {
    okno({ item: bieg("b1", today, { distanceKm: 120, durationS: 43200, difficulty: 9 }) });
    await wpisz("Notatka opcjonalnie", "ultra");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ distanceKm: 120, note: "ultra" }));
  });

  it("wynik wpisany w edycji planu ma Cofnij, które oddaje plan", async () => {
    okno({ item: bieg("b1", "2026-11-21", { planned: true, distanceKm: 10, startMin: 540, durationMin: 55, startLocal: "2026-11-21T09:00:00", endLocal: "2026-11-21T09:55:00" }), result: true });
    await wpisz("Czas", "50:00");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(m.saveRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "6" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    await cofnij();
    expect(m.saveRun).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1", date: "2026-11-21", start: "09:00", durationS: null, plannedMin: 55 }));
    expect(m.undoSession).toHaveBeenCalledWith("b1", expect.objectContaining({ startLocal: "2026-11-21T09:00:00", endLocal: "2026-11-21T09:55:00" }));
  });

  it("przyszła data blokuje zrobiony bieg, a plan przepuszcza", async () => {
    okno({ date: "2026-11-20", item: bieg("b1", "2026-11-20", { planned: true, distanceKm: 8 }) });
    await wpisz("Czas", "45:52");
    expect(screen.getByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.saveRun).not.toHaveBeenCalled();
    await wpisz("Czas", "");
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-20", durationS: null }));
  });

  it("wynik planu bez czasu nie przenosi planu na dziś", async () => {
    okno({ item: bieg("b1", "2026-11-21", { planned: true, distanceKm: 10 }), result: true });
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz czas biegu.");
    expect(m.saveRun).not.toHaveBeenCalled();
  });

  it("błąd serwera przy polu zostawia okno otwarte, a nieudane usunięcie nie zapisuje", async () => {
    m.saveRun.mockResolvedValue({ ok: false, message: "Czas musi być krótszy niż 24 h.", field: "durationS" });
    const flush = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { onClose } = okno({ flush });
    await wpisz("Czas", "45:52");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Czas musi być krótszy niż 24 h.");
    expect(screen.getByRole("textbox", { name: "Czas" })).toBeInvalid();
    expect(onClose).not.toHaveBeenCalled();
  });
});
