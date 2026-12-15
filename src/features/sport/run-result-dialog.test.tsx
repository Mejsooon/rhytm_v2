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

import type { SportItem } from "./model";
import { RunResultDialog } from "./run-result-dialog";
import { bieg, daneSportu } from "./sport-test-data";

const PLAN: Partial<SportItem> = {
  title: "Bieg 10 km",
  planned: true,
  startMin: 960,
  durationMin: 55,
  distanceKm: 10,
  note: "nad rzeką",
  startLocal: "2026-11-17T16:00:00",
  endLocal: "2026-11-17T16:55:00",
};
function okno(zmiany: Partial<SportItem> = {}, mode: "save" | "done" = "save") {
  const onClose = vi.fn();
  render(<RunResultDialog item={bieg("b1", "2026-11-17", { ...PLAN, ...zmiany })} mode={mode} data={daneSportu()} onClose={onClose} />);
  return { onClose };
}
const dalej = () => userEvent.click(screen.getByRole("button", { name: "Dalej" }));
const czas = () => screen.getByRole("textbox", { name: "Czas biegu" });
const dystans = () => screen.getByRole("textbox", { name: "Dystans w kilometrach" });

beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "b1" });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("RunResultDialog", () => {
  it("wynik 57:20 na 10 km przy planie 55:00 pokazuje wolniej i zapisuje samopoczucie", async () => {
    const { onClose } = okno();
    expect(czas()).toHaveValue("55:00");
    expect(screen.getByText("jak w planie")).toBeInTheDocument();
    await userEvent.clear(czas());
    await userEvent.type(czas(), "57:20");
    expect(screen.getByText("wolniej o 14 s")).toBeInTheDocument();
    await dalej();
    await userEvent.click(screen.getByRole("radio", { name: "Świetnie" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(m.saveRun).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "7" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    expect(m.saveRun).toHaveBeenCalledWith({
      id: "b1", kind: "easy", date: "2026-11-17", start: "16:00", distanceKm: 10, durationS: 3440,
      difficulty: 7, note: "nad rzeką", showInCalendar: true, plannedMin: null, feeling: "great",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("Krótsza trasa daje 80% dystansu i proporcjonalny czas", async () => {
    okno();
    await userEvent.click(screen.getByRole("button", { name: "Krótsza trasa" }));
    expect(dystans()).toHaveValue("8");
    expect(czas()).toHaveValue("44:00");
    await userEvent.click(screen.getByRole("button", { name: "Zgodnie z planem" }));
    expect(dystans()).toHaveValue("10");
    expect(czas()).toHaveValue("55:00");
  });

  it("starszy plan bez końca pokazuje sam dystans, bez tempa", async () => {
    okno({ endLocal: null, durationMin: 60 });
    expect(czas()).toHaveValue("");
    await dalej();
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toBeInTheDocument();
    await userEvent.type(czas(), "57:20");
    expect(screen.queryByText(/w planie|wolniej|szybciej/)).toBeNull();
  });

  it("Oznacz jako zrobiony ma Cofnij, które oddaje plan razem z pominięciem", async () => {
    okno({ skippedAt: "2026-11-17T18:00:00+00:00", skipReason: "tired" }, "done");
    await dalej();
    await userEvent.click(screen.getByRole("radio", { name: "5" }));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobiony" }));
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][0]).toBe("Zrobione: Bieg 10 km · 10 km · 5:30 /km");
    await act(async () => m.toast.mock.calls[0][1].action.onClick());
    expect(m.saveRun).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "b1", distanceKm: 10, durationS: null, plannedMin: 55, feeling: null, note: "nad rzeką" }),
    );
    expect(m.undoSession).toHaveBeenCalledWith("b1", {
      startLocal: "2026-11-17T16:00:00",
      endLocal: "2026-11-17T16:55:00",
      showInCalendar: true,
      skippedAt: "2026-11-17T18:00:00+00:00",
      skipReason: "tired",
    });
  });
});
