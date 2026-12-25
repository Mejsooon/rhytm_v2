import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { FoodData } from "@/features/food/model";
import { entry, foodData } from "@/features/food/test-data";

import { ToastProvider } from "~/components/toast";

import { FoodScreen } from "./index";
import { PlanScreen } from "./plan";
import { ProductsScreen } from "./products";
import { FoodProvider } from "./provider";
import { RecipeScreen } from "./recipe";
import { RecipesScreen } from "./recipes";
import { ShoppingScreen } from "./shopping";
import { useFoodSave } from "./use-food-save";

const NOW = new Date("2026-11-17T15:20:00Z");
const TODAY = "2026-11-17";
const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: FoodData & { hasHealth: boolean };
const mockBack = jest.fn();
let mockPath = "/moduly/odzywianie";
let mockParams: object = {};
let mockIsOnline = true;
let mockWeek = { from: "2026-10-05", entries: [], trainings: {} };
jest.mock("expo-router", () => ({ usePathname: () => mockPath, useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo, canGoBack: () => true, back: mockBack }), useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => {
  let count = 0;
  return { randomUUID: () => `id-${++count}` };
});
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => {
  const { useReducer } = jest.requireActual("react");
  const useScreen = (name: string) => {
    const [, again] = useReducer((n: number) => n + 1, 0);
    return { data: name === "food" ? mockData : mockWeek, loadedAt: 1, hasFailed: false, refresh: () => mockRefresh().then(again) };
  };
  return { useScreen };
});

const saved = { ok: true, result: { ok: true, undo: { upsert: [], remove: ["undo"] } } };
const settle = () => act(async () => {});
async function show(body: React.ReactNode, params: object = {}) {
  mockParams = params;
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <FoodProvider>{body}</FoodProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
type Role = "button" | "radio" | "checkbox" | "switch";
const last = async (role: Role, name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const load = (changes: Partial<FoodData> = {}) => (mockData = { ...foodData(changes), hasHealth: true });

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockIsOnline = true;
  mockPath = "/moduly/odzywianie";
  load();
  mockRun.mockResolvedValue(saved);
});

it("marks a meal as eaten at once, and two quick ones one after another", async () => {
  await show(<FoodScreen />);
  let finish = (_: object) => {};
  mockRun.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await press("Zjedzone: Kurczak teriyaki z ryżem", "checkbox");
  await press("Zjedzone: Skyr z owocami i granolą", "checkbox");
  expect((await last("checkbox", "Zjedzone: Skyr z owocami i granolą")).props.accessibilityState).toEqual({ checked: true });
  expect(calls("changeEntries")).toHaveLength(1);
  await act(async () => finish(saved));
  await settle();
  expect(calls("changeEntries").map(([[op]]) => op.status)).toEqual(["eaten", "eaten"]);
});

it("takes the tick back when the save fails", async () => {
  await show(<FoodScreen />);
  mockRun.mockResolvedValueOnce({ ok: false, code: "server" });
  await press("Zjedzone: Kurczak teriyaki z ryżem", "checkbox");
  expect((await last("checkbox", "Zjedzone: Kurczak teriyaki z ryżem")).props.accessibilityState).toEqual({ checked: false });
});

it("changes nothing without the internet", async () => {
  mockIsOnline = false;
  await show(<FoodScreen />);
  await press("Zjedzone: Kurczak teriyaki z ryżem", "checkbox");
  expect((await last("checkbox", "Zjedzone: Kurczak teriyaki z ryżem")).props.accessibilityState).toEqual({ checked: false });
  expect(await screen.findByText("Do tego potrzebujesz internetu.")).toBeOnTheScreen();
  expect(mockRun).not.toHaveBeenCalled();
});

it("adds a recipe to the first empty meal and takes it back", async () => {
  await show(<FoodScreen />);
  await press("Dodaj posiłek");
  await press(/^Bowl z łososiem/);
  await press("Więcej: Porcje");
  await press("Dodaj na kolację");
  expect(calls("changeEntries")).toEqual([[[{ op: "add", newId: expect.any(String), date: TODAY, meal: "di", recipeId: "bow", qty: 1.5, measureQty: null }]]]);
  expect(await screen.findByText("Dodano: Bowl z łososiem, dziś, kolacja")).toBeOnTheScreen();
  await press("Cofnij");
  expect(calls("undoEntries")).toEqual([[{ upsert: [], remove: ["undo"] }]]);
});

it("opens the form for a meal from another module", async () => {
  await show(<FoodScreen />, { add: "1", link: "1" });
  expect(screen.getByText("Dodaj na kolację")).toBeOnTheScreen();
});

it("answers for yesterday", async () => {
  load({ entries: [entry("2026-11-16", "sn", "shk", 1), entry("2026-11-16", "di", "bow", 1)] });
  await show(<FoodScreen />);
  await press("Pominięte: Shake potreningowy");
  expect(calls("changeEntries")).toEqual([[[{ op: "status", id: mockData.entries[0].id, status: "skipped" }]]]);
  expect(screen.queryByRole("button", { name: "Wszystko zjedzone" })).toBeNull();
});

it("copies the week before into an empty one", async () => {
  await show(<PlanScreen />);
  await press("Następny tydzień");
  await press("Skopiuj poprzedni tydzień");
  const [[ops]] = calls("changeEntries");
  expect(ops.every(({ op, date }: { op: string; date: string }) => op === "add" && date >= "2026-11-23")).toBe(true);
  expect(screen.queryByRole("button", { name: "Skopiuj poprzedni tydzień" })).toBeNull();
});

it("does not let older days be changed", async () => {
  await show(<PlanScreen />);
  for (let i = 0; i < 6; i++) await press("Poprzedni tydzień");
  expect(screen.getByText("W tym tygodniu nie było planu")).toBeOnTheScreen();
  await press("Dodaj na obiad");
  expect(await screen.findByText("Dzień poprawisz tylko przez 7 dni")).toBeOnTheScreen();
  await press("Wróć do tego tygodnia");
  expect(screen.getByText("ten tydzień")).toBeOnTheScreen();
});

it("does not show the saved copy of another week as an empty one", async () => {
  mockWeek = { ...mockWeek, from: "2026-09-28" };
  await show(<PlanScreen />);
  for (let i = 0; i < 6; i++) await press("Poprzedni tydzień");
  expect(screen.getByText("Wczytuję tydzień.")).toBeOnTheScreen();
  expect(screen.queryByText("W tym tygodniu nie było planu")).toBeNull();
  mockWeek = { ...mockWeek, from: "2026-10-05" };
});

it("takes the undo of an earlier change away with the next tick", async () => {
  await show(<FoodScreen />);
  await press(/^Zmień: Kurczak teriyaki/);
  await press("Więcej: Porcje");
  await press("Zapisz zmiany");
  expect(await screen.findByText("Zapisano: Kurczak teriyaki z ryżem")).toBeOnTheScreen();
  await act(async () => void jest.advanceTimersByTime(1000));
  await press("Zjedzone: Kurczak teriyaki z ryżem", "checkbox");
  expect(screen.queryByRole("button", { name: "Cofnij" })).toBeNull();
});

it("keeps the form when there is no internet", async () => {
  await show(<FoodScreen />);
  await press(/^Zmień: Kurczak teriyaki/);
  await press("Więcej: Porcje");
  mockIsOnline = false;
  await press("Zapisz zmiany");
  await act(async () => void jest.advanceTimersByTime(1000));
  expect(await last("button", "Zapisz zmiany")).toBeOnTheScreen();
  expect(mockRun).not.toHaveBeenCalled();
});

it("shows a change until a copy read after its save comes", async () => {
  const id = mockData.entries.find(({ date, recipeId }) => date === TODAY && recipeId === "kur")!.id;
  const { result, rerender } = await renderHook(({ loadedAt }: { loadedAt: number }) => useFoodSave(mockData, loadedAt, mockRefresh), { initialProps: { loadedAt: 1 }, wrapper: ToastProvider });
  const statusNow = () => result.current.data.entries.find((one) => one.id === id)!.status;
  await act(async () => void result.current.change([{ op: "status", id, status: "eaten" }], null));
  // Read before the save ended
  await rerender({ loadedAt: NOW.getTime() - 1 });
  expect(statusNow()).toBe("eaten");
  // Later the saved data decides, for example after a change on the web
  await rerender({ loadedAt: NOW.getTime() + 60_000 });
  expect(statusNow()).toBe("plan");
});

it("ticks off the shopping and moves an item to what is at home", async () => {
  await show(<ShoppingScreen />);
  await press("Kupione: Feta light", "checkbox");
  expect(calls("setShopping")).toEqual([["p-fet", { boughtQty: 152 }]]);
  expect((await last("checkbox", "Kupione: Feta light")).props.accessibilityState).toEqual({ checked: true });
  await press("Kupione: Feta light", "checkbox");
  expect(await screen.findByText("Niekupione: Feta light")).toBeOnTheScreen();
  await press(/^Szczegóły: Łosoś|^Szczegóły: Pierś/);
  await press("Mam w domu", "switch");
  expect(calls("setShopping")[2][1]).toEqual({ atHome: true });
  expect(await screen.findByText("Pierś z kurczaka jest w domu")).toBeOnTheScreen();
});

it("asks for the consent before anything about food", async () => {
  mockData = { ...foodData({ entries: [], recipes: [] }), hasHealth: false };
  await show(<FoodScreen />);
  await press("Włącz");
  expect(mockRun).toHaveBeenCalledWith("setHealthConsent", true);
});

describe("recipes and products", () => {
  const type = async (label: string, text: string) => {
    await fireEvent.changeText((await screen.findAllByLabelText(label)).at(-1)!, text);
    await settle();
  };
  const reply = (result: object) => mockRun.mockResolvedValue({ ok: true, result: { ok: true, undo: { id: "new", before: null }, ...result } });
  // The button of the form says the same when there is none
  const openIngredients = async () => {
    await fireEvent.press(screen.getAllByRole("button", { name: "Dodaj składnik" })[0]);
    await settle();
  };
  const chicken = () => mockData.recipes.find(({ id }) => id === "kur")!;

  it("adds a recipe with an ingredient that was not in the products yet, and opens it", async () => {
    await show(<RecipesScreen />);
    await press("Nowy przepis");
    await type("Nazwa przepisu", "Twaróg z miodem");
    await openIngredients();
    await type("Szukaj produktu", "serek babci");
    await press("Dodaj „serek babci” do bazy");
    for (const [label, value] of [["Kcal", "133"], ["Białko, g", "18"], ["Tłuszcz, g", "4,7"], ["Węgle, g", "3,7"]]) await type(label, value);
    // The new copy has it
    mockRefresh.mockImplementationOnce(async () => void load({ products: [...mockData.products, { ...mockData.products[0], id: "twa", libraryKey: null, name: "Serek babci", measure: null, weight: null }] }));
    reply({ id: "twa" });
    await press("Dodaj do składników");
    expect(calls("saveProduct")).toEqual([[null, { name: "Serek babci", unit: "g", kcal: 133, p: 18, f: 4.7, c: 3.7, measure: null, weight: null, aisle: "nabial" }]]);
    // An undo would take it out of this recipe
    expect(screen.queryByRole("button", { name: "Cofnij" })).toBeNull();
    await type("Ilość: Serek babci", "250");
    await type("Czas w minutach", "5");
    reply({ id: "new" });
    await press("Zapisz przepis");
    expect(calls("saveRecipe")).toEqual([[null, { name: "Twaróg z miodem", meal: "lu", timeMin: 5, servings: 1, steps: [], items: [{ productId: "twa", qty: 250, inMeasure: false }] }]]);
    expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/odzywianie/przepis/[id]", params: { id: "new" } });
  });

  it("goes back from the ingredients to the recipe as it was", async () => {
    await show(<RecipesScreen />);
    await press("Nowy przepis");
    await type("Nazwa przepisu", "Kanapka");
    await openIngredients();
    await press("Zamknij");
    expect(screen.getByDisplayValue("Kanapka")).toBeOnTheScreen();
  });

  it("adds the chosen servings to the meals and marks a favorite", async () => {
    await show(<RecipeScreen />, { id: "kur" });
    await press(chicken().favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych");
    expect(calls("toggleFavorite")).toEqual([["kur", !chicken().favorite]]);
    await press("Więcej: Porcje");
    await press("Dodaj do posiłków");
    await press("Dodaj na obiad");
    expect(calls("changeEntries")[0][0]).toMatchObject([{ op: "add", date: TODAY, meal: "lu", recipeId: "kur", qty: 2 }]);
  });

  it("deletes a recipe, leaves its page and brings it back", async () => {
    mockPath = "/moduly/odzywianie/przepis/kur";
    await show(<RecipeScreen />, { id: "kur" });
    await press("Edytuj");
    reply({ undo: { id: "kur", entries: [{}, {}] } });
    await press("Usuń przepis");
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(`W Koszu: ${chicken().name}, z planu zniknęły 2 posiłki`)).toBeOnTheScreen();
    await press("Cofnij");
    expect(calls("undoDeleteRecipe")).toEqual([[{ id: "kur", entries: [{}, {}] }]]);
  });

  it("changes a product, and does not offer to delete a used one", async () => {
    await show(<ProductsScreen />);
    await type("Szukaj produktu", "jajko");
    await press(/^Jajko, /);
    expect(screen.queryByRole("button", { name: "Usuń produkt" })).toBeNull();
    await type("Kcal", "150");
    reply({ id: "p-jaj", recipes: 1 });
    await press("Zapisz zmiany");
    expect(calls("saveProduct")[0]).toMatchObject(["p-jaj", { kcal: 150, measure: "szt.", weight: 60, aisle: "nabial" }]);
    expect(await screen.findByText("Zapisano: Jajko, przeliczone 1 przepis")).toBeOnTheScreen();
  });

  it("opens a form again only with what was being saved", async () => {
    await show(<RecipeScreen />, { id: "kur" });
    await press("Edytuj");
    await type("Nazwa przepisu", "Kurczak inaczej");
    let answer: (result: unknown) => void = () => {};
    mockRun.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    let shown = () => {};
    mockRefresh.mockImplementationOnce(() => {
      load({ recipes: mockData.recipes.map((recipe) => (recipe.id === "kur" ? { ...recipe, name: "Kurczak inaczej" } : recipe)) });
      return new Promise<void>((resolve) => (shown = resolve));
    });
    await press("Zapisz zmiany");
    await press("Zamknij");
    await press("Edytuj");
    await act(async () => answer({ ok: true, result: { ok: true } }));
    await act(async () => shown());
    expect(screen.getByLabelText("Nazwa przepisu").props.value).toBe("Kurczak inaczej");
  });

  it("keeps the form after a failed save", async () => {
    await show(<ProductsScreen />);
    await type("Szukaj produktu", "jajko");
    await press(/^Jajko, /);
    await type("Kcal", "150");
    mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Ten produkt już jest w bazie." } });
    await press("Zapisz zmiany");
    expect(await screen.findByText("Ten produkt już jest w bazie.")).toBeOnTheScreen();
    expect(screen.getByDisplayValue("150")).toBeOnTheScreen();
  });
});
