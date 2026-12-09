import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  push,
  replace,
  toastError,
  toastFn,
  createGymSession,
  deleteSession,
  skipTemplateOccurrence,
  saveRun,
  startSession,
  skipSession,
  restoreSession,
  toastSuccess,
  zegar,
} = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  toastError: vi.fn(),
  toastFn: vi.fn(),
  createGymSession: vi.fn(),
  deleteSession: vi.fn(),
  skipTemplateOccurrence: vi.fn(),
  saveRun: vi.fn(),
  startSession: vi.fn(),
  skipSession: vi.fn(),
  restoreSession: vi.fn(),
  toastSuccess: vi.fn(),
  // Minuty doby „teraz” (strefa profilu); 10:00 — nic nie trwa
  zegar: { min: 600 },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(toastFn, { error: toastError, success: toastSuccess, dismiss: vi.fn() }) }));
vi.mock("./session-actions", () => ({ startSession, skipSession, restoreSession, rescheduleSession: vi.fn() }));
vi.mock("@/features/calendar/load-calendar", async (oryginal) => ({
  ...(await oryginal<typeof import("@/features/calendar/load-calendar")>()),
  minutesNow: () => zegar.min,
}));
vi.mock("./actions", () => ({
  createGymSession,
  deleteSession,
  skipTemplateOccurrence,
  saveRun,
}));

// Drzewo telefonu (w DOM obok webu) ma własne testy (sport-view-mobile.test.tsx); tu sprawdzamy web
vi.mock("./mobile/m-sport", () => ({ MSport: () => null }));

import { bieg, daneSportu, SESJA_PUSH, SZABLON_PUSH } from "./sport-test-data";
import { SportView } from "./sport-view";

beforeEach(() => {
  vi.clearAllMocks();
  zegar.min = 600;
});

const kalendarz = () => screen.getByTestId("kalendarz-sportu");

// Kalendarz i dymki są w widoku „Kalendarz”
function renderuj(ui: Parameters<typeof render>[0]) {
  const wynik = render(ui);
  fireEvent.click(screen.getByRole("radio", { name: "Kalendarz", hidden: true }));
  return wynik;
}
// „Bieg” z menu „Dodaj trening”
async function nowyBieg() {
  await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
  await userEvent.click(screen.getByRole("menuitem", { name: /^Bieg/ }));
}

describe("SportView", () => {
  it("nagłówek: Szablony, Kalendarz i Dodaj trening, strzałki miesiąca w kalendarzu", () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(screen.getByText("listopad 2026")).toBeInTheDocument();
    // Strzałki miesiąca tylko w widoku „Kalendarz”
    expect(screen.getByRole("link", { name: "Poprzedni" })).toHaveAttribute("href", "/sport?miesiac=2026-10");
    expect(screen.getByRole("link", { name: "Następny" })).toHaveAttribute("href", "/sport?miesiac=2026-12");
    expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("href", "/sport?miesiac=2026-11");
    // „Szablony” przed „Dodaj trening”
    const szablony = screen.getByRole("link", { name: "Szablony" });
    expect(szablony).toHaveAttribute("href", "/sport/szablony");
    expect(
      szablony.compareDocumentPosition(screen.getByRole("button", { name: "Dodaj trening" })) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Widok" })).toBeInTheDocument();
    expect(screen.getByText("Kolumna „Tydzień” sumuje kilometry biegu.")).toBeInTheDocument();
  });

  it("zakładka „Bieg” chowa treningi siłowe w kalendarzu", async () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(within(kalendarz()).getByRole("button", { name: "Push, czw 12.11" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(within(kalendarz()).queryByRole("button", { name: "Push, czw 12.11" })).not.toBeInTheDocument();
    expect(within(kalendarz()).queryByRole("button", { name: "Push, czw 19.11" })).not.toBeInTheDocument();
    // „Tydzień” liczy tylko widoczne treningi
    expect(screen.getByTestId("tydzien-2026-11-09")).toHaveTextContent("2 treningi");
  });

  it("lista: karta celu, cztery karty liczb, prawa kolumna, zakładki rodzaju z licznikami i tabela", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("heading", { name: "Sport", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan w Kalendarzu" })).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-17");
    const cel = screen.getByRole("region", { name: /biegniesz|Bieg zapisany|Cel tygodnia/ });
    expect(within(cel).getByText("cel tygodnia")).toBeInTheDocument();
    expect(within(cel).getByRole("progressbar", { name: /^Bieg: 0 z 25 km/ })).toBeInTheDocument();
    expect(within(cel).getAllByRole("listitem")).toHaveLength(7);
    for (const nazwa of ["Bieg w listopadzie", "Objętość siłowni", "Treningi zrobione", "Czas wg sportu", "Tempo biegu", "Nadchodzące"]) {
      expect(screen.getByRole("region", { name: nazwa })).toBeInTheDocument();
    }
    // Karta liczb i karta prawej kolumny
    expect(screen.getAllByRole("region", { name: "Rekordy" })).toHaveLength(2);
    expect(screen.getByRole("region", { name: "Następny trening" })).toHaveTextContent("wt. 17.11");
    // Zakładki z licznikami bez planów: 5 zrobionych (3 biegi, 2 siłownie)
    expect(screen.getByRole("tab", { name: /^Wszystkie/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /^Wszystkie/ })).toHaveTextContent("Wszystkie5");
    expect(screen.getByRole("tab", { name: /^Inne sporty/ })).toHaveTextContent("0");
    expect(screen.queryByRole("tab", { name: /Zaplanowane/ })).not.toBeInTheDocument();
    const tabela = screen.getByRole("table");
    expect(within(tabela).getAllByText("Push").length).toBe(1);
    expect(screen.getByText("5 treningów w historii · listopad 2026")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(within(screen.getByRole("table")).queryByText("Push")).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Otwórz: Długi bieg" }));
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining("&bieg="), { scroll: false });
  });

  it("karta celu: trwający trening otwiera okno biegu, pozostałe pokazują toast z dniem", async () => {
    const data = daneSportu();
    const i = data.items.findIndex((x) => x.planned && x.date === "2026-11-17");
    data.items[i] = { ...data.items[i], startedAt: "2026-11-17T16:00:00Z" };
    render(<SportView data={data} selectedKey={null} newGym={null} />);
    const tydzien = screen.getByRole("list", { name: "Treningi w tym tygodniu" });
    await userEvent.click(within(tydzien).getByRole("button", { name: /Push/ }));
    expect(toastFn).toHaveBeenCalledWith("„Push” · czw. 19.11");
    await userEvent.click(within(tydzien).getByRole("button", { name: /Spokojny/ }));
    expect(push).toHaveBeenLastCalledWith("/sport?miesiac=2026-11&bieg=a1000000-0000-4000-8000-000000000017", { scroll: false });
  });

  it("„Szukaj treningów” otwiera ⌘K z zakresem Sport", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const zakresy: unknown[] = [];
    const sluchacz = (e: Event) => {
      e.preventDefault();
      zakresy.push((e as CustomEvent).detail.zakres);
    };
    window.addEventListener("rhytm:szukaj", sluchacz);
    await userEvent.click(screen.getByRole("button", { name: /Szukaj treningów/ }));
    window.removeEventListener("rhytm:szukaj", sluchacz);
    expect(zakresy).toEqual(["sport"]);
  });

  it("skrót P otwiera „Zaplanuj trening”, ale nie w polu tekstowym", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(screen.getByRole("textbox", { name: "Szukaj treningów" }));
    await userEvent.keyboard("p");
    expect(screen.queryByRole("dialog", { name: "Zaplanuj trening na siłowni" })).not.toBeInTheDocument();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("p");
    expect(screen.getByRole("dialog", { name: "Zaplanuj trening na siłowni" })).toBeInTheDocument();
  });

  it("bez planu prawa kolumna: bez „Następnego treningu”, puste „Nadchodzące”", () => {
    const dane = daneSportu();
    dane.items = dane.items.filter((i) => !i.planned);
    render(<SportView data={dane} selectedKey={null} newGym={null} />);
    const kolumna = screen.getByRole("complementary", { name: "Plan i rekordy" });
    expect(within(kolumna).queryByRole("heading", { name: "Następny trening" })).toBeNull();
    expect(within(kolumna).getByText("Nic więcej w tym tygodniu. Zaplanuj trening z menu „Dodaj trening”.")).toBeInTheDocument();
  });

  it("„Teraz”: trwający bieg z planem i postępem; „Zapisz wynik” otwiera okno biegu", async () => {
    zegar.min = 16 * 60 + 20;
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const teraz = await screen.findByRole("region", { name: "Teraz" });
    expect(teraz).toHaveTextContent("trwa · do 17:00");
    expect(teraz).toHaveTextContent("16:00–17:00 · plan 10 km w tempie 6:00");
    expect(within(teraz).getByRole("progressbar", { name: "Minęło 20 z 60 minut" })).toBeInTheDocument();
    expect(teraz).toHaveTextContent("20 min za Tobą");
    expect(teraz).toHaveTextContent("40 min zostało");
    await userEvent.click(within(teraz).getByRole("button", { name: "Zapisz wynik" }));
    expect(push).toHaveBeenLastCalledWith("/sport?miesiac=2026-11&bieg=a1000000-0000-4000-8000-000000000017", { scroll: false });
  });

  it("„Dziś zrobione” po zapisanym treningu zamiast „Następnego treningu”", () => {
    const dane = daneSportu();
    dane.items = [
      ...dane.items.filter((i) => i.date !== "2026-11-17"),
      bieg("a1000000-0000-4000-8000-000000000099", "2026-11-17", { title: "Bieg 10 km", distanceKm: 10, durationS: 3300, difficulty: 6 }),
    ];
    render(<SportView data={dane} selectedKey={null} newGym={null} />);
    const karta = screen.getByRole("region", { name: "Dziś zrobione" });
    expect(karta).toHaveTextContent("zapisano");
    expect(karta).toHaveTextContent("10,0 km · 5:30 /km · 55:00 · trudność 6/10");
    expect(screen.queryByRole("region", { name: "Następny trening" })).toBeNull();
  });

  it("„Nadchodzące”: „Pomiń” pomija z toastem i „Cofnij” przywraca plan", async () => {
    skipTemplateOccurrence.mockResolvedValue({ ok: true });
    restoreSession.mockResolvedValue({ ok: true });
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const lista = screen.getByRole("list", { name: "Nadchodzące treningi" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    expect(lista).toHaveTextContent("Bieg · plan 10 km");
    await userEvent.click(within(lista).getByRole("button", { name: "Pomiń: Push" }));
    expect(skipTemplateOccurrence).toHaveBeenCalledWith(SZABLON_PUSH, "2026-11-19");
    expect(toastSuccess).toHaveBeenCalledWith("Pominięto „Push” · czw. 19.11", expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }));
    toastSuccess.mock.calls[0][1].action.onClick();
    expect(restoreSession).toHaveBeenCalledWith({ sessionId: null, templateId: SZABLON_PUSH, date: "2026-11-19" });
  });

  it("„Tempo biegu”: „Spokojne” pomija interwały; opis wykresu z tempami", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const tempo = screen.getByRole("region", { name: "Tempo biegu" });
    expect(within(tempo).getByRole("img", { name: "Tempo biegów, listopad: 10.11 5:18, 15.11 5:51, 29.11 6:02" })).toBeInTheDocument();
    await userEvent.click(within(tempo).getByRole("radio", { name: "Spokojne" }));
    expect(within(tempo).getByRole("img", { name: "Tempo biegów, listopad: 15.11 5:51, 29.11 6:02" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Czas wg sportu" })).getByRole("img", { name: /^Czas wg sportu, listopad: / })).toBeInTheDocument();
  });

  it("„Twój sport”: karta zamiast wykresów i „Następny trening” zamiast „Teraz”", () => {
    zegar.min = 18 * 60 + 30;
    const dane = daneSportu();
    dane.profile = { ...dane.profile, tracked: { run: { on: false, goal: null }, gym: { on: false, goal: null }, "pole dance": { on: true, goal: 2 } } };
    dane.items = [
      ...dane.items,
      { ...bieg("a1000000-0000-4000-8000-000000000098", "2026-11-12"), kind: "other", title: "Pole dance", runKind: null, color: "#be185d", durationS: 3600, difficulty: 6 },
      { ...bieg("a1000000-0000-4000-8000-000000000097", "2026-11-17"), kind: "other", title: "Pole dance", runKind: null, color: "#be185d", planned: true, startMin: 19 * 60 },
    ];
    render(<SportView data={dane} selectedKey={null} newGym={null} />);
    const karta = screen.getByRole("region", { name: "Twój sport: Pole dance" });
    expect(within(karta).getByRole("link", { name: "Zmień w Ustawieniach → Twój sport" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(karta).toHaveTextContent("Śr. sesja");
    expect(screen.queryByRole("region", { name: "Tempo biegu" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Teraz" })).toBeNull();
    expect(screen.getByRole("region", { name: "Następny trening" })).toHaveTextContent("Pole dance");
  });

  it("tabela bez planów; trwający trening (zegar w bloku) z zielonym paskiem i „Trwa, do …”", () => {
    zegar.min = 16 * 60 + 20;
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const wiersze = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(wiersze).toHaveLength(6);
    const trwa = wiersze.filter((w) => w.className.includes("#3f7350"));
    expect(trwa).toHaveLength(1);
    expect(trwa[0]).toHaveTextContent("Trwa, do 17:00");
  });

  it("filtr stanu „Zrobione” obejmuje „Trwa”; „Wyczyść” zeruje filtry, szukanie i zakładkę", async () => {
    zegar.min = 16 * 60 + 20;
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    await userEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const okno = screen.getByRole("dialog", { name: "Filtry treningów" });
    await userEvent.click(within(okno).getByRole("button", { name: /^Zrobione/ }));
    expect(within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true })).toHaveLength(5);
    await userEvent.click(within(okno).getByRole("button", { name: /^Trwa/ }));
    await userEvent.click(within(okno).getByRole("button", { name: /^Zrobione/ }));
    expect(within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true })).toHaveLength(2);
    await userEvent.click(within(okno).getByRole("button", { name: "Wyczyść" }));
    expect(screen.getByRole("tab", { name: /^Wszystkie/, hidden: true })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true })).toHaveLength(7);
  });

  it("„Usuń” w tabeli: wiersz znika od razu, toast z „Cofnij”; „Usuń zaznaczone” — jeden toast", async () => {
    deleteSession.mockResolvedValue({ ok: true });
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const tabela = () => within(screen.getByRole("table"));
    await userEvent.click(tabela().getByRole("button", { name: "Usuń: Długi bieg" }));
    expect(tabela().queryByText("Długi bieg")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(toastFn).toHaveBeenLastCalledWith("Usunięto „Długi bieg”", expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }));
    expect(deleteSession).not.toHaveBeenCalled();
    // „Cofnij” przywraca wiersz bez akcji serwera
    act(() => toastFn.mock.lastCall![1].action.onClick());
    expect(tabela().getByText("Długi bieg")).toBeInTheDocument();

    await userEvent.click(tabela().getByRole("checkbox", { name: "Zaznacz: Długi bieg, 15.11" }));
    await userEvent.click(tabela().getByRole("checkbox", { name: "Zaznacz: Interwały, 10.11" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń zaznaczone" }));
    expect(toastFn).toHaveBeenLastCalledWith("Usunięto 2 treningi", expect.anything());
    expect(tabela().queryByText("Interwały")).not.toBeInTheDocument();
  });

  it("szukanie zawęża tabelę", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "pull");
    const tabela = screen.getByRole("table");
    expect(within(tabela).queryByText("Push")).not.toBeInTheDocument();
    expect(within(tabela).getAllByText("Pull").length).toBeGreaterThan(0);
  });

  it("„Pomiń” w dymku pomija zaplanowany trening z szablonu", async () => {
    skipTemplateOccurrence.mockResolvedValue({ ok: true });
    renderuj(<SportView data={daneSportu()} selectedKey={`t:${SZABLON_PUSH}:2026-11-19`} newGym={null} />);
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Pomiń" }));
    expect(skipTemplateOccurrence).toHaveBeenCalledWith(SZABLON_PUSH, "2026-11-19");
  });

  it("„Przywróć do planu” w dymku pominiętego woła restoreSession i pokazuje toast", async () => {
    restoreSession.mockResolvedValue({ ok: true });
    const data = daneSportu();
    const i = data.items.findIndex((x) => x.key === "s:a1000000-0000-4000-8000-000000000017");
    data.items[i] = { ...data.items[i], skippedAt: "2026-11-17T08:00:00Z" };
    renderuj(<SportView data={data} selectedKey={data.items[i].key} newGym={null} />);
    await userEvent.click(within(screen.getByRole("dialog", { name: "Spokojny" })).getByRole("button", { name: "Przywróć do planu" }));
    expect(restoreSession).toHaveBeenCalledWith({ sessionId: "a1000000-0000-4000-8000-000000000017", templateId: null, date: "2026-11-17" });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Przywrócono „Spokojny”"));
  });

  it("`?wybrany=` otwiera dymek", () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey="s:a1000000-0000-4000-8000-000000000015"
        newGym={null}
      />,
    );
    expect(
      screen.getByRole("dialog", { name: "Długi bieg" }),
    ).toBeInTheDocument();
  });

  it("klik w trening otwiera dymek, drugi klik i Esc zamykają", async () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const chip = screen.getByRole("button", { name: "Długi bieg, nd 15.11" });
    await userEvent.click(chip);
    expect(
      screen.getByRole("dialog", { name: "Długi bieg" }),
    ).toBeInTheDocument();
    expect(chip).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(chip);
    expect(
      screen.queryByRole("dialog", { name: "Długi bieg" }),
    ).not.toBeInTheDocument();
    await userEvent.click(chip);
    await userEvent.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Długi bieg" }),
    ).not.toBeInTheDocument();
  });

  it("„Usuń” w dymku → bez potwierdzenia, usunięcie po zniknięciu toastu", async () => {
    deleteSession.mockResolvedValue({ ok: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderuj(<SportView data={daneSportu()} selectedKey={`s:${SESJA_PUSH}`} newGym={null} />);
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Usuń" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Push" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Push, czw 12.11" })).not.toBeInTheDocument();
    expect(toastFn).toHaveBeenLastCalledWith("Usunięto „Push”", expect.anything());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(deleteSession).toHaveBeenCalledWith(SESJA_PUSH);
    vi.useRealTimers();
  });

  it("„Rozpocznij” z szablonu tworzy trening i przechodzi do niego", async () => {
    createGymSession.mockResolvedValue({ ok: true, id: "nowa-sesja" });
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={`t:${SZABLON_PUSH}:2026-11-19`}
        newGym={null}
      />,
    );
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zacznij trening" }));
    expect(createGymSession).toHaveBeenCalledWith({
      date: "2026-11-19",
      start: "15:00",
      templateId: SZABLON_PUSH,
    });
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/sport/trening/nowa-sesja"),
    );
  });

  it("błąd tworzenia treningu pokazuje toast", async () => {
    createGymSession.mockResolvedValue({
      ok: false,
      message: "Nie znaleziono szablonu.",
    });
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={`t:${SZABLON_PUSH}:2026-11-19`}
        newGym={null}
      />,
    );
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Zacznij trening" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Nie znaleziono szablonu."),
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("„Dodaj aktywność” → szablon otwiera okno planowania; „Rozpocznij teraz” startuje trening", async () => {
    createGymSession.mockResolvedValue({ ok: true, id: "pusta" });
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await userEvent.click(screen.getByRole("menuitem", { name: /pusty trening/i }));
    const okno = screen.getByRole("dialog", { name: "Zaplanuj trening na siłowni" });
    expect(createGymSession).not.toHaveBeenCalled();
    expect(within(okno).getByRole("radio", { name: /Pusty/ })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(within(okno).getAllByRole("button", { name: "Rozpocznij teraz" }).at(-1)!);
    expect(createGymSession).toHaveBeenCalledWith({
      date: "2026-11-17",
      start: expect.stringMatching(/^\d\d:(00|15|30|45)$/),
      templateId: undefined,
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/sport/trening/pusta"));
  });

  it("„Nowy bieg” i „Edytuj” ustawiają stan okna biegu w adresie", async () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey="s:a1000000-0000-4000-8000-000000000015"
        newGym={null}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Edytuj" }));
    expect(push).toHaveBeenLastCalledWith(
      "/sport?miesiac=2026-11&bieg=a1000000-0000-4000-8000-000000000015",
      { scroll: false },
    );
    await nowyBieg();
    expect(push).toHaveBeenLastCalledWith(
      expect.stringMatching(
        /^\/sport\?miesiac=2026-11&nowy=bieg&data=2026-11-17&godzina=\d\d:(00|15|30|45)$/,
      ),
      { scroll: false },
    );
  });

  it("?nowy=silownia tworzy pusty trening raz i przechodzi do niego", async () => {
    createGymSession.mockResolvedValue({ ok: true, id: "z-kalendarza" });
    const dane = daneSportu();
    const { rerender } = renderuj(
      <SportView
        data={dane}
        selectedKey={null}
        newGym={{ date: "2026-11-20", start: "18:30" }}
      />,
    );
    rerender(
      <SportView
        data={dane}
        selectedKey={null}
        newGym={{ date: "2026-11-20", start: "18:30" }}
      />,
    );
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/sport/trening/z-kalendarza"),
    );
    expect(createGymSession).toHaveBeenCalledTimes(1);
    expect(createGymSession).toHaveBeenCalledWith({
      date: "2026-11-20",
      start: "18:30",
    });
  });

  it("ten sam ?nowy=silownia po zniknięciu z adresu tworzy trening ponownie (Activity)", async () => {
    createGymSession.mockResolvedValue({ ok: true, id: "z-kalendarza" });
    const dane = daneSportu();
    const nowy = { date: "2026-11-20", start: "18:30" };
    const { rerender } = renderuj(
      <SportView data={dane} selectedKey={null} newGym={nowy} />,
    );
    await waitFor(() => expect(createGymSession).toHaveBeenCalledTimes(1));
    rerender(<SportView data={dane} selectedKey={null} newGym={null} />);
    rerender(<SportView data={dane} selectedKey={null} newGym={{ ...nowy }} />);
    await waitFor(() => expect(createGymSession).toHaveBeenCalledTimes(2));
  });

  it("nowe dane z innym miesiącem zamykają dymek", async () => {
    const dane = daneSportu();
    const { rerender } = renderuj(
      <SportView data={dane} selectedKey={null} newGym={null} />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Długi bieg, nd 15.11" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Długi bieg" }),
    ).toBeInTheDocument();
    rerender(
      <SportView
        data={{ ...dane, month: "2026-12" }}
        selectedKey={null}
        newGym={null}
      />,
    );
    expect(
      screen.queryByRole("dialog", { name: "Długi bieg" }),
    ).not.toBeInTheDocument();
  });

  it("nowe dane z tym samym `wybrany` otwierają dymek ponownie", async () => {
    const dane = daneSportu();
    const klucz = "s:a1000000-0000-4000-8000-000000000015";
    const { rerender } = renderuj(
      <SportView data={dane} selectedKey={klucz} newGym={null} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(
      screen.queryByRole("dialog", { name: "Długi bieg" }),
    ).not.toBeInTheDocument();
    rerender(
      <SportView data={{ ...dane }} selectedKey={klucz} newGym={null} />,
    );
    expect(
      screen.getByRole("dialog", { name: "Długi bieg" }),
    ).toBeInTheDocument();
  });

  it("zamknięcie dymka usuwa nieaktualny `?wybrany=` z adresu", async () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey="s:a1000000-0000-4000-8000-000000000015"
        newGym={null}
      />,
    );
    // Otwarty dymek zostaje, adres się nie zmienia
    expect(replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", {
      scroll: false,
    });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("?nowy=bieg otwiera okno nowego biegu z datą i godziną; zamknięcie czyści adres", async () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        newRun={{ date: "2026-11-20", start: "07:30" }}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Nowy bieg" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Data" })).toHaveTextContent(
      "20.11.2026",
    );
    expect(screen.getByRole("button", { name: "Start" })).toHaveTextContent(
      "07:30",
    );
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", {
      scroll: false,
    });
    expect(
      screen.queryByRole("dialog", { name: "Nowy bieg" }),
    ).not.toBeInTheDocument();
  });

  it("?bieg={id} otwiera okno edycji tego biegu", () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        runId="a1000000-0000-4000-8000-000000000015"
      />,
    );
    expect(screen.getByRole("dialog", { name: "Edytuj bieg" })).toBeVisible();
    expect(screen.getByLabelText("Dystans (km)")).toHaveValue("12,0");
  });

  it("?bieg= spoza wczytanych danych bierze bieg wczytany na serwerze", () => {
    const poza = bieg("a1000000-0000-4000-8000-000000000099", "2025-01-05", {
      distanceKm: 5,
      durationS: 1500,
    });
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        runId={poza.sessionId}
        runItem={poza}
      />,
    );
    expect(screen.getByLabelText("Dystans (km)")).toHaveValue("5,0");
  });

  it("„Nowy bieg” w nagłówku przechodzi na adres okna biegu", async () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await nowyBieg();
    expect(push).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\/sport\?miesiac=2026-11&nowy=bieg&data=2026-11-17&godzina=\d\d:\d\d$/,
      ),
      { scroll: false },
    );
  });

  it("zamknięcie okna `?bieg=` czyści bieg z adresu i zostawia miesiąc", async () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        runId="a1000000-0000-4000-8000-000000000015"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", {
      scroll: false,
    });
    expect(
      screen.queryByRole("dialog", { name: "Edytuj bieg" }),
    ).not.toBeInTheDocument();
  });
});
