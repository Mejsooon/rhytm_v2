import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveActivity: vi.fn(),
  saveKindColor: vi.fn(),
  deleteItems: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity, saveKindColor: m.saveKindColor }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems }));

import { ActivitySteps } from "./activity-steps";
import { daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();
function okno(zmiany: Partial<Parameters<typeof ActivitySteps>[0]> = {}) {
  const onClose = vi.fn();
  render(<ActivitySteps date={today} start="16:00" today={today} profile={profile} kinds={[]} items={[]} onClose={onClose} {...zmiany} />);
  return { onClose };
}
const klik = (nazwa: string, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
async function zapisz() {
  await klik("Dalej");
  await klik("6", "radio");
  await klik("Zapisz trening");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.saveKindColor.mockResolvedValue({ ok: true });
  m.deleteItems.mockResolvedValue({ ok: true });
});

describe("Inny sport w krokach", () => {
  it("klik w sport prowadzi dalej, zapis wymaga trudności, a Cofnij usuwa trening", async () => {
    const { onClose } = okno();
    await klik("Tenis", "radio");
    await klik("1 h 15 min", "radio");
    await klik("Dalej");
    await klik("Zapisz trening");
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz trudność");
    expect(m.saveActivity).not.toHaveBeenCalled();
    expect(screen.getByText("≈ 570 kcal ponad spoczynek")).toBeInTheDocument();
    await klik("6", "radio");
    await klik("Zapisz trening");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(m.saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "Tenis", done: true, durationS: 4500, distanceKm: null, difficulty: 6, color: "#2f5fd0" }),
    );
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["a1"], occurrences: [] });
  });

  it("zły czas trwania zatrzymuje na drugim kroku", async () => {
    okno();
    await klik("Tenis", "radio");
    await userEvent.clear(screen.getByRole("textbox", { name: "Czas trwania" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Czas trwania" }), "1:75");
    expect(screen.getByRole("alert")).toHaveTextContent("Czas trwania jako g:mm");
    await klik("Dalej");
    expect(screen.getByRole("dialog", { name: "Kiedy i jak długo?" })).toBeInTheDocument();
  });

  it("własny sport trafia na listę od razu, a trening zapisuje się z jego nazwą i kolorem", async () => {
    okno();
    await klik("Własny sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa" }), "Kalistenika");
    await klik("Kolor 3", "radio");
    await klik("Dodaj sport");
    expect(m.saveKindColor).toHaveBeenCalledWith("Kalistenika", "#be185d", false);
    await zapisz();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Kalistenika", color: "#be185d", hasDistance: false }));
  });

  it("nazwa z listy wpisana jako własny sport zachowuje zapisany kolor i dystans", async () => {
    okno({ kinds: [{ name: "Rower", color: "#be185d", has_distance: true }] });
    await klik("Własny sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa" }), "rower");
    await klik("Dodaj sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "20");
    await zapisz();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", color: "#be185d", hasDistance: true, distanceKm: 20 }));
  });

  it("„Zmień kolory” zapisuje kolor bez treningu, a po błędzie wraca poprzedni", async () => {
    m.saveKindColor.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    okno();
    await klik("Zmień kolory");
    await klik("Kolor 2", "radio");
    expect(m.saveKindColor).toHaveBeenCalledWith("Tenis", "#0e7490");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Kolor 1" })).toBeChecked());
    expect(m.toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
    expect(m.saveActivity).not.toHaveBeenCalled();
  });
});
