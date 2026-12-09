import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { CalendarHeader } from "./calendar-header";

beforeEach(() => vi.clearAllMocks());

function wyrenderuj(over: Partial<Parameters<typeof CalendarHeader>[0]> = {}) {
  const onNewBlock = vi.fn();
  render(
    <CalendarHeader
      view="tydzien"
      date="2026-11-18"
      today="2026-11-17"
      weekStart="mon"
      onNewBlock={onNewBlock}
      {...over}
    />,
  );
  return { onNewBlock };
}

describe("CalendarHeader", () => {
  it("pokazuje tytuł miesiąca i plakietkę „tydz. N”", () => {
    wyrenderuj();
    const pasekWeb = screen
      .getByRole("heading", { level: 2, name: "Listopad 2026" })
      .closest("header")!;
    expect(within(pasekWeb).getByText("tydz. 47")).toBeInTheDocument();
  });

  it("strzałki i Dziś to linki zmieniające datę", () => {
    wyrenderuj();
    expect(
      screen.getByRole("link", { name: "Następny tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-25");
    expect(
      screen.getByRole("link", { name: "Poprzedni tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-11");
    expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=tydzien&data=2026-11-17",
    );
  });

  it("zakładki Dzień / Tydzień / Miesiąc / Agenda to linki z datą; aktualna ma aria-current", () => {
    wyrenderuj();
    const lista = screen.getByRole("tablist", { name: "Widok kalendarza" });
    const zakladki = within(lista).getAllByRole("tab");
    expect(zakladki.map((z) => z.textContent)).toEqual(["Dzień", "Tydzień", "Miesiąc", "Agenda"]);
    // Jedna zakładka „Dzień” (nazwa „Tydzień” zawiera „dzień”, więc w e2e potrzebne exact: true)
    expect(screen.getAllByRole("tab", { name: "Dzień" })).toHaveLength(1);
    expect(zakladki[0]).toHaveAttribute("href", "/kalendarz?widok=dzien&data=2026-11-18");
    expect(zakladki[3]).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-18");
    expect(zakladki[1]).toHaveAttribute("aria-current", "page");
    expect(zakladki[1]).toHaveAttribute("aria-selected", "true");
    expect(zakladki[0]).not.toHaveAttribute("aria-current");
    // Bez paneli zakładek: aria-controls nie wskazuje nieistniejącego elementu
    expect(zakladki[0]).not.toHaveAttribute("aria-controls");
  });

  it("Agenda: zakładka aktualna, strzałki i Dziś zostają w agendzie", () => {
    wyrenderuj({ agenda: true });
    const lista = screen.getByRole("tablist", { name: "Widok kalendarza" });
    expect(within(lista).getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    expect(within(lista).getByRole("tab", { name: "Tydzień" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-17");
    // Strzałki przesuwają o 14 dni, tytuł to zakres 14 dni bez plakietki tygodnia
    expect(screen.getByRole("link", { name: "Następne 14 dni" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-12-02");
    expect(screen.getByRole("link", { name: "Poprzednie 14 dni" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-04");
    expect(screen.getByRole("heading", { level: 2, name: "18 lis – 1 gru 2026" })).toBeInTheDocument();
    expect(screen.queryByText(/^tydz\. /)).toBeNull();
  });

  it("Agenda na przełomie lat: rok przy obu datach", () => {
    wyrenderuj({ agenda: true, date: "2026-12-25" });
    expect(screen.getByRole("heading", { level: 2, name: "25 gru 2026 – 7 sty 2027" })).toBeInTheDocument();
  });

  it("widok dnia: ten sam tytuł miesiąca i strzałki o dzień", () => {
    wyrenderuj({ view: "dzien", date: "2026-11-17" });
    expect(
      screen.getByRole("heading", { level: 2, name: "Listopad 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Następny dzień" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=dzien&data=2026-11-18",
    );
  });

  it("pasek górny: okruszki „Kalendarz”, „Szukaj w kalendarzu” z zakresem bloków i „Nowy blok”", async () => {
    const zdarzenia: unknown[] = [];
    const sluchacz = (e: Event) => {
      e.preventDefault();
      zdarzenia.push((e as CustomEvent).detail);
    };
    window.addEventListener("rhytm:szukaj", sluchacz);
    const { onNewBlock } = wyrenderuj();
    expect(screen.getByRole("heading", { level: 1, name: "Kalendarz" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ustawienia kalendarza" })).toBeNull();
    expect(screen.queryByRole("button", { name: /panel kalendarza/ })).toBeNull();
    // Telefon w tygodniu: bez „Kategorie” (jak w makiecie)
    expect(screen.queryByRole("button", { name: /Kategorie/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Szukaj w kalendarzu/ }));
    expect(zdarzenia).toEqual([{ zakres: "cal" }]);
    window.removeEventListener("rhytm:szukaj", sluchacz);
    await userEvent.click(screen.getByRole("button", { name: "Nowy blok" }));
    expect(onNewBlock).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button", { name: "Nowy wpis" })).toHaveLength(1);
  });

  it("tydzień od niedzieli: plakietka i strzałki", () => {
    wyrenderuj({ weekStart: "sun" }); // 15–21.11, środa 18.11 w tygodniu 47
    const pasekWeb = screen
      .getByRole("heading", { level: 2, name: "Listopad 2026" })
      .closest("header")!;
    expect(within(pasekWeb).getByText("tydz. 47")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Następny tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-25");
  });

  it("chipy warstw „Treningi” i „Odnowienia” to przełączniki ze stanem", async () => {
    const onToggleSport = vi.fn();
    const onToggleRenewals = vi.fn();
    wyrenderuj({ showSport: true, showRenewals: false, onToggleSport, onToggleRenewals });
    const treningi = screen.getByRole("switch", { name: "Treningi" });
    const odnowienia = screen.getByRole("switch", { name: "Odnowienia" });
    expect(treningi).toHaveAttribute("aria-checked", "true");
    expect(odnowienia).toHaveAttribute("aria-checked", "false");
    await userEvent.click(treningi);
    expect(onToggleSport).toHaveBeenCalledTimes(1);
    // Klik w napis chipa też przełącza
    await userEvent.click(screen.getByText("Odnowienia"));
    expect(onToggleRenewals).toHaveBeenCalledTimes(1);
  });

  it("telefon: segment to linki z aria-current przy aktualnym widoku; dzień bez strzałek", () => {
    wyrenderuj({ mobileView: "dzien" });
    const nawigacja = screen.getByRole("navigation", {
      name: "Widok kalendarza",
    });
    expect(
      within(nawigacja).getByRole("link", { name: "Dzień" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nawigacja).getByRole("link", { name: "Tydzień" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(nawigacja).getByRole("link", { name: "Miesiąc" }),
    ).toHaveAttribute("href", "/kalendarz?widok=miesiac&data=2026-11-18");
    expect(
      screen.queryByRole("button", { name: "Następny dzień" }),
    ).not.toBeInTheDocument();
    // Dzień: nazwa miesiąca i pod nią „rok · tydzień N” (MNCalendarDay)
    expect(screen.getByRole("heading", { level: 2, name: "Listopad" })).toBeInTheDocument();
    expect(screen.getByText("2026 · tydzień 47")).toBeInTheDocument();
    // Telefon: „Szukaj” to link do /szukaj, a „Kategorie” otwiera okno
    expect(screen.getByRole("link", { name: "Szukaj" })).toHaveAttribute(
      "href",
      "/szukaj",
    );
    expect(screen.getByRole("button", { name: "Kategorie" })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
  });

  it("telefon: tydzień ma etykietę, zakres dni, Szukaj, Nowy blok i strzałki", async () => {
    const { onNewBlock } = wyrenderuj({ mobileView: "tydzien" });
    expect(screen.getByText("2026 · tydzień 47")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "16–22 listopada" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Szukaj" })).toHaveAttribute(
      "href",
      "/szukaj",
    );
    await userEvent.click(screen.getByRole("button", { name: "Nowy wpis" }));
    expect(onNewBlock).toHaveBeenCalledTimes(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Następny tydzień" }),
    );
    expect(push).toHaveBeenCalledWith(
      "/kalendarz?widok=tydzien&data=2026-11-25",
    );
  });

  it("telefon: tydzień na przełomie miesięcy pokazuje oba miesiące", () => {
    wyrenderuj({ mobileView: "tydzien", date: "2026-12-02" });
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "30 listopada – 6 grudnia",
      }),
    ).toBeInTheDocument();
  });

  it("telefon: miesiąc ma etykietę roku, nazwę i strzałki bez Szukaj i Kategorii", async () => {
    wyrenderuj({ mobileView: "miesiac", view: "miesiac" });
    expect(
      screen.getByRole("heading", { level: 2, name: "Listopad" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Szukaj" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Poprzedni miesiąc" }),
    );
    expect(push).toHaveBeenCalledWith(
      "/kalendarz?widok=miesiac&data=2026-10-18",
    );
  });

  it("przy schowanym pasku nagłówek ma „Pokaż pasek boczny”, a zawsze dzwonek", () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <CalendarHeader
          view="tydzien"
          date="2026-11-18"
          today="2026-11-17"
          weekStart="mon"
          onNewBlock={vi.fn()}
        />
      </SidebarStateProvider>,
    );
    expect(
      screen.getByRole("button", { name: "Pokaż pasek boczny" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Powiadomienia/ }).length).toBeGreaterThan(0);
  });
});
