import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";
import { at, TUESDAY } from "~/screens/today/sample-day";

import { ArchiveScreen } from "./archive";
import { HabitScreen } from "./details";
import { HabitsScreen } from "./index";
import { HabitsProvider } from "./provider";
import { fullHabits, sampleHabits } from "./sample-habits";

const mockRun = jest.fn();
const mockRecord = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: unknown;
let mockIsOnline = true;
let mockPath = "/nawyki";
let mockIsSent = true;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo }), usePathname: () => mockPath }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/data/changes", () => {
  const entries = new Map();
  return { useEntries: () => entries, isHabitSent: async () => mockIsSent, record: (change: unknown) => mockRecord(change) };
});

const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const tree = (body: React.ReactNode) => (
  <GestureHandlerRootView>
    <ToastProvider>
      <HabitsProvider>{body}</HabitsProvider>
    </ToastProvider>
  </GestureHandlerRootView>
);
const show = (body: React.ReactNode) => render(tree(body));
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole("button", { name }));
const settle = () => act(async () => {});

beforeEach(() => {
  jest.useFakeTimers({ now: at("16:20") });
  jest.clearAllMocks();
  mockIsOnline = true;
  mockIsSent = true;
  mockPath = "/nawyki";
  mockData = sampleHabits();
  mockRun.mockResolvedValue(saved({ id: "new" }));
  mockRecord.mockReturnValue(jest.fn());
});

it("checks a habit off today and on an earlier day", async () => {
  await show(<HabitsScreen />);
  await fireEvent.press(screen.getByRole("checkbox", { name: "Odhacz: Bez telefonu po 23:00" }));
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ habitId: "phone", date: TUESDAY, from: { done: false, amount: null }, to: { done: true, amount: null } }));
  await press(/^Poniedziałek 16.11/);
  await fireEvent.press(screen.getByRole("checkbox", { name: "Cofnij odhaczenie: Woda 2 l" }));
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ habitId: "water", date: "2026-11-16", to: { done: false, amount: null } }));
  expect(screen.getByText("Cofnięto odhaczenie: Woda 2 l, wczoraj")).toBeOnTheScreen();
});

it("saves a part of the goal, and the whole one as done", async () => {
  await show(<HabitsScreen />);
  await press(/^Wpisz ilość: Czytanie/);
  await fireEvent.changeText(screen.getByLabelText("Zrobiona ilość"), "12,5");
  await press("Zapisz");
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ habitId: "reading", unit: "min", to: { done: false, amount: 12.5 } }));
  await press(/^Wpisz ilość: Czytanie/);
  await press("Cały cel");
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ to: { done: true, amount: 20 } }));
});

it("adds a habit from a preset and takes it back", async () => {
  await show(<HabitsScreen />);
  await press("Dodaj nawyk");
  await press("Czytanie 20 min");
  await fireEvent.press((await screen.findAllByRole("button", { name: "Dodaj nawyk" })).at(-1)!);
  await settle();
  expect(mockRun).toHaveBeenCalledWith("createHabit", expect.objectContaining({ name: "Czytanie 20 min", goal: { qty: 20, unit: "min" }, countsReading: true, remindAt: "21:30", showOnToday: false }), {});
  await press("Cofnij");
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("discardHabit", "new");
});

it("asks for room before the form, and after the server refuses", async () => {
  mockData = fullHabits();
  const view = await show(<HabitsScreen />);
  await press("Dodaj nawyk");
  expect(await screen.findByText("Masz już 10 aktywnych nawyków")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Nazwa")).toBeNull();
  await view.unmount();

  mockData = sampleHabits();
  mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Limit", limit: "habits" } });
  await show(<ArchiveScreen />);
  await fireEvent.press(screen.getAllByRole("button", { name: "Przywróć" })[0]);
  expect(await screen.findByText("Masz już 10 aktywnych nawyków")).toBeOnTheScreen();
});

it("deletes only when the undo is gone", async () => {
  mockPath = "/nawyki/stretching";
  await show(<HabitScreen id="stretching" />);
  await press("Więcej");
  await fireEvent.press(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
  await press("Usuń nawyk");
  expect(mockGo).toHaveBeenCalledWith("/nawyki");
  expect(mockRun).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(7000));
  expect(mockRun).toHaveBeenCalledWith("deleteHabit", "stretching");
});

it("brings a deleted habit back", async () => {
  await show(
    <>
      <HabitsScreen />
      <HabitScreen id="water" />
    </>,
  );
  await press("Więcej");
  await fireEvent.press(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
  await press("Usuń nawyk");
  expect(screen.queryByRole("checkbox", { name: /Woda 2 l/ })).toBeNull();
  await press("Cofnij");
  expect(screen.getByRole("checkbox", { name: /Woda 2 l/ })).toBeOnTheScreen();
  await act(async () => jest.advanceTimersByTime(7000));
  expect(mockRun).not.toHaveBeenCalled();
});

it("wipes an archived habit only after a consent", async () => {
  await show(<ArchiveScreen />);
  await fireEvent.press(screen.getAllByRole("button", { name: "Usuń" })[0]);
  await press("Usuń na zawsze");
  expect(mockRun).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("switch", { name: "Rozumiem, historia zniknie" }));
  await press("Usuń na zawsze");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("discardHabit", "meditation");
});

it("marks a past day and writes a note about it", async () => {
  await show(<HabitScreen id="stretching" />);
  await press(/^Poniedziałek 02.11/);
  await fireEvent.press(screen.getByRole("radio", { name: "Zrobione" }));
  expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({ habitId: "stretching", date: "2026-11-02", to: { done: true, amount: null } }));
  await fireEvent.changeText(screen.getByLabelText("Notatka do dnia"), " Kolano ");
  await press("Dodaj");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("addHabitNote", "stretching", "2026-11-02", "Kolano");
});

it("keeps what was typed when saving needs the internet", async () => {
  mockIsOnline = false;
  await show(<HabitsScreen />);
  await press("Dodaj nawyk");
  await fireEvent.changeText(await screen.findByLabelText("Nazwa"), "Spacer");
  await fireEvent.press((await screen.findAllByRole("button", { name: "Dodaj nawyk" })).at(-1)!);
  await settle();
  expect(mockRun).not.toHaveBeenCalled();
  expect(screen.getByText("Do tego potrzebujesz internetu.")).toBeOnTheScreen();
  expect(screen.getByLabelText("Nazwa").props.value).toBe("Spacer");
});

it("walks the half-year map day by day with a screen reader", async () => {
  await show(<HabitsScreen />);
  const map = screen.getByLabelText("Mapa 26 tygodni");
  await fireEvent(map, "layout", { nativeEvent: { layout: { width: 338, height: 108 } } });
  await fireEvent(map, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
  expect(screen.getByText("wtorek 17.11")).toBeOnTheScreen();
  expect(screen.getAllByText("3 z 5").length).toBe(2);
  await fireEvent(map, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
  expect(screen.getByText("poniedziałek 16.11")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("radio", { name: "Woda 2 l" }));
  expect(screen.getByText("dni z odhaczonym nawykiem")).toBeOnTheScreen();
});

it("sends a waiting delete before it adds the next habit", async () => {
  await show(
    <>
      <HabitsScreen />
      <HabitScreen id="water" />
    </>,
  );
  await press("Więcej");
  await fireEvent.press(screen.getByRole("menuitem", { name: "Usuń nawyk" }));
  await press("Usuń nawyk");
  await press("Dodaj nawyk");
  await press("Czytanie 20 min");
  await fireEvent.press((await screen.findAllByRole("button", { name: "Dodaj nawyk" })).at(-1)!);
  await settle();
  expect(mockRun.mock.calls.map(([name]) => name)).toEqual(["deleteHabit", "createHabit"]);
});

it("keeps the form when the server finds no room", async () => {
  mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "W planie Free masz 10 nawyków.", limit: "habits" } });
  await show(<HabitsScreen />);
  await press("Dodaj nawyk");
  await fireEvent.changeText(await screen.findByLabelText("Nazwa"), "Spacer");
  await fireEvent.press((await screen.findAllByRole("button", { name: "Dodaj nawyk" })).at(-1)!);
  await settle();
  expect(screen.getByLabelText("Nazwa").props.value).toBe("Spacer");
  expect(screen.getByText("W planie Free masz 10 nawyków.")).toBeOnTheScreen();
});

it("archives after the check-offs, and stays where the user went meanwhile", async () => {
  mockIsSent = false;
  mockPath = "/nawyki/water";
  await show(<HabitScreen id="stretching" />);
  const archive = async () => {
    await press("Więcej");
    await fireEvent.press(screen.getByRole("menuitem", { name: "Archiwizuj" }));
    await settle();
  };
  await archive();
  expect(mockRun).not.toHaveBeenCalled();
  mockIsSent = true;
  await archive();
  expect(mockRun).toHaveBeenCalledWith("setHabitArchived", "stretching", true, {});
  expect(mockGo).not.toHaveBeenCalled();
});

it("offers nothing on a habit removed on another device", async () => {
  const view = await show(<HabitScreen id="stretching" />);
  mockData = { ...sampleHabits(), habits: sampleHabits().habits.filter(({ id }) => id !== "stretching") };
  await view.rerender(tree(<HabitScreen id="stretching" />));
  expect(screen.getByText(/nie ma już na liście/)).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Edytuj" })).toBeNull();
});
