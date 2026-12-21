import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, recipes, products, entryRows } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  recipes: { saveRecipe: vi.fn(), undoSaveRecipe: vi.fn(), toggleFavorite: vi.fn(), deleteRecipe: vi.fn(), undoDeleteRecipe: vi.fn() },
  products: { saveProduct: vi.fn(), undoSaveProduct: vi.fn(), deleteProduct: vi.fn(), restoreProduct: vi.fn() },
  entryRows: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./recipe-actions", () => recipes);
vi.mock("./product-actions", () => products);
vi.mock("./entry-actions", () => entryRows);
// The module header needs the sidebar and notifications
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: ({ webAction }: { webAction: React.ReactNode }) => <header>{webAction}</header> }));

import type { FoodData } from "./model";
import { RecipesView } from "./recipes-view";
import { foodData } from "./test-data";

// Dialogs with a library of several hundred products render slowly in jsdom when tests run in parallel
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  vi.resetAllMocks();
  recipes.saveRecipe.mockResolvedValue({ ok: true, id: "n1", undo: { id: "n1", before: null } });
  recipes.deleteRecipe.mockResolvedValue({ ok: true, undo: { id: "kur", entries: [] }, removed: 5 });
  recipes.undoDeleteRecipe.mockResolvedValue({ ok: true });
  recipes.undoSaveRecipe.mockResolvedValue({ ok: true });
  recipes.toggleFavorite.mockResolvedValue({ ok: true });
  products.saveProduct.mockResolvedValue({ ok: true, id: "np", recipes: 0, undo: { id: "np", before: null } });
  products.deleteProduct.mockResolvedValue({ ok: true });
  products.undoSaveProduct.mockResolvedValue({ ok: true });
  products.restoreProduct.mockResolvedValue({ ok: true });
  entryRows.changeEntries.mockResolvedValue({ ok: true, undo: { upsert: [], remove: [] } });
});

const show = (changes: Partial<FoodData> = {}, params: { openRecipe?: string; openNew?: boolean } = {}) => ({
  user: userEvent.setup(),
  ...render(<RecipesView data={foodData(changes)} {...params} />),
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));
const undo = () => (toast.mock.lastCall![1] as { action: { onClick: () => Promise<void> } }).action.onClick();

describe("Products", () => {
  it("\"ryz\" finds \"Ryż\"", async () => {
    const { user } = show();
    await user.type(screen.getByRole("textbox", { name: "Szukaj produktu" }), "ryz jas");
    expect(await screen.findByRole("button", { name: "Ryż jaśminowy" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Banan" })).not.toBeInTheDocument());
  });

  it("without a search 10 show, and \"Pokaż więcej\" adds the next ones", async () => {
    const { user } = show();
    const count = () => within(screen.getByRole("region", { name: /Produkty/ })).getAllByRole("button", { name: /^Edytuj: / }).length;
    expect(count()).toBe(10);
    await user.click(button("Pokaż więcej"));
    expect(count()).toBe(60);
  });

  it("validation: empty fields, range and a missing measure weight do not reach the server", async () => {
    const { user } = show();
    await user.click(button("Nowy produkt"));
    const d = dialog("Co to za produkt?");
    await user.click(d.getByRole("button", { name: "Dalej" }));
    expect(d.getByText("Podaj nazwę produktu.")).toBeInTheDocument();
    await user.type(d.getByLabelText("Nazwa produktu"), "Ser testowy");
    await user.click(d.getByRole("radio", { name: "plaster" }));
    await user.click(d.getByRole("button", { name: "Dalej" }));
    expect(d.getByText("Podaj, ile to g: od 1 do 2000.")).toBeInTheDocument();
    await user.type(d.getByLabelText("Waga miary"), "20,5");
    await user.click(d.getByRole("button", { name: "Dalej" }));

    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(d.getByText("Wpisz kcal i makro jako liczby (np. 4,7).")).toBeInTheDocument();
    await user.type(d.getByLabelText("Kcal na 100"), "950");
    for (const field of ["Białko na 100", "Tłuszcz na 100", "Węglowodany na 100"]) await user.type(d.getByLabelText(field), "10");
    expect(d.getByText(/kcal do 900/)).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(products.saveProduct).not.toHaveBeenCalled();

    await user.clear(d.getByLabelText("Kcal na 100"));
    await user.type(d.getByLabelText("Kcal na 100"), "170");
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(products.saveProduct).toHaveBeenCalledWith(null, { name: "Ser testowy", unit: "g", kcal: 170, p: 10, f: 10, c: 10, measure: "plaster", weight: 20.5 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await undo();
    expect(products.undoSaveProduct).toHaveBeenCalledWith({ id: "np", before: null });
  });

  it("warns only when kcal differ by more than 15%", async () => {
    const { user } = show();
    await user.click(button("Nowy produkt"));
    const d = dialog("Co to za produkt?");
    await user.type(d.getByLabelText("Nazwa produktu"), "Jogurt testowy{Enter}");
    for (const [field, v] of [["Białko na 100", "10"], ["Tłuszcz na 100", "0"], ["Węglowodany na 100", "15"], ["Kcal na 100", "115"]]) await user.type(d.getByLabelText(field), v);
    expect(d.queryByText("Kcal nie pasują do makro")).not.toBeInTheDocument();
    await user.clear(d.getByLabelText("Kcal na 100"));
    await user.type(d.getByLabelText("Kcal na 100"), "116");
    expect(d.getByText(/Z makro wychodzi 100 kcal .* a wpisano 116 — różnica 16%/)).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Zapisz mimo różnicy" })).toBeInTheDocument();
  });

  it("a measure used in a recipe cannot be removed, and a used product cannot be deleted", async () => {
    const { user } = show();
    await user.click(button("Edytuj: Banan"));
    const d = dialog("Edytuj produkt");
    expect(d.getByRole("button", { name: "Usuń produkt" })).toBeDisabled();
    await user.click(d.getByRole("radio", { name: "bez miary" }));
    expect(d.getByText("Tej miary używają przepisy (2). Możesz ją zmienić na inną, ale nie usunąć.")).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: "Zapisz produkt" }));
    expect(products.saveProduct).not.toHaveBeenCalled();
  });

  it("an unused own product deletes with \"Cofnij\"", async () => {
    const { user } = show({ recipes: [], entries: [] });
    await user.click(button("Edytuj: Banan"));
    await user.click(dialog("Edytuj produkt").getByRole("button", { name: "Usuń produkt" }));
    expect(products.deleteProduct).toHaveBeenCalledWith("p-ban");
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await undo();
    expect(products.restoreProduct).toHaveBeenCalledWith("p-ban");
  });
});

describe("Recipe", () => {
  it("validation in each step, then saving ingredients picked with arrows and Enter", async () => {
    const { user } = show({}, { openNew: true });
    const d = dialog("Co gotujesz?");
    await user.click(d.getByRole("button", { name: "Dalej" }));
    expect(d.getByText("Podaj nazwę przepisu.")).toBeInTheDocument();
    expect(d.getByText("1–600 min.")).toBeInTheDocument();

    await user.type(d.getByLabelText("Nazwa przepisu"), "bowl z łososiem");
    expect(d.getByText("Taki przepis już jest w bazie.")).toBeInTheDocument();
    await user.clear(d.getByLabelText("Nazwa przepisu"));
    await user.type(d.getByLabelText("Nazwa przepisu"), "Omlet");
    await user.type(d.getByLabelText("Czas w minutach"), "12");
    await user.click(d.getByRole("button", { name: "Dalej" }));

    await user.click(d.getByRole("button", { name: "Dalej" }));
    expect(d.getByText("Dodaj co najmniej jeden składnik z bazy.")).toBeInTheDocument();
    await user.type(d.getByRole("combobox"), "ryz");
    const second = d.getAllByRole("option")[1].textContent!;
    await user.keyboard("{ArrowDown}{Enter}");
    const amount = d.getByRole("textbox", { name: /^Ilość: / });
    expect(second).toContain(amount.getAttribute("aria-label")!.replace("Ilość: ", ""));
    await waitFor(() => expect(amount).toHaveFocus());
    await user.clear(amount);
    await user.click(d.getByRole("button", { name: "Dalej" }));
    expect(d.getByText(/Ilość każdego składnika: od 1 do 2000 g/)).toBeInTheDocument();
    await user.type(amount, "80");
    await user.click(d.getByRole("button", { name: "Dalej" }));

    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(recipes.saveRecipe).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Omlet", timeMin: 12, servings: 1, items: [expect.objectContaining({ qty: 80, inMeasure: false })] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await undo();
    expect(recipes.undoSaveRecipe).toHaveBeenCalledWith({ id: "n1", before: null });
  });

  it("a new product returns to the ingredients, and the typed recipe stays", async () => {
    const { user } = show({}, { openNew: true });
    await user.type(screen.getByLabelText("Nazwa przepisu"), "Pasta");
    await user.type(screen.getByLabelText("Czas w minutach"), "5{Enter}");
    await user.type(screen.getByRole("combobox"), "qwerty ser{Enter}");

    const p = dialog("Co to za produkt?");
    expect(p.getByLabelText("Nazwa produktu")).toHaveValue("Qwerty ser");
    await user.click(p.getByRole("button", { name: "Dalej" }));
    for (const field of ["Białko na 100", "Tłuszcz na 100", "Węglowodany na 100"]) await user.type(p.getByLabelText(field), "10");
    await user.type(p.getByLabelText("Kcal na 100"), "170");
    await user.click(p.getByRole("button", { name: "Zapisz produkt" }));

    const d = await waitFor(() => dialog("Z czego?"));
    expect(d.getByRole("textbox", { name: "Ilość: Qwerty ser" })).toHaveValue("100");
    expect(d.getByRole("button", { name: "Zmień: Pasta" })).toBeInTheDocument();
    await user.click(d.getByRole("button", { name: "Dalej" }));
    await user.type(d.getByLabelText("Kroki przygotowania"), "Wymieszaj.");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    expect(recipes.saveRecipe).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Pasta", timeMin: 5, steps: ["Wymieszaj."], items: [{ productId: "np", qty: 100, inMeasure: false }] }));
  });

  it("editing from the sheet starts from the saved recipe", async () => {
    const { user } = show({}, { openRecipe: "jaj" });
    await user.click(button("Więcej akcji przepisu"));
    await user.click(screen.getByRole("menuitem", { name: "Edytuj" }));
    const d = dialog("Edytuj przepis");
    await user.clear(d.getByLabelText("Czas w minutach"));
    await user.type(d.getByLabelText("Czas w minutach"), "15");
    await user.click(d.getByRole("button", { name: "Zapisz przepis" }));
    const { name, meal, servings, steps, items } = foodData().recipes.find((r) => r.id === "jaj")!;
    expect(recipes.saveRecipe).toHaveBeenCalledWith("jaj", { name, meal, servings, steps, items, timeMin: 15 });
  });

  it("deleting says how many entries left the plan, and can be undone", async () => {
    const { user } = show({}, { openRecipe: "kur" });
    await user.click(button("Więcej akcji przepisu"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(recipes.deleteRecipe).toHaveBeenCalledWith("kur");
    await waitFor(() => expect(toast.mock.lastCall![0]).toBe("Usunięto przepis: Kurczak teriyaki z ryżem · z planu zniknęło 5 pozycji"));
    expect(router.replace).toHaveBeenCalledWith("/odzywianie/przepisy", { scroll: false });
    await undo();
    expect(recipes.undoDeleteRecipe).toHaveBeenCalledWith({ id: "kur", entries: [] });
  });

  it("\"Do planu\" saves the chosen day, meal and servings", async () => {
    const { user } = show();
    await user.click(button("Kurczak teriyaki z ryżem"));
    const d = dialog("Kurczak teriyaki z ryżem");
    await user.click(d.getByRole("button", { name: "Więcej porcji" }));
    expect(d.getByText("300 g")).toBeInTheDocument();
    await user.click(d.getByRole("radio", { name: "Kolacja" }));
    await user.click(d.getByRole("radio", { name: /nd/ }));
    await user.click(d.getByRole("button", { name: "Do planu" }));
    await waitFor(() => expect(entryRows.changeEntries).toHaveBeenCalledWith([expect.objectContaining({ op: "add", date: "2026-11-22", meal: "di", recipeId: "kur", qty: 2 })]));
  });

  it("a product \"do dziś\" in a measure saves grams and the measure count", async () => {
    const { user } = show();
    await user.click(button("Do dziś: Banan"));
    const d = dialog("Banan");
    await user.clear(d.getByLabelText("Ilość produktu"));
    await user.type(d.getByLabelText("Ilość produktu"), "1,5");
    await user.click(d.getByRole("button", { name: "Dodaj do dziś" }));
    await waitFor(() => expect(entryRows.changeEntries).toHaveBeenCalledWith([expect.objectContaining({ date: "2026-11-17", meal: "sn", productId: "p-ban", qty: 180, measureQty: 1.5 })]));
  });
});

it("an account without weight, recipes and entries: no NaN and a first-recipe button", async () => {
  const { user, container } = show({ recipes: [], products: [], entries: [], goals: [], trainings: {}, shopping: [], weightKg: null });
  expect(container.textContent).not.toMatch(/NaN|Infinity|undefined/);
  await user.click(button("Dodaj pierwszy przepis"));
  expect(screen.getByRole("dialog", { name: "Co gotujesz?" }).textContent).not.toMatch(/NaN|Infinity/);
});
