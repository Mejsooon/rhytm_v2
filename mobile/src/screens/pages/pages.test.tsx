import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { DocBlock } from "@/features/pages/doc-model";
import { filmsDatabase, pageWith, wideShoppingDatabase } from "@/features/pages/test-data";
import type { PhonePages, PhonePageView } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";

import { ColumnsScreen } from "./columns";
import { PagesScreen } from "./index";
import { PageScreen } from "./page";
import { PagesProvider } from "./provider";
import { RowScreen } from "./row";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockCopies: Record<string, unknown>;
let mockParams: object = {};
let mockOnline = true;
let mockFile = "";
let mockSize = 100;
const mockRouter = { push: mockGo, dismissTo: mockGo, navigate: mockGo, back: mockGo, setParams: jest.fn(), canGoBack: () => false };
jest.mock("expo-router", () => ({ useIsFocused: () => true, useFocusEffect: () => {}, useRouter: () => mockRouter, usePathname: () => "/moduly/strony", useLocalSearchParams: () => mockParams, Redirect: () => null }));
jest.mock("~/utils/pick-file", () => ({ pickFile: async () => ({ name: "plik.csv", size: mockSize, read: async () => new TextEncoder().encode(mockFile).buffer }) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "new-id" }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline, onNetwork: () => () => {}, useNetworkNotice: () => null }));
let mockFrame: { onMessage: (text: string) => void };
jest.mock("~/components/page-frame", () => ({ PageFrame: (props: typeof mockFrame) => ((mockFrame = props), null) }));
jest.mock("~/data/screens", () => ({ useScreen: (name: string) => ({ data: mockCopies[name] ?? null, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

let answers: Record<string, object>;
const saved = (result: object = {}) => ({ ok: true, result: { ok: true, ...result } });
const settle = () => act(async () => {});
async function show(body: React.ReactNode, params: object = { page: "strona" }) {
  mockParams = params;
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <PagesProvider>{body}</PagesProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
type Role = "button" | "radio" | "checkbox" | "switch";
const press = async (name: string | RegExp, role: Role = "button") => {
  await fireEvent.press((await screen.findAllByRole(role, { name })).at(-1)!);
  await settle();
};
const type = async (label: string, text: string) => {
  await fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text);
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const task = (id: string, text: string): DocBlock => ({ id, type: "checkListItem", props: { checked: false }, content: [{ type: "text", text, styles: {} }], children: [] }) as DocBlock;
const view = (...databases: Parameters<typeof pageWith>): PhonePageView => ({ ...pageWith(...databases), files: {} });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-11-17T15:20:00Z") });
  jest.clearAllMocks();
  mockOnline = true;
  mockSize = 100;
  mockCopies = { page: view(wideShoppingDatabase()) };
  answers = {};
  mockRun.mockImplementation(async (name: string) => answers[name] ?? saved({ id: "new", version: 1 }));
});

it("creates a page and opens it", async () => {
  mockCopies = { pages: { pages: [], databases: 0, plan: "free", files: {} } satisfies PhonePages };
  await show(<PagesScreen />, {});
  await press("Nowa strona");
  expect(calls("createBlankPage")).toHaveLength(1);
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/strony/[page]", params: { page: "new" } });
});

it("saves checked tasks one after another, the next one with the new version", async () => {
  mockCopies = { page: { ...view(), doc: [task("t1", "Farba"), task("t2", "Pędzel")], version: 4 } };
  let finish = (_: object) => {};
  mockRun.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await show(<PageScreen />);
  await press(/Farba/, "checkbox");
  await press(/Pędzel/, "checkbox");
  expect(calls("savePageBody")).toHaveLength(1);
  await act(async () => finish(saved({ version: 5 })));
  const [first, second] = calls("savePageBody");
  expect(first[2]).toBe(4);
  expect(second[2]).toBe(5);
  expect((second[1] as DocBlock[]).map(({ props }) => props?.checked)).toEqual([true, true]);
  // The loaded copy is older than what was saved
  expect(screen.getByRole("checkbox", { name: /Farba/ })).toBeChecked();
});

it("shows the loaded page again when it was changed elsewhere", async () => {
  mockCopies = { page: { ...view(), doc: [task("t1", "Farba")], version: 4 } };
  answers.savePageBody = { ok: true, result: { ok: false, code: "conflict", message: "Strona zmieniła się w innym miejscu." } };
  await show(<PageScreen />);
  await press(/Farba/, "checkbox");
  expect(await screen.findByText("Strona zmieniła się w innym miejscu.")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /Farba/ })).not.toBeChecked();
  expect(mockRefresh).toHaveBeenCalled();
});

it("does not check a task without the internet", async () => {
  mockOnline = false;
  mockCopies = { page: { ...view(), doc: [task("t1", "Farba")] } };
  await show(<PageScreen />);
  await press(/Farba/, "checkbox");
  expect(calls("savePageBody")).toHaveLength(0);
  expect(screen.getByRole("checkbox", { name: /Farba/ })).not.toBeChecked();
});

it("adds a row and gives back what was typed when it was refused", async () => {
  answers.insertRow = { ok: true, result: { ok: false, message: "Nie udało się." } };
  await show(<PageScreen />);
  await press("Nowy wiersz");
  await type("Nazwa", "Lampa");
  await press("Pomysł", "radio");
  await press("Dodaj wiersz");
  expect(calls("insertRow")).toHaveLength(1);
  expect(JSON.stringify(calls("insertRow")[0])).toContain("st-pomysł");
  expect(screen.getAllByLabelText("Nazwa").at(-1)!.props.value).toBe("Lampa");
  answers = {};
  await press("Dodaj wiersz");
  expect(await screen.findByText("Dodano: Lampa")).toBeTruthy();
});

it("moves picked rows to the trash", async () => {
  await show(<PageScreen />);
  await press("Ustawienia widoku");
  await press("Zaznacz kilka wierszy");
  await press(/^Aparat/, "checkbox");
  await press(/^Rower gravel/, "checkbox");
  expect(screen.getByText("2 wiersze")).toBeTruthy();
  await press("Usuń");
  expect(JSON.stringify(calls("deletePageRows")[0])).toContain('["c","d"]');
  expect(screen.queryByText("Rower gravel")).toBeNull();
});

it("opens a row from a link through its page", async () => {
  answers.rowPath = { ok: true, result: [{ rowId: "a" }, { rowId: "inner" }] };
  await show(<PageScreen />, { page: "strona", row: "inner" });
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/strony/[page]/[row]", params: { page: "strona", row: "inner", owner: "a" } });
});

it("deletes a page with a way back", async () => {
  await show(<PageScreen />);
  await press("Opcje strony");
  await press("Przenieś do Kosza");
  expect(calls("deletePage")).toHaveLength(0);
  await press("Przenieś do Kosza");
  expect(calls("deletePage")).toEqual([["strona"]]);
  await press("Cofnij");
  expect(calls("restorePage")).toEqual([["strona"]]);
});

it("changes fields of a row", async () => {
  await show(<RowScreen />, { page: "strona", row: "a1" });
  await press("Ocena 2", "radio");
  await press(/^Status/);
  await press("Kupione", "radio");
  await press(/^Cena/);
  await type("Cena", "dużo");
  await press("Wpisz samą liczbę");
  await type("Cena", "10 500");
  await press("Zapisz");
  const values = JSON.stringify(calls("setRowValues"));
  expect(values).toContain('"prio":2');
  expect(values).toContain("st-kupione");
  expect(values).toContain('"price":10500');
});

it("goes to the next episode", async () => {
  const films = filmsDatabase();
  mockCopies = { page: view(films) };
  const row = films.rows.find(({ values }) => Object.values(values).includes("The Last of Us"))!;
  await show(<RowScreen />, { page: "strona", row: row.id });
  await press("+1 odcinek");
  expect(calls("setRowValues")).toHaveLength(1);
});

it("saves a name that still has the focus when the screen closes", async () => {
  await show(<RowScreen />, { page: "strona", row: "c" });
  await type("Nazwa wiersza", "Aparat na wakacje");
  expect(calls("setRowValues")).toHaveLength(0);
  await screen.unmount();
  expect(JSON.stringify(calls("setRowValues"))).toContain("Aparat na wakacje");
});

it("shows what came back from the trash to the notes of a row", async () => {
  mockCopies.rowContent = { databases: [{ ...filmsDatabase(), title: "Filmy" }], pages: [], files: {} };
  await show(<RowScreen />, { page: "strona", row: "c" });
  expect(screen.queryByText("Nic tu jeszcze nie ma.")).toBeNull();
  expect(screen.getByLabelText("Nazwa bazy danych").props.value).toBe("Filmy");
});

it("does not bring back a database just taken out of the notes of a row", async () => {
  mockCopies.rowContent = { databases: [{ ...filmsDatabase(), title: "Filmy" }], pages: [], files: {} };
  await show(<RowScreen />, { page: "strona", row: "c" });
  const say = (message: object) => act(async () => mockFrame.onMessage(JSON.stringify(message)));
  await say({ type: "ready" });
  await press("Pisz na końcu strony");
  await say({ type: "doc", key: 1, doc: [task("t1", "Futerał")] });
  await say({ type: "closed", key: 1 });
  expect(screen.getByText("Futerał")).toBeTruthy();
  expect(screen.queryByLabelText("Nazwa bazy danych")).toBeNull();
});

it("shows the saved notes again when they were changed elsewhere, and saves the next change", async () => {
  const shopping = wideShoppingDatabase();
  shopping.rows = shopping.rows.map((row) => (row.id === "c" ? { ...row, body: [task("t1", "Futerał")] } : row));
  mockCopies.page = view(shopping);
  answers.saveRowBody = { ok: true, result: { ok: false, message: "Wiersz zmienił się w innym miejscu.", code: "conflict" } };
  await show(<RowScreen />, { page: "strona", row: "c" });
  const check = async () => {
    await press(/Futerał/, "checkbox");
    await act(async () => void jest.advanceTimersByTime(700));
    await settle();
  };
  await check();
  expect(screen.getByRole("checkbox", { name: /Futerał/ })).not.toBeChecked();
  expect(mockRefresh).toHaveBeenCalled();
  answers = {};
  await check();
  expect(calls("saveRowBody")).toHaveLength(2);
  expect(screen.getByRole("checkbox", { name: /Futerał/ })).toBeChecked();
});

it("renames a column and adds one with options", async () => {
  await show(
    <>
      <PageScreen />
      <ColumnsScreen />
    </>,
    { page: "strona", database: wideShoppingDatabase().id },
  );
  await press(/^Cena/);
  await type("Nazwa kolumny", "Koszt");
  await press("Zapisz");
  expect(JSON.stringify(calls("saveColumn"))).toContain('"name":"Koszt"');
  await press("Nowa kolumna");
  await type("Nazwa kolumny", "koszt");
  expect(screen.getByRole("button", { name: "Taka kolumna już jest" })).toBeDisabled();
  await type("Nazwa kolumny", "Pokój");
  await press("Wybór", "radio");
  await press("Dodaj kolumnę");
  expect(JSON.stringify(calls("addColumn"))).toContain('"name":"Pokój"');
});

it("imports the rows of a file and skips those already there", async () => {
  mockFile = "Rzecz,Cena\nLampa,129\nAparat,4 800\n";
  await show(<PageScreen />);
  await press("Ustawienia widoku");
  await press("Importuj z CSV");
  await press(/^Wybierz plik CSV/);
  await press(/^Dodaj \d/);
  expect(calls("importRows")).toHaveLength(1);
  expect(JSON.stringify(calls("importRows"))).toContain("Lampa");
});

it("starts a database from a template, and opens the limit of the plan when there is no place", async () => {
  mockCopies.page = view();
  await show(<PageScreen />);
  await press("Baza danych");
  await press(/^Lista zakupów/);
  const [[{ id }]] = calls("createDatabase") as [[{ id: string }]];
  expect(calls("fillDatabase")[0][0]).toBe(id);
  expect(await screen.findByText(/Dodano kolumny z szablonu/)).toBeTruthy();
  answers.createDatabase = { ok: true, result: { ok: false, message: "Limit", limit: "pages" } };
  await press("Baza danych");
  await press("Pusta baza danych");
  expect(screen.getByText(/^Masz już/)).toBeTruthy();
  expect(calls("fillDatabase")).toHaveLength(1);
});

it("fills a database again without making another one", async () => {
  mockCopies.page = view();
  answers.fillDatabase = { ok: true, result: { ok: false, message: "Nie udało się." } };
  await show(<PageScreen />);
  await press("Baza danych");
  await press(/^Lista zakupów/);
  answers = {};
  await press("Ponów");
  expect(calls("createDatabase")).toHaveLength(1);
  expect(calls("fillDatabase")).toHaveLength(2);
});

it("changes the icon of a page with a way back, and refuses a file that is too big", async () => {
  mockCopies = { page: view(), pageIcons: [] };
  await show(<PageScreen />);
  await press("Zmień ikonę strony");
  await press("Emoji", "radio");
  await type("Szukaj ikony", "rower");
  await press(/rower/i);
  const [[, { icon }]] = calls("updatePage") as [[string, { icon: string }]];
  expect(icon).toMatch(/^emoji:/);
  await press("Cofnij");
  expect(calls("updatePage")).toHaveLength(2);
  await press("Zmień ikonę strony");
  await press("Ikony", "radio");
  await type("Szukaj ikony", "dom");
  await press(/^dom/i);
  await press("Zmień ikonę strony");
  await press("Zielony", "radio");
  await press("Zamknij");
  expect(calls("updatePage").slice(-2).map(([, patch]) => patch)).toEqual([{ icon: "lucide:house#0" }, { icon: "lucide:house#1" }]);
  await press("Zmień ikonę strony");
  await press("Własna", "radio");
  mockSize = 2_000_000;
  await press(/^Wybierz plik/);
  expect(screen.getByText("Plik ma ponad 1 MB. Wybierz mniejszy.")).toBeTruthy();
  expect(calls("savePageIcon")).toHaveLength(0);
});
