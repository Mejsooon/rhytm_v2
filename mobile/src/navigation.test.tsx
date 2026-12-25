import { router as expoRouter } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as Notifications from "expo-notifications";
import { BackHandler } from "react-native";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

jest.mock("expo-audio", () => ({}));
jest.mock("~/auth/captcha-frame", () => ({ CaptchaFrame: () => null }));
jest.mock("~/auth/session", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  let account: object = {};
  const listeners = new Set<() => void>();
  return {
    startSession: jest.fn(),
    run: async () => ({ ok: false, code: "offline" }),
    watchApp: () => () => {},
    accountOwner: () => null,
    onAccount: () => () => {},
    currentAccount: () => ({ status: "loading" }),
    setAccount: (next: object) => {
      account = next;
      listeners.forEach((listener) => listener());
    },
    useAccount: () => useSyncExternalStore((listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)), () => account),
  };
});
const { setAccount } = jest.requireMock("~/auth/session") as { setAccount: (account: object) => void };
const ACTIVE = { status: "in", email: "", stage: "active", greeting: null, isOnboarded: true, deletionRequestedAt: null };

let router: Awaited<ReturnType<typeof renderRouter>>;

const listeners = jest.spyOn(BackHandler, "addEventListener");

beforeEach(async () => {
  listeners.mockClear();
  setAccount(ACTIVE);
  router = await renderRouter("./src/app", { initialUrl: "/" });
});

test("starts on today, the bar switches places", async () => {
  expect(router.getPathname()).toBe("/dzis");
  // One copy of the app, so that back on Android leaves it
  expect(router.getRouterState()?.routes[0].state?.routes).toHaveLength(1);
  await fireEvent.press(screen.getByRole("tab", { name: "Nawyki" }));
  expect(router.getPathname()).toBe("/nawyki");
  expect(screen.getByRole("tab", { name: "Nawyki" })).toBeSelected();
});

test("the face opens the assistant above the app and X goes back to the same place", async () => {
  await fireEvent.press(screen.getByRole("tab", { name: "Moduły" }));
  await fireEvent.press(screen.getByLabelText("Zapytaj asystenta"));
  expect(router.getPathname()).toBe("/asystent");
  await fireEvent.press(screen.getByLabelText("Zamknij asystenta"));
  await waitFor(() => expect(router.getPathname()).toBe("/moduly"));
});

test("Android's back returns to today from another place", async () => {
  await fireEvent.press(screen.getByRole("tab", { name: "Kalendarz" }));
  await fireEvent.press(screen.getByRole("tab", { name: "Nawyki" }));
  // As in the system: the newest listener first, until one handles it
  await act(async () => void listeners.mock.calls.map(([, handler]) => handler).reverse().some((handler) => handler({} as never)));
  expect(router.getPathname()).toBe("/dzis");
});

test("signing out closes the app, and a signed-out phone sees only the account", async () => {
  await fireEvent.press(screen.getByRole("tab", { name: "Nawyki" }));
  await act(async () => setAccount({ status: "out" }));
  expect(router.getPathname()).toBe("/konto");
  expect(screen.getByRole("button", { name: "Załóż konto e-mailem" })).toBeOnTheScreen();
  expect(screen.queryByRole("tab", { name: "Nawyki" })).toBeNull();
});

test.each(["start", "onboarding", "deleting"])("an account at %s does not enter the app", async (stage) => {
  await act(async () => setAccount({ ...ACTIVE, stage, deletionRequestedAt: "2026-12-24T10:00:00Z" }));
  expect(router.getPathname()).toBe("/konto");
});

test("places opened from the notifications go back to one copy of themselves", async () => {
  const stackOf = (name: string) => {
    const tabs = router.getRouterState()?.routes[0].state?.routes.find((route) => route.name === "(tabs)") ?? router.getRouterState()?.routes[0];
    const find = (routes: { name: string; state?: { routes: object[] } }[] = []): { name: string }[] | undefined => {
      for (const route of routes) {
        if (route.name === name) return route.state?.routes as { name: string }[];
        const inner = find(route.state?.routes as never);
        if (inner) return inner;
      }
    };
    return find([tabs] as never)?.map((route) => route.name);
  };
  await act(async () => expoRouter.navigate("/dzis/powiadomienia"));
  await act(async () => expoRouter.navigate("/dzis/powiadomienia"));
  expect(stackOf("dzis")).toEqual(["index", "powiadomienia"]);
  await act(async () => expoRouter.navigate({ pathname: "/nawyki/[id]", params: { id: "h1" } }));
  await act(async () => expoRouter.dismissTo("/nawyki"));
  expect(router.getPathname()).toBe("/nawyki");
  expect(stackOf("nawyki")).toEqual(["index"]);
  await act(async () => expoRouter.dismissTo("/dzis"));
  expect(router.getPathname()).toBe("/dzis");
  expect(stackOf("dzis")).toEqual(["index"]);
});

test("a tapped notification opens its day under the assistant, in the same copy of the app", async () => {
  await fireEvent.press(screen.getByLabelText("Zapytaj asystenta"));
  const response = { actionIdentifier: "tap", notification: { request: { identifier: "n1", content: { data: { url: "/kalendarz?widok=dzien&data=2026-12-02" } } } } };
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(response as never);
  await act(async () => setAccount({ ...ACTIVE }));
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  expect(router.getPathname()).toBe("/kalendarz");
  expect(router.getSearchParams()).toMatchObject({ data: "2026-12-02" });
  expect(router.getRouterState()?.routes).toHaveLength(1);
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});
