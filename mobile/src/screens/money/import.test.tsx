import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { FIELDS } from "@/features/money/test-data";
import type { PhoneMoney } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";

import { MoneyScreen } from "./index";
import { MoneyProvider } from "./provider";
import { money, NOW } from "./sample-money";
import { SubscriptionsScreen } from "./subscriptions";

const mockRun = jest.fn();
const mockPick = jest.fn();
const mockRefresh = jest.fn(async () => {});
let mockData: PhoneMoney;
// The copy of an earlier month, saved before
let mockOld: PhoneMoney | null;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }), usePathname: () => "/moduly/pieniadze", useLocalSearchParams: () => ({}), useNavigation: () => ({ isFocused: () => true }) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: (_name: string, month: string | null) => ({ data: (month && mockOld) || mockData, loadedAt: month ? 0 : 1, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/utils/pick-file", () => ({ pickFile: () => mockPick() }));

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
const press = async (name: string | RegExp, role: "button" | "radio" | "checkbox" = "button") => {
  await fireEvent.press((await screen.findAllByRole(role, { name })).at(-1)!);
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const chosen = (text: string) => mockPick.mockResolvedValue({ name: "plik.csv", size: text.length, read: async () => new TextEncoder().encode(text).buffer });

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = { ...money, subs: { ...money.subs, fields: FIELDS, subs: money.subs.subs.map((sub) => ({ ...sub, kind: { id: "Rozrywka", label: "Rozrywka" } })) } } as PhoneMoney;
  mockOld = null;
  answers = { knownTransactions: { ok: true, known: [] } };
  mockRun.mockImplementation(async (name: string) => ({ ok: true, result: { ok: true, ...answers[name] } }));
  chosen("Data,Opis,Kwota\n16.11.2026,Lidl,-10.00\n13.11.2026,Zwrot,45.00\n");
});

it("saves the chosen rows of a statement and takes them back", async () => {
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  await press("Dalej");
  expect(calls("knownTransactions")).toEqual([["2026-11-13", "2026-11-16"]]);
  await press(/^Zwrot/, "checkbox");
  await press("Kategoria: Lidl: Inne");
  await press("Rozrywka", "radio");
  await press("Importuj 1 transakcję");
  expect(calls("importStatement")).toEqual([["card", [expect.objectContaining({ description: "Lidl", amount: -1000, categoryId: "fun", transferAccountId: null })], "id"]]);
  expect(await screen.findByText("Zaimportowano 1 transakcję")).toBeTruthy();
  await press("Cofnij");
  expect(calls("undoImport")).toEqual([["id"]]);
});

it("opens the account with its new balance from the message", async () => {
  mockOld = { ...mockData, month: "2026-10" };
  chosen("Data,Opis,Kwota\n16.10.2026,Lidl,-10.00\n13.10.2026,Zwrot,45.00\n");
  mockRefresh.mockImplementation(async () => {
    mockData = { ...mockData, accounts: mockData.accounts.map((account) => (account.id === "card" ? { ...account, balanceToday: 12_345 } : account)) };
  });
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  await press("Dalej");
  await press("Importuj 2 transakcje");
  await press("Popraw saldo");
  expect(screen.getByLabelText("Saldo dziś, zł").props.value).toBe("123,45");
});

it("says how many rows the server has after a lost answer", async () => {
  answers.importStatement = { count: 1 };
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  await press("Dalej");
  await press("Importuj 2 transakcje");
  expect(await screen.findByText("Zaimportowano 1 transakcję")).toBeTruthy();
});

it("does not let the file change while it is compared", async () => {
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  mockRun.mockReturnValue(new Promise(() => {}));
  await press("Dalej");
  await press("Zmień plik");
  await press("Wstecz");
  expect(screen.getByRole("button", { name: "Sprawdzam…" })).toBeDisabled();
});

it("keeps the rows when the save fails", async () => {
  answers.importStatement = { ok: false, message: "Nie teraz." };
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  await press("Dalej");
  await press("Importuj 2 transakcje");
  expect(await screen.findByText("Nie teraz.")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /^Lidl/ })).toBeChecked();
});

it("says that a file could not be read", async () => {
  mockPick.mockRejectedValue(new Error("no"));
  await show(<MoneyScreen />);
  await press("Importuj wyciąg z banku");
  await press(/^Wybierz plik CSV/);
  expect(await screen.findByText("Nie udało się odczytać pliku.")).toBeTruthy();
});

it("adds subscriptions from a file and takes them back", async () => {
  chosen('Nazwa,Kwota cykliczna,Kategoria\nNetflix,"43,00",Rozrywka\nFigma,"65,00",Grafika\n');
  answers.importSubscriptions = { rowIds: ["r1"], fieldIds: [], count: 1 };
  await show(<SubscriptionsScreen />);
  await press("Importuj z CSV");
  await press(/^Wybierz plik CSV/);
  await press("Importuj 1 wiersz");
  expect(calls("importSubscriptions")).toEqual([["block", [expect.objectContaining({ n: "Figma", k: "id" })], { k: [expect.objectContaining({ label: "Grafika" })] }]]);
  expect(await screen.findByText("Zaimportowano 1 wiersz")).toBeTruthy();
  await press("Cofnij import");
  expect(calls("undoImportSubscriptions")).toEqual([[["r1"], { k: ["id"] }]]);
  expect(await screen.findByText("Cofnięto import")).toBeTruthy();
});
