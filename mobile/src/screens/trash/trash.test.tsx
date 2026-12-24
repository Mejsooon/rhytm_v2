import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneTrash } from "@/features/phone/contract";
import type { TrashItem } from "@/features/settings/trash-model";

import { ToastProvider } from "~/components/toast";

import { TrashScreen } from "./index";

const NOW = "2026-11-17T15:20:00Z";
const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString();
const item = (part: Partial<TrashItem>): TrashItem => ({ id: "t", kind: "task", module: "projekty", title: "Migracja", detail: "zadanie z projektu rhytm v3", inside: 0, deletedAt: daysAgo(28), ...part });
const HABIT = item({ id: "h", kind: "habit", module: "nawyki", title: "Śniadanie", detail: "nawyk", inside: 31, deletedAt: daysAgo(10) });

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
let mockData: PhoneTrash;
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: jest.fn(), dismissTo: jest.fn() }), useIsFocused: () => true }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

const show = async () => {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <TrashScreen />
      </ToastProvider>
    </GestureHandlerRootView>,
  );
};
const press = async (name: string | RegExp) => {
  await fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
  await act(async () => jest.advanceTimersByTime(700));
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(NOW) });
  jest.clearAllMocks();
  mockData = { loadedAt: NOW, timeZone: "Europe/Warsaw", items: [item({}), HABIT] };
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, canUndo: true, logId: "log" } });
});

it("restores a thing and puts it back into the trash", async () => {
  await show();
  await press(/^Śniadanie/);
  expect(screen.getByText("31 wpisów")).toBeTruthy();
  await press("Przywróć");
  expect(mockRun).toHaveBeenLastCalledWith("restoreFromTrash", "habit", "h", "Śniadanie");
  expect(screen.queryByRole("button", { name: /^Śniadanie/ })).toBeNull();
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("undoRestore", "habit", "h", "log");
});

it("gives no undo for a kind that has none", async () => {
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, canUndo: false, logId: "log" } });
  await show();
  await press(/^Migracja/);
  await press("Przywróć");
  expect(screen.getByText("Przywrócono: Migracja")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cofnij" })).toBeNull();
});

it("deletes for good only after the second tap", async () => {
  await show();
  await press(/^Migracja/);
  await press("Usuń na zawsze");
  expect(mockRun).not.toHaveBeenCalled();
  await press("Usuń na zawsze");
  expect(mockRun).toHaveBeenCalledWith("removeForever", "task", "t");
});

it("does not lose a second change made during the first", async () => {
  let answer = (_: object) => {};
  mockRun.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  await show();
  await press(/^Śniadanie/);
  await press("Przywróć");
  await press(/^Migracja/);
  await press("Przywróć");
  await act(async () => answer({ ok: true, result: { ok: true, canUndo: true, logId: "log" } }));
  expect(mockRun.mock.calls.map(([, , id]) => id)).toEqual(["h", "t"]);
});

it("empties only what was in the copy on the screen, after the typed word", async () => {
  await show();
  await press("Opróżnij kosz");
  expect(screen.getByRole("button", { name: "Wpisz OPRÓŻNIJ" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Wpisz OPRÓŻNIJ, żeby potwierdzić"), "opróżnij");
  await press("Usuń 2 elementy");
  expect(mockRun).toHaveBeenCalledWith("emptyTrash", NOW);
});

it("searches without Polish letters and clears the filters", async () => {
  await show();
  await fireEvent.press(screen.getByRole("radio", { name: "Projekty" }));
  await fireEvent.changeText(screen.getByLabelText("Szukaj w koszu"), "sniad");
  expect(await screen.findByText("Nic nie pasuje do „sniad”.")).toBeTruthy();
  await press("Wyczyść filtry");
  expect(screen.getByRole("button", { name: /^Migracja/ })).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Szukaj w koszu"), "sniad");
  expect(await screen.findByRole("button", { name: /^Śniadanie/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Migracja/ })).toBeNull();
});
