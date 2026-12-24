import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import type { PhoneCalendar, PhoneNotifications } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { sampleCalendar, TODAY } from "~/screens/calendar/sample-calendar";
import { at, status } from "~/screens/today/sample-day";

import { NotificationsScreen } from ".";
import { rangeOf } from "./model";
import { sampleNotifications } from "./sample-notifications";

const mockRun = jest.fn();
const mockRecord = jest.fn((_change: unknown) => () => {});
const mockGo = jest.fn();
let mockInbox: PhoneNotifications | null;
let mockCalendar: PhoneCalendar | null;
const mockRefresh = jest.fn(async () => {});
const mockEntries = new Map();
jest.mock("expo-crypto", () => ({}));
jest.mock("expo-router", () => ({ useIsFocused: () => true, useRouter: () => ({ navigate: mockGo, dismissTo: mockGo }) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: (name: string) => ({ data: name === "notifications" ? mockInbox : mockCalendar, hasFailed: true, loadedAt: 1, refresh: mockRefresh }) }));
jest.mock("~/data/changes", () => ({ areSent: async () => true, record: (change: unknown) => mockRecord(change), useEntries: () => mockEntries }));

const METRICS = { frame: { x: 0, y: 0, width: 402, height: 874 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
const show = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>
        <NotificationsScreen />
      </ToastProvider>
    </SafeAreaProvider>,
  );
const press = async (name: string | RegExp, role: "button" | "radio" = "button") => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await act(async () => jest.advanceTimersByTime(500));
};
const readIds = () => mockRun.mock.calls.filter(([name]) => name === "markNotificationsRead").map(([, ids]) => ids);

beforeEach(() => {
  jest.useFakeTimers({ now: at("17:20") });
  jest.clearAllMocks();
  mockInbox = sampleNotifications();
  mockCalendar = sampleCalendar({ range: rangeOf(TODAY) });
  mockRun.mockResolvedValue({ ok: true, result: { ok: true } });
});

it("answers a question about a block without leaving the list", async () => {
  await show();
  await press("Zrobiony: Bieg 10 km");
  expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({ blockId: "b4", date: TODAY, to: { status: "done", reason: null } }));
  expect(readIds()).toEqual([["n0"]]);
});

it("moves a block that was not done, or leaves it", async () => {
  await show();
  await press("Niezrobiony: Wykład — Systemy operacyjne");
  // Closing the sheet is not an answer
  expect(readIds()).toEqual([]);
  await press(/^Przenieś na /);
  expect(mockRun).toHaveBeenCalledWith("moveOccurrence", expect.objectContaining({ blockId: "b3", date: TODAY, scope: "all" }));
  expect(readIds()).toEqual([["n1"]]);

  await press("Niezrobiony: Matematyka — ćwiczenia");
  await press(/Nie przenoś/, "radio");
  await press("Zostaw jako niezrobiony");
  expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({ blockId: "a1", to: { status: "missed", reason: null } }));
});

it("a block answered elsewhere is not asked about again", async () => {
  mockCalendar!.statuses.push(status("b4", TODAY, "missed"));
  await show();
  expect(screen.queryByRole("button", { name: "Zrobiony: Bieg 10 km" })).toBeNull();
  expect(screen.getByRole("button", { name: /^Bieg 10 km, niezrobiony/ })).toBeOnTheScreen();
});

it("opens what a notification is about and marks it as read", async () => {
  await show();
  await press(/^Jak poszło: Bieg 10 km\?/);
  expect(mockGo).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/kalendarz", params: expect.objectContaining({ data: TODAY }) }));
  expect(readIds()).toEqual([["n0"]]);
  await press(/^Woda 2 l/);
  expect(mockGo).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/nawyki/[id]" }));
  expect(readIds()).toHaveLength(1);
});

it("marks everything as read, and takes it back when that was not saved", async () => {
  await show();
  await press("Nieprzeczytane (3)", "radio");
  mockRun.mockResolvedValueOnce({ ok: false, code: "offline" });
  await press("Oznacz wszystkie jako przeczytane");
  expect(screen.getByRole("radio", { name: "Nieprzeczytane (3)" })).toBeOnTheScreen();
  await press("Oznacz wszystkie jako przeczytane");
  expect(screen.getByText("Wszystko przeczytane")).toBeOnTheScreen();
  expect(readIds().at(-1)).toEqual(["n0", "n1", "n4"]);
});

it("a block moved and asked about again has one question to answer", async () => {
  const question = mockInbox!.items[0];
  mockInbox!.items.push({ ...question, id: "old", block: { ...question.block!, date: "2026-11-16" }, createdAt: "2026-11-16T16:00:00Z" });
  const once = mockCalendar!.occurrences.find(({ blockId, date }) => blockId === "b4" && date === TODAY)!;
  mockCalendar!.occurrences = [...mockCalendar!.occurrences.filter(({ blockId }) => blockId !== "b4"), { ...once, recurring: false, recurrence: null }];
  await show();
  expect(screen.getAllByRole("button", { name: /^Jak poszło: Bieg 10 km/ })).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "Zrobiony: Bieg 10 km" })).toHaveLength(1);
});

it("a question answered without the internet does not wait as unread", async () => {
  mockCalendar!.statuses.push(status("b4", TODAY, "done"));
  await show();
  expect(screen.getByRole("radio", { name: "Nieprzeczytane (2)" })).toBeOnTheScreen();
});

it("still shows the list without the calendar", async () => {
  mockCalendar = null;
  await show();
  expect(screen.getByRole("button", { name: /^Jak poszło: Bieg 10 km\?/ })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Zrobiony: Bieg 10 km" })).toBeNull();
});
