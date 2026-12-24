import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneModules } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at } from "~/screens/today/sample-day";

import { ConsentScreen } from "./consent";
import { ModulesScreen } from "./index";
import { sampleModules } from "./sample-modules";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
const mockStore = new Map<string, string>();
let mockData: PhoneModules;
let mockIsOnline = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ navigate: mockGo, dismissTo: mockGo }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/auth/storage", () => ({ storage: { getItem: async (key: string) => mockStore.get(key) ?? null, setItem: async (key: string, value: string) => void mockStore.set(key, value) } }));
jest.mock("~/data/network", () => ({ isOnline: () => mockIsOnline, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/data/changes", () => ({}));

const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
// A message comes after the sheet has closed
const settle = () => act(async () => jest.advanceTimersByTime(500));
const show = async (body: React.ReactNode = <ModulesScreen />) => {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>{body}</ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
};
const press = async (name: string | RegExp) => fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);

beforeEach(() => {
  jest.useFakeTimers({ now: at("16:20") });
  jest.clearAllMocks();
  mockStore.clear();
  mockIsOnline = true;
  mockData = sampleModules();
  mockRun.mockResolvedValue(saved());
});

it("removes a module after a question, and brings it back", async () => {
  await show();
  await press("Edytuj");
  await press("Usuń z konta: Projekty");
  expect(mockRun).not.toHaveBeenCalled();
  await press("Usuń z konta");
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("setModule", "projekty", false);
  expect(screen.getByText("Usunięto z konta: Projekty")).toBeOnTheScreen();
  await press("Cofnij");
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("setModule", "projekty", true);
});

it("does not offer to undo what the plan would refuse", async () => {
  mockData = sampleModules({ modules: ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] });
  await show();
  await press("Edytuj");
  await press("Usuń z konta: Projekty");
  await press("Usuń z konta");
  await settle();
  expect(screen.getByText("Usunięto z konta: Projekty")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Cofnij" })).toBeNull();
});

it("explains the limit instead of adding a fourth module", async () => {
  await show();
  await press("Edytuj");
  await press("Dodaj do konta: Podróże");
  expect(screen.getByText("Masz już 3 z 3 modułów")).toBeOnTheScreen();
  expect(mockRun).not.toHaveBeenCalled();
});

it("saves a new order from the screen reader too", async () => {
  await show();
  await press("Edytuj");
  await fireEvent(screen.getByLabelText("Przesuń: Nauka"), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  await settle();
  expect(mockRun).toHaveBeenLastCalledWith("setModuleOrder", ["nauka", "sport", "pieniadze", "projekty"]);
});

it("keeps a saved removal on the screen when the new copy does not come", async () => {
  await show();
  await press("Edytuj");
  await press("Usuń z konta: Projekty");
  await press("Usuń z konta");
  await settle();
  expect(mockRefresh).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /^Projekty:/ })).toBeNull();
});

it("changes nothing without the internet", async () => {
  mockIsOnline = false;
  await show();
  await press("Edytuj");
  await fireEvent(screen.getByLabelText("Przesuń: Nauka"), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  await settle();
  expect(mockRun).not.toHaveBeenCalled();
  expect(screen.getByText("Do tego potrzebujesz internetu.")).toBeOnTheScreen();
  expect(screen.getByLabelText("Przesuń: Nauka").props.accessibilityValue).toEqual({ text: "pozycja 2 z 4" });
});

it("adds the chosen modules one after another and stops at the first refusal", async () => {
  mockData = sampleModules({ modules: [], order: [] });
  mockRun.mockResolvedValueOnce(saved()).mockResolvedValueOnce({ ok: true, result: { ok: false, message: "Nie teraz." } });
  await show();
  for (const name of [/^Pieniądze/, /^Nauka/, /^Podróże/]) await fireEvent.press(screen.getByRole("checkbox", { name }));
  await press("Dodaj 3 moduły");
  await settle();
  expect(mockRun.mock.calls).toEqual([
    ["setModule", "pieniadze", true],
    ["setModule", "nauka", true],
  ]);
  expect(screen.getByText("Nie teraz.")).toBeOnTheScreen();
});

it("does not ask about modules again once skipped", async () => {
  mockData = sampleModules({ modules: [], order: [] });
  await show();
  await press("Na razie bez modułów");
  expect(screen.queryByText("Wybierz moduły")).toBeNull();
  expect([...mockStore.keys()]).toEqual(["screen-modules-skipped"]);
});

it("creates one page with a name", async () => {
  mockRun.mockResolvedValue(saved({ id: "page" }));
  await show();
  await press("Nowa strona");
  await fireEvent.changeText(screen.getByLabelText("Nazwa strony"), "  Filmy  ");
  await fireEvent.press(screen.getByRole("radio", { name: /^Lista zadań/ }));
  await press("Utwórz stronę");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("createPage", { title: "Filmy", icon: "emoji:📄", kind: "tasks" });
  expect(screen.getByText("Utworzono stronę: Filmy")).toBeOnTheScreen();
});

it("searches after a pause, opens a habit and remembers it", async () => {
  mockRun.mockResolvedValue(saved({ groups: [{ title: "Nawyki i sen", items: [{ title: "Czytanie", meta: "nawyk", href: "/nawyki/h1" }] }] }));
  await show();
  await press("Szukaj wszędzie");
  await fireEvent.changeText(screen.getByLabelText("Szukaj wszędzie", { exact: true }), "czyt");
  expect(mockRun).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(400));
  expect(mockRun).toHaveBeenCalledWith("search", "czyt");
  await press(/^Czytanie/);
  expect(mockGo).toHaveBeenCalled();
  expect(mockStore.get("screen-recent-search")).toContain("Czytanie");
});

it("says that the search failed and tries again", async () => {
  mockRun.mockResolvedValue({ ok: false, reason: "network" });
  await show();
  await press("Szukaj wszędzie");
  await fireEvent.changeText(screen.getByLabelText("Szukaj wszędzie"), "czyt");
  await act(async () => jest.advanceTimersByTime(400));
  expect(screen.getByText(/^Nie udało się wyszukać/)).toBeOnTheScreen();
  await press("Spróbuj ponownie");
  await act(async () => jest.advanceTimersByTime(400));
  expect(mockRun).toHaveBeenCalledTimes(2);
});

it("opens Sport, which asks for the consent itself", async () => {
  mockData = sampleModules({ hasHealth: false });
  await show();
  await press(/^Sport: Bez zgody/);
  expect(mockGo).toHaveBeenCalledWith("/moduly/sport");
});

it("opens a new transaction from the held tile", async () => {
  await show();
  await fireEvent(screen.getAllByRole("button", { name: /^Pieniądze/ }).at(-1)!, "longPress");
  await press("Dodaj transakcję");
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/pieniadze", params: { add: "1", link: expect.any(String) } });
});

it("records the consent only on the button", async () => {
  await show(<ConsentScreen />);
  expect(mockRun).not.toHaveBeenCalled();
  await press("Włącz");
  await settle();
  expect(mockRun).toHaveBeenCalledWith("setHealthConsent", true);
  expect(mockGo).toHaveBeenCalledWith("/moduly");
});
