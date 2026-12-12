import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveActivity: vi.fn(),
  deleteItems: vi.fn(),
  undoSession: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity }));
vi.mock("./session-actions", () => ({ deleteItems: m.deleteItems, undoSession: m.undoSession }));

import { ActivityDialog, parseActivityTime } from "./activity-dialog";
import { bieg, daneSportu } from "./sport-test-data";

const { profile, today } = daneSportu();
function okno(zmiany: Partial<Parameters<typeof ActivityDialog>[0]> = {}) {
  const onClose = vi.fn();
  render(<ActivityDialog item={null} date={today} start="16:00" today={today} profile={profile} kinds={[]} onClose={onClose} {...zmiany} />);
  return { onClose };
}
const klik = (nazwa: string, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());

beforeEach(() => {
  vi.clearAllMocks();
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.deleteItems.mockResolvedValue({ ok: true });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("parseActivityTime", () => {
  it("g:mm albo minuty", () => {
    expect(parseActivityTime("1:15")).toBe(4500);
    expect(parseActivityTime("45")).toBe(2700);
    expect(parseActivityTime("1:75")).toBeNull();
    expect(parseActivityTime("abc")).toBeNull();
  });
});

describe("ActivityDialog", () => {
  it("liczy kcal na żywo, zapisuje trening, a Cofnij go usuwa", async () => {
    const { onClose } = okno();
    await klik("Zapisz trening");
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj czas trwania.");
    await userEvent.type(screen.getByRole("textbox", { name: "Czas trwania" }), "1:15");
    expect(screen.getByTestId("kcal")).toHaveTextContent("≈ 657");
    await klik("Zapisz trening");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Tenis", done: true, durationS: 4500, distanceKm: null, color: "#2f5fd0" }));
    await cofnij();
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: ["a1"], occurrences: [] });
  });

  it("własny sport bierze nazwę z szukania, a plan nie wysyła trudności", async () => {
    okno();
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj sportu" }), "Kalistenika");
    await userEvent.click(screen.getByRole("button", { name: "+ Dodaj „Kalistenika”" }));
    await klik("Zaplanowane", "radio");
    await klik("Zaplanuj");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Kalistenika", done: false, durationS: null, difficulty: null }));
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("a1", null);
  });

  it("przyszła data blokuje zrobiony trening, a plan przepuszcza; błąd daty z serwera też jest widoczny", async () => {
    m.saveActivity.mockResolvedValue({ ok: false, message: "Zrobiony trening nie może być w przyszłości.", field: "date" });
    okno({ date: "2026-11-20" });
    await userEvent.type(screen.getByRole("textbox", { name: "Czas trwania" }), "60");
    await klik("Zapisz trening");
    expect(screen.getByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    expect(m.saveActivity).not.toHaveBeenCalled();
    await klik("Zaplanowane", "radio");
    expect(screen.queryByRole("alert")).toBeNull();
    await klik("Zaplanuj");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-20", done: false }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    expect(screen.getByRole("button", { name: "Data: pt. 20.11" })).toBeInvalid();
  });

  it("nazwa z listy wpisana jako własny sport zachowuje zapisany kolor i dystans", async () => {
    okno({ kinds: [{ name: "Rower", color: "#be185d", has_distance: true }] });
    await klik("+ Własny sport");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa sportu" }), "r");
    await klik("Kolor 1", "radio");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa sportu" }), "ower");
    await userEvent.type(screen.getByRole("textbox", { name: "Czas trwania" }), "60");
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "20");
    await klik("Zapisz trening");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", color: "#be185d", hasDistance: true, distanceKm: 20 }));
  });

  it("edycja notatki planu wysyła długość bloku, nie starszy zapisany czas", async () => {
    okno({ item: bieg("r1", today, { kind: "other", title: "Tenis", planned: true, durationMin: 90, durationS: 3600, endLocal: "2026-11-17T17:30:00" }) });
    await userEvent.type(screen.getByRole("textbox", { name: /^Notatka/ }), "kort 3");
    await klik("Zapisz zmiany");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ done: false, durationS: 5400, note: "kort 3" }));
  });

  it("wynik planu bierze czas z bloku, a Cofnij oddaje plan", async () => {
    const plan = bieg("r1", today, {
      kind: "other", title: "Rower", runKind: null, planned: true, startMin: 960, durationMin: 80, distanceKm: 25,
      startLocal: "2026-11-17T16:00:00", endLocal: "2026-11-17T17:20:00",
    });
    okno({ item: plan, result: true });
    await klik("Zapisz trening");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", kind: "Rower", done: true, durationS: 4800, distanceKm: 25 }));
    await cofnij();
    expect(m.saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ id: "r1", done: false, durationS: null, distanceKm: 25 }));
    expect(m.undoSession).toHaveBeenCalledWith("r1", expect.objectContaining({ endLocal: "2026-11-17T17:20:00", skippedAt: null }));
  });
});
