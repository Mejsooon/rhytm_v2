import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { webcrypto } from "node:crypto";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { Entry } from "@/features/passwords/model";
import type { PhonePasswords } from "@/features/phone/contract";
import { createVaultMaterial, decryptSecret, encryptSecret, isSecretValue } from "@/features/vault/crypto";

import { ToastProvider } from "~/components/toast";
import { VaultSettingsScreen } from "~/screens/settings/vault";
import { lockVault, logAccess, receiveVault } from "~/vault/vault";

import { CategoriesScreen } from "./categories";
import { EntryScreen } from "./entry";
import { PasswordsScreen } from "./index";
import { PasswordsProvider } from "./provider";

const MASTER = "Lawa7 kwadrat#zebra Mgla";
const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
const mockCopy = jest.fn(async (..._: unknown[]) => true);
let mockData: PhonePasswords;
let mockLoadedAt = 0;
let mockParams: object = {};
let mockOnline = true;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockGo, dismissTo: mockGo, navigate: mockGo, back: mockGo, canGoBack: () => true }), usePathname: () => "/moduly/hasla", useLocalSearchParams: () => mockParams }));
jest.mock("expo-crypto", () => ({}));
jest.mock("~/auth/storage", () => ({ storage: { getItem: async () => null, setItem: async () => {} } }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args), currentAccount: () => ({ userId: "u1" }), accountOwner: () => "u1", onAccount: () => () => {} }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline, onNetwork: () => () => {}, useNetworkNotice: () => (mockOnline ? null : "offline") }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: mockLoadedAt, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/screens/settings/provider", () => ({ Page: ({ children }: { children: React.ReactNode }) => children, useSettings: () => ({}) }));
jest.mock("~/vault/turn-on-crypto", () => ({ turnOnCrypto: () => true }));
jest.mock("~/vault/face-key", () => ({ canUseFace: () => false, forgetFaceKey: async () => {}, readFaceKey: async () => "gone", saveFaceKey: async () => false }));
jest.mock("~/vault/clipboard", () => ({ copySecret: (...args: unknown[]) => mockCopy(...args) }));
jest.mock("~/vault/use-screen-privacy", () => ({ useScreenPrivacy: () => {} }));

let sample: PhonePasswords;
let key: CryptoKey;
// Encryption takes a moment even here
// Makes the screens draw again
const drawAgain = () => logAccess("other", "revealed");
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
type Role = "button" | "radio" | "switch";
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press((await screen.findAllByRole(role, { name })).at(-1)!);
  await settle();
};
const type = async (label: string, text: string) => {
  await fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text);
  await settle();
};
async function show(body: React.ReactNode, params: object = {}) {
  mockParams = params;
  await render(
    <GestureHandlerRootView>
      <ToastProvider>{body}</ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
const open = async (body: React.ReactNode, params?: object) => {
  await show(<PasswordsProvider>{body}</PasswordsProvider>, params);
  await type("Hasło główne", MASTER);
  await press("Odblokuj sejf");
  await waitFor(() => expect(screen.queryByLabelText("Hasło główne")).toBeNull());
};

beforeAll(async () => {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true, writable: true });
  const made = await createVaultMaterial(MASTER);
  key = made.key;
  const entry = async (id: string, service: string, password: string, more: Partial<Entry> = {}): Promise<Entry> => ({ id, version: "v1", service, login: "adam", url: `${service.toLowerCase()}.pl`, categoryId: "c1", password: await encryptSecret(key, password, 1), note: null, changed: "2026-12-01", tfa: true, ...more });
  sample = {
    vault: { ok: true, userId: "u1", settings: { lockMin: 5, clearClipboard: true, askOnReveal: false }, vault: { ...made.material, generation: 1, created_at: "a", updated_at: "2026-10-05T10:00:00Z" } },
    plan: "free",
    data: {
      blockId: "b1",
      fields: { service: "f-service", login: "f-login", password: "f-password", url: "f-url", category: "f-category", note: "f-note", changed: "f-changed", tfa: "f-tfa" },
      categories: [{ id: "c1", name: "Prywatne" }, { id: "c2", name: "Praca" }],
      defaultCategoryId: "c1",
      lastAddedCategoryId: null,
      entries: [await entry("e1", "Alfa", "Kanapa2024!xY"), await entry("e2", "Beta", "Kanapa2024!xY", { categoryId: "c2" })],
      today: "2026-12-25",
      timezone: "Europe/Warsaw",
    },
  };
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockOnline = true;
  mockData = structuredClone(sample);
  mockLoadedAt = Date.now() + 1;
  mockRun.mockImplementation(async (name: string) => ({ ok: true, result: name === "vault" ? mockData.vault : { ok: true, updatedAt: "v2", row: { id: "e9", updatedAt: "v2" }, id: "c9", undo: { index: 1 } } }));
  // The module keeps the vault between the tests
  await receiveVault(mockData.vault, Date.now());
});
afterEach(() => act(async () => lockVault("button")));

it("shows no entry before the vault is open and after it is locked", async () => {
  await open(<PasswordsScreen />);
  expect(await screen.findByText("2 hasła do poprawy")).toBeTruthy();
  expect(screen.getByText("Alfa")).toBeTruthy();
  await press("Zablokuj sejf");
  expect(screen.queryByText("Alfa")).toBeNull();
  expect(screen.getByText("Odblokuj sejf")).toBeTruthy();
});

it("asks for the entries again when the vault was made anew", async () => {
  await receiveVault({ ...mockData.vault, vault: { ...mockData.vault.vault!, generation: 2 } }, mockLoadedAt + 1);
  await open(<PasswordsScreen />);
  expect(screen.queryByText("Alfa")).toBeNull();
  expect(mockRefresh).toHaveBeenCalled();
});

it("sends a new entry encrypted", async () => {
  await open(<PasswordsScreen />);
  await press("Dodaj hasło");
  await type("Serwis", " Gamma ");
  await type("Login", "ala");
  await type("Hasło", "Zupa8 krokus%lipa");
  await type("Notatka", "kod 1234");
  await press("Dodaj do sejfu");
  await waitFor(() => expect(calls("addPassword")).toHaveLength(1));
  const [blockId, values] = calls("addPassword")[0] as [string, Record<string, unknown>];
  expect(blockId).toBe("b1");
  expect(values).toMatchObject({ "f-service": "Gamma", "f-login": "ala", "f-category": "c1", "f-tfa": false });
  expect(JSON.stringify(mockRun.mock.calls)).not.toMatch(/Zupa8|1234/);
  if (!isSecretValue(values["f-password"]) || !isSecretValue(values["f-note"])) throw new Error("not encrypted");
  expect(await decryptSecret(key, values["f-password"])).toBe("Zupa8 krokus%lipa");
  expect(await decryptSecret(key, values["f-note"])).toBe("kod 1234");
});

it("saves only what was changed, and takes it back with what was there", async () => {
  await open(<EntryScreen />, { id: "e1" });
  await press("Edytuj");
  await type("Login", "ola");
  await press("Zapisz zmiany");
  expect(calls("updatePassword")).toEqual([["e1", { "f-login": "ola" }, { expected: "v1", strict: true }]]);
  await press("Cofnij");
  expect(calls("updatePassword")[1]).toEqual(["e1", { "f-login": "adam" }, { expected: "v2", strict: true }]);
});

it("goes on from the newest entry after someone else changed it", async () => {
  await open(<EntryScreen />, { id: "e1" });
  await press("Edytuj");
  await type("Login", "ola");
  mockRun.mockImplementation(async () => ({ ok: true, result: { ok: false, message: "Zmienione gdzie indziej.", code: "conflict" } }));
  mockRefresh.mockImplementationOnce(async () => {
    const [first, ...rest] = mockData.data.entries;
    mockData = { ...mockData, data: { ...mockData.data, entries: [{ ...first, version: "v7", service: "Alfa 2" }, ...rest] } };
    // What a new copy does in the app
    await act(async () => drawAgain());
  });
  await press("Zapisz zmiany");
  await waitFor(() => expect(screen.getByDisplayValue("Alfa 2")).toBeTruthy());
  await press("Zapisz zmiany");
  expect(calls("updatePassword")[1]).toEqual(["e1", { "f-login": "ola" }, { expected: "v7", strict: true }]);
});

it("takes back a new password as the ciphertext it had", async () => {
  await open(<EntryScreen />, { id: "e1" });
  await press("Zmień na nowe");
  await press("Zapisz nowe hasło");
  await waitFor(() => expect(calls("updatePassword")).toHaveLength(1));
  await press("Cofnij");
  expect(calls("updatePassword")[1][1]).toEqual({ "f-password": sample.data.entries[0].password, "f-changed": "2026-12-01" });
});

it("asks for the master password before copying when asked to", async () => {
  mockData.vault.settings.askOnReveal = true;
  await receiveVault(mockData.vault, Date.now());
  await open(<PasswordsScreen />);
  await press("Kopiuj hasło: Alfa");
  expect(mockCopy).not.toHaveBeenCalled();
  await type("Hasło główne", "nie to");
  await press("Potwierdź");
  await screen.findByText(/^To nie to hasło/);
  expect(mockCopy).not.toHaveBeenCalled();
  await type("Hasło główne", MASTER);
  await press("Potwierdź");
  await waitFor(() => expect(mockCopy).toHaveBeenCalledWith("Kanapa2024!xY", true, expect.any(Function)));
});

it("gives back an unsaved form after a lock", async () => {
  await open(<PasswordsScreen />);
  await press("Dodaj hasło");
  await type("Serwis", "Delta");
  await settle();
  await act(async () => lockVault("left"));
  expect(screen.queryByDisplayValue("Delta")).toBeNull();
  await type("Hasło główne", MASTER);
  await press("Odblokuj sejf");
  expect(await screen.findByDisplayValue("Delta")).toBeTruthy();
});

it("only reads and copies without the internet", async () => {
  mockOnline = false;
  await open(<EntryScreen />, { id: "e1" });
  await press("Pokaż hasło");
  expect(await screen.findByLabelText("Kanapa2024!xY")).toBeTruthy();
  for (const name of ["Edytuj", "Zmień na nowe", "Usuń"]) expect(screen.queryByRole("button", { name })).toBeNull();
});

it("explains the limit of the free plan instead of opening the form", async () => {
  mockData.data.entries = Array.from({ length: 25 }, (_, i) => ({ ...sample.data.entries[0], id: `e${i}`, service: `S${i}` }));
  await open(<PasswordsScreen />);
  await press("Dodaj hasło");
  expect(screen.getByText("Masz już 25 haseł")).toBeTruthy();
});

it("deletes a category with passwords only after choosing where they go", async () => {
  await open(<CategoriesScreen />);
  await press(/^Praca/);
  await press("Usuń kategorię");
  expect(calls("deletePasswordCategory")).toEqual([]);
  await press("Przenieś i usuń kategorię");
  expect(calls("deletePasswordCategory")).toEqual([["c2", "c1"]]);
});

it("locks later only after the vault was opened", async () => {
  await show(<VaultSettingsScreen />);
  await press(/^Automatyczna blokada/);
  await press("Po 30 minutach", "radio");
  expect(calls("saveVaultSettings")).toEqual([]);
  await type("Hasło główne", MASTER);
  await press("Odblokuj");
  await waitFor(() => expect(calls("saveVaultSettings")).toEqual([[{ lockMin: 30 }]]));
});
