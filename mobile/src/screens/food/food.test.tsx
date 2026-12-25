import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { FoodData } from "@/features/food/model";
import { entry, foodData } from "@/features/food/test-data";

import { ToastProvider } from "~/components/toast";

import { FoodScreen } from "./index";
import { PlanScreen } from "./plan";
import { FoodProvider } from "./provider";
import { ShoppingScreen } from "./shopping";
import { useFoodSave } from "./use-food-save";

const NOW = new Date("2026-11-17T15:20:00Z");
const TODAY = "2026-11-17";
const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: FoodData & { hasHealth: boolean };
let mockParams: object = {};
let mockIsOnline = true;
let mockWeek = { from: "2026-10-05", entries: [], trainings: {} };
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo }), useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => {
  let count = 0;
  return { randomUUID: () => `id-${++count}` };
});
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: (name: string) => ({ data: name === "food" ? mockData : mockWeek, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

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
