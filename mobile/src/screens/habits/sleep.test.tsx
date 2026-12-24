import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneSleep } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at, TUESDAY } from "~/screens/today/sample-day";

import { HabitsScreen } from "./index";
import { HabitsProvider } from "./provider";
import { sampleHabits, sampleSleep } from "./sample-habits";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: unknown;
let mockFailed = false;
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockGo, dismissTo: mockGo }), usePathname: () => "/nawyki", useIsFocused: () => true }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: mockFailed, refresh: mockRefresh }) }));
jest.mock("~/data/changes", () => {
  const entries = new Map();
  return { useEntries: () => entries, isHabitSent: async () => true, record: jest.fn() };
});

const press = async (name: string | RegExp) => fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
const settle = () => act(async () => {});
async function open(sleep: PhoneSleep | undefined) {
  mockData = sampleHabits({ sleep });
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <HabitsProvider>
          <HabitsScreen />
        </HabitsProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await fireEvent.press(screen.getByRole("radio", { name: "Sen" }));
}
const withoutLast = () => {
  const sleep = sampleSleep();
  return { ...sleep, logs: sleep.logs.slice(0, -1) };
};

beforeEach(() => {
  jest.useFakeTimers({ now: at("16:20") });
  jest.clearAllMocks();
  mockFailed = false;
  mockRun.mockResolvedValue({ ok: true, result: { ok: true } });
});

it("saves the missing night and takes it back", async () => {
  await open(withoutLast());
  await press("Zapisz noc");
  await fireEvent.press(await screen.findByRole("radio", { name: "4, Dobrze" }));
  await press("Stres");
  await press("Więcej");
  await press("Zapisz noc");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("saveSleepLog", { date: TUESDAY, sleptAt: "23:30", wokeAt: "07:00", feeling: 4, tags: ["Stres"], note: null, wakeups: 1 });
  await press("Cofnij");
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("deleteSleepLog", TUESDAY);
});

it("changes a night, keeps what was not given, and brings the old one back", async () => {
  const sleep = sampleSleep();
  const before = { ...sleep.logs.at(-1)!, wakeups: null };
  await open({ ...sleep, logs: [...sleep.logs.slice(0, -1), before] });
  await press("Edytuj ostatnią noc");
  await fireEvent(await screen.findByLabelText("Pobudka"), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  await press("Zapisz zmiany");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("saveSleepLog", { ...before, wokeAt: "07:25" });
  await press("Cofnij");
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("saveSleepLog", before);
});

it("goes to another night with its own entry", async () => {
  await open(withoutLast());
  await press("Zapisz noc");
  await fireEvent.press(await screen.findByRole("radio", { name: "pn. 16.11" }));
  expect(screen.getByText("Edytuj noc")).toBeOnTheScreen();
  expect(screen.getByText("Z niedzieli na poniedziałek")).toBeOnTheScreen();
  await press("Zapisz zmiany");
  expect(mockRun).toHaveBeenCalledWith("saveSleepLog", expect.objectContaining({ date: "2026-11-16", sleptAt: "23:20", feeling: 3 }));
});

it("asks for the consent to health data first", async () => {
  await open(sampleSleep(0, { hasHealth: false }));
  expect(screen.queryByRole("button", { name: "Zapisz noc" })).toBeNull();
  await press("Włącz");
  expect(mockRun).toHaveBeenCalledWith("setHealthConsent", true);
});

it("sets the reminder of the habit that helps, and says when notifications are off", async () => {
  await open(sampleSleep(undefined, { isPushOn: false }));
  await press("Przypomnij o 23:00");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("setHabitReminder", expect.any(String), "23:00");
  expect(screen.getByText("Zapisano na 23:00, ale powiadomienia o nawykach są wyłączone.")).toBeOnTheScreen();
});

it("waits for sleep that an older copy does not have", async () => {
  await open(undefined);
  expect(screen.getByText("Wczytuję sen.")).toBeOnTheScreen();
});

it("offers another try when sleep could not be loaded", async () => {
  mockFailed = true;
  await open(undefined);
  await press("Spróbuj ponownie");
  expect(mockRefresh).toHaveBeenCalled();
});

it("keeps what was entered for a night, and moves it to another empty one", async () => {
  const sleep = sampleSleep();
  await open({ ...sleep, logs: sleep.logs.slice(0, -2) });
  await press("Zapisz noc");
  // The older of the two missing nights is offered
  await fireEvent.press(await screen.findByRole("radio", { name: "4, Dobrze" }));
  await fireEvent.press(screen.getByRole("radio", { name: "dziś, wt. 17.11" }));
  expect(screen.getByRole("radio", { name: "4, Dobrze" })).toBeChecked();
  // This one has its own entry, which stays as it is
  await fireEvent.press(screen.getByRole("radio", { name: "nd. 15.11" }));
  expect(screen.getByText("Edytuj noc")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("radio", { name: "dziś, wt. 17.11" }));
  await press("Zapisz noc");
  expect(mockRun).toHaveBeenCalledWith("saveSleepLog", expect.objectContaining({ date: TUESDAY, feeling: 4 }));
});

it("closes also when only the second try saves the night", async () => {
  await open(withoutLast());
  await press("Zapisz noc");
  mockRun.mockResolvedValueOnce({ ok: false, code: "server" });
  await press("Zapisz noc");
  await settle();
  expect(screen.getByRole("button", { name: /^Zaśnięcie/ })).toBeOnTheScreen();
  await press("Ponów");
  await settle();
  expect(mockRefresh).toHaveBeenCalledTimes(2);
  await act(async () => void jest.advanceTimersByTime(600));
  expect(screen.queryByRole("button", { name: /^Zaśnięcie/ })).toBeNull();
});
