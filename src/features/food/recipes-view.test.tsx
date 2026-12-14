import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, przepisy, produkty, pozycje } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  przepisy: { saveRecipe: vi.fn(), undoSaveRecipe: vi.fn(), toggleFavorite: vi.fn(), deleteRecipe: vi.fn(), undoDeleteRecipe: vi.fn() },
  produkty: { saveProduct: vi.fn(), undoSaveProduct: vi.fn(), deleteProduct: vi.fn(), restoreProduct: vi.fn() },
  pozycje: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./recipe-actions", () => przepisy);
vi.mock("./product-actions", () => produkty);
vi.mock("./entry-actions", () => pozycje);
// Nagłówek modułu potrzebuje paska bocznego i powiadomień
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => <header>{webAction}</header> }));

import type { FoodData } from "./model";
import { RecipesView } from "./recipes-view";
import { foodData } from "./test-data";

// Okna z biblioteką kilkuset produktów rysują się w jsdom wolno, gdy testy idą równolegle
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  vi.resetAllMocks();
  przepisy.saveRecipe.mockResolvedValue({ ok: true, id: "n1", undo: { id: "n1", before: null } });
  przepisy.deleteRecipe.mockResolvedValue({ ok: true, undo: { id: "kur", entries: [] }, removed: 5 });
  przepisy.undoDeleteRecipe.mockResolvedValue({ ok: true });
  przepisy.undoSaveRecipe.mockResolvedValue({ ok: true });
  przepisy.toggleFavorite.mockResolvedValue({ ok: true });
  produkty.saveProduct.mockResolvedValue({ ok: true, id: "np", recipes: 0, undo: { id: "np", before: null } });
  produkty.deleteProduct.mockResolvedValue({ ok: true });
  produkty.undoSaveProduct.mockResolvedValue({ ok: true });
  produkty.restoreProduct.mockResolvedValue({ ok: true });
  pozycje.changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: [] } });
});

const pokaz = (zmiany: Partial<FoodData> = {}, adres: { openRecipe?: string; openNew?: boolean } = {}) => ({
  user: userEvent.setup(),
  ...render(<RecipesView data={foodData(zmiany)} {...adres} />),
});
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const okno = (name: string) => within(screen.getByRole("dialog", { name }));
const cofnij = () => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick();

describe("Produkty", () => {
  it("„ryz” znajduje „Ryż”", async () => {
    const { user } = pokaz();
    await user.type(screen.getByRole("textbox", { name: "Szukaj produktu" }), "ryz jas");
    expect(await screen.findByRole("button", { name: "Ryż jaśminowy" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Banan" })).not.toBeInTheDocument());
  });

  it("bez szukania widać 10, a „Pokaż więcej” dokłada następne", async () => {
    const { user } = pokaz();
    const ile = () => within(screen.getByRole("region", { name: /Produkty/ })).getAllByRole("button", { name: /^Edytuj: / }).length;
    expect(ile()).toBe(10);
    await user.click(przycisk("Pokaż więcej"));
    expect(ile()).toBe(60);
  });

  it("walidacja: puste pola, zakres i brak wagi miary nie wychodzą na serwer", async () => {
    const { user } = pokaz();
    await user.click(przycisk("Nowy produkt"));
    const d = okno("Nowy produkt");
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(d.getByText("Podaj nazwę produktu.")).toBeInTheDocument();
    expect(d.getByText("Wpisz kcal i makro jako liczby (np. 4,7).")).toBeInTheDocument();

    await user.type(d.getByLabelText("Nazwa produktu"), "Ser testowy");
    await user.type(d.getByLabelText("Kcal na 100"), "950");
    for (const pole of ["Białko na 100", "Tłuszcz na 100", "Węglowodany na 100"]) await user.type(d.getByLabelText(pole), "10");
    expect(d.getByText(/kcal do 900/)).toBeInTheDocument();
    await user.clear(d.getByLabelText("Kcal na 100"));
    await user.type(d.getByLabelText("Kcal na 100"), "170");
    await user.click(d.getByRole("radio", { name: "plaster" }));
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(d.getByText("Podaj, ile to g: od 1 do 2000.")).toBeInTheDocument();
    expect(produkty.saveProduct).not.toHaveBeenCalled();

    await user.type(d.getByLabelText("Waga miary"), "20,5");
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(produkty.saveProduct).toHaveBeenCalledWith(null, { name: "Ser testowy", unit: "g", kcal: 170, p: 10, f: 10, c: 10, measure: "plaster", weight: 20.5 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await cofnij();
    expect(produkty.undoSaveProduct).toHaveBeenCalledWith({ id: "np", before: null });
  });

  it("ostrzega dopiero przy różnicy kcal ponad 15%", async () => {
    const { user } = pokaz();
    await user.click(przycisk("Nowy produkt"));
    const d = okno("Nowy produkt");
    for (const [pole, v] of [["Białko na 100", "10"], ["Tłuszcz na 100", "0"], ["Węglowodany na 100", "15"], ["Kcal na 100", "115"]]) await user.type(d.getByLabelText(pole), v);
    expect(d.queryByText("Kcal nie pasują do makro")).not.toBeInTheDocument();
    await user.clear(d.getByLabelText("Kcal na 100"));
    await user.type(d.getByLabelText("Kcal na 100"), "116");
    expect(d.getByText(/Z makro wychodzi 100 kcal .* a wpisano 116 — różnica 16%/)).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Zapisz mimo różnicy" })).toBeInTheDocument();
  });

  it("miary używanej w przepisie nie da się usunąć, a używanego produktu skasować", async () => {
    const { user } = pokaz();
    await user.click(przycisk("Edytuj: Banan"));
    const d = okno("Edytuj produkt");
    expect(d.getByRole("button", { name: "Usuń produkt" })).toBeDisabled();
    await user.click(d.getByRole("radio", { name: "bez miary" }));
    expect(d.getByText("Tej miary używają przepisy (2). Możesz ją zmienić na inną, ale nie usunąć.")).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(produkty.saveProduct).not.toHaveBeenCalled();
  });

  it("nieużywany własny produkt usuwa się z „Cofnij”", async () => {
    const { user } = pokaz({ recipes: [], entries: [] });
    await user.click(przycisk("Edytuj: Banan"));
    await user.click(okno("Edytuj produkt").getByRole("button", { name: "Usuń produkt" }));
    expect(produkty.deleteProduct).toHaveBeenCalledWith("p-ban");
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await cofnij();
    expect(produkty.restoreProduct).toHaveBeenCalledWith("p-ban");
  });
});

describe("Przepis", () => {
  it("walidacja, a potem zapis składników wybranych strzałkami i Enterem", async () => {
    const { user } = pokaz({}, { openNew: true });
    const d = okno("Nowy przepis");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(d.getByText("Podaj nazwę przepisu.")).toBeInTheDocument();
    expect(d.getByText("1–600 min.")).toBeInTheDocument();
    expect(d.getByText("Dodaj co najmniej jeden składnik z bazy.")).toBeInTheDocument();

    await user.type(d.getByLabelText("Nazwa przepisu"), "bowl z łososiem");
    expect(d.getByText("Taki przepis już jest w bazie.")).toBeInTheDocument();
    await user.clear(d.getByLabelText("Nazwa przepisu"));
    await user.type(d.getByLabelText("Nazwa przepisu"), "Omlet");
    await user.type(d.getByLabelText("Czas w minutach"), "12");

    await user.type(d.getByRole("combobox"), "ryz");
    const druga = d.getAllByRole("option")[1].textContent!;
    await user.keyboard("{ArrowDown}{Enter}");
    const ilosc = d.getByRole("textbox", { name: /^Ilość: / });
    expect(druga).toContain(ilosc.getAttribute("aria-label")!.replace("Ilość: ", ""));
    await waitFor(() => expect(ilosc).toHaveFocus());
    await user.clear(ilosc);
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(d.getByText(/Ilość każdego składnika: od 1 do 2000 g/)).toBeInTheDocument();
    expect(przepisy.saveRecipe).not.toHaveBeenCalled();

    await user.type(ilosc, "80");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(przepisy.saveRecipe).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Omlet", timeMin: 12, servings: 1, items: [expect.objectContaining({ qty: 80, inMeasure: false })] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await cofnij();
    expect(przepisy.undoSaveRecipe).toHaveBeenCalledWith({ id: "n1", before: null });
  });

  it("nowy produkt wraca do składników, a wpisana treść przepisu zostaje", async () => {
    const { user } = pokaz({}, { openNew: true });
    await user.type(screen.getByLabelText("Nazwa przepisu"), "Pasta");
    await user.type(screen.getByLabelText("Kroki przygotowania"), "Wymieszaj.");
    await user.type(screen.getByRole("combobox"), "qwerty ser{Enter}");

    const p = okno("Nowy produkt");
    expect(p.getByLabelText("Nazwa produktu")).toHaveValue("Qwerty ser");
    for (const pole of ["Białko na 100", "Tłuszcz na 100", "Węglowodany na 100"]) await user.type(p.getByLabelText(pole), "10");
    await user.type(p.getByLabelText("Kcal na 100"), "170");
    await user.click(p.getByRole("button", { name: "Zapisz produkt" }));

    const d = await waitFor(() => okno("Nowy przepis"));
    expect(d.getByRole("textbox", { name: "Ilość: Qwerty ser" })).toHaveValue("100");
    expect(d.getByLabelText("Nazwa przepisu")).toHaveValue("Pasta");
    expect(d.getByLabelText("Kroki przygotowania")).toHaveValue("Wymieszaj.");
    await user.type(d.getByLabelText("Czas w minutach"), "5");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(przepisy.saveRecipe).toHaveBeenCalledWith(null, expect.objectContaining({ steps: ["Wymieszaj."], items: [{ productId: "np", qty: 100, inMeasure: false }] }));
  });

  it("edycja z panelu zaczyna od zapisanej treści", async () => {
    const { user } = pokaz({}, { openRecipe: "jaj" });
    await user.click(przycisk("Więcej akcji przepisu"));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    const d = okno("Edytuj przepis");
    await user.clear(d.getByLabelText("Czas w minutach"));
    await user.type(d.getByLabelText("Czas w minutach"), "15");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    const { name, meal, servings, steps, items } = foodData().recipes.find((r) => r.id === "jaj")!;
    expect(przepisy.saveRecipe).toHaveBeenCalledWith("jaj", { name, meal, servings, steps, items, timeMin: 15 });
  });

  it("usunięcie mówi, ile pozycji zniknęło z planu, i da się cofnąć", async () => {
    const { user } = pokaz({}, { openRecipe: "kur" });
    await user.click(przycisk("Więcej akcji przepisu"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(przepisy.deleteRecipe).toHaveBeenCalledWith("kur");
    await waitFor(() => expect(toast.mock.lastCall![0]).toBe("Usunięto przepis: Kurczak teriyaki z ryżem · z planu zniknęło 5 pozycji"));
    expect(router.replace).toHaveBeenCalledWith("/odzywianie/przepisy", { scroll: false });
    await cofnij();
    expect(przepisy.undoDeleteRecipe).toHaveBeenCalledWith({ id: "kur", entries: [] });
  });

  it("„Do planu” zapisuje wybrany dzień, posiłek i porcje", async () => {
    const { user } = pokaz();
    await user.click(przycisk("Kurczak teriyaki z ryżem"));
    const d = okno("Kurczak teriyaki z ryżem");
    await user.click(d.getByRole("button", { name: "Więcej porcji" }));
    expect(d.getByText("300 g")).toBeInTheDocument();
    await user.click(d.getByRole("radio", { name: "Kolacja" }));
    await user.click(d.getByRole("radio", { name: /nd/ }));
    await user.click(d.getByRole("button", { name: "Do planu" }));
    await waitFor(() => expect(pozycje.changeEntries).toHaveBeenCalledWith([expect.objectContaining({ op: "add", date: "2026-11-22", meal: "di", recipeId: "kur", qty: 2 })]));
  });

  it("produkt „do dziś” w mierze zapisuje gramy i liczbę miar", async () => {
    const { user } = pokaz();
    await user.click(przycisk("Do dziś: Banan"));
    const d = okno("Banan");
    await user.clear(d.getByLabelText("Ilość produktu"));
    await user.type(d.getByLabelText("Ilość produktu"), "1,5");
    await user.click(d.getByRole("button", { name: "Dodaj do dziś" }));
    await waitFor(() => expect(pozycje.changeEntries).toHaveBeenCalledWith([expect.objectContaining({ date: "2026-11-17", meal: "sn", productId: "p-ban", qty: 180, measureQty: 1.5 })]));
  });
});

it("konto bez wagi, przepisów i pozycji: bez NaN i z przyciskiem pierwszego przepisu", async () => {
  const { user, container } = pokaz({ recipes: [], products: [], entries: [], goals: [], trainings: {}, shopping: [], weightKg: null });
  expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
  await user.click(przycisk("Dodaj pierwszy przepis"));
  expect(screen.getByRole("dialog", { name: "Nowy przepis" }).textContent).not.toMatch(/NaN|Infinity/);
});
