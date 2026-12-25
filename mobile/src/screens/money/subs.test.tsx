import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { PhoneMoney } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";

import { CategoryScreen } from "./category";
import { MoneyScreen } from "./index";
import { MoneyProvider } from "./provider";
import { money, NOW } from "./sample-money";
import { SubscriptionsScreen } from "./subscriptions";

const mockRun = jest.fn();
const mockGo = jest.fn();
const mockRefresh = jest.fn(async () => {});
let mockData: PhoneMoney;
let mockParams: object;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo }), usePathname: () => "/moduly/pieniadze", useLocalSearchParams: () => mockParams, useNavigation: () => ({ isFocused: () => true }) }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

const netflix = { rowId: "netflix", name: "Netflix", initials: "N", kind: { id: "fun", label: "Rozrywka" }, price: 4300, cycle: "month" as const, anchor: "2026-08-18", next: "2026-11-18", days: 1, active: true, soon: true, remind: true, accountId: null, createdOn: "2026-08-18" };
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
let answers: Record<string, object>;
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
const press = async (name: string | RegExp, role: "button" | "radio" | "switch" = "button") => {
  await fireEvent.press((await screen.findAllByRole(role, { name })).at(-1)!);
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = { ...money, subs: { ...money.subs, subs: [netflix] } };
  mockParams = {};
  answers = {};
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new", undo: { id: "u" } }));
});

it("pauses a subscription and takes it back", async () => {
  await show(<SubscriptionsScreen />);
  await press(/Netflix/);
  await press("Wstrzymaj");
  expect(calls("setSubscriptionActive")).toEqual([["netflix", false]]);
  await press("Cofnij");
  expect(calls("undoSubscription")).toEqual([[{ id: "u" }]]);
});

it("deletes a subscription and restores it", async () => {
  await show(<SubscriptionsScreen />);
  await press(/Netflix/);
  await press("Usuń");
  await press("Cofnij");
  expect(calls("deleteSubscription")).toEqual([["netflix"]]);
  expect(calls("restoreSubscription")).toEqual([["netflix"]]);
});

it("goes back to the saved state when the switch was not saved", async () => {
  answers.showRenewals = { ok: true, result: { ok: false, message: "Nie teraz." } };
  await show(<SubscriptionsScreen />);
  await press("Odnowienia w Kalendarzu", "switch");
  expect(calls("showRenewals")).toEqual([[false]]);
  expect(screen.getByRole("switch", { name: "Odnowienia w Kalendarzu" })).toBeChecked();
  expect(screen.getByText("Nie teraz.")).toBeTruthy();
});

it("keeps what was typed when an expense becomes a fixed payment, and back", async () => {
  await show(<MoneyScreen />);
  await press("Dodaj transakcję");
  await press("4");
  await press("2");
  await fireEvent.changeText(screen.getByLabelText("Opis"), "Notion");
  await press("Stała", "radio");
  await press("Co rok", "radio");
  await press("Wydatek", "radio");
  await press("Stała", "radio");
  await press("Dodaj subskrypcję");
  expect(calls("addSubscription")[0][0]).toMatchObject({ name: "Notion", price: 4200, cycle: "year", next: "2026-12-17", remind: true });
  await press("Cofnij");
  expect(calls("undoAddSubscription")).toEqual([["new"]]);

  await press("Dodaj transakcję");
  await press("Stała", "radio");
  await press("7");
  await fireEvent.changeText(screen.getByLabelText("Nazwa"), "Kino");
  await press("Wydatek", "radio");
  await press("Zapisz wydatek");
  expect(calls("addTransaction")[0][0]).toMatchObject({ kind: "expense", amount: 700, description: "Kino" });
});

it("changes a saved expense into another income", async () => {
  await show(<MoneyScreen />);
  await press(/Biedronka/);
  await press("Przychód", "radio");
  await press("Inne", "radio");
  await press("Zapisz zmiany");
  expect(calls("updateTransaction")[0]).toEqual(["t1", expect.objectContaining({ kind: "income", amount: 8640, incomeOther: true, categoryId: null })]);
});

it("shows the limit of the plan instead of an error", async () => {
  answers.addSubscription = { ok: true, result: { ok: false, message: "limit", limit: "subscriptions" } };
  await show(<SubscriptionsScreen />);
  await press("Dodaj subskrypcję");
  await press("5");
  await fireEvent.changeText(screen.getByLabelText("Nazwa"), "Szesnasta");
  await press("Dodaj subskrypcję");
  expect(screen.getByText("Masz już 15 z 15 subskrypcji")).toBeTruthy();
  await press("Wróć");
  expect(screen.getByLabelText("Nazwa").props.value).toBe("Szesnasta");
});

it("comes back to the entry with the new category", async () => {
  await show(<MoneyScreen />);
  await press("Dodaj transakcję");
  await press("9");
  await press("Nowa kategoria");
  await fireEvent.changeText(screen.getByLabelText("Nazwa kategorii"), "Zwierzęta");
  mockData = { ...mockData, categories: [{ id: "new", name: "Zwierzęta", color: "#2643a8", system: null }, ...mockData.categories] };
  await press("Dodaj kategorię");
  await press("Zapisz wydatek");
  expect(calls("saveMoneyCategory")[0][0]).toEqual({ name: "Zwierzęta", color: "#2643a8", limit: null });
  expect(calls("addTransaction")[0][0]).toMatchObject({ amount: 900, categoryId: "new" });
});

it("asks where the transactions of a deleted category go", async () => {
  mockParams = { id: "fun" };
  answers.deleteMoneyCategory = saved({ moved: ["t5"] });
  await show(<CategoryScreen />);
  await press("Edytuj kategorię");
  await press("Usuń kategorię");
  expect(calls("deleteMoneyCategory")).toEqual([]);
  await press("Jedzenie i zakupy", "radio");
  await press("Przenieś i usuń");
  expect(calls("deleteMoneyCategory")).toEqual([["fun", "food"]]);
  expect(mockGo).toHaveBeenCalledWith("/moduly/pieniadze");
  await press("Cofnij");
  expect(calls("restoreMoneyCategory")).toEqual([["fun", ["t5"], "food"]]);
});

it("archives an account and brings an archived one back", async () => {
  mockData = { ...mockData, accounts: [...money.accounts, { ...money.accounts[0], id: "old", name: "Stare", archived: true }] };
  answers.removeAccount = saved({ archived: true, undo: { id: "a" } });
  await show(<MoneyScreen />);
  await press(/Oszczędności/);
  await press("Archiwizuj konto");
  expect(calls("removeAccount")).toEqual([["savings"]]);
  await screen.findByText("Zarchiwizowano konto: Oszczędności");
  await press("Przywróć konto: Stare");
  expect(calls("unarchiveAccount")).toEqual([["old"]]);
});
