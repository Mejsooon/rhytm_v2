import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";

import { CategoryScreen } from "./category";
import { MoneyScreen } from "./index";
import { MoneyProvider } from "./provider";
import { money, NOW, october } from "./sample-money";
import { TransactionsScreen } from "./transactions";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockMonths: Record<string, unknown>;
let mockParams: object = {};
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo }), usePathname: () => "/moduly/pieniadze", useLocalSearchParams: () => mockParams, useNavigation: () => ({ isFocused: () => true }) }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: (_: string, month: string | null) => ({ data: mockMonths[month ?? "now"] ?? null, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
async function show(body: React.ReactNode) {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <MoneyProvider>{body}</MoneyProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
const last = async (role: "button" | "radio", name: string | RegExp) => (await screen.findAllByRole(role, { name })).at(-1)!;
const press = async (name: string | RegExp, role: "button" | "radio" = "button") => {
  await fireEvent.press(await last(role, name));
  await settle();
};
const type = async (keys: string) => {
  for (const key of keys) await press(key === "," ? "Przecinek" : key);
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockMonths = { now: money, "2026-10": october };
  mockParams = {};
  answers = {};
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new" }));
});

it("saves an expense and takes it back", async () => {
  await show(<MoneyScreen />);
  await press("Dodaj transakcję");
  expect(await last("button", "Wpisz kwotę")).toBeDisabled();
  await type("64,90");
  await fireEvent.changeText(screen.getByLabelText("Opis"), "Rossmann");
  await press("Rozrywka", "radio");
  await press("Zapisz wydatek");
  expect(calls("addTransaction")[0][0]).toMatchObject({ kind: "expense", amount: 6490, description: "Rossmann", categoryId: "fun", accountId: "card", date: "2026-11-17" });
  await press("Cofnij");
  expect(calls("discardTransaction")).toEqual([["new"]]);
});

it("dates a new entry today, also over a copy from another day", async () => {
  mockMonths.now = { ...money, today: "2026-11-14" };
  await show(<MoneyScreen />);
  await press("Dodaj transakcję");
  await type("5");
  await press("Zapisz wydatek");
  expect(calls("addTransaction")[0][0]).toMatchObject({ date: "2026-11-17" });
});

it("does not repeat a changed entry", async () => {
  await show(<MoneyScreen />);
  await press(/^Biedronka/);
  expect(await last("button", "Powtórz dziś")).toBeEnabled();
  await press("Rozrywka", "radio");
  expect(await last("button", "Powtórz dziś")).toBeDisabled();
});

it("swaps the accounts of a transfer when the target becomes the source", async () => {
  await show(<MoneyScreen />);
  await press("Dodaj transakcję");
  await press("Przelew", "radio");
  await type("50");
  await press(/^Z konta/);
  await press("Oszczędności", "radio");
  await press("Zapisz przelew");
  expect(calls("addTransaction")[0][0]).toMatchObject({ kind: "transfer", amount: 5000, accountId: "savings", toAccountId: "card", categoryId: null });
});

it("gives an edited entry its old values back", async () => {
  const before = { kind: "expense", amount: 8640 };
  answers.updateTransaction = saved({ before });
  await show(<MoneyScreen />);
  await press(/^Biedronka/);
  await press("Rozrywka", "radio");
  await press("Zapisz zmiany");
  expect(calls("updateTransaction")[0]).toMatchObject(["t1", { categoryId: "fun", amount: 8640 }]);
  await press("Cofnij");
  expect(calls("updateTransaction")[1]).toEqual(["t1", before]);
});

it("deletes an entry and brings it back", async () => {
  await show(<MoneyScreen />);
  await press(/^Biedronka/);
  await press("Usuń");
  expect(calls("deleteTransactions")).toEqual([[["t1"]]]);
  await press("Cofnij");
  expect(calls("restoreTransactions")).toEqual([[["t1"]]]);
});

it("leaves a payment of a booking in its trip", async () => {
  await show(<MoneyScreen />);
  await press(/^Lot do Lizbony/);
  expect(screen.queryByRole("radio", { name: "Rozrywka" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Bez wyjazdu" })).toBeNull();
});

it("goes to the previous month and shows no old numbers while it loads", async () => {
  mockMonths = { now: money };
  await show(<MoneyScreen />);
  await press(/^Poprzedni miesiąc/);
  expect(screen.getByText("październik 2026")).toBeOnTheScreen();
  expect(screen.queryByText("Biedronka")).toBeNull();
  await press(/^Następny miesiąc/);
  expect(screen.getByText("Biedronka")).toBeOnTheScreen();
});

it("shows the month that the server fell back to", async () => {
  mockMonths["2026-10"] = money;
  await show(<MoneyScreen />);
  await press(/^Poprzedni miesiąc/);
  expect(screen.getByRole("button", { name: /^Następny miesiąc/ })).toBeDisabled();
});

it("opens the month and the form that another module asked for", async () => {
  mockParams = { month: "2026-10", add: "1", link: "1" };
  await show(<MoneyScreen />);
  expect(screen.getByText("październik 2026")).toBeOnTheScreen();
  expect(screen.getByText("Nowy wydatek")).toBeOnTheScreen();
});

it("searches all months, and filters what it found", async () => {
  answers.searchMoney = { ok: true, result: { txs: money.txs.slice(0, 2), isCut: false } };
  await show(<TransactionsScreen />);
  await fireEvent.changeText(screen.getByLabelText("Szukaj transakcji"), "st");
  await act(async () => jest.advanceTimersByTime(400));
  expect(calls("searchMoney")).toEqual([["st"]]);
  expect(screen.getByText("2 wyniki ze wszystkich miesięcy")).toBeOnTheScreen();
  await press("Przychody", "radio");
  expect(screen.queryByText("Biedronka")).toBeNull();
});

it("does not call other words not found before it asks", async () => {
  answers.searchMoney = { ok: true, result: { txs: [], isCut: false } };
  await show(<TransactionsScreen />);
  await fireEvent.changeText(screen.getByLabelText("Szukaj transakcji"), "xy");
  await act(async () => jest.advanceTimersByTime(400));
  expect(screen.getByText("Nie ma transakcji „xy”.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Szukaj transakcji"), "bied");
  expect(screen.getByText("Szukam.")).toBeOnTheScreen();
});

it("adds an earlier month with anything in it under the list", async () => {
  mockMonths["2026-09"] = [{ ...money.txs[2], id: "s1", date: "2026-09-04", description: "Wrześniowe zakupy" }];
  await show(<TransactionsScreen />);
  expect(screen.getByText("6 transakcji, listopad")).toBeOnTheScreen();
  await press("Pokaż wrzesień");
  expect(screen.getByText("Wrześniowe zakupy")).toBeOnTheScreen();
  expect(screen.getByText("7 transakcji od września")).toBeOnTheScreen();
});

it("shows only the entries of a category", async () => {
  mockParams = { id: "food" };
  await show(<CategoryScreen />);
  expect(screen.getByText("Lidl")).toBeOnTheScreen();
  expect(screen.queryByText("Escape room")).toBeNull();
});
