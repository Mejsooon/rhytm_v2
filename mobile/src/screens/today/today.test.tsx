import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import type { PhoneToday } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";

import { Today } from ".";
import { at, habit, LOADED_AT, occurrence, sampleDay, TUESDAY } from "./sample-day";

const mockRun = jest.fn();
const mockRecord = jest.fn();
const mockUndo = jest.fn();
const mockRefresh = jest.fn(async () => {});
let mockData: PhoneToday;
let mockOnline = true;
let mockParams = {};
jest.mock("expo-crypto", () => ({ randomUUID: () => "e1" }));
const mockNavigate = jest.fn();
const mockRequest = jest.fn();
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn(), useLocalSearchParams: () => mockParams, useRouter: () => ({ push: jest.fn(), navigate: (to: object) => mockNavigate(to) }) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args), request: (...args: unknown[]) => mockRequest(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline, useNeedsInternet: () => (action: () => void) => action, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: mockLoadedAt, hasFailed: false, refresh: mockRefresh }) }));
const mockLoadedAt = LOADED_AT;
const mockEntries = new Map();
let mockSent = true;
jest.mock("~/data/changes", () => ({ areSent: async () => mockSent, record: (change: object) => (mockRecord(change), () => mockUndo(change)), useEntries: () => mockEntries }));

const METRICS = { frame: { x: 0, y: 0, width: 402, height: 874 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
async function show(time: string, change?: Partial<PhoneToday>) {
  jest.useFakeTimers({ now: at(time) });
  mockData = sampleDay(change);
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>
        <Today />
      </ToastProvider>
    </SafeAreaProvider>,
  );
}
// The answer of the server comes a moment after the press, and a message after the sheet has closed
const tap = async (element: ReturnType<typeof screen.getByRole>) => {
  await fireEvent.press(element);
  await act(async () => jest.advanceTimersByTime(500));
};
const press = (name: string | RegExp) => tap(screen.getByRole("button", { name }));
const choose = (name: string | RegExp) => fireEvent.press(screen.getByRole("radio", { name }));
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  mockParams = {};
  mockSent = true;
});
afterEach(() => jest.useRealTimers());

test("finishing with open tasks moves them to the next block, and the undo gets what the server returned", async () => {
  await show("16:22");
  await press("Zakończ blok");
  expect(screen.getByRole("radio", { name: /Przenieś na jutro/ })).toBeDisabled();
  mockRun.mockResolvedValue(saved({ undo: { previous: null }, moved: 2 }));
  const buttons = screen.getAllByRole("button", { name: "Zakończ blok" });
  await tap(buttons[buttons.length - 1]);
  expect(mockRun).toHaveBeenCalledWith("finishBlock", { blockId: "run", date: TUESDAY, status: "partial", rest: { kind: "move", to: { blockId: "gym", date: "2026-11-19" } } });
  expect(screen.getByText("Bieg 10 km: częściowo. 2 zadania na czw 19.11")).toBeOnTheScreen();
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("undoFinishBlock", { blockId: "run", date: TUESDAY, undo: { previous: null } });
});

test("a done block of one habit checks the habit too, and one undo takes back both", async () => {
  const linked = { ...habit("read", "Czytanie 20 min"), links: [{ blockId: "reading", from: "2026-09-01", to: null }] as never };
  await show("22:10", { profile: { ...sampleDay().profile, eveningSummary: false }, habits: [linked], checks: [], tasks: [] });
  await press("Zrobiony");
  expect(mockRecord.mock.calls.map(([change]) => change)).toEqual([
    expect.objectContaining({ kind: "block", blockId: "reading", to: { status: "done", reason: null } }),
    expect.objectContaining({ kind: "habit", habitId: "read", to: { done: true, amount: null } }),
  ]);
  expect(screen.getByText("Czytanie: zrobione, nawyk też")).toBeOnTheScreen();
  await press("Cofnij");
  expect(mockUndo).toHaveBeenCalledTimes(2);
});

test('a failed move leaves the sheet open with "Ponów", which sends the same again', async () => {
  await show("16:22");
  await press("Niezrobiony: Wykład — SO");
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await press(/^Przenieś na jutro/);
  expect(screen.getByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeOnTheScreen();
  mockRun.mockResolvedValue(saved());
  await press("Ponów");
  expect(mockRun.mock.calls[1]).toEqual(mockRun.mock.calls[0]);
  expect(screen.getByText(/^Przeniesione na jutro/)).toBeOnTheScreen();
});

test("without the internet a move is refused, but leaving a block works", async () => {
  await show("16:22");
  mockOnline = false;
  await press("Niezrobiony: Wykład — SO");
  await press(/^Przenieś na jutro/);
  expect(mockRun).not.toHaveBeenCalled();
  await choose("Zostaw");
  await press("Zmęczenie");
  await press("Zostaw jako niezrobiony");
  expect(mockRecord).toHaveBeenCalledWith(expect.objectContaining({ blockId: "lecture", to: { status: "missed", reason: "tired" } }));
});

test("the last task of a running routine marks it done by itself, only with the setting on", async () => {
  const routine = { occurrences: [occurrence("r", TUESDAY, 960, 60, "Rutyna", null, true)], statuses: [], tasks: [{ ...sampleDay().tasks[1], block_id: "r" }], habits: [], checks: [] };
  await show("16:22", routine);
  await fireEvent.press(screen.getByRole("checkbox", { name: "8 km spokojnie" }));
  expect(mockRecord).toHaveBeenCalledTimes(2);
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "block", blockId: "r", to: { status: "done", reason: null } }));
  await screen.unmount();
  mockRecord.mockClear();
  await show("16:22", { ...routine, profile: { ...sampleDay().profile, autoRoutines: false } });
  await fireEvent.press(screen.getByRole("checkbox", { name: "8 km spokojnie" }));
  expect(mockRecord).toHaveBeenCalledTimes(1);
});

test('"Później" puts the question away until it is asked from the list', async () => {
  await show("17:10");
  await press("Później");
  expect(screen.queryByText("Jak poszło: Bieg 10 km?")).toBeNull();
  expect(screen.getByRole("button", { name: "Zrobiony: Bieg 10 km" })).toBeOnTheScreen();
});

test("the day moves on by itself: at the end of the block it asks how it went", async () => {
  await show("16:59");
  expect(screen.getByText("Teraz, do 17:00")).toBeOnTheScreen();
  await act(async () => jest.advanceTimersByTime(61_000));
  expect(screen.getByText("Jak poszło: Bieg 10 km?")).toBeOnTheScreen();
});

test("a block is not finished while a check-off of its task waits in the queue", async () => {
  mockSent = false;
  await show("16:22");
  await press("Zakończ blok");
  await tap(screen.getAllByRole("button", { name: "Zakończ blok" }).at(-1)!);
  expect(mockRun).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Ponów" })).toBeOnTheScreen();
});

test("extending twice after a lost answer is not offered", async () => {
  await show("16:22");
  await press("Więcej: Bieg 10 km");
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  await press(/^Przedłuż o 15 minut/);
  expect(screen.getByText("Nie wiemy, czy się zapisało. Sprawdź plan dnia.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Ponów" })).toBeNull();
});

test("a free day from the old copy gives way to the blocks of the new one", async () => {
  jest.useFakeTimers({ now: at("16:22") });
  const app = () => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>
        <Today />
      </ToastProvider>
    </SafeAreaProvider>
  );
  mockData = sampleDay({ occurrences: [], statuses: [], tasks: [] });
  await render(app());
  expect(screen.getByText("Wolny wtorek")).toBeOnTheScreen();
  mockData = sampleDay();
  await act(async () => screen.rerender(app()));
  expect(screen.queryByText("Wolny wtorek")).toBeNull();
});

test("a sentence becomes a block, and the undo takes it away without a trace", async () => {
  await show("16:34");
  await press("Dodaj");
  await tap(screen.getByRole("menuitem", { name: "Szybko dodaj" }));
  await fireEvent.changeText(screen.getByLabelText("Co chcesz dodać?"), "blok nauka matma jutro 8–10");
  mockRun.mockResolvedValue(saved({ id: "b1" }));
  await press("Dodaj blok");
  expect(mockRun).toHaveBeenCalledWith("createBlock", expect.objectContaining({ date: "2026-11-18", startMin: 480, durationMin: 120 }));
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("changeOccurrence", { blockId: "b1", date: "2026-11-18", scope: "this", delete: true, discard: true });
});

test("a form without a name says what is missing and saves nothing", async () => {
  await show("16:34");
  await press("Dodaj");
  await tap(screen.getByRole("menuitem", { name: "Nowy nawyk" }));
  await press("Dodaj nawyk");
  expect(screen.getByText("Wpisz nazwę.")).toBeOnTheScreen();
  expect(mockRun).not.toHaveBeenCalled();
});

test("without the health consent only a block and a habit can be added", async () => {
  await show("16:34", { hasHealth: false });
  await press("Dodaj");
  expect(screen.getAllByRole("menuitem")).toHaveLength(3);
  await tap(screen.getByRole("menuitem", { name: "Szybko dodaj" }));
  await fireEvent.changeText(screen.getByLabelText("Co chcesz dodać?"), "bieg 10 km jutro 18:00");
  expect(screen.getByRole("button", { name: "Zapisz bieg" })).toBeDisabled();
});

test("the summary saves the decisions at once, and its undo brings every block back", async () => {
  await show("22:10", { meals: 0, tasks: [] });
  await press("Podsumuj dzień");
  await press("Zrobione");
  await press("Niezrobione");
  await press("Zapisz jako niezrobione");
  await press("Przenieś");
  mockRun.mockResolvedValue(saved());
  await press(/^Przenieś na/);
  await press("Resztę zapisz tak, jak podpowiadamy");
  const [, { items }] = mockRun.mock.calls[0] as [string, { items: { blockId: string; status: string }[] }];
  expect(items.map(({ blockId, status }) => [blockId, status])).toEqual([["lecture", "done"], ["run", "missed"], ["exam", "move"], ["reading", expect.any(String)]]);
  expect(screen.getByText("Gotowe")).toBeOnTheScreen();
  mockRun.mockClear();
  await press("Cofnij podsumowanie");
  expect(mockRun.mock.calls.map(([name, input]) => [name, input.blockId])).toEqual([["undoFinishBlock", "lecture"], ["undoFinishBlock", "run"], ["restoreOccurrence", "exam"], [expect.any(String), "reading"]]);
  expect(screen.getByText("1 z 4")).toBeOnTheScreen();
});

test("a lost answer to the summary can be sent again, exactly the same, and the undo still knows the first state", async () => {
  await show("22:10", { meals: 0 });
  await press("Podsumuj dzień");
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  await press("Resztę zapisz tak, jak podpowiadamy");
  // The first try was saved after all, so the screen shows other statuses
  mockData = { ...mockData, statuses: mockData.occurrences.map((o) => ({ blockId: o.blockId, date: o.date, status: "done", reason: null, moves: 0, movedAt: null, decidedAt: null })) as never };
  mockRun.mockResolvedValue(saved());
  await press("Ponów");
  expect(mockRun.mock.calls[1]).toEqual(mockRun.mock.calls[0]);
  mockRun.mockClear();
  await press("Cofnij podsumowanie");
  const statuses = mockRun.mock.calls.map(([, input]) => (input.undo ?? input).status?.status ?? null);
  expect(statuses).not.toContain("done");
});

test("a link from another tab opens its form, but none for health without the consent", async () => {
  mockParams = { dodaj: "sleep", link: "1" };
  await show("16:22");
  expect(screen.getByText("Ostatnia noc")).toBeOnTheScreen();
  await screen.unmount();
  await show("16:22", { hasHealth: false });
  expect(screen.queryByText("Ostatnia noc")).toBeNull();
});

const returning = { id: "r1", conversationId: "c1", kind: "agreement" as const, since: "2026-11-12", lead: "W czwartek miały ruszyć drony", body: "", question: "Jak poszło?" };

test("the assistant comes back to a conversation once, and a failed answer brings the card back", async () => {
  await show("16:22", { returnCard: { today: TUESDAY, mayPrepare: false, card: returning } });
  mockRun.mockResolvedValueOnce({ ok: false, code: "offline" });
  await press("Jutro");
  expect(screen.getByText(returning.lead)).toBeOnTheScreen();
  mockRun.mockResolvedValue(saved());
  await press("Odpowiedz");
  expect(mockRun).toHaveBeenLastCalledWith("answerReturn", "r1");
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/asystent", params: { conversation: "c1" } });
  expect(screen.queryByText(returning.lead)).toBeNull();
});

test("a card that is not ready yet is prepared, and one of another day does not show", async () => {
  mockRequest.mockResolvedValue({ ok: true, json: async () => ({ card: returning }) });
  await show("16:22", { returnCard: { today: TUESDAY, mayPrepare: true, card: null } });
  await act(async () => void (await jest.advanceTimersByTimeAsync(500)));
  expect(screen.getByText(returning.lead)).toBeOnTheScreen();
  await screen.unmount();
  await show("16:22", { returnCard: { today: "2026-11-16", mayPrepare: false, card: returning } });
  expect(screen.queryByText(returning.lead)).toBeNull();
});
