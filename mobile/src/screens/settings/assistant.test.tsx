import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { CONSENT_VERSION } from "@/features/assistant/access";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { PhoneAssistantSettings } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at } from "~/screens/today/sample-day";

import { AssistantSettingsScreen, ChangingScreen, ReadingScreen } from "./assistant";
import { RecentChangesScreen } from "./assistant-changes";
import { MemoryScreen } from "./assistant-memory";

const mockRun = jest.fn();
const mockRemoveAll = jest.fn();
const mockRefresh = jest.fn(async () => {});
let mockData: PhoneAssistantSettings;
let mockIsOnline = true;
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: jest.fn(), dismissTo: jest.fn() }), useIsFocused: () => true }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/auth/storage", () => ({ storage: { removeAll: (...args: unknown[]) => mockRemoveAll(...args) } }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, useNetworkNotice: () => null, onNetwork: () => () => {} }));
jest.mock("~/data/screens", () => ({ forgetScreen: async () => {}, useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const NO_CONSENT = { consentedAt: null, consentVersion: null, readModules: [], changeModules: [], webSearch: false, returnsOn: false, habitReviewOn: false, memoryOn: false };
const memory = (id: string, text: string) => ({ id, text, messageId: null, conversationId: null, conversationTitle: "Plan biegów", createdAt: "2026-11-17T10:00:00Z" });
const moved: ChangeView = {
  id: "c1", kind: "request", state: "applied", text: "", note: null, chosen: null, messageId: "m1", createdAt: "2026-11-17T15:00:00Z", appliedAt: "2026-11-17T15:00:00Z", canUndo: true, isExpired: false,
  card: { type: "change", modules: ["calendar"], title: "Bieg przesunięty", openTitle: "Przesunąć bieg?", rows: [["Bieg", "czw. 7:00", "jutro 7:30"]], link: null },
} as unknown as ChangeView;
const settle = () => act(async () => jest.advanceTimersByTime(700));
const show = async (body: React.ReactNode) => {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>{body}</ToastProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
};
const press = async (name: string | RegExp) => fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
const flip = async (name: string) => fireEvent.press(screen.getByRole("switch", { name }));

beforeEach(() => {
  jest.useFakeTimers({ now: at("16:20") });
  jest.clearAllMocks();
  mockIsOnline = true;
  mockRun.mockResolvedValue(saved());
  mockData = {
    access: { enabled: true, hasSettings: true, plan: "free", consentedAt: "2026-11-01T00:00:00Z", consentVersion: CONSENT_VERSION, readModules: ["calendar", "sport"], accountModules: ["projekty"], sources: ["calendar", "sport"], changeModules: ["calendar", "sport"], webSearch: true, addressForm: "m", returnsOn: true, habitReviewOn: true, memoryOn: true, lastCardOn: null },
    usage: { question: 16, plan: 0, spent: 0.48, resetsOn: "2026-12-01" },
    history: { count: 4, oldest: "2026-11-12" },
    recent: [moved],
    memories: [memory("a", "Biega rano"), memory("b", "Nie lubi niedziel")],
    clock: { timezone: "Europe/Warsaw", today: "2026-11-17", clock: "24" },
    hasHealth: true,
  } as PhoneAssistantSettings;
});

describe("what it may read and change", () => {
  test("quick taps are saved one after another, each over the state left by the one before", async () => {
    let answer = (_: object) => {};
    mockRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await show(<ReadingScreen />);
    await flip("Projekty");
    await flip("Sport");
    expect(mockRun).toHaveBeenCalledTimes(1);
    await act(async () => answer(saved()));
    await settle();
    expect(mockRun.mock.calls).toEqual([
      ["saveConsent", ["calendar", "sport", "projects"], ["calendar", "sport"], CONSENT_VERSION],
      ["saveConsent", ["calendar", "projects"], ["calendar", "sport", "projects"], CONSENT_VERSION],
    ]);
  });

  test("the first module gives the consent, whose text is on the screen", async () => {
    mockData.access = { ...mockData.access, ...NO_CONSENT };
    await show(<ReadingScreen />);
    expect(screen.getByText(/Włączając pierwszy moduł, zgadzasz się na to\./)).toBeTruthy();
    await flip("Kalendarz i Dziś");
    await settle();
    expect(mockRun).toHaveBeenCalledWith("saveConsent", ["calendar"], null, CONSENT_VERSION);
  });

  test("a refused tap goes back to what is saved", async () => {
    mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Zgoda zmieniła się w innym oknie." } });
    await show(<ReadingScreen />);
    await flip("Projekty");
    await settle();
    expect(screen.getByRole("switch", { name: "Projekty" }).props.accessibilityState.checked).toBe(false);
    expect(screen.getByText("Zgoda zmieniła się w innym oknie.")).toBeTruthy();
  });

  test("without the consent to health data a hidden module stays in the saved list", async () => {
    mockData.hasHealth = false;
    await show(<ReadingScreen />);
    expect(screen.queryByRole("switch", { name: "Sport" })).toBeNull();
    await flip("Projekty");
    await settle();
    expect(mockRun).toHaveBeenCalledWith("saveConsent", ["calendar", "sport", "projects"], ["calendar", "sport"], CONSENT_VERSION);
  });

  test("only what it may read can be changed", async () => {
    await show(<ChangingScreen />);
    await flip("Projekty");
    await flip("Sport");
    await settle();
    expect(mockRun.mock.calls).toEqual([["saveChangeModules", ["calendar"], ["calendar", "sport"]]]);
  });
});

describe("the assistant page", () => {
  test("the consent is withdrawn only after the question", async () => {
    await show(<AssistantSettingsScreen />);
    await press("Wycofaj zgodę");
    expect(mockRun).not.toHaveBeenCalled();
    await press("Wycofaj zgodę");
    await settle();
    expect(mockRun.mock.calls).toEqual([["withdrawConsent"]]);
  });

  test("the history is deleted only after the question", async () => {
    await show(<AssistantSettingsScreen />);
    await press("Usuń historię rozmów");
    expect(mockRun).not.toHaveBeenCalled();
    await press("Usuń historię");
    await settle();
    expect(mockRun.mock.calls).toEqual([["deleteAllConversations"]]);
    expect(mockRemoveAll).toHaveBeenCalledWith("screen-chat-");
  });

  test("without a consent the switches wait for it", async () => {
    mockData.access = { ...mockData.access, ...NO_CONSENT };
    await show(<AssistantSettingsScreen />);
    await flip("Wracaj do ustaleń");
    await flip("Szukaj w internecie");
    await settle();
    expect(mockRun).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Wycofaj zgodę" })).toBeNull();
  });
});

describe("memory", () => {
  test("a corrected thing is saved once, when the field is left", async () => {
    await show(<MemoryScreen />);
    await press(/^Biega rano/);
    await fireEvent.changeText(screen.getByLabelText("Treść"), " Biega wieczorem ");
    await fireEvent(screen.getByLabelText("Treść"), "blur");
    await press("Zamknij");
    await settle();
    expect(mockRun.mock.calls).toEqual([["editMemory", "a", "Biega wieczorem"]]);
  });

  test("closing the sheet saves too, and an empty text changes nothing", async () => {
    await show(<MemoryScreen />);
    await press(/^Biega rano/);
    await fireEvent.changeText(screen.getByLabelText("Treść"), "Biega wieczorem");
    await press("Zamknij");
    await settle();
    expect(mockRun.mock.calls).toEqual([["editMemory", "a", "Biega wieczorem"]]);
    await press(/^Nie lubi/);
    await fireEvent.changeText(screen.getByLabelText("Treść"), "  ");
    await press("Zamknij");
    await settle();
    expect(mockRun).toHaveBeenCalledTimes(1);
  });

  test("a forgotten thing is not saved again, and can be brought back", async () => {
    await show(<MemoryScreen />);
    await press(/^Biega rano/);
    await fireEvent.changeText(screen.getByLabelText("Treść"), "Coś innego");
    await press("Zapomnij");
    await settle();
    expect(mockRun.mock.calls).toEqual([["forgetMemory", "a"]]);
    await press("Cofnij");
    await settle();
    expect(mockRun).toHaveBeenLastCalledWith("restoreMemories", [mockData.memories[0]]);
  });
});

test("a change is undone from the list, and a conflict asks first", async () => {
  mockRun.mockResolvedValueOnce({ ok: true, result: { ok: false, message: "Blok zmienił się od tego czasu.", conflict: true, change: moved } });
  mockRun.mockResolvedValueOnce({ ok: true, result: { ok: true, change: { ...moved, state: "undone", canUndo: false } } });
  await show(<RecentChangesScreen />);
  await press(/^Cofnij: Bieg przesunięty/);
  await settle();
  await press(/^Cofnij mimo to/);
  await settle();
  expect(mockRun.mock.calls).toEqual([["undoChange", "c1", { force: false }], ["undoChange", "c1", { force: true }]]);
  expect(screen.getByRole("button", { name: /^Przywróć: Bieg/ })).toBeTruthy();
});
