import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";

import { HistoryScreen } from "./history";
import { SportScreen } from "./index";
import { SportProvider } from "./provider";
import { NOW, sport } from "./sample-sport";
import { WorkoutScreen } from "./workout";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockData: unknown;
let mockParams: object = {};
let mockFocused = true;
jest.mock("expo-router", () => ({ useNavigation: () => ({ isFocused: () => mockFocused }), useRouter: () => ({ push: mockGo, back: () => mockGo("back"), dismissTo: mockGo, canGoBack: () => true }), usePathname: () => "/moduly/sport", useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

const BEFORE = { startLocal: "2026-11-17T16:00:00" };
let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
const app = (body: React.ReactNode) => (
  <GestureHandlerRootView>
    <ToastProvider>
      <SportProvider>{body}</SportProvider>
    </ToastProvider>
  </GestureHandlerRootView>
);
async function show(body: React.ReactNode) {
  await render(app(body));
  await settle();
}
const last = async (role: "button" | "radio" | "checkbox", name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: "button" | "radio" | "checkbox" = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const type = async (label: string, text: string) => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text);
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = sport;
  mockParams = {};
  mockFocused = true;
  answers = { dayBusy: saved({ busy: [] }) };
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new", before: BEFORE }));
});

it("saves a run and takes it back", async () => {
  await show(<SportScreen />);
  await press("Dodaj trening");
  await press(/^Zapisz bieg/);
  await type("Dystans, km", "8");
  await type("Czas", "45:52");
  await press("Zapisz bieg");
  expect(calls("saveRun")[0][0]).toMatchObject({ distanceKm: 8, durationS: 2752, date: "2026-11-17" });
  await press("Cofnij");
  expect(calls("deleteItems")).toEqual([[{ sessionIds: ["new"], occurrences: [] }]]);
});

it("does not save a run without a time, but plans it", async () => {
  await show(<SportScreen />);
  await press("Dodaj trening");
  await press(/^Zapisz bieg/);
  await type("Dystans, km", "8");
  expect(await last("button", "Zapisz bieg")).toBeDisabled();
  await press("Bez czasu: zaplanuj ten bieg");
  expect(screen.getByText("Kiedy?")).toBeOnTheScreen();
  await press(/^Zaplanuj na /);
  expect(calls("saveRun")[0][0]).toMatchObject({ distanceKm: 8, durationS: null });
});

it("saves the result of a planned run, and an undo makes it a plan again", async () => {
  await show(<SportScreen />);
  await press("Zapisz wynik");
  await press("Zgodnie z planem");
  await press("Zapisz wynik");
  expect(calls("saveRun")[0][0]).toMatchObject({ id: "run-2026-11-17", distanceKm: 10, durationS: 3600 });
  await press("Cofnij");
  expect(calls("saveRun")[1][0]).toMatchObject({ id: "run-2026-11-17", durationS: null });
  expect(calls("undoSession")[0][0]).toBe("run-2026-11-17");
});

it("leaves the workout of now as missed, with a reason", async () => {
  await show(<SportScreen />);
  await press("Niezrobiony");
  await fireEvent.press(screen.getAllByText("Zostaw").at(-1)!);
  await press("Kontuzja", "radio");
  await press("Zostaw jako niezrobiony");
  expect(calls("markMissed")).toEqual([[{ sessionId: "run-2026-11-17" }, "injury"]]);
  await press("Cofnij");
  expect(calls("undoSession")).toEqual([["new", BEFORE]]);
});

it("moves an occurrence of a template to another day", async () => {
  await show(<SportScreen />);
  await press(/^Nogi/);
  await press("Przenieś na inny dzień");
  await press(/^Czwartek|^Czw/, "radio");
  await press(/^Przenieś na /);
  expect(calls("moveSession")[0]).toEqual([{ templateId: "legs", date: "2026-11-18" }, "2026-11-19", expect.stringMatching(/^\d\d:\d\d$/)]);
});

it("plans a workout from a template at a free hour", async () => {
  await show(<SportScreen />);
  await press("Zaplanuj");
  await press(/^Nogi, 1 ćwiczenie/, "radio");
  await press("Dalej: kiedy");
  await press(/^Zaplanuj na /);
  expect(calls("planGymSession")[0][0]).toMatchObject({ templateId: "legs", showInCalendar: true });
  await press("Cofnij");
  expect(calls("undoSession")).toEqual([["new", BEFORE]]);
});

it("warns about another entry at the same hour", async () => {
  answers.dayBusy = saved({ busy: Array.from({ length: 9 }, (_, i) => ({ day: `2026-11-${17 + i}`, title: "Praca", startMin: 0, endMin: 1440 })) });
  await show(<SportScreen />);
  await press("Zaplanuj");
  await press("Dalej: kiedy");
  expect(screen.getByText("Tego dnia nie ma wolnego miejsca.")).toBeOnTheScreen();
  expect(screen.getByText(/^O tej porze masz już „Praca”/)).toBeOnTheScreen();
});

it("removes a copy of a gym workout whose time was refused", async () => {
  answers.moveSession = { ok: true, result: { ok: false, message: "Nie udało się zapisać." } };
  mockParams = { id: "s:gym-2026-11-16" };
  await show(<WorkoutScreen />);
  await press("Duplikuj na inny dzień");
  await press(/^Dalej: kiedy|^Zaplanuj na /);
  if (calls("copyWorkout").length === 0) await press(/^Zaplanuj na /);
  expect(calls("copyWorkout")[0][0]).toBe("gym-2026-11-16");
  expect(calls("deleteItems")).toEqual([[{ sessionIds: ["new"], occurrences: [] }]]);
});

it("deletes a workout only after the time for an undo", async () => {
  mockParams = { id: "s:other-2026-11-13" };
  await show(<WorkoutScreen />);
  await press("Usuń");
  expect(mockGo).toHaveBeenCalledWith("back");
  expect(calls("deleteItems")).toEqual([]);
  await act(async () => jest.advanceTimersByTime(10_000));
  expect(calls("deleteItems")).toEqual([[{ sessionIds: ["other-2026-11-13"], occurrences: [] }]]);
});

it("filters the history and deletes the selected workouts", async () => {
  await show(<HistoryScreen />);
  await press("Bieg", "radio");
  expect(screen.queryByText("Tenis")).toBeNull();
  await press("Zaznacz");
  await press(/^Interwały/, "checkbox");
  await press("Usuń zaznaczone");
  expect(screen.queryByText("Interwały")).toBeNull();
  await press("Cofnij");
  expect(screen.getByText("Interwały")).toBeOnTheScreen();
});

it("asks for the consent in place of the module", async () => {
  mockData = { ...sport, hasHealth: false };
  await show(<SportScreen />);
  expect(screen.queryByText("Nadchodzące")).toBeNull();
  await press("Włącz");
  expect(calls("setHealthConsent")).toEqual([[true]]);
  expect(mockRefresh).toHaveBeenCalled();
});

it("opens a linked workout once it arrives", async () => {
  const key = "s:run-2026-11-21";
  mockParams = { workout: key, link: "1" };
  mockData = { ...sport, items: sport.items.filter((item) => item.key !== key) };
  await show(<SportScreen />);
  expect(screen.queryByText("Zmień trening")).toBeNull();
  mockData = sport;
  await screen.rerender(app(<SportScreen />));
  await settle();
  expect(screen.getByText("Zmień trening")).toBeOnTheScreen();
});

it("does not close another screen after a late answer", async () => {
  const key = "s:run-2026-11-21";
  mockParams = { id: key };
  mockData = { ...sport, items: sport.items.map((item) => (item.key === key ? { ...item, skippedAt: "2026-11-17T10:00:00Z" } : item)) };
  await show(<WorkoutScreen />);
  mockFocused = false;
  await press("Przywróć do planu");
  expect(mockRun).toHaveBeenCalled();
  expect(mockGo).not.toHaveBeenCalled();
});
