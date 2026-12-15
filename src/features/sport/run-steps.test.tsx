import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  deleteItems: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./actions", () => ({ saveRun: m.saveRun }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems, undoSession: vi.fn() }));

import { RunSteps } from "./run-steps";
import { bieg, daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();
const items = [bieg("b1", "2026-11-12", { title: "Interwały" })];
const week = { from: "2026-11-16", km: 10, goal: 25 };

function okno(zmiany: Partial<Parameters<typeof RunSteps>[0]> = {}) {
  const w = { onClose: vi.fn(), onPlan: vi.fn() };
  render(<RunSteps date={today} start="07:30" today={today} profile={profile} items={items} week={week} avgPaceS={null} {...w} {...zmiany} />);
  return w;
}
const klik = (nazwa: string | RegExp, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
const wpisz = (pole: string, tekst: string) => userEvent.type(screen.getByRole("textbox", { name: pole }), tekst);
async function doOceny() {
  await wpisz("Dystans", "8");
  await wpisz("Czas", "45:52");
  await klik("Dalej");
  await klik("Dalej");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.saveRun.mockResolvedValue({ ok: true, id: "nowy" });
  m.deleteItems.mockResolvedValue({ ok: true });
});

describe("Zapisz bieg w krokach", () => {
  it("bez czasu nie przechodzi dalej, a „Zaplanuj ten bieg” oddaje dystans i rodzaj", async () => {
    const { onPlan } = okno();
    await klik("Długi", "radio");
    await wpisz("Dystans", "12,5");
    await klik("Dalej");
    expect(screen.getByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
    await klik("Zaplanuj ten bieg");
    expect(onPlan).toHaveBeenCalledWith({ kind: "run", distanceText: "12,5", runKind: "long" });
    expect(m.saveRun).not.toHaveBeenCalled();
  });

  it("zapis wymaga trudności, wysyła wybrany dzień, a Cofnij usuwa bieg", async () => {
    const { onClose } = okno();
    await wpisz("Dystans", "8");
    await wpisz("Czas", "45:52");
    await klik("Dalej");
    await klik("czw. 12.11, zapisane: Interwały", "radio");
    await klik("Dalej");
    await klik("Zapisz bieg");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(m.saveRun).not.toHaveBeenCalled();
    await klik("4", "radio");
    await klik("Zapisz bieg");
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "easy", date: "2026-11-12", start: "07:30", distanceKm: 8, durationS: 2752, difficulty: 4, showInCalendar: true }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["nowy"], occurrences: [] });
  });

  it("powrót do kroku przez wybór niczego nie kasuje", async () => {
    okno();
    await doOceny();
    await klik("7", "radio");
    await klik("Zmień: Spokojny, 8 km · 45:52");
    expect(screen.getByRole("textbox", { name: "Czas" })).toHaveValue("45:52");
    await klik("Dalej");
    await klik("Dalej");
    expect(screen.getByRole("radio", { name: "7" })).toBeChecked();
  });

  it("tydzień po zapisie liczy tylko bieg z tego tygodnia", async () => {
    okno();
    await doOceny();
    expect(screen.getByText("18 z 25 km")).toBeInTheDocument();
    await klik("Zmień: wt. 17.11, 07:30");
    await klik(/^sob\. 14\.11/, "radio");
    await klik("Dalej");
    expect(screen.queryByText(/Ten tydzień po zapisie/)).toBeNull();
  });

  it("w trakcie zapisu Escape nie zamyka okna, a błąd serwera zostaje widoczny", async () => {
    let zakoncz: (w: unknown) => void = () => {};
    m.saveRun.mockReturnValueOnce(new Promise((r) => (zakoncz = r)));
    const { onClose } = okno();
    await doOceny();
    await klik("5", "radio");
    await klik("Zapisz bieg");
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => zakoncz({ ok: false, message: "Brak sieci." }));
    expect(screen.getByRole("alert")).toHaveTextContent("Brak sieci.");
  });
});
