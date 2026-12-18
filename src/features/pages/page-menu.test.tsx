import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/strony/b";
const {
  push,
  replace,
  toast,
  reorderPages,
  deletePage,
  restorePage,
  setPageIcon,
  setFavorite,
  countPageRows,
  renamePage,
} = vi.hoisted(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    countPageRows: vi.fn(),
    toast: Object.assign(vi.fn(), { error: vi.fn() }),
    reorderPages: vi.fn(),
    deletePage: vi.fn(),
    restorePage: vi.fn(),
    setPageIcon: vi.fn(),
    setFavorite: vi.fn(),
    renamePage: vi.fn(),
  }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, replace, back: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => ({
  reorderPages,
  deletePage,
  restorePage,
  setPageIcon,
  setFavorite,
  countPageRows,
  renamePage,
}));

import type { PageSummary } from "./load-pages";
import { PageMenu } from "./page-menu";
import { usePagesStore } from "./use-pages-store";

// jsdom needs a few seconds to render the whole set (about 2000 buttons)
vi.mock("lucide-react/dynamic", () => ({ iconNames: ["rocket", "accessibility"], DynamicIcon: () => null }));

function page(id: string, title: string, extra: Partial<PageSummary> = {}): PageSummary {
  return { id, title, icon: "▤", favorite: false, templateKey: "books", position: 0, color: "#18181b", rowCount: 11, children: [], ...extra };
}

const INITIAL = [page("a", "Alfa"), page("b", "Books"), page("c", "Gamma")];

// The real store, so optimistic changes show in `pages`
function Harness({ onRename = vi.fn() }: { onRename?: () => void }) {
  const store = usePagesStore(INITIAL);
  const books = store.pages.find((p) => p.id === "b");
  return (
    <>
      <output data-testid="order">{store.pages.map((p) => p.id).join(",")}</output>
      <output data-testid="icon">{books?.icon}</output>
      {books && <PageMenu page={books} pages={store.pages} store={store} onRename={onRename} />}
    </>
  );
}

async function openMenu() {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "Menu strony Books" }));
  return user;
}

describe("PageMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathname = "/strony/b";
    reorderPages.mockResolvedValue({ ok: true });
    deletePage.mockResolvedValue({ ok: true });
    // By default the fresh row count has not arrived yet, so the dialog shows the one from the page list
    countPageRows.mockReturnValue(new Promise(() => {}));
    restorePage.mockResolvedValue({ ok: true });
    setPageIcon.mockResolvedValue({ ok: true });
    setFavorite.mockResolvedValue({ ok: true });
    renamePage.mockResolvedValue({ ok: true });
  });

  it("shows the items from the design and the add-to-favorites item (its name has no \"★\")", async () => {
    await openMenu();
    const menu = screen.getByRole("menu", { name: "Strona Books" });
    for (const name of ["Zmień nazwę", "Zmień ikonę", "Dodaj do ulubionych", "Usuń stronę"]) {
      expect(within(menu).getByRole("menuitem", { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(within(menu).getByText("F2")).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: /Duplikuj/ })).toBeNull();
    expect(within(menu).queryByText("Przenieś wyżej / niżej")).toBeNull();
    expect(screen.queryByRole("button", { name: "Przenieś wyżej" })).toBeNull();
  });

  it("rename closes the menu and calls onRename", async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(<Harness onRename={onRename} />);
    await user.click(screen.getByRole("button", { name: "Menu strony Books" }));
    await user.click(screen.getByRole("menuitem", { name: /Zmień nazwę/ }));
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("moving up or down calls reorderPages with the swapped order", async () => {
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Przenieś w górę/ }));
    expect(reorderPages).toHaveBeenLastCalledWith(["b", "a", "c"]);
    expect(screen.getByTestId("order")).toHaveTextContent("b,a,c");

    await user.click(screen.getByRole("button", { name: "Menu strony Books" }));
    await user.click(screen.getByRole("menuitem", { name: /Przenieś w dół/ }));
    expect(reorderPages).toHaveBeenLastCalledWith(["a", "b", "c"]);
  });

  it("moves within a section: a favorite page swaps with the neighboring favorite", async () => {
    const list = [page("a", "Alfa", { favorite: true }), page("x", "Iks"), page("b", "Books", { favorite: true })];
    function FavoritesHarness() {
      const store = usePagesStore(list);
      const books = store.pages.find((p) => p.id === "b")!;
      return (
        <>
          <output data-testid="order">{store.pages.map((p) => p.id).join(",")}</output>
          <PageMenu page={books} pages={store.pages} store={store} onRename={vi.fn()} />
        </>
      );
    }
    const user = userEvent.setup();
    render(<FavoritesHarness />);
    await user.click(screen.getByRole("button", { name: "Menu strony Books" }));
    // Books is the last favorite, although Iks (not a favorite) stands before it in the full list
    expect(screen.getByRole("menuitem", { name: /Przenieś w dół/ })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("menuitem", { name: /Przenieś w górę/ }));
    expect(reorderPages).toHaveBeenLastCalledWith(["b", "x", "a"]);
    expect(screen.getByTestId("order")).toHaveTextContent("b,x,a");
  });

  it("an error saving the order undoes the change and shows a toast", async () => {
    reorderPages.mockResolvedValue({ ok: false, message: "x" });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Przenieś w górę/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."),
    );
    expect(screen.getByTestId("order")).toHaveTextContent("a,b,c");
  });

  it("change icon: a color changes the current icon and keeps the popover, a choice and removal close it", async () => {
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Zmień ikonę/ }));
    await user.click(screen.getByRole("button", { name: "start" }));
    expect(setPageIcon).toHaveBeenLastCalledWith("b", "lucide:rocket#0");
    expect(screen.getByTestId("icon")).toHaveTextContent("lucide:rocket#0");
    expect(screen.queryByRole("group", { name: "Ikona" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Menu strony Books" }));
    await user.click(screen.getByRole("menuitem", { name: /Zmień ikonę/ }));
    await user.click(screen.getByRole("radio", { name: "Zielony" }));
    expect(setPageIcon).toHaveBeenLastCalledWith("b", "lucide:rocket#1");
    await user.click(screen.getByRole("button", { name: "Usuń ikonę" }));
    expect(setPageIcon).toHaveBeenLastCalledWith("b", "");
    expect(screen.queryByRole("group", { name: "Ikona" })).toBeNull();
  });

  it("favorites: adding calls setFavorite(id, true)", async () => {
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: "Dodaj do ulubionych" }));
    expect(setFavorite).toHaveBeenCalledWith("b", true);
  });

  it("delete asks for confirmation; then calls deletePage, shows a toast with undo and returns to /dzis", async () => {
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Usunąć stronę „Books”?")).toBeInTheDocument();
    expect(
      within(dialog).getByText("11 wierszy trafi do kosza na 30 dni. Daty z tej strony znikną z kalendarza."),
    ).toBeInTheDocument();
    expect(deletePage).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(deletePage).toHaveBeenCalledWith("b"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dzis"));
    await waitFor(() => expect(screen.getByTestId("order")).toHaveTextContent("a,c"));

    expect(toast).toHaveBeenCalledWith(
      "Usunięto",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
    );
    const options = toast.mock.calls[0][1] as { action: { onClick: () => void } };
    options.action.onClick();
    expect(restorePage).toHaveBeenCalledWith("b");
  });

  it("does not navigate when a page other than the current one was deleted", async () => {
    pathname = "/strony/a";
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(deletePage).toHaveBeenCalled());
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("deleting the open page navigates at once, without waiting for the server", async () => {
    let finish: (v: { ok: true }) => void = () => {};
    deletePage.mockReturnValue(new Promise((r) => (finish = r)));
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Usuń" }));
    expect(deletePage).toHaveBeenCalledWith("b");
    // The response (with the refreshed route of the deleted page) has not arrived yet, and the navigation already
    // started
    expect(replace).toHaveBeenCalledWith("/dzis");
    expect(toast).not.toHaveBeenCalled();
    finish({ ok: true });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Usunięto", expect.anything()));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("the dialog fetches a fresh row count on opening and shows it", async () => {
    let finish: (v: { ok: true; count: number }) => void = () => {};
    countPageRows.mockReturnValue(new Promise((r) => (finish = r)));
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(countPageRows).toHaveBeenCalledWith("b");
    expect(within(dialog).getByText(/^11 wierszy trafi/)).toBeInTheDocument();
    finish({ ok: true, count: 3 });
    expect(await within(dialog).findByText(/^3 wiersze trafią do kosza na 30 dni\./)).toBeInTheDocument();
  });

  it("an error reading the row count keeps the number from the page list", async () => {
    countPageRows.mockResolvedValue({ ok: false, message: "x" });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(countPageRows).toHaveBeenCalled());
    expect(within(dialog).getByText(/^11 wierszy trafi/)).toBeInTheDocument();
  });

  it("a deletion error keeps the dialog open and shows a toast", async () => {
    deletePage.mockResolvedValue({ ok: false, message: "x" });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByTestId("order")).toHaveTextContent("a,b,c");
  });

  it("a failed undo shows an error toast", async () => {
    restorePage.mockResolvedValue({ ok: false, message: "x" });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const options = toast.mock.calls[0][1] as { action: { onClick: () => Promise<void> } };
    await options.action.onClick();
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");

    toast.error.mockClear();
    restorePage.mockRejectedValue(new Error("sieć"));
    await options.action.onClick();
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("undo when a module of this kind already exists: the toast says why", async () => {
    const message = "Masz już taką stronę z dawnego katalogu. Usuń ją, żeby przywrócić tę z Kosza.";
    restorePage.mockResolvedValue({ ok: false, message });
    const user = await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Usuń stronę/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await (toast.mock.calls[0][1] as { action: { onClick: () => Promise<void> } }).action.onClick();
    expect(toast.error).toHaveBeenCalledWith(message);
  });

  it("word forms in the confirmation: 1, 2 and 12 rows", async () => {
    const { DeletePageDialog } = await import("./delete-page-dialog");
    const cases: [number, string][] = [
      [1, "1 wiersz trafi do kosza na 30 dni."],
      [2, "2 wiersze trafią do kosza na 30 dni."],
      [12, "12 wierszy trafi do kosza na 30 dni."],
      [0, "Strona trafi do kosza na 30 dni."],
    ];
    for (const [n, fragment] of cases) {
      const { unmount } = render(
        <DeletePageDialog page={page("b", "Books", { rowCount: n })} open onOpenChange={vi.fn()} onDeleted={vi.fn()} />,
      );
      expect(screen.getByText(new RegExp(`^${fragment.replace(/[.]/g, "\\.")}`))).toBeInTheDocument();
      unmount();
    }
  });

  it("the delete dialog follows the Sport pattern: compact 400 px, pop shadow, gray footer, trash icon", async () => {
    const { DeletePageDialog } = await import("./delete-page-dialog");
    render(<DeletePageDialog page={page("b", "Books", { rowCount: 3 })} open onOpenChange={vi.fn()} onDeleted={vi.fn()} />);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.className).toContain("shadow-pop");
    expect(dialog.className).toContain("w-[min(400px,calc(100%-32px))]");
    const remove = within(dialog).getByRole("button", { name: "Usuń" });
    expect(remove.querySelector("svg")).not.toBeNull();
    expect(remove.parentElement?.className).toContain("bg-black/[.025]");
  });

});
