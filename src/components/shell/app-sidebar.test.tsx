import { act, createEvent, fireEvent, render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/dzis";
const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, refresh, back: vi.fn(), replace: vi.fn() }),
}));
const { setHabitCheck, setHabitPinned, setHabitProgress } = vi.hoisted(() => ({
  setHabitCheck: vi.fn(),
  setHabitPinned: vi.fn(),
  setHabitProgress: vi.fn(),
}));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck, setHabitPinned, setHabitProgress }));
const { reorderPages, renamePage, setFavorite, movePage } = vi.hoisted(() => ({
  movePage: vi.fn(),
  reorderPages: vi.fn(),
  renamePage: vi.fn(),
  setFavorite: vi.fn(),
}));
vi.mock("@/features/pages/actions", () => ({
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
// The sign-out action imports next/headers
vi.mock("@/features/auth/actions", () => ({
  signOut: vi.fn(async () => undefined),
}));

vi.mock("@/features/notifications/inbox-actions", () => ({
  markRead: vi.fn(),
}));

import { AppSidebar } from "./app-sidebar";
import { SidebarStateProvider } from "./sidebar-state";
import type { PageSummary } from "@/features/pages/load-pages";

const account = {
  displayName: "Mejson",
  email: "mejson@example.com",
  avatarUrl: null,
};

function page(id: string, title: string, position: number, rest: Partial<PageSummary> = {}): PageSummary {
  return {
    id,
    title,
    icon: "▦",
    favorite: false,
    templateKey: null,
    position,
    color: "#18181b",
    rowCount: 0,
    children: [],
    ...rest,
  };
}

// The shadcn Sidebar needs SidebarProvider. Rail tests nest another provider with the collapsed state, and the inner
// one wins.
function render(ui: React.ReactElement) {
  return rtlRender(ui, {
    wrapper: ({ children }) => <SidebarStateProvider initialCollapsed={false}>{children}</SidebarStateProvider>,
  });
}

function inOrder(...elements: Element[]) {
  for (let i = 1; i < elements.length; i++) {
    expect(elements[i - 1].compareDocumentPosition(elements[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
}

describe("AppSidebar", () => {
  beforeEach(() => {
    pathname = "/dzis";
    vi.clearAllMocks();
    reorderPages.mockResolvedValue({ ok: true });
    renamePage.mockResolvedValue({ ok: true });
    setFavorite.mockResolvedValue({ ok: true });
    movePage.mockResolvedValue({ ok: true });
    setHabitCheck.mockResolvedValue({ ok: true });
    setHabitPinned.mockResolvedValue({ ok: true });
  });

  it("the search button with its Ctrl K keycap opens the search dialog", async () => {
    const onSearch = vi.fn((e: Event) => e.preventDefault());
    window.addEventListener("rhytm:search", onSearch);
    render(<AppSidebar user={account} />);
    const search = screen.getByRole("button", { name: /Szukaj/ });
    expect(within(search).getByText("Ctrl K").tagName).toBe("KBD");
    await userEvent.setup().click(search);
    expect(onSearch).toHaveBeenCalledOnce();
    window.removeEventListener("rhytm:search", onSearch);
  });

  it("order from the logo to the account", () => {
    render(
      <AppSidebar
        user={account}
        plan="pro"
        pages={[page("u", "Ulubiona", 0, { favorite: true }), page("b", "Książki", 1)]}
        pinned={[{ id: "h1", name: "Woda 2 l", streak: 3, doneToday: false, scheduledToday: true }]}
        habits={[{ id: "h1", name: "Woda 2 l", pinned: true, doneToday: false, scheduledToday: true }]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Główna nawigacja" });
    expect(within(nav).queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(within(nav).queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    inOrder(
      within(nav).getByRole("img", { name: "Humaday" }),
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
      within(nav).getByRole("link", { name: "Pieniądze" }),
      within(nav).getByRole("link", { name: "Hasła" }),
      within(nav).getByRole("link", { name: "Nauka" }),
      within(nav).getByRole("link", { name: "Projekty" }),
      within(nav).getByRole("link", { name: "Podróże" }),
      within(nav).getByRole("link", { name: "Odżywianie" }),
      within(nav).getByText("Strony"),
      within(nav).getByRole("button", { name: "Nowa strona" }),
      within(nav).getByRole("link", { name: "Książki" }),
      within(nav).getByRole("button", { name: "Pomoc i opinie" }),
      within(nav).getByRole("link", { name: "Ustawienia" }),
      within(nav).getByRole("link", { name: "Kosz" }),
      within(nav).getByRole("button", { name: /Mejson/ }),
    );
    expect(nav).toHaveClass("bg-white");
    const sidebar = nav.closest("[data-slot=sidebar]")!;
    expect(sidebar).toHaveAttribute("data-state", "expanded");
    expect(nav.closest<HTMLElement>("[data-slot=sidebar-wrapper]")!.style.getPropertyValue("--sidebar-width")).toBe("240px");
    expect(within(nav).getByRole("link", { name: "Dziś" })).toHaveAttribute("data-sidebar", "menu-button");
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

  it("Rozmowy shows only with the assistant, also in the rail, and stays current inside a conversation", () => {
    pathname = "/rozmowy/c1";
    const { rerender } = render(<AppSidebar user={account} />);
    expect(screen.queryByRole("link", { name: "Rozmowy" })).toBeNull();
    rerender(<AppSidebar user={account} assistant />);
    const link = screen.getByRole("link", { name: "Rozmowy" });
    expect(link).toHaveAttribute("href", "/rozmowy");
    expect(link).toHaveAttribute("aria-current", "page");
    inOrder(screen.getByRole("link", { name: "Nawyki i sen" }), link, screen.getByText("Przypięte nawyki"));
    rerender(
      <SidebarStateProvider initialCollapsed>
        <AppSidebar user={account} assistant />
      </SidebarStateProvider>,
    );
    expect(screen.getByRole("link", { name: "Rozmowy" })).toHaveAttribute("aria-current", "page");
  });

  it("the pages group shows without pages too; \"+\" asks the shell for a new page, also in the rail", async () => {
    const onNewPage = vi.fn();
    window.addEventListener("rhytm:new-page", onNewPage);
    const user = userEvent.setup();
    const { unmount } = render(<AppSidebar user={account} pages={[]} />);
    expect(screen.getByText("Strony")).toBeInTheDocument();
    expect(screen.queryByText("Ulubione")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Nowa strona" }));
    expect(onNewPage).toHaveBeenCalledTimes(1);
    unmount();
    render(
      <SidebarStateProvider initialCollapsed>
        <AppSidebar user={account} pages={[]} />
      </SidebarStateProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Nowa strona" }));
    window.removeEventListener("rhytm:new-page", onNewPage);
    expect(onNewPage).toHaveBeenCalledTimes(2);
  });

  it("clicking a section header closes only that section and remembers it; the cookie closes it after a reload", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AppSidebar user={account} closedSections={["strony"]} />);
    const modules = () => screen.getByRole("button", { name: "Moduły" });
    const pages = () => screen.getByRole("button", { name: "Strony" });
    expect(pages()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Nowa strona" })).toBeInTheDocument();
    await user.click(modules());
    expect(modules()).toHaveAttribute("aria-expanded", "false");
    expect(document.cookie).toContain("rhytm_sekcje=strony.moduly");
    await user.click(pages());
    expect(pages()).toHaveAttribute("aria-expanded", "true");
    expect(modules()).toHaveAttribute("aria-expanded", "false");
    expect(document.cookie).toContain("rhytm_sekcje=moduly");
    unmount();
    document.cookie = "rhytm_sekcje=; max-age=0; path=/";
  });

  it("on a subpage only its main page is highlighted", () => {
    pathname = "/strony/wnuk";
    render(<AppSidebar user={account} pages={[page("f", "Filmy", 0, { children: ["dziecko", "wnuk"] }), page("p", "Pusta", 1)]} />);
    expect(screen.getByRole("link", { name: "Filmy" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Pusta" })).not.toHaveAttribute("aria-current");
  });

  it("modules have counts, pages have no row count", () => {
    render(<AppSidebar user={account} pages={[page("f", "Filmy", 0, { rowCount: 11 }), page("p", "Pusta", 1)]} counts={{ kalendarz: 4, nawyki: "3/5", hasla: 10, nauka: 5, projekty: 8, podroze: 2, odzywianie: 6 }} />);
    expect(screen.getByRole("link", { name: "Kalendarz 4" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nawyki i sen 3/5" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hasła 10" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nauka 5" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projekty 8" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Podróże 2" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Odżywianie 6" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sport" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pieniądze" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Filmy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pusta" })).toBeInTheDocument();
  });

  it("the active item has aria-current; the trash does not mark the settings", () => {
    pathname = "/kalendarz";
    const { rerender } = render(<AppSidebar user={account} />);
    const kalendarz = screen.getByRole("link", { name: "Kalendarz" });
    expect(kalendarz).toHaveAttribute("aria-current", "page");
    expect(kalendarz).not.toHaveClass("hover:bg-sidebar-accent", "active:bg-sidebar-accent");
    expect(screen.getByRole("link", { name: "Dziś" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Dziś" })).not.toHaveAttribute("aria-current");

    pathname = "/ustawienia/kosz";
    rerender(<AppSidebar user={account} />);
    const trash = screen.getByRole("link", { name: "Kosz" });
    expect(trash).toHaveAttribute("aria-current", "page");
    expect(trash).toHaveClass("text-[#b91c1c]", "active:text-[#b91c1c]");
    expect(trash.closest("nav")!.querySelector("[data-slot=sidebar-content]")).toHaveClass("-mx-2", "px-2", "-mt-1", "pt-1");
    expect(screen.getByRole("link", { name: "Ustawienia" })).not.toHaveAttribute("aria-current");
  });

  describe("pinned habits", () => {
    const water = { id: "h1", name: "Woda 2 l", streak: 9, doneToday: false, scheduledToday: true };
    const run = { id: "h2", name: "Bieganie", streak: 0, doneToday: true, scheduledToday: true };
    const walk = { id: "h3", name: "Spacer", streak: 2, doneToday: false, scheduledToday: false };
    const habitsFrom = (...p: (typeof water)[]) => p.map((h) => ({ id: h.id, name: h.name, pinned: true, doneToday: h.doneToday, scheduledToday: h.scheduledToday }));

    it("clicking the checkbox calls setHabitCheck(id, today, true) and shows a toast; \"Cofnij\" unchecks", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={account} pinned={[water]} habits={habitsFrom(water)} today="2026-12-03" />);
      expect(screen.getByRole("link", { name: "Woda 2 l" })).toHaveAttribute("href", "/nawyki/h1");
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" }));
      expect(setHabitCheck).toHaveBeenCalledWith("h1", "2026-12-03", true);
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      const [text, options] = toast.mock.calls[0];
      expect(text).toBe("„Woda 2 l” odhaczone");
      expect(options).toMatchObject({ duration: 6000, action: { label: "Cofnij" } });
      options.action.onClick();
      await waitFor(() => expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-12-03", false));
      expect(toast).toHaveBeenCalledOnce();
    });

    it("\"Cofnij\" after checking a partial amount restores the amount, also after \"Ponów\"", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValue({ ok: true, removedQty: 1.5 });
      render(<AppSidebar user={account} pinned={[water]} habits={habitsFrom(water)} today="2026-12-03" />);
      const field = screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" });
      await user.click(field);
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      setHabitProgress.mockResolvedValueOnce({ ok: false, message: "x" }).mockResolvedValue({ ok: true });
      act(() => toast.mock.calls[0][1].action.onClick());
      await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
      expect(field).toBeChecked();
      await act(async () => toast.error.mock.calls[0][1].action.onClick());
      expect(setHabitProgress.mock.calls).toEqual([["h1", "2026-12-03", 1.5], ["h1", "2026-12-03", 1.5]]);
      expect(setHabitCheck).toHaveBeenCalledOnce();
      expect(field).not.toBeChecked();
    });

    it("\"Cofnij\" after unchecking a full amount habit checks it again, even with an old amount left", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValue({ ok: true, removedQty: 1.5 });
      render(<AppSidebar user={account} pinned={[run]} habits={habitsFrom(run)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Bieganie" }));
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      await act(async () => toast.mock.calls[0][1].action.onClick());
      expect(setHabitCheck.mock.calls).toEqual([["h2", "2026-12-03", false], ["h2", "2026-12-03", true]]);
      expect(setHabitProgress).not.toHaveBeenCalled();
    });

    it("\"Cofnij\" after unchecking restores the saved minutes, also after \"Ponów\"", async () => {
      const user = userEvent.setup();
      setHabitCheck.mockResolvedValueOnce({ ok: true, removedMinutes: 45 }).mockResolvedValueOnce({ ok: false, message: "x" });
      render(<AppSidebar user={account} pinned={[run]} habits={habitsFrom(run)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Bieganie" }));
      await waitFor(() => expect(toast).toHaveBeenCalledOnce());
      await act(async () => toast.mock.calls[0][1].action.onClick());
      await act(async () => toast.error.mock.calls[0][1].action.onClick());
      expect(setHabitCheck.mock.calls).toEqual([["h2", "2026-12-03", false], ["h2", "2026-12-03", true, 45], ["h2", "2026-12-03", true, 45]]);
    });

    it("a habit not scheduled today has a disabled checkbox", () => {
      render(<AppSidebar user={account} pinned={[walk]} habits={habitsFrom(walk)} today="2026-12-03" />);
      expect(screen.getByRole("checkbox", { name: "Odhacz: Spacer" })).toBeDisabled();
    });

    it("the group count shows checked/scheduled today", () => {
      render(<AppSidebar user={account} pinned={[water, run, walk]} habits={habitsFrom(water, run, walk)} today="2026-12-03" />);
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("1/2");
    });

    it("checking a pinned habit moves the count at \"Nawyki i sen\" along with it", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={account} pinned={[water, run, walk]} habits={habitsFrom(water, run, walk)} counts={{ nawyki: "1/2" }} today="2026-12-03" />);
      const link = screen.getByRole("link", { name: /^Nawyki i sen/ });
      expect(link.closest("li")).toHaveTextContent("1/2");
      expect(screen.getByText("nie dziś")).toBeInTheDocument();
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" }));
      expect(link.closest("li")).toHaveTextContent("2/2");
    });

    it("without habits: a link to /nawyki instead of the pin button", () => {
      render(<AppSidebar user={account} today="2026-12-03" />);
      expect(screen.getByRole("link", { name: "Dodaj pierwszy nawyk" })).toHaveAttribute("href", "/nawyki");
      expect(screen.queryByRole("button", { name: "Przypnij nawyk" })).toBeNull();
    });

    const yoga = { id: "h4", name: "Joga", pinned: false, doneToday: false, scheduledToday: true };
    const doneHabit = { id: "h5", name: "Medytacja", pinned: false, doneToday: true, scheduledToday: true };
    const waterInList = { id: "h1", name: "Woda 2 l", pinned: true, doneToday: false, scheduledToday: true };
    async function openList(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole("button", { name: "Przypnij nawyk" }));
      return screen.findByRole("menu", { name: "Przypnij nawyk" });
    }

    it("pinning from the list adds the habit to the sidebar, an error reverts it", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={account} pinned={[water]} habits={[waterInList, yoga]} today="2026-12-03" />);
      const list = await openList(user);
      const yogaItem = within(list).getByRole("menuitemcheckbox", { name: "Joga" });
      expect(yogaItem).toHaveAttribute("aria-checked", "false");
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("0/1");

      await user.click(yogaItem);
      expect(setHabitPinned).toHaveBeenCalledWith("h4", true);
      expect(yogaItem).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      expect(screen.getByLabelText("Seria: brak danych")).toHaveTextContent("–");
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("0/2");
      expect(list).toBeInTheDocument();

      setHabitPinned.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
      await user.click(within(list).getByRole("menuitemcheckbox", { name: "Woda 2 l" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać."));
      await waitFor(() =>
        expect(within(list).getByRole("menuitemcheckbox", { name: "Woda 2 l" })).toHaveAttribute("aria-checked", "true"),
      );
      expect(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" })).toBeInTheDocument();
    });

    it("pinning a habit already done today: checked and counted right away", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={account} habits={[doneHabit]} today="2026-12-03" />);
      const list = await openList(user);
      await user.click(within(list).getByRole("menuitemcheckbox", { name: "Medytacja" }));
      expect(screen.getByRole("checkbox", { name: "Odhacz: Medytacja" })).toBeChecked();
      expect(screen.getByText("Przypięte nawyki")).toHaveTextContent("1/1");
    });

    it("a data refresh during the save does not drop the pin", async () => {
      const user = userEvent.setup();
      let end!: (result: { ok: true }) => void;
      setHabitPinned.mockReturnValueOnce(new Promise((r) => (end = r)));
      const view = (h: (typeof yoga)[]) => <AppSidebar user={account} habits={h} today="2026-12-03" />;
      const { rerender } = render(view([yoga]));
      const list = await openList(user);
      await user.click(within(list).getByRole("menuitemcheckbox", { name: "Joga" }));
      // old server data (a new array, still unpinned) during the save
      rerender(view([{ ...yoga }]));
      expect(within(list).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      await act(async () => end({ ok: true }));
      // save finished: the pin stays until fresh data confirms it
      expect(within(list).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
      rerender(view([{ ...yoga, pinned: true }]));
      expect(within(list).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "true");
    });

    it("a saved pin, then fresh data with pinned=false (unpinned in another tab): the row disappears", async () => {
      const user = userEvent.setup();
      const view = (h: (typeof yoga)[]) => <AppSidebar user={account} habits={h} today="2026-12-03" />;
      const { rerender } = render(view([yoga]));
      const list = await openList(user);
      await user.click(within(list).getByRole("menuitemcheckbox", { name: "Joga" }));
      await waitFor(() => expect(setHabitPinned).toHaveBeenCalledOnce());
      expect(screen.getByRole("checkbox", { name: "Odhacz: Joga" })).toBeInTheDocument();
      rerender(view([{ ...yoga, pinned: false }]));
      expect(screen.queryByRole("checkbox", { name: "Odhacz: Joga" })).toBeNull();
      expect(within(list).getByRole("menuitemcheckbox", { name: "Joga" })).toHaveAttribute("aria-checked", "false");
    });

    it("two quick clicks on one habit: saves run in order and the last click wins", async () => {
      const user = userEvent.setup();
      const resolvers: ((result: { ok: true }) => void)[] = [];
      setHabitPinned.mockImplementation(() => new Promise((r) => resolvers.push(r)));
      render(<AppSidebar user={account} habits={[yoga]} today="2026-12-03" />);
      const list = await openList(user);
      const item = within(list).getByRole("menuitemcheckbox", { name: "Joga" });
      await user.click(item);
      await user.click(item);
      // the second save waits for the first, the last click (unpinned) is visible
      expect(setHabitPinned).toHaveBeenCalledTimes(1);
      expect(setHabitPinned).toHaveBeenLastCalledWith("h4", true);
      expect(item).toHaveAttribute("aria-checked", "false");
      await act(async () => resolvers[0]({ ok: true }));
      await waitFor(() => expect(setHabitPinned).toHaveBeenCalledTimes(2));
      expect(setHabitPinned).toHaveBeenLastCalledWith("h4", false);
      await act(async () => resolvers[1]({ ok: true }));
      expect(item).toHaveAttribute("aria-checked", "false");
      expect(screen.queryByRole("checkbox", { name: "Odhacz: Joga" })).toBeNull();
    });

    it("habits failed to load (null): no group, link or \"+\"", () => {
      render(<AppSidebar user={account} habits={null} today="2026-12-03" />);
      expect(screen.queryByText("Przypięte nawyki")).toBeNull();
      expect(screen.queryByRole("link", { name: "Dodaj pierwszy nawyk" })).toBeNull();
    });

    it("checking refreshes the route; a failed save reverts the checkbox and shows an error toast", async () => {
      const user = userEvent.setup();
      render(<AppSidebar user={account} pinned={[water]} habits={habitsFrom(water)} today="2026-12-03" />);
      await user.click(screen.getByRole("checkbox", { name: "Odhacz: Woda 2 l" }));
      await waitFor(() => expect(refresh).toHaveBeenCalledOnce());

      setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
      render(<AppSidebar user={account} pinned={[run]} habits={habitsFrom(run)} today="2026-12-03" />);
      const running = screen.getByRole("checkbox", { name: "Odhacz: Bieganie" });
      expect(running).toBeChecked();
      await user.click(running);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.", expect.anything()));
      expect(running).toBeChecked();
      expect(refresh).toHaveBeenCalledOnce();
      setHabitCheck.mockClear();
      setHabitCheck.mockResolvedValue({ ok: true });
      act(() => toast.error.mock.calls.at(-1)![1].action.onClick());
      await waitFor(() => expect(setHabitCheck).toHaveBeenCalledWith(run.id, "2026-12-03", false));
    });
  });

  it("no plan card: the plan is only in the account row", () => {
    const { rerender } = render(<AppSidebar user={account} plan="free" />);
    expect(screen.queryByText("Przejdź na Pro")).toBeNull();
    expect(screen.queryByText("Humaday Pro")).toBeNull();
    expect(within(screen.getByRole("button", { name: /Mejson/ })).getByText("Plan Free")).toBeInTheDocument();

    rerender(<AppSidebar user={account} plan="pro" />);
    expect(screen.queryByText("Humaday Pro")).toBeNull();
    expect(within(screen.getByRole("button", { name: /Mejson/ })).getByText("Plan Pro")).toBeInTheDocument();
    expect(screen.queryByText("Plan Free")).toBeNull();

    rerender(<AppSidebar user={account} />);
    expect(screen.queryByText(/^Plan /)).toBeNull();
  });

  it("clicking the user row opens a popover without a settings link, Esc closes it", async () => {
    const user = userEvent.setup();
    render(<AppSidebar user={account} />);
    await user.click(screen.getByRole("button", { name: /Mejson/ }));
    const popover = await screen.findByRole("dialog");
    expect(within(popover).getByText("Mejson")).toBeInTheDocument();
    expect(within(popover).getByText("mejson@example.com")).toBeInTheDocument();
    expect(within(popover).getByRole("button", { name: "Wyloguj się" })).toBeInTheDocument();
    expect(within(popover).queryByRole("link", { name: /Ustawienia/ })).toBeNull();
    expect(within(popover).getByRole("link", { name: "Konto" })).toHaveAttribute("href", "/ustawienia/konto");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("pages in position order, an empty title gets the default name, the active one is marked", () => {
    pathname = "/strony/b";
    render(
      <AppSidebar
        user={account}
        pages={[page("b", "Books", 0), page("p", "Projects", 1), page("x", "", 2)]}
      />,
    );
    const links = ["Books", "Projects", "Nowa strona"].map((name) => screen.getByRole("link", { name }));
    expect(links[0]).toHaveAttribute("href", "/strony/b");
    inOrder(...links);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).not.toHaveAttribute("aria-current");
  });

  it("F2 on the active page edits its name: Enter saves, Esc cancels", async () => {
    pathname = "/strony/b";
    const user = userEvent.setup();
    render(<AppSidebar user={account} pages={[page("b", "Books", 0)]} />);

    await user.keyboard("{F2}");
    const field = screen.getByRole("textbox", { name: "Nazwa strony" });
    expect(field).toHaveValue("Books");
    await user.clear(field);
    await user.type(field, "Lektury{Enter}");
    expect(renamePage).toHaveBeenCalledWith("b", "Lektury");
    expect(screen.getByRole("link", { name: "Lektury" })).toBeInTheDocument();

    await user.keyboard("{F2}");
    await user.type(screen.getByRole("textbox", { name: "Nazwa strony" }), "xyz{Escape}");
    expect(renamePage).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox", { name: "Nazwa strony" })).toBeNull();
    expect(screen.getByRole("link", { name: "Lektury" })).toBeInTheDocument();
  });

  it("dragging an item calls reorderPages with the new order", async () => {
    render(
      <AppSidebar
        user={account}
        pages={[
          page("a", "Alfa", 0),
          page("b", "Beta", 2),
          page("c", "Gamma", 3),
        ]}
      />,
    );
    const gamma = screen.getByRole("link", { name: "Gamma" });
    const alpha = screen.getByRole("link", { name: "Alfa" });
    fireEvent.dragStart(gamma);
    fireEvent.dragOver(alpha);
    fireEvent.drop(alpha);
    expect(reorderPages).toHaveBeenCalledWith(["c", "a", "b"]);
    expect(movePage).not.toHaveBeenCalled();
    expect(setFavorite).not.toHaveBeenCalled();
    const titles = screen
      .getAllByRole("link")
      .map((l) => l.textContent)
      .filter((t) => ["Alfa", "Beta", "Gamma"].includes(t ?? ""));
    expect(titles).toEqual(["Gamma", "Alfa", "Beta"]);
  });

  it("a favorite page is only in the favorites section (above the modules)", () => {
    render(
      <AppSidebar user={account} pages={[page("a", "Alfa", 0), page("b", "Beta", 1, { favorite: true })]} />,
    );
    const beta = screen.getAllByRole("link", { name: "Beta" });
    expect(beta).toHaveLength(1);
    inOrder(screen.getByText("Ulubione"), beta[0], screen.getByText("Moduły"), screen.getByRole("link", { name: "Alfa" }));
  });

  it("dropping a page on a favorite calls movePage once (favorite + order)", () => {
    render(
      <AppSidebar
        user={account}
        pages={[page("a", "Alfa", 0, { favorite: true }), page("b", "Beta", 1), page("c", "Gamma", 2)]}
      />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Gamma" }));
    fireEvent.dragOver(screen.getByRole("link", { name: "Alfa" }));
    fireEvent.drop(screen.getByRole("link", { name: "Alfa" }));
    expect(movePage).toHaveBeenCalledTimes(1);
    expect(movePage).toHaveBeenCalledWith(["c", "a", "b"], "c", true);
    expect(reorderPages).not.toHaveBeenCalled();
    inOrder(screen.getByText("Ulubione"), screen.getByRole("link", { name: "Gamma" }), screen.getByText("Moduły"));
  });

  it("dropping a favorite on a page removes the favorite; in the lower half of the row it goes after it", () => {
    render(
      <AppSidebar
        user={account}
        pages={[page("a", "Alfa", 0, { favorite: true }), page("b", "Beta", 1), page("c", "Gamma", 2)]}
      />,
    );
    const target = screen.getByRole("link", { name: "Gamma" }).parentElement!;
    target.getBoundingClientRect = () => ({ top: 100, height: 30, bottom: 130, left: 0, right: 200, width: 200, x: 0, y: 100, toJSON: () => ({}) });
    fireEvent.dragStart(screen.getByRole("link", { name: "Alfa" }));
    // jsdom does not copy clientY to drag events, so set it by hand (lower half of the row)
    const overBottom = createEvent.dragOver(target);
    Object.defineProperty(overBottom, "clientY", { value: 125 });
    fireEvent(target, overBottom);
    expect(target.className).toContain("shadow-[inset_0_-2px_0_var(--foreground)]");
    expect(screen.getByRole("link", { name: "Alfa" }).parentElement!.className).toContain("opacity-[.45]");
    fireEvent.drop(target);
    expect(movePage).toHaveBeenCalledWith(["b", "c", "a"], "a", false);
    expect(reorderPages).not.toHaveBeenCalled();
    expect(screen.queryByText("Ulubione")).toBeNull();
  });

  it("a movePage error reverts the section and the order, with one toast", async () => {
    movePage.mockResolvedValue({ ok: false, message: "x" });
    render(
      <AppSidebar user={account} pages={[page("a", "Alfa", 0, { favorite: true }), page("b", "Beta", 1)]} />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    fireEvent.dragOver(screen.getByRole("link", { name: "Alfa" }));
    fireEvent.drop(screen.getByRole("link", { name: "Alfa" }));
    expect(movePage).toHaveBeenCalledWith(["b", "a"], "b", true);
    await waitFor(() => inOrder(screen.getByText("Moduły"), screen.getByRole("link", { name: "Beta" })));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("a row shows the page icon: a Lucide icon or a gray document", () => {
    render(
      <AppSidebar
        user={account}
        pages={[
          page("a", "Alfa", 0, { icon: "lucide:book-open" }),
          page("b", "Beta", 1, { icon: "lucide:rocket" }),
          page("c", "Gamma", 2, { icon: "" }),
        ]}
      />,
    );
    const icon = (name: string) =>
      screen.getByRole("link", { name }).querySelector("[data-page-icon]")?.getAttribute("data-page-icon");
    expect(icon("Alfa")).toBe("book-open");
    expect(icon("Beta")).toBe("rocket");
    expect(icon("Gamma")).toBe("file-text");
  });

  it("without favorites, dragging shows the favorites section with a drop zone; dropping adds a favorite", () => {
    render(<AppSidebar user={account} pages={[page("a", "Alfa", 0), page("b", "Beta", 1)]} />);
    expect(screen.queryByText("Ulubione")).toBeNull();
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    const timeZone = screen.getByText("Upuść tutaj, aby dodać do ulubionych");
    fireEvent.dragOver(timeZone);
    expect(timeZone.className).toContain("border-primary");
    fireEvent.drop(timeZone);
    expect(movePage).toHaveBeenCalledWith(["a", "b"], "b", true);
    inOrder(screen.getByText("Ulubione"), screen.getByRole("link", { name: "Beta" }), screen.getByText("Moduły"));
  });

  it("the header and the strip below the last row of a section append the page to that section", () => {
    render(
      <AppSidebar
        user={account}
        pages={[
          page("a", "Alfa", 0, { favorite: true }),
          page("b", "Beta", 1),
          page("c", "Gamma", 2, { favorite: true }),
          page("d", "Delta", 3),
        ]}
      />,
    );
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    fireEvent.dragOver(screen.getByText("Ulubione"));
    fireEvent.drop(screen.getByText("Ulubione"));
    expect(movePage).toHaveBeenLastCalledWith(["a", "c", "b", "d"], "b", true);

    fireEvent.dragStart(screen.getByRole("link", { name: "Alfa" }));
    const end = screen.getByTestId("end-pages");
    fireEvent.dragOver(end);
    expect(end.className).toContain("shadow-[inset_0_2px_0_var(--foreground)]");
    fireEvent.drop(end);
    expect(movePage).toHaveBeenLastCalledWith(["c", "b", "d", "a"], "a", false);

    fireEvent.dragStart(screen.getByRole("link", { name: "Gamma" }));
    fireEvent.dragOver(screen.getByTestId("end-favorites"));
    fireEvent.drop(screen.getByTestId("end-favorites"));
    expect(reorderPages).toHaveBeenLastCalledWith(["b", "c", "d", "a"]);
    expect(movePage).toHaveBeenCalledTimes(2);
  });

  it("moving the pointer out of the list clears the drop indicator", () => {
    render(<AppSidebar user={account} pages={[page("a", "Alfa", 0), page("b", "Beta", 1)]} />);
    fireEvent.dragStart(screen.getByRole("link", { name: "Beta" }));
    const row = screen.getByRole("link", { name: "Alfa" }).parentElement!;
    fireEvent.dragOver(row);
    expect(row.className).toContain("shadow-[inset_0_2px_0_var(--foreground)]");
    fireEvent.dragLeave(row, { relatedTarget: screen.getByRole("link", { name: "Ustawienia" }) });
    expect(row.className).not.toContain("shadow-");
  });

  it("page menu: rename, change icon, favorite, move up / down, delete", async () => {
    const user = userEvent.setup();
    pathname = "/strony/a";
    render(
      <AppSidebar
        user={account}
        pages={[page("a", "Książki", 0, { icon: "lucide:book-open" }), page("b", "Projekty", 1)]}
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
    expect(within(menu).getByRole("menuitem", { name: "Przenieś w górę" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(menu).getByRole("menuitem", { name: "Przenieś w górę" }));
    expect(reorderPages).not.toHaveBeenCalled();
    await user.click(within(menu).getByRole("menuitem", { name: "Przenieś w dół" }));
    expect(reorderPages).toHaveBeenCalledWith(["b", "a"]);
  });

  it("the expanded sidebar has no collapsed navigation", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <AppSidebar user={account} pages={[page("a", "Alfa", 0)]} />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("navigation", { name: "Główna nawigacja (zwinięta)" })).toBeNull();
  });

  it("a 56 px rail with module icons, pages, settings and the avatar", async () => {
    pathname = "/strony/b";
    render(
      <SidebarStateProvider initialCollapsed>
        <AppSidebar
          user={account}
          pages={[
            page("a", "Pomysły", 0, { icon: "lucide:rocket" }),
            page("b", "Książki", 1, { icon: "lucide:book-open", favorite: true }),
            page("c", "", 3, { icon: "" }),
          ]}
        />
      </SidebarStateProvider>,
    );
    const rail = screen.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" });
    expect(rail).toHaveClass("bg-panel");
    expect(rail).not.toHaveClass("bg-white");
    const sidebar = rail.closest("[data-slot=sidebar]")!;
    expect(sidebar).toHaveAttribute("data-state", "collapsed");
    expect(sidebar).toHaveAttribute("data-collapsible", "icon");
    expect(sidebar).toHaveClass("block");
    expect(rail.closest<HTMLElement>("[data-slot=sidebar-wrapper]")!.style.getPropertyValue("--sidebar-width-icon")).toBe("56px");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    const separators = rail.querySelectorAll("[data-slot=sidebar-separator]");
    expect(separators).toHaveLength(2);
    for (const k of separators) expect(k).toHaveClass("data-[orientation=horizontal]:w-6");
    expect(separators[0]).not.toHaveClass("data-[orientation=horizontal]:w-full");
    expect(within(rail).getByRole("img", { name: "Humaday" })).toBeInTheDocument();
    expect(within(rail).getByRole("img", { name: "Humaday" })).toBeInTheDocument();
    expect(within(rail).queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(within(rail).queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    inOrder(
      within(rail).getByRole("img", { name: "Humaday" }),
      within(rail).getByRole("button", { name: "Szukaj" }),
    );
    for (const [name, href] of [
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
      const link = within(rail).getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
    }
    act(() => within(rail).getByRole("link", { name: "Kalendarz" }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Kalendarz");
    inOrder(
      within(rail).getByRole("link", { name: "Pieniądze" }),
      within(rail).getByRole("link", { name: "Hasła" }),
      within(rail).getByRole("link", { name: "Nauka" }),
      within(rail).getByRole("link", { name: "Projekty" }),
      within(rail).getByRole("link", { name: "Podróże" }),
      within(rail).getByRole("link", { name: "Odżywianie" }),
      within(rail).getByRole("button", { name: "Nowa strona" }),
    );
    const pageLinks = within(rail)
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.startsWith("/strony/"));
    expect(pageLinks.map((l) => l.getAttribute("aria-label"))).toEqual(["Książki", "Pomysły", "Nowa strona"]);
    expect(pageLinks[0]).toHaveAttribute("aria-current", "page");
    expect(pageLinks[0]).toHaveClass("bg-black/5");
    expect(pageLinks[0].querySelector("[data-page-icon]")).toHaveAttribute("data-page-icon", "book-open");
    expect(within(rail).getByRole("link", { name: "Ustawienia" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(within(rail).getByRole("button", { name: "Konto Mejson" })).toBeInTheDocument();
    expect(within(rail).getByRole("button", { name: "Pomoc i opinie" })).toBeInTheDocument();
  });
});
