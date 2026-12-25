import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import { GestureHandlerRootView, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import type { PhoneCalendar } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at } from "~/screens/today/sample-day";

import { CalendarScreen } from ".";
import { sampleCalendar, sampleTrip, TODAY } from "./sample-calendar";

const mockRun = jest.fn();
const mockNavigate = jest.fn();
// Gestures of a test come all at once, so what they ask of the app cannot wait for its turn
jest.mock("react-native-worklets", () => ({ ...jest.requireActual("react-native-worklets"), scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "e1" }));
jest.mock("expo-haptics", () => ({ impactAsync: async () => {}, ImpactFeedbackStyle: { Light: "light" } }));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn(), useLocalSearchParams: () => ({}), useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null }));
let mockLoads: (range: { from: string; to: string }) => PhoneCalendar;
const mockRefresh = async () => {};
jest.mock("~/data/screens", () => ({ useScreen: (_name: string, range: { from: string; to: string }) => ({ data: mockLoads(range), hasFailed: false, loadedAt: 1, refresh: mockRefresh }) }));
const mockEntries = new Map();
jest.mock("~/data/changes", () => ({ areSent: async () => true, record: () => () => {}, useEntries: () => mockEntries }));

const METRICS = { frame: { x: 0, y: 0, width: 402, height: 874 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
async function show(change?: Partial<PhoneCalendar>, now = at("16:20")) {
  jest.useFakeTimers({ now });
  const answers = new Map<string, PhoneCalendar>();
  mockLoads = (range) => {
    if (!answers.has(range.from)) answers.set(range.from, sampleCalendar({ range, ...change }));
    return answers.get(range.from)!;
  };
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <ToastProvider>
          <CalendarScreen />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const tap = async (element: ReturnType<typeof screen.getByRole>) => {
  await fireEvent.press(element);
  await wait(500);
};
const press = (name: string | RegExp) => tap(screen.getByRole("button", { name }));
const choose = (name: string | RegExp) => tap(screen.getByRole("radio", { name }));
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const callsOf = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, args]) => args);

// Held at a time (hours from midnight) and moved by so many minutes
async function drag(hour: number, byMin: number) {
  const y = hour * 64;
  const end = y + (byMin / 60) * 64;
  await act(async () => {
    fireGestureHandler(getByGestureTestId("lift"), [
      { state: State.BEGAN, x: 100, y, absoluteX: 160, absoluteY: 400 },
      { state: State.ACTIVE, x: 100, y, absoluteX: 160, absoluteY: 400 },
      { state: State.ACTIVE, x: 100, y: end, absoluteX: 160, absoluteY: 400 + end - y },
      { state: State.END, x: 100, y: end, absoluteX: 160, absoluteY: 400 + end - y },
    ]);
  });
  await wait(500);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRun.mockResolvedValue(saved({ id: "new" }));
});
afterEach(() => jest.useRealTimers());

test("a new block is saved once with its category, and the undo discards it", async () => {
  await show();
  await press("Dodaj blok");
  expect(screen.getAllByRole("button", { name: "Dodaj blok" }).at(-1)).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), " Angielski ");
  await press("Studia");
  await tap(screen.getAllByRole("button", { name: "Dodaj blok" }).at(-1)!);
  expect(callsOf("createBlock")).toEqual([{ title: "Angielski", categoryId: "studies", date: TODAY, startMin: 1020, durationMin: 60, recurrence: null, note: "", remind: true, project: null }]);
  expect(screen.getByText("Dodano: Angielski, dziś 17:00")).toBeOnTheScreen();
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("changeOccurrence", { blockId: "new", date: TODAY, scope: "all", delete: true, discard: true });
});

test("a form that could not be saved stays with everything typed", async () => {
  await show();
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await press("Dodaj blok");
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), "Angielski");
  await tap(screen.getAllByRole("button", { name: "Dodaj blok" }).at(-1)!);
  expect(screen.getByLabelText("Tytuł")).toHaveDisplayValue("Angielski");
});

test("tasks of the project go to the first day of a new series", async () => {
  await show();
  mockRun.mockImplementation(async (name: string) => (name === "loadBlockTaskOptions" ? saved({ options: [{ id: "x", title: "Kosz", sub: "" }], pinned: [], today: TODAY, nowMin: 980 }) : saved({ id: "new", undo: { inserted: ["i"], moved: [], deleted: [] } })));
  await press("Dodaj blok");
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), "Kod");
  await press("Projekty");
  await press("Projekt: Bez projektu");
  await choose("rhytm v3");
  await press("Zadania z projektu: Bez zadań");
  await tap(screen.getByRole("checkbox", { name: "Kosz" }));
  await press("Powtarzanie: Nie powtarza się");
  await choose("W wybrane dni");
  await press("Wtorek");
  await press("Czwartek");
  await tap(screen.getAllByRole("button", { name: "Dodaj blok" }).at(-1)!);
  expect(callsOf("createBlock")).toEqual([expect.objectContaining({ date: TODAY, recurrence: { freq: "custom", byWeekday: [4] }, project: { id: "p3", origin: "calendar" } })]);
  expect(callsOf("setBlockTasks")).toEqual([{ blockId: "new", date: "2026-11-19", taskIds: ["x"], mode: "set" }]);
});

test("a question about a series goes back to the form with the changes", async () => {
  await show();
  await press(/^Nauka do kolokwium, wtorek/);
  await press("Edytuj");
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), "Powtórka");
  await press("Zapisz");
  expect(screen.getByRole("header", { name: "Które bloki zmienić?" })).toBeOnTheScreen();
  await press("Zamknij");
  expect(screen.getByLabelText("Tytuł")).toHaveDisplayValue("Powtórka");
  await press("Zapisz");
  await choose(/^Ten i następne/);
  await press("Zapisz ten i następne");
  expect(callsOf("changeOccurrence")).toEqual([{ blockId: "b5", date: TODAY, scope: "following", patch: { title: "Powtórka" } }]);
});

test("a category cannot change for one day only", async () => {
  await show();
  await press(/^Nauka do kolokwium, wtorek/);
  await press("Edytuj");
  await press("Dom");
  await press("Zapisz");
  expect(screen.getByRole("radio", { name: /^Tylko ten/ })).toBeDisabled();
  expect(screen.getByRole("radio", { name: /^Ten i następne/ })).toBeChecked();
});

test("a deleted block waits for the undo before the server hears about it", async () => {
  await show();
  await press(/^środa 18\.11/);
  await press(/^rhytm — kod, środa/);
  await press("Usuń");
  expect(screen.queryByRole("button", { name: /^rhytm — kod, środa/ })).toBeNull();
  await press("Cofnij");
  expect(screen.getByRole("button", { name: /^rhytm — kod, środa/ })).toBeOnTheScreen();
  await wait(10_000);
  expect(callsOf("changeOccurrence")).toEqual([]);
});

test("a delete is sent after its time, and a refused one comes back", async () => {
  await show();
  await press(/^Nauka do kolokwium, wtorek/);
  await press("Usuń");
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await press("Usuń tylko ten");
  expect(screen.queryByRole("button", { name: /^Nauka do kolokwium, wtorek/ })).toBeNull();
  expect(callsOf("changeOccurrence")).toEqual([]);
  await wait(6500);
  expect(callsOf("changeOccurrence")).toEqual([{ blockId: "b5", date: TODAY, scope: "this", delete: true }]);
  expect(screen.getByRole("button", { name: /^Nauka do kolokwium, wtorek/ })).toBeOnTheScreen();
});

test("leaving the app sends a waiting delete at once", async () => {
  await show();
  await press(/^środa 18\.11/);
  await press(/^rhytm — kod, środa/);
  await press("Usuń");
  await act(async () => jest.mocked(AppState.addEventListener).mock.calls.forEach(([, heard]) => heard("background")));
  expect(callsOf("changeOccurrence")).toEqual([{ blockId: "c2", date: "2026-11-18", scope: "all", delete: true }]);
});

test("a held block that is dragged is saved at its new time, in steps", async () => {
  await show();
  await press(/^środa 18\.11/);
  await drag(9.5, 67);
  expect(callsOf("changeOccurrence")).toEqual([{ blockId: "c2", date: "2026-11-18", scope: "all", patch: { startMin: 600 } }]);
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("changeOccurrence", { blockId: "c2", date: "2026-11-18", scope: "all", patch: { startMin: 540 }, undo: true });
});

test("a dragged block of a series asks which ones, and closing puts it back", async () => {
  await show();
  await drag(18.75, 60);
  expect(screen.getByRole("header", { name: "Które bloki zmienić?" })).toBeOnTheScreen();
  await press("Zamknij");
  expect(callsOf("changeOccurrence")).toEqual([]);
  await drag(18.75, 60);
  await press("Przenieś tylko ten");
  expect(callsOf("changeOccurrence")).toEqual([{ blockId: "b5", date: TODAY, scope: "this", patch: { startMin: 1170 } }]);
});

test("a held block that did not move has a menu", async () => {
  await show();
  await drag(18.75, 0);
  await tap(screen.getByRole("menuitem", { name: "Zapytaj o ten blok" }));
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/asystent", params: { kind: "block", about: expect.stringContaining('"module":"calendar"') } });
  expect(mockRun).not.toHaveBeenCalled();
});

test("holding a free hour starts a new block there", async () => {
  await show();
  await drag(8.6, 0);
  expect(screen.getByRole("button", { name: "Od: 08:30" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Do: 09:30, 1 h" })).toBeOnTheScreen();
});

test("a planned workout moves by its day in the plan", async () => {
  await show();
  await press(/^środa 18\.11/);
  mockRun.mockResolvedValue(saved({ id: "s1", before: null }));
  await drag(19, -60);
  expect(mockRun).toHaveBeenCalledWith("moveSession", { templateId: "w2", date: "2026-11-18" }, "2026-11-18", "17:30");
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("undoSession", "s1", null);
});

test("a flight stays where the booking has it", async () => {
  await show({ trips: sampleTrip() }, new Date("2027-02-12T09:00:00Z"));
  await drag(8, 60);
  expect(screen.getByText("Godziny lotu zmienisz w rezerwacji.")).toBeOnTheScreen();
  expect(mockRun).not.toHaveBeenCalled();
});

test("a late answer to a dragged block does not close a form opened since", async () => {
  await show();
  await press(/^środa 18\.11/);
  let answer = (_: object) => {};
  mockRun.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await drag(9.5, 64);
  await press("Dodaj blok");
  await fireEvent.changeText(screen.getByLabelText("Tytuł"), "Angielski");
  await act(async () => answer(saved()));
  await wait(500);
  expect(screen.getByLabelText("Tytuł")).toHaveDisplayValue("Angielski");
});

test("a second tap on the delete does not make a second one", async () => {
  await show();
  await press(/^środa 18\.11/);
  await press(/^rhytm — kod, środa/);
  const button = screen.getByRole("button", { name: "Usuń" });
  await fireEvent.press(button);
  await fireEvent.press(button);
  await wait(500);
  await press("Cofnij");
  await wait(10_000);
  expect(callsOf("changeOccurrence")).toEqual([]);
});

test("a second try of an undo does not bring the tasks back again", async () => {
  await show();
  await press(/^środa 18\.11/);
  await press(/^rhytm — kod, środa/);
  const undo = { inserted: [], moved: [], deleted: [{ id: "t11" }] };
  mockRun.mockImplementation(async (name: string) => (name === "loadBlockTaskOptions" ? saved({ options: [{ id: "x", title: "Kosz", sub: "" }], pinned: ["x"], today: TODAY, nowMin: 980 }) : saved({ undo })));
  await press("Edytuj");
  await press("Dom");
  await press("Zapisz");
  mockRun.mockImplementation(async (name: string) => (name === "undoBlockTasks" ? saved() : { ok: false, code: "server" }));
  await press("Cofnij");
  await press("Ponów");
  expect(callsOf("undoBlockTasks")).toEqual([undo]);
});

test("a done block has no move in its menu", async () => {
  await show();
  await drag(11, 0);
  expect(screen.getByRole("menuitem", { name: "Szczegóły" })).toBeOnTheScreen();
  expect(screen.queryByRole("menuitem", { name: "Przenieś na inny termin" })).toBeNull();
});
