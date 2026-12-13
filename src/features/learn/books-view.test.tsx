import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { patchBook: vi.fn(), setBookGoal: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./book-actions", () => akcje);

import { BooksView } from "./books-view";
import { ksiazka, KSIAZKI, learnData } from "./test-data";

beforeEach(() => {
  vi.clearAllMocks();
  akcje.patchBook.mockResolvedValue({ ok: true });
  akcje.setBookGoal.mockResolvedValue({ ok: true });
});

const strona = () => screen.getByRole("textbox", { name: "Aktualna strona: Atomic Habits" });
const karta = () => within(within(screen.getByRole("region", { name: /Czytam teraz/ })).getByRole("article", { name: "Atomic Habits" }));

// Zapis, na który odpowiada test
function odroczony() {
  let koniec!: (w: { ok: boolean; message?: string }) => void;
  const obietnica = new Promise<{ ok: boolean; message?: string }>((r) => (koniec = r));
  return { obietnica, koniec };
}

describe("Czytam teraz", () => {
  it("pięć szybkich „+10” kończy na +50, zapisy idą po kolei i wygrywa ostatni", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.patchBook.mockReturnValueOnce(pierwszy.obietnica);
    render(<BooksView data={learnData()} />);

    for (let i = 0; i < 5; i++) await user.click(karta().getByRole("button", { name: "Dodaj 10 stron" }));
    expect(strona()).toHaveValue("192");
    expect(akcje.patchBook).toHaveBeenCalledTimes(1);

    await act(async () => pierwszy.koniec({ ok: true }));
    await waitFor(() => expect(akcje.patchBook).toHaveBeenLastCalledWith("b1", { page: 192 }));
    expect(akcje.patchBook).toHaveBeenCalledTimes(2);
    expect(strona()).toHaveValue("192");
  });

  it("błąd zapisu przywraca ostatnią potwierdzoną stronę", async () => {
    const user = userEvent.setup();
    const drugi = odroczony();
    akcje.patchBook.mockResolvedValueOnce({ ok: true }).mockReturnValueOnce(drugi.obietnica);
    render(<BooksView data={learnData()} />);

    await user.click(karta().getByRole("button", { name: "Dodaj 10 stron" }));
    await user.click(karta().getByRole("button", { name: "Dodaj 10 stron" }));
    expect(strona()).toHaveValue("162");
    await act(async () => drugi.koniec({ ok: false, message: "Brak sieci" }));
    expect(strona()).toHaveValue("152");
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("nowe dane z serwera w trakcie zapisu nie cofają wybranej strony", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.patchBook.mockReturnValueOnce(zapis.obietnica);
    const { rerender } = render(<BooksView data={learnData()} />);
    await user.click(karta().getByRole("button", { name: "Dodaj 10 stron" }));
    rerender(<BooksView data={learnData({ bookGoal: 20 })} />);
    expect(strona()).toHaveValue("152");
    expect(screen.getByText(/^6 z 20 książek/)).toBeInTheDocument();

    await act(async () => zapis.koniec({ ok: true }));
    expect(strona()).toHaveValue("152");
  });

  it("wpisana strona nie przekracza liczby stron, a pusta nic nie zapisuje", async () => {
    const user = userEvent.setup();
    render(<BooksView data={learnData()} />);

    await user.clear(strona());
    await user.tab();
    expect(strona()).toHaveValue("142");
    expect(akcje.patchBook).not.toHaveBeenCalled();

    await user.clear(strona());
    await user.type(strona(), "999{Enter}");
    expect(strona()).toHaveValue("320");
    expect(akcje.patchBook).toHaveBeenCalledExactlyOnceWith("b1", { page: 320 });
  });

  it("książka bez liczby stron prosi o nią zamiast przycisków stron", () => {
    render(<BooksView data={learnData({ books: [ksiazka({ title: "Stara", status: "now", pages: null, pct: 40 })] })} />);
    const stara = within(within(screen.getByRole("region", { name: /Czytam teraz/ })).getByRole("article", { name: "Stara" }));
    expect(stara.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(stara.getByRole("button", { name: "Podaj liczbę stron" })).toBeInTheDocument();
    expect(stara.queryByRole("button", { name: "Dodaj 10 stron" })).toBeNull();
  });
});

describe("Wyzwanie", () => {
  it("zmiana celu od razu przelicza liczby, błąd oddaje poprzedni cel", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.setBookGoal.mockReturnValueOnce(zapis.obietnica);
    render(<BooksView data={learnData({ bookGoal: 7 })} />);
    expect(screen.getByText("Do końca roku 1 książka · ok. 0,7 miesięcznie")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Zmniejsz cel" }));
    expect(screen.getByText("Cel osiągnięty!")).toBeInTheDocument();
    expect(screen.getByText(/^6 z 6 książek w 2026/)).toBeInTheDocument();
    expect(akcje.setBookGoal).toHaveBeenCalledExactlyOnceWith(6);

    await act(async () => zapis.koniec({ ok: false, message: "Brak sieci" }));
    expect(screen.getByText(/^6 z 7 książek w 2026/)).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Brak sieci");
  });

  it("kilka szybkich kliknięć celu: każde się liczy, zapisuje się pierwsze i ostatnie", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.setBookGoal.mockReturnValueOnce(pierwszy.obietnica);
    render(<BooksView data={learnData()} />);
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Zwiększ cel" }));
    expect(screen.getByText(/^6 z 16 książek/)).toBeInTheDocument();
    await act(async () => pierwszy.koniec({ ok: true }));
    expect(akcje.setBookGoal.mock.calls).toEqual([[13], [16]]);
    expect(screen.getByText(/^6 z 16 książek/)).toBeInTheDocument();
  });

  it("cel z przycisków kończy się na 1 i 60", () => {
    const { rerender } = render(<BooksView data={learnData({ bookGoal: 1 })} />);
    expect(screen.getByRole("button", { name: "Zmniejsz cel" })).toBeDisabled();
    rerender(<BooksView data={learnData({ bookGoal: 60 })} />);
    expect(screen.getByRole("button", { name: "Zwiększ cel" })).toBeDisabled();
  });

  it("dymek książki na półce działa z klawiatury", async () => {
    render(<BooksView data={learnData()} />);
    act(() => screen.getByRole("img", { name: /^Diuna, Frank Herbert/ }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Skończona 15 czerwca · 712 str. · ★★★★★");
  });
});

it("pusty moduł: teksty pustych kart zamiast list", () => {
  render(<BooksView data={learnData({ books: [], courses: [] })} />);
  expect(screen.getByText("Nic w trakcie. Zacznij którąś z listy „Do przeczytania”.")).toBeInTheDocument();
  expect(screen.getByText("Brak przeczytanych w 2026.")).toBeInTheDocument();
  expect(screen.getByText("Skończ książkę, żeby pojawiła się tutaj.")).toBeInTheDocument();
  expect(screen.getByText("Nie masz kursu w trakcie.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wszystkie kursy →" })).toHaveAttribute("href", "/nauka/kursy");
});

it("„Ostatnio skończone” to cztery najnowsze, przejęta bez daty na końcu", () => {
  render(<BooksView data={learnData({ books: [ksiazka({ id: "bez", title: "Bez daty", status: "read" }), ...KSIAZKI.slice(2, 5)] })} />);
  const lista = within(screen.getByRole("region", { name: /Ostatnio skończone/ })).getAllByRole("listitem");
  expect(lista.map((li) => li.querySelector("[data-tytul]")?.textContent)).toEqual(["Psychologia pieniędzy", "Deep Work", "Zero to One", "Bez daty"]);
});
