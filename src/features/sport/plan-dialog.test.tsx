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

import { estimateMinutes, hhmm, type SportItem } from "./model";
import { PlanDialog } from "./plan-dialog";
import { bieg, daneSportu, SZABLON_PUSH } from "./sport-test-data";

const dane = daneSportu();
const PRZED = { startLocal: "2026-11-21T09:00:00", endLocal: "2026-11-21T10:20:00", showInCalendar: true, skippedAt: null, skipReason: null };

function okno(zmiany: Partial<Parameters<typeof PlanDialog>[0]> = {}) {
  const wywolania = { onClose: vi.fn(), onLogNow: vi.fn(), onDelete: vi.fn() };
  render(<PlanDialog mode="new" prefill={{ kind: "gym" }} data={dane} {...wywolania} {...zmiany} />);
  return wywolania;
}
const zmien = (item: SportItem) => okno({ mode: "edit", prefill: { kind: item.kind, item } });
const pole = (nazwa: string) => screen.getByRole("textbox", { name: nazwa });
async function wpisz(nazwa: string, tekst: string) {
  await userEvent.clear(pole(nazwa));
  await userEvent.type(pole(nazwa), tekst);
}
const klik = (nazwa: string, rola = "button") => userEvent.click(screen.getByRole(rola, { name: nazwa }));
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const dlugiBieg = (zmiany: Partial<SportItem> = {}) =>
  bieg("b1", "2026-11-21", { title: "Długi bieg", planned: true, distanceKm: 14, startMin: 540, durationMin: 80, endLocal: "2026-11-21T10:20:00", ...zmiany });

beforeEach(() => {
  vi.clearAllMocks();
  m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [] });
  m.saveRun.mockResolvedValue({ ok: true, id: "r1" });
  m.saveActivity.mockResolvedValue({ ok: true, id: "a1" });
  m.planGymSession.mockResolvedValue({ ok: true, id: "g1", before: null });
  m.undoSession.mockResolvedValue({ ok: true });
});

describe("Zaplanuj trening", () => {
  it("plan biegu 8 km w 5:45 proponuje i wysyła 46 minut", async () => {
    const { onClose } = okno({ prefill: { kind: "run" } });
    await wpisz("Dystans", "8");
    await wpisz("Tempo docelowe", "5:45");
    await wpisz("Od", "17:30");
    expect(pole("Do")).toHaveValue("18:16");
    await klik("Zaplanuj");
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-11-18", start: "17:30", distanceKm: 8, durationS: null, plannedMin: 46, feeling: null }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("r1", null);
  });

  it("zmiana Do przelicza tempo, a zmiana tempa Do", async () => {
    okno({ prefill: { kind: "run" } });
    await wpisz("Do", "18:10");
    expect(pole("Tempo docelowe")).toHaveValue("5:00");
    await wpisz("Tempo docelowe", "6:00");
    expect(pole("Do")).toHaveValue("18:18");
  });

  it("poprawiony początek przelicza tempo z wpisanego Do", async () => {
    okno({ prefill: { kind: "run" } });
    await wpisz("Do", "17:00");
    await wpisz("Od", "16:20");
    expect(pole("Do")).toHaveValue("17:00");
    expect(pole("Tempo docelowe")).toHaveValue("5:00");
  });

  it("koniec przed początkiem blokuje plan", async () => {
    okno();
    await wpisz("Do", "17:00");
    expect(screen.getByRole("alert")).toHaveTextContent("Koniec musi być po początku.");
    expect(screen.getByRole("button", { name: "Zaplanuj" })).toBeDisabled();
    // Wcześniejszy początek naprawia termin bez ruszania „Do”
    await wpisz("Od", "16:00");
    expect(pole("Do")).toHaveValue("17:00");
    expect(screen.getByRole("button", { name: "Zaplanuj" })).toBeEnabled();
  });

  it("kolizja z blokiem ostrzega, ale pozwala zapisać", async () => {
    m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ title: "Nauka", day: "2026-11-18", startMin: 1080, endMin: 1200 }] });
    okno({ prefill: { kind: "other" } });
    expect(await screen.findByText(/jest już „Nauka” \(18:00–20:00\)/)).toBeInTheDocument();
    expect(m.loadMoveBusy).toHaveBeenCalledWith(null, "2026-11-18");
    await klik("Zaplanuj");
    expect(m.saveActivity).toHaveBeenCalledWith(expect.objectContaining({ done: false, date: "2026-11-18", start: "17:30", durationS: 3600 }));
  });

  it("blok z poprzedniego dnia po północy też jest kolizją", async () => {
    m.loadMoveBusy.mockResolvedValue({ ok: true, busy: [{ title: "Noc", day: "2026-11-17", startMin: 1380, endMin: 1500 }] });
    okno({ prefill: { kind: "other" } });
    await wpisz("Od", "00:30");
    expect(await screen.findByText(/jest już „Noc” \(23:00–01:00\)/)).toBeInTheDocument();
  });

  it("Wpisz trening teraz tylko dla dzisiejszej siłowni", async () => {
    const { onLogNow } = okno();
    const teraz = () => screen.queryByRole("button", { name: "Wpisz trening teraz" });
    expect(teraz()).toBeNull();
    await klik("Dziś", "radio");
    expect(teraz()).toBeInTheDocument();
    await klik("Bieg", "radio");
    expect(teraz()).toBeNull();
    await klik("Siłownia", "radio");
    await klik("Wpisz trening teraz");
    expect(onLogNow).toHaveBeenCalledWith(SZABLON_PUSH);
    expect(m.planGymSession).not.toHaveBeenCalled();
  });

  it("siłownia z szablonu i pusta wysyłają długość szablonu", async () => {
    okno();
    await klik("Zaplanuj");
    expect(m.planGymSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ templateId: SZABLON_PUSH, date: "2026-11-18", start: "17:30", end: "17:53" }),
    );
  });

  it("godzina z kalendarza wygrywa z godziną szablonu, a koniec to początek i szacowany czas", async () => {
    okno({ prefill: { kind: "gym", date: "2026-11-20", start: "10:00", templateId: SZABLON_PUSH } });
    expect(pole("Od")).toHaveValue("10:00");
    await klik("Zaplanuj");
    const min = estimateMinutes(dane.templates.find((t) => t.id === SZABLON_PUSH)!.items);
    expect(m.planGymSession).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-20", start: "10:00", end: hhmm(600 + min) }));
  });

  it("błąd serwera zostaje w oknie", async () => {
    m.planGymSession.mockResolvedValue({ ok: false, message: "Nie znaleziono szablonu." });
    const { onClose } = okno();
    await klik("Zaplanuj");
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie znaleziono szablonu.");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Edytuj trening", () => {
  it("bieg: rodzaj, dystans, tempo i dzień idą razem, a Cofnij zapisuje dane sprzed zmiany", async () => {
    zmien(dlugiBieg({ runKind: "long", note: "spokojnie", difficulty: 4 }));
    expect(pole("Dystans")).toHaveValue("14");
    expect(pole("Tempo docelowe")).toHaveValue("5:43");
    await klik("Interwały", "radio");
    await wpisz("Dystans", "6");
    await wpisz("Tempo docelowe", "5:00");
    expect(pole("Do")).toHaveValue("09:30");
    await klik("Jutro", "radio");
    await klik("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", kind: "intervals", date: "2026-11-18", start: "09:00", distanceKm: 6, durationS: null, plannedMin: 30, note: "spokojnie", difficulty: 4 }),
    );
    await waitFor(() => expect(m.toast.mock.calls.at(-1)?.[0]).toBe("Zapisano „Interwały” · śr. 18.11 · 09:00–09:30"));
    await cofnij();
    expect(m.saveRun).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1", kind: "long", date: "2026-11-21", distanceKm: 14, plannedMin: 80 }));
    expect(m.undoSession).toHaveBeenCalledWith("b1", PRZED);
  });

  it("inny sport: zmiana sportu i godziny, notatka zostaje, Cofnij przywraca", async () => {
    zmien(dlugiBieg({ kind: "other", title: "Tenis", color: "#2f5fd0", runKind: null, distanceKm: null, note: "kort 3" }));
    await klik("Rower", "radio");
    await wpisz("Od", "10:00");
    await klik("Zapisz zmiany");
    expect(m.saveActivity).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b1", kind: "Rower", done: false, date: "2026-11-21", start: "10:00", durationS: 4800, distanceKm: null, note: "kort 3" }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    await cofnij();
    expect(m.saveActivity).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b1", kind: "Tenis", start: "09:00", durationS: 4800 }));
    expect(m.undoSession).toHaveBeenCalledWith("b1", PRZED);
  });

  it("starszy plan bez końca i bez dystansu: zmiana dnia niczego nie zmyśla, 60 min zapisuje koniec", async () => {
    zmien(dlugiBieg({ endLocal: null, durationMin: 60, distanceKm: null }));
    await klik("Jutro", "radio");
    await klik("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", distanceKm: null, plannedMin: null }));
    cleanup();
    zmien(dlugiBieg({ endLocal: null, durationMin: 60, distanceKm: null }));
    await klik("60 min");
    await klik("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenLastCalledWith(expect.objectContaining({ plannedMin: 60 }));
  });

  it("siłownia bez szablonu zachowuje swój tytuł w komunikacie", async () => {
    zmien(dlugiBieg({ kind: "gym", title: "Mobilność", runKind: null, distanceKm: null }));
    await klik("Zapisz zmiany");
    await waitFor(() => expect(m.toast.mock.calls.at(-1)?.[0]).toBe("Zapisano „Mobilność” · sob. 21.11 · 09:00–10:20"));
  });

  it("trening przez północ zachowuje długość", async () => {
    zmien(dlugiBieg({ startMin: 1410, durationMin: 60, endLocal: "2026-11-22T00:30:00" }));
    await klik("Jutro", "radio");
    await klik("Zapisz zmiany");
    expect(m.saveRun).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-18", start: "23:30", plannedMin: 60 }));
  });

  it("wystąpienie szablonu planuje sesję z dniem planu; inny szablon idzie osobno i bez Cofnij", async () => {
    const push = dane.items.find((i) => i.sessionId === null)!;
    zmien(push);
    await klik("Jutro", "radio");
    await userEvent.click(screen.getByRole("radio", { name: /^Pusty/ }));
    await klik("Zapisz zmiany");
    expect(m.planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: SZABLON_PUSH, newTemplateId: null, originalDate: "2026-11-19", date: "2026-11-18", start: "15:00" }),
    );
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect(m.toast.mock.calls[0][1]).toBeUndefined();
  });

  it("Usuń trening zamyka okno i oddaje trening do usunięcia z Cofnij", async () => {
    const item = dlugiBieg();
    const { onDelete, onClose } = zmien(item);
    await klik("Usuń trening");
    expect(onDelete).toHaveBeenCalledWith(item);
    expect(onClose).toHaveBeenCalled();
  });

  it("„Utwórz szablon” zabiera dzień i godziny, a powrót otwiera okno z nowym szablonem i tym samym terminem", async () => {
    const { onClose } = okno({ prefill: { kind: "gym", date: "2026-11-20" } });
    await wpisz("Od", "18:00");
    await klik("75 min");
    const link = screen.getByRole("link", { name: /^Utwórz szablon/ });
    const plan = new URLSearchParams(new URL(link.getAttribute("href")!, "http://x").searchParams.get("plan")!);
    expect(Object.fromEntries(plan)).toEqual({ miesiac: "2026-11", plan: "2026-11-20", od: "18:00", do: "19:15", szablon: SZABLON_PUSH });
    await userEvent.click(link);
    expect(onClose).toHaveBeenCalled();
    cleanup();

    okno({ prefill: { kind: "gym", date: "2026-11-20", start: "18:00", end: "19:15", templateId: SZABLON_PUSH } });
    await klik("Zaplanuj");
    expect(m.planGymSession).toHaveBeenCalledWith(expect.objectContaining({ templateId: SZABLON_PUSH, date: "2026-11-20", start: "18:00", end: "19:15" }));
  });
});
