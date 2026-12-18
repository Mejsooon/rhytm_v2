import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
  markMissed: vi.fn(),
  moveSession: vi.fn(),
  restoreToPlan: vi.fn(),
  extendRun: vi.fn(),
  undoSession: vi.fn(),
  openGymLog: vi.fn(),
  cancelGymLog: vi.fn(),
  deleteItems: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, replace: m.replace, refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("./session-actions", () => ({
  markMissed: m.markMissed,
  moveSession: m.moveSession,
  restoreToPlan: m.restoreToPlan,
  extendRun: m.extendRun,
  undoSession: m.undoSession,
  deleteItems: m.deleteItems,
}));
vi.mock("./gym-actions", () => ({ openGymLog: m.openGymLog, cancelGymLog: m.cancelGymLog }));
vi.mock("./actions", () => ({
  planGymSession: vi.fn(),
  saveRun: vi.fn(),
}));
vi.mock("./activity-actions", () => ({ saveActivity: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({ loadMoveBusy: vi.fn().mockResolvedValue({ ok: false }) }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));

import type { SportData } from "./load-sport";
import type { SportItem } from "./model";
import { run, sportData, SESSION_PUSH, TEMPLATE_PUSH } from "./sport-test-data";
import { SportView } from "./sport-view";

const BIEG_DZIS = "a1000000-0000-4000-8000-000000000017";
const DLUGI = "a1000000-0000-4000-8000-000000000021";
const PRZED = { startLocal: "2026-11-17T16:00:00", endLocal: null, showInCalendar: true, skippedAt: null, skipReason: null };

// Wtorek 16:20: trwa bieg 10 km, w czwartek Push z szablonu, w sobotę długi bieg 14 km (do celu 25 km brakuje 1)
function tydzien(zmiany: Partial<SportData> = {}): SportData {
  const dane = sportData({ nowMin: 16 * 60 + 20, ...zmiany });
  dane.profile.weeklyWorkoutsGoal = 3;
  if (!zmiany.items)
    dane.items = [
      ...dane.items,
      run(DLUGI, "2026-11-21", { title: "Długi bieg", runKind: "long", startMin: 540, durationMin: 80, planned: true, distanceKm: 14 }),
    ];
  return dane;
}
const widok = (data = tydzien(), props: Partial<Parameters<typeof SportView>[0]> = {}) =>
  render(<SportView data={data} selectedKey={null} newGym={null} {...props} />);

const karta = () => screen.getByRole("region", { name: /Został|Cel tygodnia|Tydzień/ });
const kafelek = (nazwa: RegExp) => within(karta()).getByRole("button", { name: nazwa });
// „Cofnij” z ostatniego toastu
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const ostatniToast = () => m.toast.mock.calls.at(-1)?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  const ok = { ok: true, id: "s1", before: PRZED };
  for (const akcja of [m.markMissed, m.moveSession, m.restoreToPlan, m.extendRun]) akcja.mockResolvedValue(ok);
  for (const akcja of [m.undoSession, m.cancelGymLog, m.deleteItems]) akcja.mockResolvedValue({ ok: true });
  m.openGymLog.mockResolvedValue({ ok: true, id: "wpis" });
});
afterEach(() => vi.useRealTimers());

describe("niezrobiony trening", () => {
  it("klik w trwający trening pokazuje wybór; Niezrobione otwiera okno z pierwszym wolnym dniem", async () => {
    widok();
    await userEvent.click(kafelek(/^Spokojny, wt\. 17\.11/));
    const dymek = screen.getByRole("dialog", { name: "Spokojny" });
    expect(within(dymek).getByRole("button", { name: "Oznacz jako zrobiony" })).toBeInTheDocument();
    await userEvent.click(within(dymek).getByRole("button", { name: "Niezrobione" }));
    const okno = screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" });
    expect(within(okno).getByRole("button", { name: "Przenieś na śr. 18.11" })).toBeInTheDocument();
    expect(m.markMissed).not.toHaveBeenCalled();
  });

  it("karta Teraz: Oznacz jako niezrobiony otwiera to samo okno, a Pomiń przy następnym zapisuje z Cofnij", async () => {
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako niezrobiony" }));
    expect(screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(screen.getByRole("region", { name: /Nadchodzące/ })).getByRole("button", { name: /^Pomiń: Push/ }));
    await waitFor(() => expect(m.markMissed).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, null));
    expect(ostatniToast()).toMatch(/^Pominięto „Push”/);
  });

  it("zostawienie z powodem zapisuje go i Cofnij przywraca trening", async () => {
    widok();
    await userEvent.click(kafelek(/^Spokojny, wt\. 17\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    const okno = screen.getByRole("dialog", { name: "Spokojny — niezrobiony?" });
    await userEvent.click(within(okno).getByRole("radio", { name: /Zostaw jako niezrobiony/ }));
    await userEvent.click(within(okno).getByRole("radio", { name: "Zmęczenie" }));
    await userEvent.click(within(okno).getByRole("button", { name: "Zostaw jako niezrobiony" }));
    expect(m.markMissed).toHaveBeenCalledWith({ sessionId: BIEG_DZIS }, "tired");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(ostatniToast()).toBe("„Spokojny” niezrobiony · zmęczenie"));
    m.refresh.mockClear();
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("s1", PRZED);
    expect(m.refresh).toHaveBeenCalled();
  });

  it("przeniesienie i Cofnij przywracają termin", async () => {
    widok();
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na inny dzień" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Przenieś „Push”" })).getByRole("button", { name: "Przenieś na śr. 18.11" }));
    expect(m.moveSession).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, "2026-11-18");
    await waitFor(() => expect(ostatniToast()).toBe("„Push” przeniesiony na śr. 18.11"));
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("s1", PRZED);
  });

  it("Pomiń przy planie działa od razu i ma Cofnij", async () => {
    let zakoncz: (w: unknown) => void = () => {};
    m.markMissed.mockReturnValue(new Promise((r) => (zakoncz = r)));
    widok();
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    // Kafelek zmienia stan przed odpowiedzią serwera
    expect(kafelek(/^Push, czw\. 19\.11, niezrobiony/)).toBeInTheDocument();
    expect(m.markMissed).toHaveBeenCalledWith({ templateId: TEMPLATE_PUSH, date: "2026-11-19" }, null);
    await act(async () => zakoncz({ ok: true, id: "s9", before: null }));
    await waitFor(() => expect(ostatniToast()).toBe("Pominięto „Push” · czw. 19.11"));
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("s9", null);
  });

  it("błąd zapisu pokazuje komunikat i przywraca trening", async () => {
    m.markMissed.mockResolvedValue({ ok: false, message: "Masz niedokończony wpis tego treningu." });
    widok();
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Masz niedokończony wpis tego treningu."));
    await waitFor(() => expect(kafelek(/^Push, czw\. 19\.11, w planie/)).toBeInTheDocument());
  });

  it("w trakcie zapisu kolejna zmiana jest zablokowana", async () => {
    m.markMissed.mockReturnValue(new Promise(() => {}));
    widok();
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    await userEvent.click(kafelek(/^Długi bieg, sob\. 21\.11/));
    expect(screen.getByRole("button", { name: "Pomiń" })).toBeDisabled();
  });

  it("miniony niewpisany dzień szablonu pyta o przeniesienie albo wynik i sam nie tworzy wpisu", async () => {
    const dane = tydzien();
    const push = dane.items.find((i) => i.sessionId === null)!;
    dane.items = [...dane.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-16`, date: "2026-11-16" }];
    widok(dane);
    await userEvent.click(kafelek(/^Push, pon\. 16\.11, niezrobiony/));
    expect(screen.getByRole("button", { name: "Przenieś na inny dzień" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-16", start: "15:00", templateId: TEMPLATE_PUSH, occurrenceDate: "2026-11-16" });
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/wpis"));
  });
});

describe("fokus po oknie niezrobionego", () => {
  async function otworzOkno() {
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Przenieś na inny dzień" }));
  }

  it("Anuluj oddaje fokus kafelkowi", async () => {
    widok();
    await otworzOkno();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    await waitFor(() => expect(kafelek(/^Push, czw\. 19\.11/)).toHaveFocus());
  });

  it("po zapisie, który podmienia kafelek, fokus dostaje karta tygodnia", async () => {
    widok();
    await otworzOkno();
    await userEvent.click(screen.getByRole("button", { name: /^Przenieś na śr/ }));
    await waitFor(() => expect(karta()).toHaveFocus());
  });
});

describe("niezrobiony trening z „Pomiń”", () => {
  const pominiety = (): SportData => {
    const dane = tydzien();
    const push = dane.items.find((i) => i.sessionId === null)!;
    dane.items = dane.items.map((i) => (i === push ? { ...i, key: "s:p1", sessionId: "p1", templateDate: "2026-11-18", skippedAt: "2026-11-17T10:00:00Z", skipReason: "tired" as const } : i));
    return dane;
  };

  it("Przywróć do planu przywraca termin i ma Cofnij", async () => {
    widok(pominiety());
    await userEvent.click(kafelek(/^Push, czw\. 19\.11, niezrobiony/));
    await userEvent.click(screen.getByRole("button", { name: "Przywróć do planu" }));
    expect(m.restoreToPlan).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(ostatniToast()).toBe("Przywrócono „Push”"));
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("s1", PRZED);
  });

  it("Zapisz wynik na niezrobionym otwiera jego wpis i nie zdejmuje pominięcia", async () => {
    widok(pominiety());
    await userEvent.click(kafelek(/^Push, czw\. 19\.11, niezrobiony/));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zapisz wynik" }));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/wpis"));
    expect(m.openGymLog).toHaveBeenCalledWith(expect.objectContaining({ templateId: TEMPLATE_PUSH, occurrenceDate: "2026-11-18" }));
    expect(m.restoreToPlan).not.toHaveBeenCalled();
  });
});

describe("cel tygodnia", () => {
  it("Wydłuż do 15 km zapisuje bieg i pokazuje, że plan pokrywa cel", async () => {
    const dane = tydzien();
    const { rerender } = widok(dane);
    await userEvent.click(screen.getByRole("button", { name: "Wydłuż do 15 km" }));
    expect(m.extendRun).toHaveBeenCalledWith(DLUGI, 15);
    await waitFor(() => expect(ostatniToast()).toBe("„Długi bieg” wydłużony do 15 km · plan pokrywa cel"));
    rerender(
      <SportView
        data={{ ...dane, items: dane.items.map((i) => (i.sessionId === DLUGI ? { ...i, distanceKm: 15 } : i)) }}
        selectedKey={null}
        newGym={null}
      />,
    );
    expect(screen.getByText("Plan na resztę tygodnia pokrywa cel.")).toBeInTheDocument();
    await cofnij();
    expect(m.undoSession).toHaveBeenCalledWith("s1", PRZED);
  });
});

describe("niedokończony wpis", () => {
  const draft = { id: "szkic", title: "Push", date: "2026-11-17" };

  it("niedokończony wpis ma Dokończ i Odrzuć", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    widok(tydzien({ draft }));
    expect(screen.getByRole("link", { name: "Dokończ" })).toHaveAttribute("href", "/sport/trening/szkic");
    const odrzuc = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole("button", { name: "Odrzuć" }));
    await odrzuc();
    expect(screen.queryByRole("link", { name: "Dokończ" })).toBeNull();
    await cofnij();
    expect(screen.getByRole("link", { name: "Dokończ" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.cancelGymLog).not.toHaveBeenCalled();
    await odrzuc();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.cancelGymLog).toHaveBeenCalledWith("szkic");
  });

  async function odrzucIZapisz() {
    widok(tydzien({ draft }));
    await userEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Push" }));
  }

  it("Odrzuć, potem nowy wpis: cancelGymLog kończy się przed openGymLog", async () => {
    let zakoncz: (w: unknown) => void = () => {};
    m.cancelGymLog.mockReturnValue(new Promise((r) => (zakoncz = r)));
    await odrzucIZapisz();
    expect(m.cancelGymLog).toHaveBeenCalledTimes(1);
    expect(m.openGymLog).not.toHaveBeenCalled();
    await act(async () => zakoncz({ ok: true }));
    expect(m.openGymLog).toHaveBeenCalledTimes(1);
  });

  it("nieudane odrzucenie nie otwiera wpisu", async () => {
    m.cancelGymLog.mockResolvedValue({ ok: false, message: "Błąd" });
    await odrzucIZapisz();
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Błąd"));
    expect(m.openGymLog).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Dokończ" })).toBeInTheDocument();
  });

  it("Odrzuć, potem Pomiń: odrzucenie kończy się przed zmianą treningu", async () => {
    let zakoncz: (w: unknown) => void = () => {};
    m.cancelGymLog.mockReturnValue(new Promise((r) => (zakoncz = r)));
    widok(tydzien({ draft }));
    await userEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    await userEvent.click(kafelek(/^Push, czw\. 19\.11/));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(m.markMissed).not.toHaveBeenCalled();
    await act(async () => zakoncz({ ok: true }));
    expect(m.markMissed).toHaveBeenCalledTimes(1);
  });
});

describe("parametry adresu", () => {
  it("?usun= chowa trening, czyści adres i usuwa dopiero po czasie na Cofnij", async () => {
    vi.useFakeTimers();
    widok(tydzien(), { deleteKey: `t:${TEMPLATE_PUSH}:2026-11-19` });
    const push = () => within(karta()).queryByRole("button", { name: /^Push, czw\. 19\.11/ });
    expect(push()).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    expect(m.deleteItems).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).toHaveBeenCalledWith({ sessionIds: [], occurrences: [{ templateId: TEMPLATE_PUSH, date: "2026-11-19" }] });
  });

  it("?usun= i Cofnij zostawia trening", async () => {
    vi.useFakeTimers();
    const dane = tydzien();
    const { rerender } = widok(dane, { deleteKey: `s:${BIEG_DZIS}` });
    await act(() => vi.advanceTimersByTimeAsync(10));
    rerender(<SportView data={dane} selectedKey={null} newGym={null} />);
    await cofnij();
    expect(kafelek(/^Spokojny, wt\. 17\.11/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
  });

  it("?nowy=silownia otwiera wpis raz i przechodzi do niego", async () => {
    const dane = tydzien();
    const nowy = { date: "2026-11-17", start: "15:30" };
    const { rerender } = widok(dane, { newGym: nowy });
    rerender(<SportView data={dane} selectedKey={null} newGym={{ ...nowy }} />);
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith("/sport/trening/wpis"));
    expect(m.openGymLog).toHaveBeenCalledTimes(1);
    expect(m.openGymLog).toHaveBeenCalledWith(nowy);
  });

  it.each([
    ["późniejszy dzień", "2026-11-20", "18:30", /^pt\. 20\.11/],
    ["dziś później", "2026-11-17", "18:30", /^wt\. 17\.11/],
  ])("?nowy=silownia w przyszłości (%s) otwiera okno planu i czyści adres, bez wpisu", async (_n, date, start, data) => {
    const dane = tydzien();
    const { rerender } = widok(dane, { newGym: { date, start } });
    const okno = await screen.findByRole("dialog", { name: "Który trening?" });
    await userEvent.click(within(okno).getByRole("radio", { name: /^Push/ }));
    expect(within(okno).getByRole("textbox", { name: "Od" })).toHaveValue(start);
    expect(within(okno).getByRole("radio", { name: data })).toBeChecked();
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    rerender(<SportView data={dane} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Kiedy?" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
  });

  it("?bieg= otwiera ten bieg, a zamknięcie czyści adres i zostawia miesiąc", async () => {
    widok(tydzien(), { runId: "a1000000-0000-4000-8000-000000000015" });
    expect(screen.getByRole("textbox", { name: "Dystans" })).toHaveValue("12");
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("?bieg= trwającego planu otwiera okno wyniku, a przyszłego edycję", () => {
    const { unmount } = widok(tydzien(), { runId: BIEG_DZIS });
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toBeInTheDocument();
    unmount();
    widok(tydzien(), { runId: DLUGI });
    expect(within(screen.getByRole("dialog", { name: "Edytuj bieg" })).getByRole("button", { name: "Data: sob. 21.11" })).toBeInTheDocument();
  });

  it("?nowy=bieg otwiera zapis z datą i godziną z adresu, a w przyszłości planowanie", async () => {
    const { unmount } = widok(tydzien(), { newRun: { date: "2026-11-12", start: "07:30" } });
    await userEvent.type(screen.getByRole("textbox", { name: "Dystans" }), "8");
    await userEvent.type(screen.getByRole("textbox", { name: "Czas" }), "45:52");
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("radio", { name: /^czw\. 12\.11/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Start" })).toHaveValue("07:30");
    unmount();
    widok(tydzien(), { newRun: { date: "2026-11-20", start: "07:30" } });
    expect(await screen.findByRole("dialog", { name: "Jaki bieg?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("radio", { name: /^pt\. 20\.11/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Od" })).toHaveValue("07:30");
  });

  it("wybrany w adresie otwiera dymek w widoku Kalendarz", async () => {
    const dane = tydzien();
    const { rerender } = widok(dane);
    rerender(<SportView data={{ ...dane }} selectedKey={`s:${SESSION_PUSH}`} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Kalendarz" })).toBeChecked();
    // Adres jest czyszczony od razu, a dymek zostaje, gdy przyjdą dane bez `wybrany`
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    rerender(<SportView data={{ ...dane }} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();
  });

  it("zamknięcie dymka z adresu linkiem albo akcją nie zastępuje ich nawigacji", async () => {
    widok(tydzien(), { selectedKey: `s:${BIEG_DZIS}` });
    m.replace.mockClear();
    const link = screen.getByRole("link", { name: "Następny miesiąc" });
    link.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(m.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /^Spokojny, 17 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Spokojny" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toBeInTheDocument();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it("wybrany z innego miesiąca przechodzi do miesiąca treningu", () => {
    widok({ ...tydzien(), month: "2026-10" }, { selectedKey: `s:${SESSION_PUSH}` });
    expect(m.replace).toHaveBeenCalledWith(`/sport?miesiac=2026-11&wybrany=s:${SESSION_PUSH}`, { scroll: false });
    expect(m.replace).toHaveBeenCalledTimes(1);
  });
});

describe("historia", () => {
  const historia = () => screen.getByRole("region", { name: /Treningi/ });
  const wiersz = (nazwa: RegExp) => within(historia()).queryByRole("row", { name: nazwa });
  const klik = (el: HTMLElement) => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(el);
  const przycisk = (nazwa: RegExp | string) => within(historia()).getByRole("button", { name: nazwa });

  it("usunięcie z tabeli i Cofnij przywraca wiersz, serwer niewołany", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    widok();
    await klik(przycisk(/^Usuń: Interwały/));
    expect(wiersz(/Interwały/)).toBeNull();
    await cofnij();
    expect(wiersz(/Interwały/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
  });

  it("usunięcie zaznaczonych cofa wszystkie naraz", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const dane = tydzien();
    const push = dane.items.find((i) => i.sessionId === null)!;
    dane.items = [...dane.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-05`, date: "2026-11-05" }];
    widok(dane);
    const zaznacz = async () => {
      await klik(within(historia()).getByRole("checkbox", { name: /^Zaznacz: Interwały/ }));
      await klik(within(historia()).getByRole("checkbox", { name: /^Zaznacz: Push, czw\. 5\.11/ }));
      await klik(przycisk("Usuń zaznaczone"));
    };
    await zaznacz();
    expect(m.toast).toHaveBeenCalledTimes(1);
    expect(ostatniToast()).toBe("Usunięto 2 treningi");
    expect(wiersz(/Interwały/)).toBeNull();
    await cofnij();
    expect(wiersz(/Interwały/)).toBeInTheDocument();
    expect(wiersz(/Push.*czw\. 05\.11/)).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).not.toHaveBeenCalled();
    // Bez „Cofnij” całość idzie jednym wywołaniem
    await zaznacz();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(m.deleteItems).toHaveBeenCalledTimes(1);
    expect(m.deleteItems).toHaveBeenCalledWith({
      sessionIds: ["a1000000-0000-4000-8000-000000000010"],
      occurrences: [{ templateId: TEMPLATE_PUSH, date: "2026-11-05" }],
    });
  });

  it("usunięcie siłowni chowa też jej rekord i przenosi fokus do historii", async () => {
    widok();
    const rekordy = screen.getByRole("region", { name: "Rekordy" });
    expect(within(rekordy).getByText(/Wyciskanie/i)).toHaveTextContent("84,5 kg");
    await userEvent.click(przycisk(/^Usuń: Push, czw\. 12\.11/));
    expect(within(rekordy).getByText(/Wyciskanie/i)).not.toHaveTextContent("84,5 kg");
    expect(historia()).toHaveFocus();
  });

  it("Otwórz przy niezrobionym dniu szablonu pokazuje dymek i nie tworzy wpisu", async () => {
    const dane = tydzien();
    const push = dane.items.find((i) => i.sessionId === null)!;
    dane.items = [...dane.items, { ...push, key: `t:${TEMPLATE_PUSH}:2026-11-05`, date: "2026-11-05" }];
    widok(dane);
    await userEvent.click(przycisk(/^Otwórz: Push, czw\. 5\.11/));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Przenieś na inny dzień" }));
    expect(screen.getByRole("dialog", { name: "Przenieś „Push”" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
    // Okno otwarte z kalendarza oddaje fokus temu treningowi
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(przycisk(/^Push, 5 listopada/)).toHaveFocus());
  });

  it("Otwórz: siłownia prowadzi do treningu, bieg otwiera swoje okno", async () => {
    widok();
    expect(within(historia()).getByRole("link", { name: /^Otwórz: Push, czw\. 12\.11/ })).toHaveAttribute("href", `/sport/trening/${SESSION_PUSH}`);
    await userEvent.click(przycisk(/^Otwórz: Interwały/));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("bieg=a1000000-0000-4000-8000-000000000010"), { scroll: false });
  });
});

describe("okna planu i wyniku", () => {
  it("powrót z edytora szablonu: okno planu z nowym szablonem i tym samym terminem, adres czysty", async () => {
    widok(tydzien(), { planBack: { date: "2026-11-20", start: "18:00", templateId: TEMPLATE_PUSH, itemKey: null } });
    const okno = within(await screen.findByRole("dialog", { name: "Kiedy?" }));
    expect(okno.getByRole("button", { name: "Zmień: Push" })).toBeInTheDocument();
    expect(okno.getByRole("radio", { name: /^pt\. 20\.11/ })).toBeChecked();
    expect(okno.getByRole("textbox", { name: "Od" })).toHaveValue("18:00");
    expect(m.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
  });

  it("P otwiera okno planu, ale nie w polu tekstowym, z modyfikatorem ani przy otwartym oknie", async () => {
    widok();
    const okno = () => screen.queryByRole("dialog", { name: "Co planujesz?" });
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "p");
    await userEvent.click(document.body);
    await userEvent.keyboard("{Control>}p{/Control}");
    expect(okno()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako niezrobiony" }));
    await userEvent.keyboard("p");
    expect(okno()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("p");
    expect(okno()).toBeInTheDocument();
  });

  it("Oznacz jako zrobiony przy trwającym biegu otwiera okno wyniku w tym trybie", async () => {
    widok();
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobiony" }));
    expect(screen.getByRole("dialog", { name: "Jaki wynik?" })).toHaveTextContent("oznacz jako zrobiony · krok 1 z 2");
  });

  it("Zapisz wynik przyszłego biegu otwiera okno z datą ustawioną na dziś, a edycja zostawia dzień planu", async () => {
    widok();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: /^Długi bieg, 21 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Długi bieg" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(within(screen.getByRole("dialog", { name: "Edytuj bieg" })).getByRole("button", { name: "Data: wt. 17.11" })).toBeInTheDocument();
  });

  it("Zapisz wynik przyszłego innego sportu ma datę ustawioną na dziś", async () => {
    const dane = tydzien();
    dane.items = [...dane.items, run("tenis", "2026-11-20", { kind: "other", runKind: null, title: "Tenis", planned: true, startMin: 1080 })];
    widok(dane);
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: /^Tenis, 20 listopada/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Tenis" })).getByRole("button", { name: "Zapisz wynik" }));
    expect(screen.getByRole("button", { name: "Data: wt. 17.11" })).toBeInTheDocument();
  });

  it("powrót z edytora przez Anuluj zostawia „Bez szablonu”", async () => {
    widok(tydzien(), { planBack: { date: "2026-11-20", start: "18:00", templateId: "pusty", itemKey: null } });
    expect(within(await screen.findByRole("dialog", { name: "Kiedy?" })).getByRole("button", { name: "Zmień: Bez szablonu" })).toBeInTheDocument();
  });

  it("Edytuj i Usuń trening usuwa wystąpienie z Cofnij", async () => {
    widok();
    await userEvent.click(within(screen.getByRole("region", { name: /Nadchodzące/ })).getByRole("button", { name: /^Edytuj: Push/ }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Edytuj trening" })).getByRole("button", { name: "Usuń trening" }));
    expect(within(karta()).queryByRole("button", { name: /^Push, czw\. 19\.11/ })).toBeNull();
    await cofnij();
    expect(kafelek(/^Push, czw\. 19\.11/)).toBeInTheDocument();
  });
});

describe("dodawanie", () => {
  it("menu: pusty trening i szablon otwierają wpis, bieg okno biegu", async () => {
    widok();
    const menu = () => userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: /pusty trening/ }));
    await waitFor(() => expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17" }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Push" }));
    await waitFor(() => expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17", templateId: TEMPLATE_PUSH }));
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: /^Bieg/ }));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg"), { scroll: false });
  });

  it("„+” w minionym dniu kalendarza zapisuje trening z tą datą", async () => {
    widok();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    const wybierz = async (rodzaj: string) => {
      await userEvent.click(screen.getByRole("button", { name: "Zapisz trening: 12 listopada" }));
      await userEvent.click(screen.getByRole("menuitem", { name: rodzaj }));
    };
    await wybierz("Siłownia");
    await waitFor(() => expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-12", start: expect.stringMatching(/^\d\d:\d\d$/) }));
    await wybierz("Bieg");
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg&data=2026-11-12"), { scroll: false });
    await wybierz("Inny sport");
    await userEvent.click(screen.getByRole("radio", { name: "Tenis" }));
    expect(screen.getByRole("radio", { name: /^czw\. 12\.11/ })).toBeChecked();
  });

  it("„+” w przyszłym dniu otwiera plan z tym dniem i nie tworzy wpisu", async () => {
    widok();
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    await userEvent.click(screen.getByRole("button", { name: "Zaplanuj trening: 25 listopada" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Siłownia" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Który trening?" })).getByRole("radio", { name: /^Push/ }));
    expect(screen.getByRole("button", { name: "Inny dzień: śr. 25.11" })).toBeInTheDocument();
    expect(m.openGymLog).not.toHaveBeenCalled();
  });
});

describe("nowe konto", () => {
  it("puste konto pokazuje start i otwiera okno biegu", async () => {
    widok(tydzien({ items: [], templates: [] }));
    expect(screen.getByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Odczyt tygodnia i miesiąca" })).toBeNull();
    expect(screen.getByRole("link", { name: /przygotuj szablony/ })).toHaveAttribute("href", "/sport/szablony");
    expect(screen.getByRole("link", { name: "Zmień cele" })).toHaveAttribute("href", "/ustawienia/ogolne");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz bieg" }));
    expect(m.push).toHaveBeenLastCalledWith(expect.stringContaining("nowy=bieg"), { scroll: false });
  });

  it("konto z samym szablonem pokazuje zwykły ekran", () => {
    widok(tydzien({ items: [] }));
    expect(screen.queryByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeNull();
    expect(screen.getByRole("region", { name: "Odczyt tygodnia i miesiąca" })).toBeInTheDocument();
  });

  it("niedokończony wpis też oznacza, że to nie nowe konto", () => {
    widok(tydzien({ items: [], templates: [], draft: { id: "szkic", title: "Push", date: "2026-11-17" } }));
    expect(screen.queryByRole("heading", { name: "Zacznij od pierwszego treningu" })).toBeNull();
  });
});

describe("Twój sport", () => {
  const pole = (id: string, date: string, zmiany: Partial<SportItem> = {}) =>
    run(id, date, { kind: "other", title: "Pole dance", runKind: null, distanceKm: null, durationMin: 60, startMin: 19 * 60, ...zmiany });
  // Bieg i siłownia wyłączone, jeden własny sport z celem 2 sesji: sesja zrobiona 12.11 (z notatką) i plan na czwartek
  function wlasny(): SportData {
    const dane = tydzien();
    dane.profile.tracked = { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } };
    dane.items = [
      ...dane.items,
      pole("a1000000-0000-4000-8000-000000000051", "2026-11-12", { durationS: 3600, difficulty: 7, note: "Pierwszy raz bez pomocy." }),
      pole("a1000000-0000-4000-8000-000000000052", "2026-11-19", { planned: true }),
    ];
    return dane;
  }

  it("bez biegu i siłowni w ustawieniach cel jest w sesjach i nie ma statystyk biegu", () => {
    widok(wlasny());
    expect(screen.getByRole("img", { name: "Pole dance: 0 z 2, w planie 1" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Statystyki biegu/ })).toBeNull();
    expect(screen.queryByRole("region", { name: /Czas wg sportu/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Twój sport: Pole dance" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zmień w Ustawieniach/ })).toHaveAttribute("href", "/ustawienia/ogolne");
    // Treningi biegu i siłowni nie wchodzą do tygodnia
    expect(within(karta()).queryByRole("button", { name: /^Spokojny/ })).toBeNull();
  });

  it("historia pokazuje domyślnie tylko ten sport, a „Wszystkie” przywraca resztę", async () => {
    widok(wlasny());
    const historia = screen.getByRole("region", { name: /Treningi/ });
    expect(within(historia).queryByRole("row", { name: /Interwały/ })).toBeNull();
    expect(within(historia).getByRole("row", { name: /Pole dance/ })).toBeInTheDocument();
    await userEvent.click(within(historia).getByRole("tab", { name: /^Wszystkie/ }));
    expect(within(historia).getByRole("row", { name: /Interwały/ })).toBeInTheDocument();
  });

  it("bieg do potwierdzenia wciąż trafia do karty Teraz, mimo że bieg nie jest śledzony", () => {
    const dane = wlasny();
    dane.items = [...dane.items.filter((i) => i.sessionId !== BIEG_DZIS), run("a1000000-0000-4000-8000-000000000054", "2026-11-17", { planned: true, distanceKm: 5, startMin: 8 * 60 })];
    widok(dane);
    expect(within(screen.getByRole("region", { name: "Teraz" })).getByRole("button", { name: "Oznacz jako zrobiony" })).toBeInTheDocument();
  });

  it("kilka śledzonych sportów: tydzień i historia mają wszystkie, cel tylko pierwszy", async () => {
    const dane = wlasny();
    dane.profile.tracked = { ...dane.profile.tracked!, joga: { on: true, goal: null } };
    dane.items = [...dane.items, pole("a1000000-0000-4000-8000-000000000053", "2026-11-18", { title: "Joga", planned: true })];
    widok(dane);
    expect(screen.getByRole("img", { name: "Pole dance: 0 z 2, w planie 1" })).toBeInTheDocument();
    expect(within(karta()).getByRole("button", { name: /^Joga, śr\. 18\.11/ })).toBeInTheDocument();
    const historia = screen.getByRole("region", { name: /Treningi/ });
    expect(within(historia).getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, ""))).toEqual(["Pole dance", "Joga", "Wszystkie"]);
    await userEvent.click(within(historia).getByRole("tab", { name: /^Joga/ }));
    expect(within(historia).queryByRole("row", { name: /Pole dance/ })).toBeNull();
  });

  it("Zaplanuj sesję otwiera okno planu z tym sportem", async () => {
    const dane = wlasny();
    dane.items = dane.items.filter((i) => i.date !== "2026-11-19" || i.kind !== "other");
    widok(dane);
    await userEvent.click(screen.getByRole("button", { name: "Zaplanuj sesję" }));
    const okno = screen.getByRole("dialog");
    expect(within(okno).getByRole("radio", { name: "Pole dance" })).toBeChecked();
  });
});
