import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  push,
  replace,
  toastError,
  createGymSession,
  deleteSession,
  skipTemplateOccurrence,
  saveRun,
  saveSportView,
  deleteSportView,
  startSession,
  skipSession,
} = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  toastError: vi.fn(),
  createGymSession: vi.fn(),
  deleteSession: vi.fn(),
  skipTemplateOccurrence: vi.fn(),
  saveRun: vi.fn(),
  saveSportView: vi.fn(),
  deleteSportView: vi.fn(),
  startSession: vi.fn(),
  skipSession: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("./view-actions", () => ({ saveSportView, deleteSportView }));
vi.mock("./session-actions", () => ({ startSession, skipSession, rescheduleSession: vi.fn() }));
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

beforeEach(() => vi.clearAllMocks());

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
  await userEvent.click(screen.getByRole("button", { name: /^Bieg/ }));
}

describe("SportView", () => {
  it("nagłówek: Szablony, Kalendarz i Dodaj trening, strzałki miesiąca w kalendarzu", () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(screen.getByText("listopad 2026")).toBeInTheDocument();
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
    expect(screen.getByText("Zaplanowany, bez danych")).toBeInTheDocument();
  });

  it("zakładka „Bieg” chowa treningi siłowe w kalendarzu", async () => {
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(within(kalendarz()).getByRole("button", { name: "Push, czw 12.11" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(within(kalendarz()).queryByRole("button", { name: "Push, czw 12.11" })).not.toBeInTheDocument();
    expect(within(kalendarz()).queryByRole("button", { name: "Push, czw 19.11" })).not.toBeInTheDocument();
    // Σ tydz. liczy tylko widoczne treningi
    expect(screen.getByTestId("suma-2026-11-09")).toHaveTextContent("2 tr.");
  });

  it("lista: metryki, trzy karty, zakładki rodzaju z licznikami i tabela", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(screen.getByRole("list", { name: "Podsumowanie" })).toHaveTextContent("Ten tydzień");
    expect(screen.getByRole("heading", { name: "Cel tygodnia" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Następny trening" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rekordy" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Wszystkie/ })).toHaveAttribute("aria-selected", "true");
    const tabela = screen.getByRole("table");
    expect(within(tabela).getAllByText("Push").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(within(screen.getByRole("table")).queryByText("Push")).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("table")).getAllByRole("button", { name: "Długi bieg" })[0]);
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining("&bieg="), { scroll: false });
  });

  it("jedna karta podsumowania: kolumna celu, link do kalendarza, pięć liczb, następny trening i rekordy", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const karta = screen.getByRole("region", { name: "Podsumowanie sportu" });
    // Review Focus 1: 800-1100 px jedna kolumna bez poziomego przewijania
    expect(karta.className).toContain("grid-cols-[304px_minmax(0,1fr)]");
    expect(karta.className).toContain("max-[1100px]:grid-cols-1");
    const kolejnosc = [
      within(karta).getByRole("heading", { name: "Cel tygodnia" }),
      within(karta).getByRole("link", { name: "Zobacz plan tygodnia" }),
      within(karta).getByRole("list", { name: "Podsumowanie" }),
      within(karta).getByRole("heading", { name: "Następny trening" }),
      within(karta).getByRole("heading", { name: "Rekordy" }),
    ];
    for (let i = 1; i < kolejnosc.length; i++) {
      expect(kolejnosc[i - 1].compareDocumentPosition(kolejnosc[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(within(within(karta).getByRole("list", { name: "Podsumowanie" })).getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(within(karta).getByRole("link", { name: "Zobacz plan tygodnia" }));
    expect(screen.getByTestId("kalendarz-sportu")).toBeInTheDocument();
  });

  it("bez następnego treningu i bez rekordów karta pokazuje puste stany", () => {
    const dane = daneSportu();
    dane.items = dane.items.filter((i) => !i.planned);
    render(<SportView data={dane} selectedKey={null} newGym={null} />);
    const karta = screen.getByRole("region", { name: "Podsumowanie sportu" });
    expect(within(karta).getByText(/Brak zaplanowanych treningów/)).toBeInTheDocument();
    expect(within(karta).queryByRole("button", { name: "Rozpocznij" })).toBeNull();
    expect(within(karta).getAllByRole("listitem")).toHaveLength(5);
  });

  it("wiersze: zaplanowany z paskiem #a7c4ae, trwający z #1d4ed8, zrobiony bez paska", () => {
    const data = daneSportu();
    const i = data.items.findIndex((x) => x.planned && x.date === "2026-11-17");
    data.items[i] = { ...data.items[i], startedAt: "2026-11-17T16:00:00Z" };
    render(<SportView data={data} selectedKey={null} newGym={null} />);
    const wiersze = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(wiersze.filter((w) => w.className.includes("#1d4ed8"))).toHaveLength(1);
    expect(wiersze.filter((w) => w.className.includes("#a7c4ae")).length).toBeGreaterThan(0);
    expect(wiersze.filter((w) => !/#1d4ed8|#a7c4ae/.test(w.className)).length).toBeGreaterThan(0);
  });

  it("szukanie zawęża tabelę, a zakładka widoku „Ten tydzień” liczy wiersze", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "pull");
    const tabela = screen.getByRole("table");
    expect(within(tabela).queryByText("Push")).not.toBeInTheDocument();
    expect(within(tabela).getAllByText("Pull").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /^Ten tydzień/ })).toBeInTheDocument();
  });

  it("zmiana zakładki widoku zachowuje wpisane szukanie", async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    const pole = screen.getByRole("textbox", { name: "Szukaj treningów" });
    await userEvent.type(pole, "pull");
    await userEvent.click(screen.getByRole("button", { name: /^Ten tydzień/ }));
    expect(pole).toHaveValue("pull");
  });

  it("Nowy widok zapisuje szukanie jako zakładkę, a usunięcie ją zdejmuje", async () => {
    saveSportView.mockResolvedValue({ ok: true, id: "w1" });
    deleteSportView.mockResolvedValue({ ok: true });
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "pull");
    await userEvent.click(screen.getByRole("button", { name: /Nowy widok/ }));
    await userEvent.type(screen.getByLabelText("Nazwa widoku"), "Moje pull");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz widok" }));
    expect(saveSportView).toHaveBeenCalledWith({ name: "Moje pull", filter: expect.objectContaining({ query: "pull" }) });
    expect(await screen.findByRole("button", { name: /^Moje pull/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Menu widoku Moje pull" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń widok" }));
    expect(deleteSportView).toHaveBeenCalledWith("w1");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Moje pull/ })).toBeNull());
  });

  it("„Pomiń” w tabeli pomija zaplanowany trening z szablonu", async () => {
    skipTemplateOccurrence.mockResolvedValue({ ok: true });
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(within(screen.getByRole("table")).getAllByRole("button", { name: "Pomiń: Push" })[0]);
    expect(skipTemplateOccurrence).toHaveBeenCalledWith(SZABLON_PUSH, expect.stringMatching(/^2026-/));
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
    expect(chip).toHaveAttribute("aria-pressed", "true");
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

  it("„Usuń” → „Usunąć trening?” → akcja", async () => {
    deleteSession.mockResolvedValue({ ok: true });
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={`s:${SESJA_PUSH}`}
        newGym={null}
      />,
    );
    const dymek = screen.getByRole("dialog", { name: "Push" });
    await userEvent.click(within(dymek).getByRole("button", { name: "Usuń" }));
    const okno = screen.getByRole("alertdialog");
    expect(okno).toHaveTextContent("Usunąć trening?");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń" }));
    expect(deleteSession).toHaveBeenCalledWith(SESJA_PUSH);
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("dialog", { name: "Push" }),
    ).not.toBeInTheDocument();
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
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Rozpocznij" }));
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
    await userEvent.click(within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", { name: "Rozpocznij" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Nie znaleziono szablonu."),
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("„Dodaj aktywność” → szablon otwiera okno planowania; „Rozpocznij teraz” startuje trening", async () => {
    createGymSession.mockResolvedValue({ ok: true, id: "pusta" });
    renderuj(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj trening" }));
    await userEvent.click(screen.getByRole("button", { name: /pusty trening/i }));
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

  it("Anuluj w potwierdzeniu usunięcia zostawia dymek, Esc zamyka tylko potwierdzenie", async () => {
    renderuj(
      <SportView
        data={daneSportu()}
        selectedKey={`s:${SESJA_PUSH}`}
        newGym={null}
      />,
    );
    const dymek = screen.getByRole("dialog", { name: "Push" });
    await userEvent.click(within(dymek).getByRole("button", { name: "Usuń" }));
    const okno = screen.getByRole("alertdialog");
    await userEvent.click(within(okno).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Push" })).getByRole("button", {
        name: "Usuń",
      }),
    );
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Push" })).toBeInTheDocument();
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
