import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import type { PhoneCalendar } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";
import { at } from "~/screens/today/sample-day";

import { CalendarScreen } from ".";
import { sampleCalendar, sampleTrip, TODAY } from "./sample-calendar";

const mockRun = jest.fn();
const mockRecord = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockUseScreen = jest.fn();
let mockLoads: (range: { from: string; to: string }) => { data: PhoneCalendar | null; hasFailed: boolean; loadedAt?: number };
jest.mock("expo-crypto", () => ({ randomUUID: () => "e1" }));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn(), useLocalSearchParams: () => ({}), useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({
  useScreen: (name: string, range: { from: string; to: string }) => {
    mockUseScreen(name, range);
    return { loadedAt: 1, ...mockLoads(range), refresh: mockRefresh };
  },
}));
const mockEntries = new Map();
jest.mock("~/data/changes", () => ({ areSent: async () => true, record: (change: object) => (mockRecord(change), () => {}), useEntries: () => mockEntries }));

const METRICS = { frame: { x: 0, y: 0, width: 402, height: 874 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
async function show(change?: Partial<PhoneCalendar>, now = at("16:20")) {
  jest.useFakeTimers({ now });
  // The same answer for the same days, as the app keeps it
  const answers = new Map<string, PhoneCalendar>();
  mockLoads = (range) => {
    if (!answers.has(range.from)) answers.set(range.from, sampleCalendar({ range, ...change }));
    return { data: answers.get(range.from)!, hasFailed: false };
  };
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <ToastProvider>
          <CalendarScreen />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}
const tap = async (element: ReturnType<typeof screen.getByRole>) => {
  await fireEvent.press(element);
  await act(async () => jest.advanceTimersByTime(500));
};
const press = (name: string | RegExp) => tap(screen.getByRole("button", { name }));
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

test("a block that waits for an answer is marked done from its sheet", async () => {
  await show();
  await press(/^Wykład — Systemy operacyjne, wtorek/);
  await press("Zrobione");
  expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({ kind: "block", blockId: "b3", date: TODAY, to: { status: "done", reason: null } }));
});

test('"Niezrobione" opens the sheet with new times', async () => {
  await show();
  await press(/^Wykład — Systemy operacyjne, wtorek/);
  await press("Niezrobione");
  expect(screen.getByRole("radio", { name: "Zostaw" })).toBeOnTheScreen();
});

test("a new task goes to this occurrence of the block and empties the field only when it is saved", async () => {
  await show();
  await press(/^Nauka do kolokwium, wtorek/);
  await fireEvent.changeText(screen.getByLabelText("Nowe zadanie"), "  Powtórka  ");
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await press("Dodaj");
  expect(screen.getByLabelText("Nowe zadanie")).toHaveDisplayValue("  Powtórka  ");
  mockRun.mockResolvedValue(saved({ id: "new" }));
  await press("Dodaj");
  expect(mockRun).toHaveBeenLastCalledWith("addTask", { blockId: "b5", date: TODAY, title: "Powtórka" });
  expect(screen.getByLabelText("Nowe zadanie")).toHaveDisplayValue("");
});

test("a deleted task comes back whole with one undo", async () => {
  await show();
  await press(/^Bieg 10 km, wtorek/);
  mockRun.mockResolvedValue(saved());
  await press("Usuń zadanie: Rozgrzewka 10 min");
  expect(mockRun).toHaveBeenCalledWith("deleteTask", { id: "t4" });
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("undoBlockTasks", { inserted: [], moved: [], deleted: [expect.objectContaining({ id: "t4", title: "Rozgrzewka 10 min", done: true, block_id: "b4", occurrence_date: TODAY, project_task_id: null })] });
});

test("chosen tasks of the project are added to the block", async () => {
  await show();
  await press(/^środa 18\.11/);
  await press(/^rhytm — kod, środa/);
  mockRun.mockResolvedValue(saved({ pinned: ["a"], options: ["a", "b", "c"].map((id) => ({ id, title: `Zadanie ${id}`, milestone: "Makiety", sub: "do 22.11 · teraz pt. 20.11", moves: false })) }));
  await press("Dodaj zadania z projektu");
  expect(screen.queryByRole("checkbox", { name: /Zadanie a/ })).toBeNull();
  await tap(screen.getByRole("checkbox", { name: /Zadanie b/ }));
  await tap(screen.getByRole("checkbox", { name: /Zadanie c/ }));
  mockRun.mockResolvedValue(saved({ added: 2, undo: { inserted: ["x", "y"], moved: [], deleted: [] } }));
  await press("Dodaj 2 zadania");
  expect(mockRun).toHaveBeenLastCalledWith("setBlockTasks", { blockId: "c2", date: "2026-11-18", taskIds: ["b", "c"], mode: "add" });
  expect(screen.getByText("Dodano 2 zadania")).toBeOnTheScreen();
});

test("a layer that could not be saved comes back on", async () => {
  await show();
  await press(/^środa 18\.11/);
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await press("Widok i warstwy");
  await tap(screen.getByRole("switch", { name: "Treningi" }));
  expect(mockRun).toHaveBeenCalledWith("saveCalendarLayers", { showSport: false });
  expect(screen.getByRole("switch", { name: "Treningi" })).toBeChecked();
  expect(screen.getByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeOnTheScreen();
});

test("hidden renewals leave the day at once and come back with the undo", async () => {
  await show();
  await press(/^środa 18\.11/);
  mockRun.mockResolvedValue(saved());
  await press(/^Netflix/);
  await press("Ukryj odnowienia");
  expect(screen.queryByRole("button", { name: /^Netflix/ })).toBeNull();
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("saveCalendarLayers", { showRenewals: true });
  expect(screen.getByRole("button", { name: /^Netflix/ })).toBeOnTheScreen();
});

test("another month asks for its own days, and until they come the calendar stays", async () => {
  await show();
  const load = mockLoads;
  mockLoads = (range) => (range.from > "2026-10-05" ? { data: null, hasFailed: false } : load(range));
  await press("Miesiąc: Listopad");
  await press("Następny miesiąc");
  expect(mockUseScreen).toHaveBeenLastCalledWith("calendar", expect.objectContaining({ from: "2026-11-03" }));
  expect(screen.getByRole("header", { name: /Grudzień/ })).toBeOnTheScreen();
  await press("Dziś");
  expect(screen.getByRole("header", { name: /Listopad/ })).toBeOnTheScreen();
});

test("a block skipped by a trip is shown on request and goes back to the plan", async () => {
  await show({ trips: sampleTrip() }, new Date("2027-02-12T09:00:00Z"));
  await press("Lizbona");
  await press("Pokaż pominięte bloki");
  await press(/^rhytm — kod, piątek/);
  mockRun.mockResolvedValue(saved({ undo: { restored: [] } }));
  await press("Przywróć ten blok");
  expect(mockRun).toHaveBeenCalledWith("restoreSkipped", "lis", "b:c2:2027-02-12");
  expect(screen.getByText("rhytm — kod wraca do planu")).toBeOnTheScreen();
});

test("a trip that is gone from the new data does not break the calendar after its sheet", async () => {
  await show({ trips: sampleTrip() }, new Date("2027-02-12T09:00:00Z"));
  await press("Lizbona");
  mockLoads = (range) => ({ data: answer, hasFailed: false, loadedAt: range ? 2 : 0 });
  const answer = sampleCalendar({ range: { from: "2027-01-04", to: "2027-03-28" }, trips: null });
  // Also with the sheet still open
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(screen.getByRole("button", { name: "Otwórz wyjazd" })).toBeOnTheScreen();
  await press("Zamknij");
  expect(screen.queryByRole("button", { name: "Lizbona" })).toBeNull();
});

test("days that did not load do not look free in three columns", async () => {
  await show();
  const load = mockLoads;
  mockLoads = (range) => (range.from > "2026-10-05" ? { data: null, hasFailed: true } : load(range));
  await press("Miesiąc: Listopad");
  await press("Następny miesiąc");
  await press("Następny miesiąc");
  await press("Widok i warstwy");
  await tap(screen.getByRole("radio", { name: "3 dni" }));
  expect(screen.getAllByText("Nie udało się wczytać")).toHaveLength(3);
});

test("a saved layer gives way to what the server says later", async () => {
  await show();
  await press(/^środa 18\.11/);
  mockRun.mockResolvedValue(saved());
  await press("Widok i warstwy");
  await tap(screen.getByRole("switch", { name: "Treningi" }));
  expect(screen.getByRole("switch", { name: "Treningi" })).not.toBeChecked();
  // Turned on again on the web
  const answer = sampleCalendar();
  mockLoads = () => ({ data: answer, hasFailed: false, loadedAt: Date.now() + 1000 });
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(screen.getByRole("switch", { name: "Treningi" })).toBeChecked();
});

test("an older copy of the next month does not take back what the newer one already knows", async () => {
  const now = at("16:20");
  await show({}, now);
  const [newer, older] = [sampleCalendar(), sampleCalendar({ range: { from: "2026-11-03", to: "2027-01-28" }, occurrences: [], sport: [] })];
  mockLoads = (range) => (range.from > "2026-10-05" ? { data: older, hasFailed: false, loadedAt: 5 } : { data: newer, hasFailed: false, loadedAt: 9 });
  await press("Miesiąc: Listopad");
  await press(/^poniedziałek 30\.11/);
  await press("Otwórz dzień");
  await press(/^wtorek 1\.12|^wtorek 01\.12/);
  expect(screen.getByRole("button", { name: /^Czytanie, wtorek/ })).toBeOnTheScreen();
});
