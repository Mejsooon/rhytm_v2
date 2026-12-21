import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn(), replace: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { changeEntries: vi.fn(), undoEntries: vi.fn(), setShopping: vi.fn(), undoShopping: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./entry-actions", () => actions);

import type { FoodData, Training } from "./model";
import { entry, foodData } from "./test-data";
import { TodayView } from "./today-view";

const TODAY = "2026-11-17";
const YESTERDAY = "2026-11-16";
const UNDO = { upsert: [], remove: [] };
beforeEach(() => {
  vi.resetAllMocks();
  actions.changeEntries.mockResolvedValue({ ok: true, undo: UNDO });
  actions.undoEntries.mockResolvedValue({ ok: true });
  actions.setShopping.mockResolvedValue({ ok: true, undo: {} });
});

const show = (changes: Partial<FoodData> = {}, openAdd = false) => render(<TodayView data={foodData(changes)} openAdd={openAdd} />);
const region = (name: string | RegExp) => within(screen.getByRole("region", { name }));
const plate = () => region(/Dziś na talerzu/);
const field = (name: string) => plate().getByRole("checkbox", { name });
const ops = () => actions.changeEntries.mock.calls.map((c) => c[0]);
// The save the test responds to
function deferred() {
  let end!: () => void;
  actions.changeEntries.mockReturnValueOnce(new Promise((r) => (end = () => r({ ok: true, undo: UNDO }))));
  return () => act(async () => end());
}
const runWorkout = (overrides: Partial<Training> = {}): Training => ({ key: "s:1", title: "Bieg 10 km", kind: "run", kcal: 720, missing: null, status: "planned", startMin: 1080, durationMin: 60, href: "/sport?wybrany=s:1", ...overrides });

describe("Plate", () => {
  it("\"zjedz\" changes the screen at once, and \"Cofnij\" restores the previous state", async () => {
    const user = userEvent.setup();
    const end = deferred();
    show();

    await user.click(field("Zjedz: Kurczak teriyaki z ryżem"));
    expect(field("Cofnij „zjedzone”: Kurczak teriyaki z ryżem")).toBeChecked();
    expect(region(/Bilans dnia/).getByText("zjedzone 1 261")).toBeInTheDocument();
    expect(ops()).toEqual([[expect.objectContaining({ op: "status", status: "eaten" })]]);

    await end();
    const [text, { action }] = toast.mock.calls[0];
    expect(text).toBe("„Kurczak teriyaki z ryżem” zjedzone · +630 kcal");
    await act(async () => action.onClick());
    expect(actions.undoEntries).toHaveBeenCalledWith(UNDO);
  });

  it("two clicks at once save once, and the second after a refresh reverses the first", async () => {
    const user = userEvent.setup();
    const end = deferred();
    show();
    const p = field("Zjedz: Kurczak teriyaki z ryżem");
    act(() => {
      p.click();
      p.click();
    });
    expect(ops()).toHaveLength(0);
    await waitFor(() => expect(ops()).toHaveLength(1));

    await user.click(field("Cofnij „zjedzone”: Kurczak teriyaki z ryżem"));
    expect(field("Zjedz: Kurczak teriyaki z ryżem")).not.toBeChecked();
    await end();
    // Saves go in order: the last one is the final state
    await waitFor(() => expect(ops().map((o) => o[0].status)).toEqual(["eaten", "plan"]));
  });

  it("a hint puts one serving into an empty meal", async () => {
    const user = userEvent.setup();
    show();
    await user.click(plate().getByRole("button", { name: "Wstaw na kolację: Bowl z łososiem" }));
    expect(ops()).toEqual([[expect.objectContaining({ op: "add", date: TODAY, meal: "di", recipeId: "bow", qty: 1 })]]);
    expect(toast).toHaveBeenCalledWith("„Bowl z łososiem” na kolację · zostanie 957 kcal", expect.anything());
  });

  it("an account without recipes and meals invites the first recipe and counts nothing from nothing", () => {
    const { container } = show({ recipes: [], products: [], entries: [], trainings: {}, shopping: [], goals: [], weightKg: null });
    expect(plate().getByRole("link", { name: /Dodaj przepis/ })).toHaveAttribute("href", "/odzywianie/przepisy?nowy=1");
    expect(screen.getByRole("button", { name: /Zakupy/ })).toBeDisabled();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
  });
});

describe("Yesterday", () => {
  const pending = () => ({ entries: [entry(YESTERDAY, "sn", "shk", 1), entry(YESTERDAY, "di", "bow", 1), entry("2026-11-15", "di", "mak", 1)] });

  it("shows only yesterday's meals and confirms each one separately", async () => {
    const user = userEvent.setup();
    show(pending());
    const pendingBar = region("Wczoraj 2 posiłki czekają na potwierdzenie");
    expect(pendingBar.getAllByRole("listitem")).toHaveLength(2);
    deferred();
    await user.click(pendingBar.getByRole("button", { name: "Pominięte: Shake potreningowy" }));
    expect(ops()[0]).toEqual([expect.objectContaining({ status: "skipped" })]);
    expect(screen.getByRole("region", { name: "Wczoraj 1 posiłek czeka na potwierdzenie" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wszystkie zjedzone" })).not.toBeInTheDocument();
  });

  it("\"Wszystkie zjedzone\" is one save, and a day to confirm is outside the week total", async () => {
    const user = userEvent.setup();
    show(pending());
    expect(region(/Tydzień/).getByText(/z 6 dni/)).toBeInTheDocument();
    deferred();
    await user.click(screen.getByRole("button", { name: "Wszystkie zjedzone" }));
    expect(ops()).toHaveLength(1);
    expect(ops()[0].map((o: { status: string }) => o.status)).toEqual(["eaten", "eaten"]);
    expect(region(/Tydzień/).queryByText(/z 6 dni/)).not.toBeInTheDocument();
  });
});

describe("Goals and workout", () => {
  it("without weight the macro has no goals, and the workout asks for weight in Settings", () => {
    show({ weightKg: null, goals: [], trainings: { [TODAY]: [runWorkout({ kcal: 0, missing: "weight" })] } });
    expect(region(/Bilans dnia/).getByRole("link", { name: "Podaj wagę" })).toHaveAttribute("href", "/ustawienia");
    expect(region(/Bilans dnia/).getByRole("link", { name: /Otwórz Ustawienia/ })).toHaveAttribute("href", "/ustawienia");
    expect(screen.getByText("z 2 400 kcal, licząc z planem")).toBeInTheDocument();
  });

  it("several workouts add up, and the one without time links to itself", () => {
    show({ trainings: { [TODAY]: [runWorkout(), runWorkout({ key: "s:2", title: "Push", kind: "gym", kcal: 0, missing: "time", status: "done", href: "/sport?wybrany=s:2" })] } });
    const card = region(/Bilans dnia/);
    expect(card.getByText("Bieg 10 km")).toBeInTheDocument();
    expect(card.getByRole("link", { name: /Uzupełnij w Sporcie/ })).toHaveAttribute("href", "/sport?wybrany=s:2");
    expect(screen.getByText("z 3 120 kcal, licząc z planem")).toBeInTheDocument();
  });
});

describe("Shopping for today", () => {
  it("ticking buys the needed amount, unticking puts the product back on the list", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: /Zakupy/ }));
    const list = within(await screen.findByRole("dialog", { name: "Zakupy" }));
    await user.click(list.getByRole("checkbox", { name: "Pierś z kurczaka" }));
    expect(actions.setShopping).toHaveBeenLastCalledWith("p-kur", { boughtQty: 150 });
    expect(list.getByRole("checkbox", { name: "Sezam" })).toBeChecked();
    await user.click(list.getByRole("checkbox", { name: "Sezam" }));
    expect(actions.setShopping).toHaveBeenLastCalledWith("p-sez", { atHome: false });
  });
});

describe("\"Dodaj posiłek\" dialog", () => {
  const dialog = () => within(screen.getByRole("dialog"));

  it("`?dodaj=1` opens the dialog on the first free meal; without a choice it does not save, and it announces a surplus", async () => {
    const user = userEvent.setup();
    show({}, true);
    await user.click(dialog().getByRole("button", { name: "Dalej" }));
    expect(dialog().getByRole("alert")).toHaveTextContent("Wybierz przepis z listy.");
    expect(ops()).toHaveLength(0);

    await user.click(dialog().getByRole("radio", { name: "Bowl z łososiem" }));
    await user.click(dialog().getByRole("button", { name: "Dalej" }));
    expect(dialog().getByText("Po dodaniu zostanie 957 kcal z 3 120.")).toBeInTheDocument();
    const servings = dialog().getByRole("textbox", { name: "Porcje" });
    await user.clear(servings);
    await user.type(servings, "3");
    expect(dialog().getByText("Przekroczysz zapotrzebowanie o 227 kcal.")).toBeInTheDocument();
    await user.clear(servings);
    await user.type(servings, "0,7");
    await user.click(dialog().getByRole("button", { name: "Dodaj na kolację" }));
    expect(ops()).toHaveLength(0);

    await user.clear(servings);
    await user.type(servings, "1,5");
    await user.click(dialog().getByRole("button", { name: "Dodaj na kolację" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith("/odzywianie", { scroll: false });
    await waitFor(() => expect(ops()).toEqual([[expect.objectContaining({ op: "add", date: TODAY, meal: "di", recipeId: "bow", qty: 1.5 })]]));
  });

  it("Enter on a meal picks the meal, and Enter on a picked result goes to the next step", async () => {
    const user = userEvent.setup();
    show({}, true);
    await user.click(dialog().getByRole("radio", { name: "Bowl z łososiem" }));
    dialog().getByRole("radio", { name: /^Obiad/ }).focus();
    await user.keyboard("{Enter}");
    expect(dialog().getByRole("radio", { name: /^Obiad/ })).toBeChecked();
    expect(dialog().queryByRole("textbox", { name: "Porcje" })).not.toBeInTheDocument();
    dialog().getByRole("radio", { name: "Bowl z łososiem" }).focus();
    await user.keyboard("{Enter}");
    expect(await dialog().findByRole("textbox", { name: "Porcje" })).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Dodaj na obiad" })).toBeInTheDocument();
  });

  it("a product with a measure saves grams and the measure, and search ignores Polish letters", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Dodaj produkt: Śniadanie" }));
    const typeSearch = (value: string) => fireEvent.change(dialog().getByRole("textbox", { name: "Szukaj produktu" }), { target: { value } });
    typeSearch("qqq");
    expect(await dialog().findByText("Nic nie pasuje do „qqq”.")).toBeInTheDocument();
    typeSearch("ogorek");
    await user.click(await dialog().findByRole("radio", { name: "Ogórek" }));
    await user.click(dialog().getByRole("button", { name: "Dalej" }));
    await user.click(dialog().getByRole("button", { name: "2 szt." }));
    await user.click(dialog().getByRole("button", { name: "Dodaj na śniadanie" }));
    await waitFor(() => expect(ops()).toEqual([[expect.objectContaining({ op: "add", meal: "br", productId: "p-ogo", qty: 400, measureQty: 2 })]]));
  });
});
