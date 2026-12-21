import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { patchBook: vi.fn(), setBookGoal: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./book-actions", () => actions);

import { BooksView } from "./books-view";
import { makeBook, BOOKS, learnData } from "./test-data";

beforeEach(() => {
  vi.clearAllMocks();
  actions.patchBook.mockResolvedValue({ ok: true });
  actions.setBookGoal.mockResolvedValue({ ok: true });
});

const page = () => screen.getByRole("textbox", { name: "Aktualna strona: Atomic Habits" });
const card = () => within(within(screen.getByRole("region", { name: /Czytam teraz/ })).getByRole("article", { name: "Atomic Habits" }));
const readTile = () => screen.getByRole("group", { name: "Przeczytane w 2026" });

function deferred() {
  let resolve!: (result: { ok: boolean; message?: string }) => void;
  const promise = new Promise<{ ok: boolean; message?: string }>((r) => (resolve = r));
  return { promise, resolve };
}

describe("reading now", () => {
  it("five quick \"+10\" end at +50, the saves go one by one and the last one wins", async () => {
    const user = userEvent.setup();
    const first = deferred();
    actions.patchBook.mockReturnValueOnce(first.promise);
    render(<BooksView data={learnData()} />);

    for (let i = 0; i < 5; i++) await user.click(card().getByRole("button", { name: "Dodaj 10 stron" }));
    expect(page()).toHaveValue("192");
    expect(actions.patchBook).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve({ ok: true }));
    await waitFor(() => expect(actions.patchBook).toHaveBeenLastCalledWith("b1", { page: 192 }));
    expect(actions.patchBook).toHaveBeenCalledTimes(2);
    expect(page()).toHaveValue("192");
  });

  it("a failed save brings back the last confirmed page", async () => {
    const user = userEvent.setup();
    const second = deferred();
    actions.patchBook.mockResolvedValueOnce({ ok: true }).mockReturnValueOnce(second.promise);
    render(<BooksView data={learnData()} />);

    await user.click(card().getByRole("button", { name: "Dodaj 10 stron" }));
    await user.click(card().getByRole("button", { name: "Dodaj 10 stron" }));
    expect(page()).toHaveValue("162");
    await act(async () => second.resolve({ ok: false, message: "Brak sieci" }));
    expect(page()).toHaveValue("152");
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("new server data during a save does not revert the chosen page", async () => {
    const user = userEvent.setup();
    const pendingSave = deferred();
    actions.patchBook.mockReturnValueOnce(pendingSave.promise);
    const { rerender } = render(<BooksView data={learnData()} />);
    await user.click(card().getByRole("button", { name: "Dodaj 10 stron" }));
    rerender(<BooksView data={learnData({ bookGoal: 20 })} />);
    expect(page()).toHaveValue("152");
    expect(readTile()).toHaveTextContent("6 z 20");

    await act(async () => pendingSave.resolve({ ok: true }));
    expect(page()).toHaveValue("152");
  });

  it("a typed page does not exceed the number of pages, and an empty one saves nothing", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);

    await user.clear(page());
    await user.tab();
    expect(page()).toHaveValue("142");
    expect(actions.patchBook).not.toHaveBeenCalled();

    await user.clear(page());
    await user.type(page(), "999{Enter}");
    expect(page()).toHaveValue("320");
    expect(actions.patchBook).toHaveBeenCalledExactlyOnceWith("b1", { page: 320 });
  });

  it("a book without a number of pages asks for it instead of showing the page buttons", () => {
    render(<BooksView data={learnData({ books: [makeBook({ title: "Stara", status: "now", pages: null, pct: 40 })] })} />);
    const oldCard = within(within(screen.getByRole("region", { name: /Czytam teraz/ })).getByRole("article", { name: "Stara" }));
    expect(oldCard.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(oldCard.getByRole("button", { name: "Podaj liczbę stron" })).toBeInTheDocument();
    expect(oldCard.queryByRole("button", { name: "Dodaj 10 stron" })).toBeNull();
  });
});

describe("challenge", () => {
  it("changing the goal updates the numbers at once, an error returns the previous goal", async () => {
    const user = userEvent.setup();
    const pendingSave = deferred();
    actions.setBookGoal.mockReturnValueOnce(pendingSave.promise);
    render(<BooksView data={learnData({ bookGoal: 7 })} />);
    expect(screen.getByText("Do końca roku 1 książka · ok. 0,7 miesięcznie")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Zmniejsz cel" }));
    expect(screen.getByText("Cel osiągnięty!")).toBeInTheDocument();
    expect(readTile()).toHaveTextContent("6 z 6");
    expect(actions.setBookGoal).toHaveBeenCalledExactlyOnceWith(6);

    await act(async () => pendingSave.resolve({ ok: false, message: "Brak sieci" }));
    expect(readTile()).toHaveTextContent("6 z 7");
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("several quick clicks on the goal: each one counts, the first and the last are saved", async () => {
    const user = userEvent.setup();
    const first = deferred();
    actions.setBookGoal.mockReturnValueOnce(first.promise);
    render(<BooksView data={learnData()} />);
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Zwiększ cel" }));
    expect(readTile()).toHaveTextContent("6 z 16");
    await act(async () => first.resolve({ ok: true }));
    expect(actions.setBookGoal.mock.calls).toEqual([[13], [16]]);
    expect(readTile()).toHaveTextContent("6 z 16");
  });

  it("the goal buttons stop at 1 and 60", () => {
    const { rerender } = render(<BooksView data={learnData({ bookGoal: 1 })} />);
    expect(screen.getByRole("button", { name: "Zmniejsz cel" })).toBeDisabled();
    rerender(<BooksView data={learnData({ bookGoal: 60 })} />);
    expect(screen.getByRole("button", { name: "Zwiększ cel" })).toBeDisabled();
  });

  it("the tooltip of a book on the shelf works from the keyboard", async () => {
    render(<BooksView data={learnData()} />);
    act(() => screen.getByRole("img", { name: /^Diuna, Frank Herbert/ }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Skończona 15 czerwca · 712 str. · ★★★★★");
  });
});

it("an empty module: the empty \"Czytam teraz\" text, and the buttons beside the title are disabled with a reason", () => {
  const { rerender } = render(<BooksView data={learnData({ books: [], courses: [], genres: [] })} />);
  expect(screen.getByText("Nic w trakcie. Zacznij którąś z listy „Do przeczytania”.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Gatunki/ })).toHaveAttribute("title", "Pojawią się po pierwszej książce");
  expect(screen.getByRole("button", { name: /^Ostatnio skończone/ })).toHaveAttribute("title", "Pojawią się po pierwszej przeczytanej książce");
  expect(screen.getByRole("button", { name: /^Kursy w toku/ })).toBeDisabled();
  // Genres left after the last book is gone can still be edited
  rerender(<BooksView data={learnData({ books: [], courses: [] })} />);
  expect(screen.getByRole("button", { name: /^Gatunki/ })).toBeEnabled();
});

it("with books but none read this year, genres can still be edited and filled", async () => {
  const user = userEvent.setup();
  render(<BooksView data={learnData({ books: [makeBook({ title: "Bez gatunku" })] })} />);
  await user.click(screen.getByRole("button", { name: /^Gatunki/ }));
  const panel = screen.getByRole("dialog", { name: "Gatunki" });
  expect(within(panel).getByText("Brak przeczytanych w 2026.")).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: "Uzupełnij" }));
  expect(screen.getByRole("dialog", { name: /Uzupełnij gatunki|gatunk/ })).toBeInTheDocument();
});

it("\"Ostatnio skończone\" is the four latest, an imported one without a date goes last", () => {
  render(<BooksView data={learnData({ books: [makeBook({ id: "none", title: "Bez daty", status: "read" }), ...BOOKS.slice(2, 5)] })} />);
  fireEvent.click(screen.getByRole("button", { name: /^Ostatnio skończone/ }));
  const list = within(screen.getByRole("dialog", { name: "Ostatnio skończone" })).getAllByRole("listitem");
  expect(list.map((li) => li.querySelector("[data-title]")?.textContent)).toEqual(["Psychologia pieniędzy", "Deep Work", "Zero to One", "Bez daty"]);
});
