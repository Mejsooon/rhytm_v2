import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneAccountSettings, PhoneSettings } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at } from "~/screens/today/sample-day";

import { AccountSettingsScreen } from "./account";
import { CategoriesScreen } from "./categories";
import { GoalsScreen } from "./goals";
import { SettingsScreen } from "./index";
import { NotificationSettingsScreen } from "./notifications";
import { ProfileScreen } from "./profile";
import { SettingsProvider } from "./provider";
import { sampleAccount, sampleSettings } from "./sample-settings";
import { SportScreen } from "./sport";

const mockRun = jest.fn();
const mockSignOut = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockPermission = jest.fn();
const mockPrepare = jest.fn();
const mockRemoveExport = jest.fn();
let mockToken: string | null = null;
const mockShare = jest.fn(async () => true);
let mockData: PhoneSettings;
let mockAccount: PhoneAccountSettings;
let mockIsOnline = true;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useRouter: () => ({ navigate: jest.fn(), dismissTo: jest.fn() }), useFocusEffect: (effect: () => void) => useEffect(effect, [effect]), useIsFocused: () => true };
});
jest.mock("expo-crypto", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args), signOut: (how: object) => mockSignOut(how), useAccount: () => ({ status: "in", email: "a@example.com" }) }));
jest.mock("~/auth/storage", () => ({ storage: {}, removeExport: () => mockRemoveExport() }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, useNetworkNotice: () => null, useNeedsInternet: () => (action: () => void) => action }));
jest.mock("~/data/screens", () => ({ useScreen: (name: string) => ({ data: name === "settings" ? mockData : mockAccount, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/data/changes", () => ({ useUnsent: () => 0, isQueueLoaded: () => true }));
jest.mock("~/push/register", () => ({ usePhoneToken: () => mockToken, pushPermission: () => mockPermission(), askForPush: jest.fn() }));
jest.mock("~/screens/account/export", () => ({ prepareExport: () => mockPrepare(), shareExport: () => mockShare() }));

const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
// Longer than the wait before saving, and than a sheet that closes
const settle = () => act(async () => jest.advanceTimersByTime(700));
const show = async (body: React.ReactNode) => {
  const view = await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <SettingsProvider>{body}</SettingsProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
  return view;
};
const press = async (name: string | RegExp) => fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
const flip = async (name: string) => fireEvent.press(screen.getByRole("switch", { name }));
const type = async (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);

beforeEach(() => {
  jest.useFakeTimers({ now: at("16:20") });
  jest.clearAllMocks();
  mockIsOnline = true;
  mockToken = null;
  mockData = sampleSettings();
  mockAccount = sampleAccount();
  mockRun.mockResolvedValue(saved());
  mockPermission.mockResolvedValue("allowed");
  mockPrepare.mockResolvedValue(2_400_000);
});

describe("saving by itself", () => {
  it("shows every tap at once and sends them together", async () => {
    await show(<GoalsScreen />);
    await press("Więcej: długość snu");
    await press("Więcej: długość snu");
    await press("Więcej: Nauka");
    expect(screen.getByText("8 h 30 min")).toBeTruthy();
    expect(mockRun).not.toHaveBeenCalled();
    await settle();
    expect(mockRun.mock.calls).toEqual([["saveGoals", { sleep_goal_min: 510, learn_goal_hours: 6 }]]);
  });

  it("takes a failed change back and saves it on a retry", async () => {
    mockRun.mockResolvedValueOnce({ ok: false, code: "server" });
    await show(<GoalsScreen />);
    await press("Więcej: długość snu");
    await settle();
    expect(screen.getByText("8 h")).toBeTruthy();
    await press("Ponów");
    await settle();
    expect(mockRun).toHaveBeenLastCalledWith("saveGoals", { sleep_goal_min: 495 });
    expect(screen.getByText("8 h 15 min")).toBeTruthy();
  });

  it("a failure does not take back a field changed since", async () => {
    let answer = (_: object) => {};
    mockRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await show(<GoalsScreen />);
    await press("Więcej: długość snu");
    await settle();
    await press("Więcej: długość snu");
    await act(async () => answer({ ok: false, code: "server" }));
    expect(screen.getByText("8 h 30 min")).toBeTruthy();
    await settle();
    expect(mockRun).toHaveBeenLastCalledWith("saveGoals", { sleep_goal_min: 510 });
  });

  it("sends a waiting change when the app goes to the background or the settings close", async () => {
    const listen = jest.spyOn(AppState, "addEventListener");
    const view = await show(<GoalsScreen />);
    await press("Więcej: Nauka");
    await act(async () => listen.mock.calls.filter(([event]) => event === "change").forEach(([, listener]) => listener("background")));
    expect(mockRun).toHaveBeenCalledTimes(1);
    await press("Więcej: Nauka");
    await view.unmount();
    await act(async () => {});
    expect(mockRun).toHaveBeenLastCalledWith("saveGoals", { learn_goal_hours: 7 });
  });

  it("without the internet nothing changes", async () => {
    mockIsOnline = false;
    await show(<GoalsScreen />);
    await press("Więcej: długość snu");
    await settle();
    expect(screen.getByText("8 h")).toBeTruthy();
    expect(screen.getByText("Do tego potrzebujesz internetu.")).toBeTruthy();
    expect(mockRun).not.toHaveBeenCalled();
  });
});

it("own macro starts from the counted one and the whole food goal is sent", async () => {
  await show(<GoalsScreen />);
  await fireEvent.press(screen.getByRole("radio", { name: "Własne" }));
  await press("Więcej: Białko");
  await settle();
  const [name, goal] = mockRun.mock.calls[0];
  expect(name).toBe("saveFoodGoal");
  expect(goal).toMatchObject({ baseKcal: 2600, goal: "bulk", own: true });
  expect(goal.proteinG).toBeGreaterThan(100);
  expect(goal.fatG).toBeGreaterThan(40);
});

it("saves only a correct weight and says what is wrong", async () => {
  await show(<ProfileScreen />);
  await type("Waga", "12");
  expect(screen.getByText("Wpisz od 30 do 250 kg.")).toBeTruthy();
  await type("Nazwa", "  ");
  await settle();
  expect(mockRun).not.toHaveBeenCalled();
  await type("Waga", "80,5");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("saveProfile", { weight_kg: "80,5" });
});

it("keeps at least one sport and adds a typed one under its own name", async () => {
  await show(<SportScreen />);
  await flip("Bieganie");
  await flip("Siłownia");
  expect(screen.getByText("Zostaw co najmniej jeden sport")).toBeTruthy();
  await press("Wpisz: inny sport");
  await type("Nazwa sportu", "Żagle");
  await press("Dodaj sport");
  await settle();
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("saveTrackedSports", { run: { on: false, goal: null }, gym: { on: true, goal: null }, ["żagle"]: { on: true, goal: null } });
});

it("a taken category name is refused, a new one is created", async () => {
  await show(<CategoriesScreen />);
  await press("Nowa kategoria");
  await type("Nazwa kategorii", "studia");
  expect(screen.getByRole("button", { name: "Taka kategoria już jest" })).toBeDisabled();
  await type("Nazwa kategorii", "Rodzina");
  await press("Dodaj kategorię");
  expect(mockRun).toHaveBeenCalledWith("createCategory", { name: "Rodzina", color: "#15803d" });
});

it("deletes a category only after a question", async () => {
  await show(<CategoriesScreen />);
  await press(/^Dom/);
  await press("Usuń kategorię");
  expect(mockRun).not.toHaveBeenCalled();
  await press("Usuń");
  expect(mockRun).toHaveBeenCalledWith("deleteCategory", { id: "dom" });
});

it("blocked notifications lead to the settings of the phone", async () => {
  mockPermission.mockResolvedValue("blocked");
  await show(<NotificationSettingsScreen />);
  expect(screen.getByRole("button", { name: "Otwórz ustawienia telefonu" })).toBeTruthy();
  expect(screen.queryByRole("switch", { name: "Na tym telefonie" })).toBeNull();
});

it("says that notifications are on only when the account has this phone and has them on", async () => {
  await show(<NotificationSettingsScreen />);
  expect(screen.getByRole("switch", { name: "Na tym telefonie" })).not.toBeChecked();
  await screen.unmount();
  mockToken = mockData.notifications.devices![0].endpoint;
  await show(<NotificationSettingsScreen />);
  expect(screen.getByRole("switch", { name: "Na tym telefonie" })).toBeChecked();
  await flip("Na tym telefonie");
  expect(mockRun).toHaveBeenCalledWith("setDeviceEnabled", "laptop", false);
});

it("asks before signing out", async () => {
  await show(<SettingsScreen />);
  await press("Wyloguj");
  expect(mockSignOut).not.toHaveBeenCalled();
  await press("Wyloguj");
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

describe("account", () => {
  it("deletes only after the word, and signs out", async () => {
    mockRun.mockResolvedValue({ ok: true, redirect: "/logowanie?konto=usuniete" });
    await show(<AccountSettingsScreen />);
    await press("Usuń konto");
    expect(screen.getByRole("button", { name: "Wpisz USUŃ" })).toBeDisabled();
    await type("Wpisz USUŃ, żeby potwierdzić", "usuń");
    await press("Usuń konto");
    await settle();
    expect(mockRun).toHaveBeenCalledWith("deleteAccount", "USUŃ");
    expect(mockSignOut).toHaveBeenCalledWith({ keepChanges: true });
  });

  it("a refused deletion keeps the person signed in", async () => {
    mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Nie udało się usunąć konta." } });
    await show(<AccountSettingsScreen />);
    await press("Usuń konto");
    await type("Wpisz USUŃ, żeby potwierdzić", "USUŃ");
    await press("Usuń konto");
    await settle();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByText("Nie udało się usunąć konta.")).toBeTruthy();
  });

  it("a wrong password leaves the form open with what was typed", async () => {
    mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Obecne hasło jest nieprawidłowe." } });
    await show(<AccountSettingsScreen />);
    await press(/^Hasło/);
    await type("Obecne hasło", "stare-haslo-1");
    await type("Nowe hasło", "nowe-haslo-12");
    expect(screen.getByRole("button", { name: "Powtórz nowe hasło" })).toBeDisabled();
    await type("Powtórz nowe", "nowe-haslo-12");
    await press("Zmień hasło");
    await settle();
    expect(screen.getByText("Obecne hasło jest nieprawidłowe.")).toBeTruthy();
    expect(screen.getByLabelText("Nowe hasło").props.value).toBe("nowe-haslo-12");
  });

  it("does not offer to sign out a device when this phone is not recognized", async () => {
    mockAccount.sessions = mockAccount.sessions.map((session) => ({ ...session, current: false }));
    await show(<AccountSettingsScreen />);
    expect(screen.queryByRole("button", { name: /^Wyloguj: / })).toBeNull();
  });

  it("makes the export first and hands it over on the second press", async () => {
    await show(<AccountSettingsScreen />);
    await press("Przygotuj: Eksport");
    await act(async () => {});
    expect(screen.getByText("gotowy, 2,4 MB")).toBeTruthy();
    expect(mockShare).not.toHaveBeenCalled();
    await press("Pobierz: Eksport");
    expect(mockShare).toHaveBeenCalledTimes(1);
  });

  it("removes an export that nobody took", async () => {
    const view = await show(<AccountSettingsScreen />);
    await press("Przygotuj: Eksport");
    await act(async () => {});
    await view.unmount();
    expect(mockRemoveExport).toHaveBeenCalledTimes(1);
  });

  it("asks before taking the health consent back", async () => {
    await show(<AccountSettingsScreen />);
    await press("Cofnij zgodę");
    expect(mockRun).not.toHaveBeenCalled();
    await press("Cofnij zgodę");
    expect(mockRun).toHaveBeenCalledWith("setHealthConsent", false);
  });
});
