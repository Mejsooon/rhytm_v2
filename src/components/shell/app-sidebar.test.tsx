import { act, createEvent, fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

let sciezka = "/dzis";
const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => sciezka,
  useRouter: () => ({ push, refresh, back: vi.fn(), replace: vi.fn() }),
}));
const { setHabitCheck, setHabitPinned, setHabitProgress } = vi.hoisted(() => ({
  setHabitCheck: vi.fn(),
  setHabitPinned: vi.fn(),
  setHabitProgress: vi.fn(),
}));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck, setHabitPinned, setHabitProgress }));
const { addModule, reorderPages, renamePage, setFavorite, movePage } = vi.hoisted(() => ({
  movePage: vi.fn(),
  addModule: vi.fn(),
  reorderPages: vi.fn(),
  renamePage: vi.fn(),
  setFavorite: vi.fn(),
}));
vi.mock("@/features/pages/actions", () => ({
  addModule,
  reorderPages,
  renamePage,
  setPageIcon: vi.fn(),
  setFavorite,
  movePage,
  deletePage: vi.fn(),
  restorePage: vi.fn(),
}));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
// Akcja wylogowania importuje next/headers — w testach zastępujemy ją atrapą
vi.mock("@/features/auth/actions", () => ({
  signOut: vi.fn(async () => undefined),
}));

vi.mock("@/features/notifications/inbox-actions", () => ({
  markRead: vi.fn(),
}));

import { AppSidebar } from "./app-sidebar";
import { SidebarStateProvider } from "./sidebar-state";
import type { PageSummary } from "@/features/pages/load-pages";

const uzytkownik = {
  displayName: "Mejson",
  email: "mejson@example.com",
  avatarUrl: null,
};

function strona(id: string, title: string, position: number, reszta: Partial<PageSummary> = {}): PageSummary {
  return {
    id,
    title,
    icon: "▦",
    favorite: false,
    hidden: false,
    templateKey: null,
    position,
    rowCount: 0,
    ...reszta,
  };
}

// shadcn Sidebar wymaga SidebarProvider: pasek renderujemy w naszym providerze (rozwinięty);
// testy szyny same zagnieżdżają provider ze stanem „schowany” — wewnętrzny wygrywa
function render(ui: React.ReactElement) {
  return rtlRender(ui, {
    wrapper: ({ children }) => <SidebarStateProvider initialCollapsed={false}>{children}</SidebarStateProvider>,
  });
}

// Kolejne elementy leżą w DOM w podanej kolejności
function poKolei(...elementy: Element[]) {
  for (let i = 1; i < elementy.length; i++) {
    expect(elementy[i - 1].compareDocumentPosition(elementy[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
}

describe("AppSidebar", () => {
  beforeEach(() => {
    sciezka = "/dzis";
    vi.clearAllMocks();
    addModule.mockResolvedValue({ ok: true, id: "nowa-id" });
    reorderPages.mockResolvedValue({ ok: true });
    renamePage.mockResolvedValue({ ok: true });
    setFavorite.mockResolvedValue({ ok: true });
    movePage.mockResolvedValue({ ok: true });
    setHabitCheck.mockResolvedValue({ ok: true });
    setHabitPinned.mockResolvedValue({ ok: true });
  });

  it("„Szukaj” z keycapem Ctrl K otwiera okno szukania", async () => {
    const otworz = vi.fn((e: Event) => e.preventDefault());
    window.addEventListener("rhytm:szukaj", otworz);
    render(<AppSidebar user={uzytkownik} />);
    const szukaj = screen.getByRole("button", { name: /Szukaj/ });
    expect(within(szukaj).getByText("Ctrl K").tagName).toBe("KBD");
    await userEvent.setup().click(szukaj);
    expect(otworz).toHaveBeenCalledOnce();
    window.removeEventListener("rhytm:szukaj", otworz);
  });

  it("NWSidebar: kolejność od logo do konta", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        plan="pro"
        pages={[strona("u", "Ulubiona", 0, { favorite: true }), strona("b", "Książki", 1)]}
        pinned={[{ id: "h1", name: "Woda 2 l", streak: 3, doneToday: false, scheduledToday: true }]}
        habits={[{ id: "h1", name: "Woda 2 l", pinned: true, doneToday: false, scheduledToday: true }]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Główna nawigacja" });
    expect(within(nav).queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(within(nav).queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    poKolei(
      within(nav).getByRole("img", { name: "rhytm" }),
      within(nav).getByRole("button", { name: /Szukaj/ }),
      within(nav).getByRole("link", { name: "Dziś" }),
      within(nav).getByRole("link", { name: "Kalendarz" }),
      within(nav).getByRole("link", { name: "Sport" }),
      within(nav).getByRole("link", { name: "Nawyki i sen" }),
      within(nav).getByText("Przypięte nawyki"),
      within(nav).getByRole("link", { name: /Woda 2 l/ }),
      within(nav).getByText("Ulubione"),
      within(nav).getByRole("link", { name: "Ulubiona" }),
      within(nav).getByText("Moduły"),
      within(nav).getByRole("button", { name: "Dodaj moduł" }),
      within(nav).getByRole("link", { name: "Pieniądze" }),
      within(nav).getByRole("link", { name: "Hasła" }),
      within(nav).getByRole("link", { name: "Nauka" }),
      within(nav).getByRole("link", { name: "Projekty" }),
      within(nav).getByRole("link", { name: "Podróże" }),
      within(nav).getByRole("link", { name: "Odżywianie" }),
      within(nav).getByRole("link", { name: "Książki" }),
      within(nav).getByRole("button", { name: "Pomoc i opinie" }),
      within(nav).getByRole("link", { name: "Ustawienia" }),
      within(nav).getByRole("link", { name: "Kosz" }),
      within(nav).getByRole("button", { name: /Mejson/ }),
    );
    expect(nav).toHaveClass("bg-white");
    // shadcn Sidebar (collapsible="icon") rozwinięty, szerokość 240 px z SidebarProvider
    const pasek = nav.closest("[data-slot=sidebar]")!;
    expect(pasek).toHaveAttribute("data-state", "expanded");
    expect(nav.closest<HTMLElement>("[data-slot=sidebar-wrapper]")!.style.getPropertyValue("--sidebar-width")).toBe("240px");
    expect(within(nav).getByRole("link", { name: "Dziś" })).toHaveAttribute("data-sidebar", "menu-button");
    // „Szukaj” w ramce .sb-search: 34 px, obramowanie #ececef
    expect(within(nav).getByRole("button", { name: /Szukaj/ })).toHaveClass("h-[34px]", "border", "border-[#ececef]");
    expect(within(nav).getByRole("link", { name: "Dziś" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Pieniądze" })).toHaveAttribute("href", "/pieniadze");
    expect(within(nav).getByRole("link", { name: "Hasła" })).toHaveAttribute("href", "/hasla");
    expect(within(nav).getByRole("link", { name: "Nauka" })).toHaveAttribute("href", "/nauka");
    expect(within(nav).getByRole("link", { name: "Projekty" })).toHaveAttribute("href", "/projekty");
    expect(within(nav).getByRole("link", { name: "Podróże" })).toHaveAttribute("href", "/podroze");
    expect(within(nav).getByRole("link", { name: "Odżywianie" })).toHaveAttribute("href", "/odzywianie");
    expect(within(nav).getByRole("link", { name: "Ustawienia" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(within(nav).getByRole("link", { name: "Kosz" })).toHaveAttribute("href", "/ustawienia/kosz");
  });

  it("bez „Nowa strona”, nagłówka „Strony” i pustej sekcji Ulubione", () => {
    render(<AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0)]} />);
    expect(screen.queryByText("Nowa strona")).toBeNull();
    expect(screen.queryByText("Strony")).toBeNull();
    expect(screen.queryByText("Ulubione")).toBeNull();
    expect(screen.queryByRole("link", { name: /strona/i })).toBeNull();
  });

  it("liczniki przy modułach; brak licznika, gdy go nie podano", () => {
    render(<AppSidebar user={uzytkownik} counts={{ kalendarz: 4, nawyki: "3/5", hasla: 10, nauka: 5, projekty: 8, podroze: 2, odzywianie: 6 }} />);
    expect(screen.getByRole("link", { name: "Kalendarz 4" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nawyki i sen 3/5" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hasła 10" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nauka 5" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projekty 8" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Podróże 2" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Odżywianie 6" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sport" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pieniądze" })).toBeInTheDocument();
  });

  it("aktywna pozycja to biała karta z aria-current; Kosz nie zaznacza Ustawień", () => {
    sciezka = "/kalendarz";
    const { rerender } = render(<AppSidebar user={uzytkownik} />);
    const kalendarz = screen.getByRole("link", { name: "Kalendarz" });
    expect(kalendarz).toHaveAttribute("aria-current", "page");
    expect(kalendarz).not.toHaveClass("hover:bg-sidebar-accent", "active:bg-sidebar-accent");
    expect(screen.getByRole("link", { name: "Dziś" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Dziś" })).not.toHaveAttribute("aria-current");

    sciezka = "/ustawienia/kosz";
    rerender(<AppSidebar user={uzytkownik} />);
    const kosz = screen.getByRole("link", { name: "Kosz" });
    expect(kosz).toHaveAttribute("aria-current", "page");
    expect(kosz).toHaveClass("text-[#b91c1c]", "active:text-[#b91c1c]");
    // Lista modułów przewija się, ale ma miejsce na pierścień aktywnej pozycji i fokus
    expect(kosz.closest("nav")!.querySelector("[data-slot=sidebar-content]")).toHaveClass("-mx-2", "px-2", "-mt-1", "pt-1");
    expect(screen.getByRole("link", { name: "Ustawienia" })).not.toHaveAttribute("aria-current");
  });

  it("ukryte moduły nie są widoczne w pasku", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[strona("a", "Alfa", 0), strona("b", "Ukryty", 1, { hidden: true, favorite: true })]}
      />,
    );
    expect(screen.getByRole("link", { name: "Alfa" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ukryty" })).toBeNull();
    expect(screen.queryByText("Ulubione")).toBeNull();
  });

  it("zdarzenie rhytm:dodaj-modul (z ⌘K) otwiera menu „+”", async () => {
    render(<AppSidebar user={uzytkownik} pages={[]} />);
    expect(screen.queryByRole("menu", { name: "Dostępne moduły" })).toBeNull();
    act(() => {
      window.dispatchEvent(new Event("rhytm:dodaj-modul"));
    });
    expect(await screen.findByRole("menu", { name: "Dostępne moduły" })).toBeInTheDocument();
  });

  it("„+” przy Moduły pokazuje brakujące i ukryte moduły z katalogu; wybór woła addModule i blokuje przycisk", async () => {
    const user = userEvent.setup();
    let zakoncz: (v: unknown) => void = () => {};
    addModule.mockReturnValue(new Promise((r) => (zakoncz = r)));
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[
          strona("w", "WWW", 1, { templateKey: "websites", hidden: true }),
        ]}
      />,
    );
    const plus = screen.getByRole("button", { name: "Dodaj moduł" });
    expect(plus).toHaveAttribute("aria-haspopup", "menu");
    await user.click(plus);
    const menu = screen.getByRole("menu", { name: "Dostępne moduły" });
    const pozycje = within(menu).getAllByRole("menuitem");
    expect(pozycje.map((p) => p.textContent)).toEqual(["Strony WWWStrony klientów, domeny i odnowienia"]);
    await user.click(pozycje[0]);
    expect(addModule).toHaveBeenCalledWith("websites");
    // W trakcie dodawania drugi wybór jest zablokowany (równoległe dodanie kończy się błędem zapisu)
    expect(plus).toBeDisabled();
    zakoncz({ ok: true, id: "w" });
    await waitFor(() => expect(plus).not.toBeDisabled());
    expect(screen.queryByRole("menu", { name: "Dostępne moduły" })).toBeNull();
  });

  it("„+” bez modułów do dodania: „Masz już wszystkie dostępne moduły.”", async () => {
    const user = userEvent.setup();
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[
          strona("w", "Strony WWW", 2, { templateKey: "websites" }),
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
    expect(screen.getByText("Masz już wszystkie dostępne moduły.")).toBeInTheDocument();
    expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
  });

  it("błąd dodania modułu: toast z komunikatem", async () => {
    addModule.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const user = userEvent.setup();
    render(<AppSidebar user={uzytkownik} />);
    await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
    await user.click(screen.getAllByRole("menuitem")[0]);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać."));
  });

  describe("przypięte nawyki", () => {
    const woda = { id: "h1", name: "Woda 2 l", streak: 9, doneToday: false, scheduledToday: true };
    const bieg = { id: "h2", name: "Bieganie", streak: 0, doneToday: true, scheduledToday: true };
    const spacer = { id: "h3", name: "Spacer", streak: 2, doneToday: false, scheduledToday: false };
    // lista „Przypnij nawyk” z samych przypiętych
    const nawyki = (...p: (typeof woda)[]) => p.map((h) => ({ id: h.id, name: h.name, pinned: true, doneToday: h.doneToday, scheduledToday: h.scheduledToday }));

    it("klik w checkbox wywołuje setHabitCheck(id, dziś, true) i toast z Cofnij; Cofnij odznacza", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={uzytkownik} pinned={[woda]} habits={nawyki(woda)} today="2026-12-03" />);
      expect(screen.getByRole("link", { name: "Woda 2 l" })).toHaveAttribute("href", "/nawyki/h1");
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" }));
      expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-12-03", true);
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      const [tekst, opcje] = toast.mock.calls[0];
      expect(tekst).toBe("„Woda 2 l” odhaczone");
      expect(opcje).toMatchObject({ duration: 6000, action: { label: "Cofnij" } });
      opcje.action.onClick();
      await waitFor(() => expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-12-03", false));
      expect(toast).toHaveBeenCalledOnce();
    });

    it("„Cofnij” odhaczenia z częściową ilością przywraca tę ilość, także po „Ponów”", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValue({ ok: true, removedQty: 1.5 });
      render(<AppSidebar user={uzytkownik} pinned={[woda]} habits={nawyki(woda)} today="2026-12-03" />);
      const pole = screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" });
      await user.click(pole);
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      setHabitProgress.mockResolvedValueOnce({ ok: false, message: "x" }).mockResolvedValue({ ok: true });
      act(() => toast.mock.calls[0][1].action.onClick());
      await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
      expect(pole).toBeChecked();
      await act(async () => toast.error.mock.calls[0][1].action.onClick());
      expect(setHabitProgress.mock.calls).toEqual([["h1", "2026-12-03", 1.5], ["h1", "2026-12-03", 1.5]]);
      expect(setHabitCheck).toHaveBeenCalledOnce();
      expect(pole).not.toBeChecked();
    });

    it("„Cofnij” odznaczenia pełnego nawyku ilościowego znów go odhacza, nawet gdy została po nim stara ilość", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValue({ ok: true, removedQty: 1.5 });
      render(<AppSidebar user={uzytkownik} pinned={[bieg]} habits={nawyki(bieg)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Bieganie" }));
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      await act(async () => toast.mock.calls[0][1].action.onClick());
      expect(setHabitCheck.mock.calls).toEqual([["h2", "2026-12-03", false], ["h2", "2026-12-03", true]]);
      expect(setHabitProgress).not.toHaveBeenCalled();
    });

    it("„Cofnij” odznaczenia oddaje zapisane minuty, także po „Ponów”", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValueOnce({ ok: true, removedMinutes: 45 }).mockResolvedValueOnce({ ok: false, message: "x" });
      render(<AppSidebar user={uzytkownik} pinned={[bieg]} habits={nawyki(bieg)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Bieganie" }));
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      await act(async () => toast.mock.calls[0][1].action.onClick());
      await act(async () => toast.error.mock.calls[0][1].action.onClick());
      expect(setHabitCheck.mock.calls).toEqual([["h2", "2026-12-03", false], ["h2", "2026-12-03", true, 45], ["h2", "2026-12-03", true, 45]]);
    });

    it("nawyk spoza planu: checkbox wyłączony", () => {
      render(<AppSidebar user={uzytkownik} pinned={[spacer]} habits={nawyki(spacer)} today="2026-12-03" />);
      expect(screen.getByRole("checkbox", { name: "Odhacz: Spacer" })).toBeDisabled();
    });

    it("licznik grupy pokazuje odhaczone/zaplanowane dziś", () => {
      render(<AppSidebar user={uzytkownik} pinned={[woda, bieg, spacer]} habits={nawyki(woda, bieg, spacer)} today="2026-12-03" />);
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("1/2");
    });

    it("bez nawyków: link „Dodaj pierwszy nawyk” do /nawyki, bez przycisku „Przypnij nawyk”", () => {
      render(<AppSidebar user={uzytkownik} today="2026-12-03" />);
      expect(screen.getByRole("link", { name: "Dodaj pierwszy nawyk" })).toHaveAttribute("href", "/nawyki");
      expect(screen.queryByRole("button", { name: "Przypnij nawyk" })).toBeNull();
    });

    const joga = { id: "h4", name: "Joga", pinned: false, doneToday: false, scheduledToday: true };
    const zrobionaDzis = { id: "h5", name: "Medytacja", pinned: false, doneToday: true, scheduledToday: true };
    const wodaNaLiscie = { id: "h1", name: "Woda 2 l", pinned: true, doneToday: false, scheduledToday: true };
    async function otworzListe(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole("button", { name: "Przypnij nawyk" }));
      return screen.findByRole("menu", { name: "Przypnij nawyk" });
    }

    it("przypięcie z listy dodaje nawyk do paska, błąd go cofa", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={uzytkownik} pinned={[woda]} habits={[wodaNaLiscie, joga]} today="2026-12-03" />);
      const lista = await otworzListe(user);
      const pozycjaJogi = within(lista).getByRole("menuitemcheckbox", { name: "Joga" });
      expect(pozycjaJogi).toHaveAttribute("aria-checked", "false");
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("0/1");

      await user.click(pozycjaJogi);
      expect(setHabitPinned).toHaveBeenCalledWith("h4", true);
      // zmiana widoczna od razu, lista zostaje otwarta, seria jeszcze nieznana
      expect(pozycjaJogi).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      expect(screen.getByLabelText("Seria: brak danych")).toHaveTextContent("–");
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("0/2");
      expect(lista).toBeInTheDocument();

      // błąd zapisu przywraca poprzednią wartość i pokazuje komunikat z akcji
      setHabitPinned.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
      await user.click(within(lista).getByRole("menuitemcheckbox", { name: "Woda 2 l" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać."));
      await waitFor(() =>
        expect(within(lista).getByRole("menuitemcheckbox", { name: "Woda 2 l" })).toHaveAttribute("aria-checked", "true"),
      );
      expect(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" })).toBeInTheDocument();
    });

    it("przypięcie nawyku już odhaczonego dziś: od razu odhaczony i w liczniku", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={uzytkownik} habits={[zrobionaDzis]} today="2026-12-03" />);
      const lista = await otworzListe(user);
      await user.click(within(lista).getByRole("menuitemcheckbox", { name: "Medytacja" }));
      expect(screen.getByRole("checkbox", { name: "Odhacz: Medytacja" })).toBeChecked();
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("1/1");
    });

    it("odświeżenie danych w trakcie zapisu nie zrzuca przypięcia", async () => {
      const user = userEvent.setup();
      let koniec!: (w: { ok: true }) => void;
      setHabitPinned.mockReturnValueOnce(new Promise((r) => (koniec = r)));
      const widok = (h: (typeof joga)[]) => <AppSidebar user={uzytkownik} habits={h} today="2026-12-03" />;
      const { rerender } = render(widok([joga]));
      const lista = await otworzListe(user);
      await user.click(within(lista).getByRole("menuitemcheckbox", { name: "Joga" }));
      // stare dane z serwera (nowa tablica, nadal nieprzypięty) w trakcie zapisu
      rerender(widok([{ ...joga }]));
      expect(within(lista).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      await act(async () => koniec({ ok: true }));
      // zapis skończony: przypięcie zostaje do świeżych danych, a te je potwierdzają
      expect(within(lista).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
      rerender(widok([{ ...joga, pinned: true }]));
      expect(within(lista).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
    });

    it("zapisane przypięcie, potem świeże dane z pinned=false (np. odpięte w innej karcie): wiersz znika", async () => {
      const user = userEvent.setup();
      const widok = (h: (typeof joga)[]) => <AppSidebar user={uzytkownik} habits={h} today="2026-12-03" />;
      const { rerender } = render(widok([joga]));
      const lista = await otworzListe(user);
      await user.click(within(lista).getByRole("menuitemcheckbox", { name: "Joga" }));
      await waitFor(() => expect(setHabitPinned).toHaveBeenCalledOnce());
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      rerender(widok([{ ...joga, pinned: false }]));
      expect(screen.queryByRole("checkbox", { name: "Odhacz: Joga" })).toBeNull();
      expect(within(lista).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "false");
    });

    it("dwa szybkie kliknięcia tego samego nawyku: zapisy po kolei, wygrywa ostatni klik", async () => {
      const user = userEvent.setup();
      const konce: ((w: { ok: true }) => void)[] = [];
      setHabitPinned.mockImplementation(() => new Promise((r) => konce.push(r)));
      render(<AppSidebar user={uzytkownik} habits={[joga]} today="2026-12-03" />);
      const lista = await otworzListe(user);
      const pozycja = within(lista).getByRole("menuitemcheckbox", { name: "Joga" });
      await user.click(pozycja);
      await user.click(pozycja);
      // drugi zapis czeka na pierwszy, widać ostatni klik (odpięty)
      expect(setHabitPinned).toHaveBeenCalledTimes(1);
      expect(setHabitPinned).toHaveBeenLastCalledWith("h4", true);
      expect(pozycja).toHaveAttribute("aria-checked", "false");
      await act(async () => konce[0]({ ok: true }));
      await waitFor(() => expect(setHabitPinned).toHaveBeenCalledTimes(2));
      expect(setHabitPinned).toHaveBeenLastCalledWith("h4", false);
      await act(async () => konce[1]({ ok: true }));
      expect(pozycja).toHaveAttribute("aria-checked", "false");
      expect(screen.queryByRole("checkbox", { name: "Odhacz: Joga" })).toBeNull();
    });

    it("nie udało się wczytać nawyków (null): bez grupy, linku i „+”", () => {
      render(<AppSidebar user={uzytkownik} habits={null} today="2026-12-03" />);
      expect(screen.queryByText("Przypięte nawyki")).toBeNull();
      expect(screen.queryByRole("link", { name: "Dodaj pierwszy nawyk" })).toBeNull();
    });

    it("odhaczenie odświeża trasę; błąd zapisu cofa checkbox i pokazuje toast błędu", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={uzytkownik} pinned={[woda]} habits={nawyki(woda)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" }));
      await waitFor(() => expect(refresh).toHaveBeenCalledOnce());

      setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
      render(<AppSidebar user={uzytkownik} pinned={[bieg]} habits={nawyki(bieg)} today="2026-12-03" />);
      const bieganie = screen.getByRole("checkbox", { name: "Odhacz: Bieganie" });
      expect(bieganie).toBeChecked();
      await user.click(bieganie);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.", expect.anything()));
      expect(bieganie).toBeChecked();
      expect(refresh).toHaveBeenCalledOnce();
      // „Ponów” woła setHabitCheck drugi raz z tymi samymi argumentami
      setHabitCheck.mockClear();
      setHabitCheck.mockResolvedValue({ ok: true });
      act(() => toast.error.mock.calls.at(-1)![1].action.onClick());
      await waitFor(() => expect(setHabitCheck).toHaveBeenCalledWith(bieg.id, "2026-12-03", false));
    });
  });

  it("bez karty planu: plan tylko w wierszu konta („Plan Free” / „Plan Pro”)", () => {
    const { rerender } = render(<AppSidebar user={uzytkownik} plan="free" />);
    expect(screen.queryByText("Przejdź na Pro")).toBeNull();
    expect(screen.queryByText("Rhytm Pro")).toBeNull();
    expect(within(screen.getByRole("button", { name: /Mejson/ })).getByText("Plan Free")).toBeInTheDocument();

    rerender(<AppSidebar user={uzytkownik} plan="pro" />);
    expect(screen.queryByText("Rhytm Pro")).toBeNull();
    expect(within(screen.getByRole("button", { name: /Mejson/ })).getByText("Plan Pro")).toBeInTheDocument();
    expect(screen.queryByText("Plan Free")).toBeNull();

    rerender(<AppSidebar user={uzytkownik} />);
    expect(screen.queryByText(/^Plan /)).toBeNull();
  });

  it("klik w blok użytkownika otwiera dymek bez linku Ustawienia, Esc go zamyka", async () => {
    const user = userEvent.setup();
    render(<AppSidebar user={uzytkownik} />);
    await user.click(screen.getByRole("button", { name: /Mejson/ }));
    const dymek = await screen.findByRole("dialog");
    expect(within(dymek).getByText("Mejson")).toBeInTheDocument();
    expect(within(dymek).getByText("mejson@example.com")).toBeInTheDocument();
    expect(within(dymek).getByRole("button", { name: "Wyloguj się" })).toBeInTheDocument();
    expect(within(dymek).queryByRole("link", { name: /Ustawienia/ })).toBeNull();
    expect(within(dymek).getByRole("link", { name: "Konto" })).toHaveAttribute("href", "/ustawienia/konto");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moduły w kolejności position, pusty tytuł jako „Bez tytułu”, aktywny ma białą kartę", () => {
    sciezka = "/strony/b";
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[strona("b", "Books", 0), strona("p", "Projects", 1), strona("x", "", 2)]}
      />,
    );
    const linki = ["Books", "Projects", "Bez tytułu"].map((nazwa) => screen.getByRole("link", { name: nazwa }));
    expect(linki[0]).toHaveAttribute("href", "/strony/b");
    poKolei(...linki);
    expect(linki[0]).toHaveAttribute("aria-current", "page");
    expect(linki[1]).not.toHaveAttribute("aria-current");
  });

  it("F2 na aktywnej stronie włącza edycję nazwy: Enter zapisuje, Esc anuluje", async () => {
    sciezka = "/strony/b";
    const user = userEvent.setup();
    render(<AppSidebar user={uzytkownik} pages={[strona("b", "Books", 0)]} />);

    await user.keyboard("{F2}");
    const pole = screen.getByRole("textbox", { name: "Nazwa strony" });
    expect(pole).toHaveValue("Books");
    await user.clear(pole);
    await user.type(pole, "Lektury{Enter}");
    expect(renamePage).toHaveBeenCalledWith("b", "Lektury");
    expect(screen.getByRole("link", { name: "Lektury" })).toBeInTheDocument();

    await user.keyboard("{F2}");
    await user.type(screen.getByRole("textbox", { name: "Nazwa strony" }), "xyz{Escape}");
    expect(renamePage).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox", { name: "Nazwa strony" })).toBeNull();
    expect(screen.getByRole("link", { name: "Lektury" })).toBeInTheDocument();
  });

  it("przeciągnięcie pozycji woła reorderPages z nową kolejnością (ukryte zostają w pełnej liście)", async () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[
          strona("a", "Alfa", 0),
          strona("h", "Ukryty", 1, { hidden: true }),
          strona("b", "Beta", 2),
          strona("c", "Gamma", 3),
        ]}
      />,
    );
    const gamma = screen.getByRole("link", { name: "Gamma" });
    const alfa = screen.getByRole("link", { name: "Alfa" });
    fireEvent.dragStart(gamma);
    fireEvent.dragOver(alfa);
    fireEvent.drop(alfa);
    expect(reorderPages).toHaveBeenCalledWith(["c", "a", "h", "b"]);
    expect(movePage).not.toHaveBeenCalled();
    expect(setFavorite).not.toHaveBeenCalled();
    const nazwy = screen
      .getAllByRole("link")
      .map((l) => l.textContent)
      .filter((t) => ["Alfa", "Beta", "Gamma"].includes(t ?? ""));
    expect(nazwy).toEqual(["Gamma", "Alfa", "Beta"]);
  });

  it("ulubiony moduł jest tylko w sekcji „Ulubione” (nad Moduły)", () => {
    render(
      <AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0), strona("b", "Beta", 1, { favorite: true })]} />,
    );
    const beta = screen.getAllByRole("link", { name: "Beta" });
    expect(beta).toHaveLength(1);
    poKolei(screen.getByText("Ulubione"), beta[0], screen.getByText("Moduły"), screen.getByRole("link", { name: "Alfa" }));
  });

  it("upuszczenie modułu na ulubiony woła raz movePage (ulubione + kolejność)", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[strona("a", "Alfa", 0, { favorite: true }), strona("b", "Beta", 1), strona("c", "Gamma", 2)]}
      />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Gamma" }));
    fireEvent.dragOver(screen.getByRole("link", { name: "Alfa" }));
    fireEvent.drop(screen.getByRole("link", { name: "Alfa" }));
    expect(movePage).toHaveBeenCalledTimes(1);
    expect(movePage).toHaveBeenCalledWith(["c", "a", "b"], "c", true);
    expect(reorderPages).not.toHaveBeenCalled();
    poKolei(screen.getByText("Ulubione"), screen.getByRole("link", { name: "Gamma" }), screen.getByText("Moduły"));
  });

  it("upuszczenie ulubionego na moduł zdejmuje ulubione; w dolnej połowie wiersza wstawia za nim", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[strona("a", "Alfa", 0, { favorite: true }), strona("b", "Beta", 1), strona("c", "Gamma", 2)]}
      />,
    );
    const cel = screen.getByRole("link", { name: "Gamma" }).parentElement!;
    cel.getBoundingClientRect = () => ({ top: 100, height: 30, bottom: 130, left: 0, right: 200, width: 200, x: 0, y: 100, toJSON: () => ({}) });
    fireEvent.dragStart(screen.getByRole("link", { name: "Alfa" }));
    // jsdom nie przenosi clientY do zdarzeń przeciągania — ustawiamy je ręcznie (dolna połowa wiersza)
    const nadDolem = createEvent.dragOver(cel);
    Object.defineProperty(nadDolem, "clientY", { value: 125 });
    fireEvent(cel, nadDolem);
    expect(cel.className).toContain("shadow-[inset_0_-2px_0_var(--foreground)]");
    expect(screen.getByRole("link", { name: "Alfa" }).parentElement!.className).toContain("opacity-[.45]");
    fireEvent.drop(cel);
    expect(movePage).toHaveBeenCalledWith(["b", "c", "a"], "a", false);
    expect(reorderPages).not.toHaveBeenCalled();
    expect(screen.queryByText("Ulubione")).toBeNull();
  });

  it("błąd movePage cofa przeniesienie do sekcji i kolejność, jeden toast", async () => {
    movePage.mockResolvedValue({ ok: false, message: "x" });
    render(
      <AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0, { favorite: true }), strona("b", "Beta", 1)]} />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    fireEvent.dragOver(screen.getByRole("link", { name: "Alfa" }));
    fireEvent.drop(screen.getByRole("link", { name: "Alfa" }));
    expect(movePage).toHaveBeenCalledWith(["b", "a"], "b", true);
    await waitFor(() => poKolei(screen.getByText("Moduły"), screen.getByRole("link", { name: "Beta" })));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("wiersz pokazuje ikonę modułu: ikonę Lucide albo domyślną tabelę", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[
          strona("a", "Alfa", 0, { icon: "lucide:book-open" }),
          strona("b", "Beta", 1, { icon: "lucide:rocket" }),
          strona("c", "Gamma", 2, { icon: "" }),
        ]}
      />,
    );
    const ikona = (nazwa: string) =>
      screen.getByRole("link", { name: nazwa }).querySelector("[data-page-icon]")?.getAttribute("data-page-icon");
    expect(ikona("Alfa")).toBe("book-open");
    expect(ikona("Beta")).toBe("rocket");
    expect(ikona("Gamma")).toBe("table");
  });

  it("bez ulubionych w trakcie przeciągania pojawia się „Ulubione” ze strefą upuszczenia; upuszczenie dodaje do ulubionych", () => {
    render(<AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0), strona("b", "Beta", 1)]} />);
    expect(screen.queryByText("Ulubione")).toBeNull();
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    const strefa = screen.getByText("Upuść tutaj, aby dodać do ulubionych");
    fireEvent.dragOver(strefa);
    expect(strefa.className).toContain("border-primary");
    fireEvent.drop(strefa);
    expect(movePage).toHaveBeenCalledWith(["a", "b"], "b", true);
    poKolei(screen.getByText("Ulubione"), screen.getByRole("link", { name: "Beta" }), screen.getByText("Moduły"));
  });

  it("nagłówek i pas pod ostatnim wierszem sekcji dopisują moduł na koniec tej sekcji", () => {
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[
          strona("a", "Alfa", 0, { favorite: true }),
          strona("b", "Beta", 1),
          strona("c", "Gamma", 2, { favorite: true }),
          strona("d", "Delta", 3),
        ]}
      />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    fireEvent.dragOver(screen.getByText("Ulubione"));
    fireEvent.drop(screen.getByText("Ulubione"));
    expect(movePage).toHaveBeenLastCalledWith(["a", "c", "b", "d"], "b", true);

    fireEvent.dragStart(screen.getByRole("link", { name: "Alfa" }));
    const koniec = screen.getByTestId("koniec-moduly");
    fireEvent.dragOver(koniec);
    expect(koniec.className).toContain("shadow-[inset_0_2px_0_var(--foreground)]");
    fireEvent.drop(koniec);
    expect(movePage).toHaveBeenLastCalledWith(["c", "b", "d", "a"], "a", false);

    fireEvent.dragStart(screen.getByRole("link", { name: "Gamma" }));
    fireEvent.dragOver(screen.getByTestId("koniec-ulubione"));
    fireEvent.drop(screen.getByTestId("koniec-ulubione"));
    expect(reorderPages).toHaveBeenLastCalledWith(["b", "c", "d", "a"]);
    expect(movePage).toHaveBeenCalledTimes(2);
  });

  it("wyjście kursora poza listę czyści wskaźnik upuszczenia", () => {
    render(<AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0), strona("b", "Beta", 1)]} />);
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    const wiersz = screen.getByRole("link", { name: "Alfa" }).parentElement!;
    fireEvent.dragOver(wiersz);
    expect(wiersz.className).toContain("shadow-[inset_0_2px_0_var(--foreground)]");
    fireEvent.dragLeave(wiersz, { relatedTarget: screen.getByRole("link", { name: "Ustawienia" }) });
    expect(wiersz.className).not.toContain("shadow-");
  });

  it("menu modułu: Zmień nazwę, Zmień ikonę, ulubione, Przenieś w górę / w dół, Usuń", async () => {
    const user = userEvent.setup();
    sciezka = "/strony/a";
    render(
      <AppSidebar
        user={uzytkownik}
        pages={[strona("a", "Książki", 0, { icon: "lucide:book-open" }), strona("b", "Projekty", 1)]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Menu strony Książki" }));
    const menu = screen.getByRole("menu", { name: "Strona Książki" });
    expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
      "Zmień nazwęF2",
      "Zmień ikonę",
      "Dodaj do ulubionych",
      "Przenieś w górę",
      "Przenieś w dół",
      "Usuń stronę",
    ]);
    // Pierwszy w sekcji: w górę niedostępne
    expect(within(menu).getByRole("menuitem", { name: "Przenieś w górę" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(menu).getByRole("menuitem", { name: "Przenieś w górę" }));
    expect(reorderPages).not.toHaveBeenCalled();
    await user.click(within(menu).getByRole("menuitem", { name: "Przenieś w dół" }));
    expect(reorderPages).toHaveBeenCalledWith(["b", "a"]);
  });

  it("zdarzenie rhytm:dodaj-modul przy zwiniętym pasku rozwija go raz i otwiera menu „+”", async () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <AppSidebar user={uzytkownik} pages={[]} />
      </SidebarStateProvider>,
    );
    expect(screen.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("rhytm:dodaj-modul"));
    });
    expect(await screen.findByRole("menu", { name: "Dostępne moduły" })).toBeInTheDocument();
    // Pasek został rozwinięty i nie wrócił do zwiniętego
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("navigation", { name: "Główna nawigacja (zwinięta)" })).toBeNull();
    expect(screen.getByRole("menu", { name: "Dostępne moduły" })).toBeInTheDocument();
  });

  it("rozwinięty pasek nie ma zwiniętej nawigacji", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <AppSidebar user={uzytkownik} pages={[strona("a", "Alfa", 0)]} />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("navigation", { name: "Główna nawigacja (zwinięta)" })).toBeNull();
  });

  it("NWSidebarCollapsed: szyna 56 px z ikonami modułów, Pieniędzmi i modułami, Ustawieniami i awatarem", async () => {
    sciezka = "/strony/b";
    render(
      <SidebarStateProvider initialCollapsed>
        <AppSidebar
          user={uzytkownik}
          pages={[
            strona("a", "Pomysły", 0, { icon: "lucide:rocket" }),
            strona("b", "Książki", 1, { icon: "lucide:book-open", favorite: true }),
            strona("h", "Ukryty", 2, { hidden: true }),
            strona("c", "", 3, { icon: "" }),
          ]}
        />
      </SidebarStateProvider>,
    );
    const szyna = screen.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" });
    expect(szyna).toHaveClass("bg-panel");
    expect(szyna).not.toHaveClass("bg-white");
    // shadcn Sidebar w trybie ikon, szyna 56 px (bez arkusza mobilnego)
    const pasek = szyna.closest("[data-slot=sidebar]")!;
    expect(pasek).toHaveAttribute("data-state", "collapsed");
    expect(pasek).toHaveAttribute("data-collapsible", "icon");
    expect(pasek).toHaveClass("block");
    expect(szyna.closest<HTMLElement>("[data-slot=sidebar-wrapper]")!.style.getPropertyValue("--sidebar-width-icon")).toBe("56px");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    // Kreski między grupami szyny: 24 px (nadpisane w-full Separatora)
    const kreski = szyna.querySelectorAll("[data-slot=sidebar-separator]");
    expect(kreski).toHaveLength(2);
    for (const k of kreski) expect(k).toHaveClass("data-[orientation=horizontal]:w-6");
    expect(kreski[0]).not.toHaveClass("data-[orientation=horizontal]:w-full");
    expect(within(szyna).getByRole("img", { name: "rhytm" })).toBeInTheDocument();
    expect(within(szyna).getByRole("img", { name: "rhytm" })).toBeInTheDocument();
    // Dzwonek i zwijanie są w górnym pasku ekranu, nie w szynie
    expect(within(szyna).queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(within(szyna).queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    poKolei(
      within(szyna).getByRole("img", { name: "rhytm" }),
      within(szyna).getByRole("button", { name: "Szukaj" }),
    );
    for (const [nazwa, href] of [
      ["Dziś", "/dzis"],
      ["Kalendarz", "/kalendarz"],
      ["Sport", "/sport"],
      ["Nawyki i sen", "/nawyki"],
      ["Hasła", "/hasla"],
      ["Nauka", "/nauka"],
      ["Projekty", "/projekty"],
      ["Podróże", "/podroze"],
      ["Odżywianie", "/odzywianie"],
      ["Pieniądze", "/pieniadze"],
    ]) {
      const link = within(szyna).getByRole("link", { name: nazwa });
      expect(link).toHaveAttribute("href", href);
    }
    // Nazwa w dymku shadcn (tooltip SidebarMenuButton) po fokusie z klawiatury
    act(() => within(szyna).getByRole("link", { name: "Kalendarz" }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Kalendarz");
    poKolei(
      within(szyna).getByRole("link", { name: "Hasła" }),
      within(szyna).getByRole("link", { name: "Nauka" }),
      within(szyna).getByRole("link", { name: "Projekty" }),
      within(szyna).getByRole("link", { name: "Podróże" }),
      within(szyna).getByRole("link", { name: "Odżywianie" }),
      within(szyna).getByRole("link", { name: "Pieniądze" }),
    );
    // Moduły w kolejności paska: ulubione najpierw; ukryte pominięte; pusty tytuł → „Bez tytułu”
    const moduly = within(szyna)
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.startsWith("/strony/"));
    expect(moduly.map((l) => l.getAttribute("aria-label"))).toEqual(["Książki", "Pomysły", "Bez tytułu"]);
    expect(moduly[0]).toHaveAttribute("aria-current", "page");
    expect(moduly[0]).toHaveClass("bg-black/5");
    expect(moduly[0].querySelector("[data-page-icon]")).toHaveAttribute("data-page-icon", "book-open");
    expect(within(szyna).getByRole("link", { name: "Ustawienia" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(within(szyna).getByRole("button", { name: "Konto Mejson" })).toBeInTheDocument();
    expect(within(szyna).getByRole("button", { name: "Pomoc i opinie" })).toBeInTheDocument();
  });
});
