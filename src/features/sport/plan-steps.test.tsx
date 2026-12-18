import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveRun: vi.fn(),
  planGymSession: vi.fn(),
  saveActivity: vi.fn(),
  undoSession: vi.fn(),
  loadMoveBusy: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/calendar/actions", () => ({ loadMoveBusy: m.loadMoveBusy }));
vi.mock("./actions", () => ({ saveRun: m.saveRun, planGymSession: m.planGymSession }));
vi.mock("./activity-actions", () => ({ saveActivity: m.saveActivity }));
vi.mock("./session-actions", () => ({ undoSession: m.undoSession }));

import { PlanSteps } from "./plan-steps";
import { sportData, TEMPLATE_PUSH } from "./sport-test-data";

const dane = sportData();
function okno(zmiany: Partial<Parameters<typeof PlanSteps>[0]> = {}) {
  const w = { onClose: vi.fn(), onLogNow: vi.fn() };
  render(<PlanSteps prefill={{}} data={dane} {...w} {...zmiany} />);
  return w;
}
const pole = (nazwa: string) => screen.getByRole("textbox", { name: nazwa });
async function wpisz(nazwa: string, tekst: string) {
  await userEvent.clear(pole(nazwa));
  await userEvent.type(pole(nazwa), tekst);
}
const klik = (nazwa: string | RegExp, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
const zaplanuj = async () => userEvent.click(await screen.findByRole("button", { name: /^Zaplanuj na/ }));

beforeEach(() => {
  vi.clearAllMocks();
  m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
  m.saveRun.mockResolvedValue({ ok: true, id: "r1" });
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before: null });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("Zaplanuj trening w krokach", () => {
  it("siłownia z szablonu: jutro, najpóźniejszy wolny termin i długość szablonu, z Cofnij", async () => {
    const { onClose } = okno();
    await klik(/^Siłownia/, "radio");
    await klik(/^Push/, "radio");
    await zaplanuj();
    expect(m.planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: TEMPLATE_PUSH, date: "2026-11-18", start: "17:30", end: "17:53", showInCalendar: true }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.undoSession).toHaveBeenCalledWith("g1", null);
  });

  it("Cofnij przywraca niedokończony wpis, który plan przejął, zamiast go usuwać", async () => {
    const before = { startLocal: "2026-11-17T10:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null, draft: true };
    m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before });
    okno({ prefill: { kind: "gym", templateId: TEMPLATE_PUSH } });
    await zaplanuj();
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    await act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
    expect(m.undoSession).toHaveBeenCalledWith("g1", before);
  });

  it("bieg: zły dystans zatrzymuje, a 8 km w 5:45 wysyła 46 minut", async () => {
    okno({ prefill: { kind: "run", distanceText: "0", runKind: "race" } });
    await klik("Dalej");
    expect(screen.getByRole("alert")).toHaveTextContent("Dystans musi być między 0,1 a 100 km.");
    await wpisz("Dystans", "8");
    await klik("Dalej");
    await zaplanuj();
    // Zawodów się nie planuje
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "easy", distanceKm: 8, durationS: null, plannedMin: 46 }));
  });

  it("ręczna godzina zostaje po zmianie dnia i sportu, a podpowiedź ją zastępuje", async () => {
    okno({ prefill: { kind: "other" } });
    await klik("Tenis", "radio");
    await wpisz("Od", "06:10");
    await klik(/^pt\. 20\.11/, "radio");
    expect(pole("Od")).toHaveValue("06:10");
    await klik("Zmień: Tenis");
    await klik("Rower", "radio");
    expect(pole("Do")).toHaveValue("07:10");
    await userEvent.click(await screen.findByRole("radio", { name: /^rano/ }));
    expect(pole("Od")).toHaveValue("07:00");
    await zaplanuj();
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", done: false, date: "2026-11-20", start: "07:00", durationS: 3600 }));
  });

  it("wpisane „Do” zmienia długość i zostaje przy zmianie „Od”; koniec przed początkiem blokuje zapis", async () => {
    okno({ prefill: { kind: "gym", templateId: null } });
    await screen.findByRole("button", { name: /^Zaplanuj na/ });
    await wpisz("Do", "19:00");
    await wpisz("Od", "16:00");
    expect(pole("Do")).toHaveValue("17:30");
    await wpisz("Do", "15:00");
    expect(screen.getByRole("alert")).toHaveTextContent("Koniec musi być po początku.");
    await klik("Zaplanuj");
    expect(m.planGymSession).not.toHaveBeenCalled();
  });

  it("kolizja ostrzega, ale pozwala zapisać; pełny dzień i błąd Kalendarza proszą o godzinę", async () => {
    m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ title: "Nauka", day: "2026-11-18", startMin: 360, endMin: 1400 }] });
    okno({ prefill: { kind: "gym", templateId: null } });
    expect(await screen.findByText(/Tego dnia nie ma wolnego miejsca/)).toBeInTheDocument();
    await wpisz("Od", "18:00");
    expect(screen.getByText(/masz już „Nauka” \(06:00–23:20\)/)).toBeInTheDocument();
    await zaplanuj();
    expect(m.planGymSession).toHaveBeenCalledWith(expect.objectContaining({ start: "18:00", end: "19:00" }));
    cleanup();
    m.loadMoveBusy.mockRejectedValue(new Error("sieć"));
    okno({ prefill: { kind: "gym", templateId: null } });
    expect(await screen.findByText(/Nie udało się sprawdzić Kalendarza/)).toBeInTheDocument();
  });

  it("„Powtórz ostatni” przechodzi od razu do terminu z tym samym biegiem", async () => {
    okno();
    await klik(/^Długi bieg · 12 km/);
    expect(screen.getByRole("dialog", { name: "Kiedy?" })).toBeInTheDocument();
    await zaplanuj();
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "long", distanceKm: 12 }));
  });

  it("„Wpisz teraz” tylko dla dzisiejszej siłowni", async () => {
    const { onLogNow } = okno({ prefill: { kind: "gym", templateId: TEMPLATE_PUSH } });
    expect(screen.queryByRole("button", { name: "Wpisz teraz" })).toBeNull();
    await klik(/^wt\. 17\.11/, "radio");
    await klik("Wpisz teraz");
    expect(onLogNow).toHaveBeenCalledWith(TEMPLATE_PUSH);
    expect(m.planGymSession).not.toHaveBeenCalled();
  });

  it("„Utwórz szablon” zabiera dzień i godzinę", async () => {
    const { onClose } = okno({ prefill: { kind: "gym", date: "2026-11-20", start: "18:00" } });
    const link = screen.getByRole("link", { name: /^Utwórz szablon/ });
    const plan = new URLSearchParams(new URL(link.getAttribute("href")!, "http://x").searchParams.get("plan")!);
    expect(Object.fromEntries(plan)).toEqual({ miesiac: "2026-11", plan: "2026-11-20", od: "18:00", szablon: "pusty" });
    await userEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it("błąd serwera zostaje w oknie", async () => {
    m.planGymSession.mockResolvedValue({ ok: false, message: "Nie znaleziono szablonu." });
    const { onClose } = okno({ prefill: { kind: "gym", templateId: null } });
    await zaplanuj();
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie znaleziono szablonu.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
