import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";
import { sampleDay } from "~/screens/today/sample-day";

import { ErrorScreen } from "./error";
import { codeOf } from "./error-code";
import { HelpScreen } from "./index";
import { NewsScreen } from "./news";
import { NEWS } from "./seen-news";

const mockRun = jest.fn();
const mockNavigate = jest.fn();
let mockUserId = "u1";
let mockSeen: string | null;
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockNavigate, dismissTo: jest.fn() }), useIsFocused: () => true, usePathname: () => "/kalendarz" }));
jest.mock("expo-device", () => ({ modelName: "Pixel 9", osName: "Android", osVersion: "16" }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "0.1.0" } } }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/storage", () => ({ storage: { getItem: async () => mockSeen, setItem: async (_: string, value: string) => void (mockSeen = value) } }));
jest.mock("~/auth/session", () => {
  const account = () => ({ status: "in", stage: "active", greeting: null, userId: mockUserId, email: "a@example.com" });
  return { run: (...args: unknown[]) => mockRun(...args), useAccount: account, currentAccount: account, accountOwner: (of: { userId: string }) => of.userId };
});
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null, useNeedsInternet: () => (action: () => void) => action }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockDay(), loadedAt: 1, hasFailed: false, refresh: async () => {} }) }));
const mockDay = () => sampleDay();

const show = async (body: React.ReactNode) => {
  const view = await render(
    <GestureHandlerRootView>
      <ToastProvider>{body}</ToastProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
  return view;
};
const press = async (name: string | RegExp) => {
  await fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
  await act(async () => jest.advanceTimersByTime(700));
};
const type = async (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSeen = null;
  // The draft lives as long as the app
  mockUserId = `u${Math.random()}`;
  mockRun.mockResolvedValue({ ok: true, result: { ok: true } });
});

describe("feedback", () => {
  it("sends a bug with the screen and the phone, and nothing about the phone with an idea", async () => {
    await show(<HelpScreen />);
    await press(/^Zgłoś błąd/);
    await type("Co się stało?", "Zła godzina");
    await press(/^Na którym ekranie/);
    await fireEvent.press(screen.getByRole("radio", { name: "Sport" }));
    await press("Wyślij");
    expect(mockRun).toHaveBeenLastCalledWith("sendFeedback", { kind: "bug", message: "Zła godzina", contact: true, context: { screen: "Sport", browser: "Pixel 9, Android 16", version: "0.1.0" } });
    await press("Gotowe");
    await press(/^Zaproponuj zmianę/);
    expect(screen.getByLabelText("Co by Ci pomogło?").props.value).toBe("");
    await type("Co by Ci pomogło?", "Tablica");
    await fireEvent.press(screen.getByRole("switch", { name: "Możecie mi odpisać" }));
    await press("Wyślij");
    expect(mockRun).toHaveBeenLastCalledWith("sendFeedback", { kind: "idea", message: "Tablica", contact: false, context: {} });
  });

  it("keeps the message after a failure and after closing, but not for another account", async () => {
    mockRun.mockResolvedValue({ ok: false, code: "offline" });
    const view = await show(<HelpScreen />);
    await press(/^Zgłoś błąd/);
    await type("Co się stało?", "Zła godzina");
    await press("Wyślij");
    expect(screen.getByRole("button", { name: "Spróbuj ponownie" })).toBeTruthy();
    await press("Zamknij");
    expect(screen.getByRole("button", { name: /^Zgłoś błąd, masz szkic/ })).toBeTruthy();
    await view.unmount();
    mockUserId = "someone else";
    await show(<HelpScreen />);
    expect(screen.queryByRole("button", { name: /masz szkic/ })).toBeNull();
  });

  it("does not send the same message twice when the screen opens again meanwhile", async () => {
    let answer = (_: object) => {};
    mockRun.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = await show(<HelpScreen />);
    await press(/^Zaproponuj zmianę/);
    await type("Co by Ci pomogło?", "Tablica");
    await press("Wyślij");
    await view.unmount();
    await show(<HelpScreen />);
    await press(/^Zaproponuj zmianę/);
    expect(screen.getByRole("button", { name: "Wysyłam…" })).toBeDisabled();
    await act(async () => answer({ ok: true, result: { ok: true } }));
    expect(screen.getByLabelText("Co by Ci pomogło?").props.value).toBe("");
    expect(mockRun).toHaveBeenCalledTimes(1);
  });

  it("says why the server refused, and does not send an empty or too long message", async () => {
    mockRun.mockResolvedValue({ ok: true, result: { ok: false, message: "Napisz jutro." } });
    await show(<HelpScreen />);
    await press(/^Zaproponuj zmianę/);
    expect(screen.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await type("Co by Ci pomogło?", "a".repeat(4001));
    expect(screen.getByText("Za długie o 1 znak")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await type("Co by Ci pomogło?", "Tablica");
    await press("Wyślij");
    expect(screen.getByText("Napisz jutro.")).toBeTruthy();
  });
});

it("brings the first steps back before going to today", async () => {
  await show(<HelpScreen />);
  await press(/^Pierwsze kroki/);
  expect(mockRun).toHaveBeenCalledWith("setFirstStepsHidden", false);
  expect(mockNavigate).toHaveBeenCalledWith("/dzis");
});

it("marks news until they are opened once", async () => {
  const help = await show(<HelpScreen />);
  expect(screen.getByRole("button", { name: "Co nowego, nowe" })).toBeTruthy();
  await help.unmount();
  const news = await show(<NewsScreen />);
  expect(screen.getAllByText("Nowe").length).toBeGreaterThan(0);
  expect(mockSeen).toBe(NEWS[0].date);
  await news.unmount();
  await show(<HelpScreen />);
  expect(screen.getByRole("button", { name: "Co nowego" })).toBeTruthy();
});

describe("error screen", () => {
  const error = new Error("boom");

  it("tries again and counts the tries that failed", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const retry = jest.fn(async () => {});
    const view = await show(<ErrorScreen error={error} retry={retry} />);
    await press("Odśwież");
    await act(async () => jest.advanceTimersByTime(1000));
    expect(retry).toHaveBeenCalledTimes(1);
    await view.unmount();
    await show(<ErrorScreen error={error} retry={retry} />);
    expect(screen.getByText(/próba 1/)).toBeTruthy();
  });

  it("adds the code and the screen to the report", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await show(<ErrorScreen error={error} retry={async () => {}} />);
    await press("Zgłoś błąd");
    await type("Co się stało?", "Nic");
    await press("Wyślij");
    expect(mockRun.mock.calls[0][1].context).toMatchObject({ code: codeOf(error), screen: "Kalendarz" });
  });
});
