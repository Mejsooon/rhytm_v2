import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { BackHandler } from "react-native";

jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));

let router: Awaited<ReturnType<typeof renderRouter>>;

const listeners = jest.spyOn(BackHandler, "addEventListener");

beforeEach(async () => {
  listeners.mockClear();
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
  await fireEvent.press(screen.getByLabelText("Zamknij"));
  expect(router.getPathname()).toBe("/moduly");
});

test("Android's back returns to today from another place", async () => {
  await fireEvent.press(screen.getByRole("tab", { name: "Kalendarz" }));
  await fireEvent.press(screen.getByRole("tab", { name: "Nawyki" }));
  // As in the system: the newest listener first, until one handles it
  await act(async () => void listeners.mock.calls.map(([, handler]) => handler).reverse().some((handler) => handler({} as never)));
  expect(router.getPathname()).toBe("/dzis");
});
