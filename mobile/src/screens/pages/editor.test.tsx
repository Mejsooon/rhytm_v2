import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import type { DocBlock } from "@/features/pages/doc-model";
import { filmsDatabase, pageWith } from "@/features/pages/test-data";
import type { PhonePageView } from "@/features/phone/contract";
import type { EditorBlock, EditorMessage, EditorOrder, EditorScene } from "@/features/phone/editor-scene";

import type { PageFrameProps } from "~/components/page-frame";
import { ToastProvider } from "~/components/toast";

import { PageScreen } from "./page";
import { PagesProvider } from "./provider";

const mockRun = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockGo = jest.fn();
let mockPage: PhonePageView;
let mockOnline = true;
let mockFrame: PageFrameProps;
const mockSent: EditorOrder[] = [];
const mockRouter = { push: mockGo, dismissTo: mockGo, back: mockGo, setParams: jest.fn(), canGoBack: () => false };
jest.mock("expo-router", () => ({ useIsFocused: () => true, useFocusEffect: () => {}, useRouter: () => mockRouter, usePathname: () => "/moduly/strony", useLocalSearchParams: () => ({ page: "strona" }) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "new-id" }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("~/utils/pick-photo", () => ({ pickPhoto: async () => ({ path: "u/x.png", url: "https://pliki/x.png", name: "x.png" }) }));
jest.mock("~/utils/pick-file", () => ({ pickFile: async () => null }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockPage, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));
jest.mock("~/components/page-frame", () => ({
  PageFrame: (props: PageFrameProps) => {
    const { useImperativeHandle } = jest.requireActual("react");
    mockFrame = props;
    useImperativeHandle(props.ref, () => ({ send: (text: string) => mockSent.push(JSON.parse(text)), focus: () => {} }));
    return null;
  },
}));

const paragraph = (id: string, text: string) => ({ id, type: "paragraph", props: {}, content: [{ type: "text", text, styles: {} }], children: [] }) as DocBlock;
const settle = () => act(async () => {});
const say = async (message: EditorMessage) => {
  await act(async () => mockFrame.onMessage(JSON.stringify(message)));
  await settle();
};
const press = async (name: string | RegExp) => {
  await fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
  await settle();
};
const opened = () => mockSent.filter((order): order is EditorScene => order.type === "open").at(-1)!;
const commands = () => mockSent.flatMap((order) => (order.type === "do" ? [order.command] : []));
const saves = () => mockRun.mock.calls.filter(([name]) => name === "savePageBody");
const block: EditorBlock = { id: "a", type: "paragraph", props: {}, canGoUp: false, canGoDown: true };
const writing = (one: EditorBlock = block): EditorMessage => ({ type: "state", key: opened().key, state: { block: one, styles: {}, link: null, picked: null } });

async function show() {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <PagesProvider>
          <PageScreen />
        </PagesProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
async function write(text = "Pierwszy") {
  await say({ type: "ready" });
  await fireEvent.press(screen.getByText(text));
  await settle();
  await say(writing());
}

beforeEach(() => {
  jest.useFakeTimers();
  mockSent.length = 0;
  mockOnline = true;
  mockRun.mockReset();
  mockRun.mockImplementation(async (name: string) => ({ ok: true, result: { ok: true, ...(name === "savePageBody" && { version: 8 }), ...(name === "createSubpage" && { id: "pod" }) } }));
  mockPage = { ...pageWith(filmsDatabase()), files: {} };
  mockPage.doc = [paragraph("a", "Pierwszy"), paragraph("b", "Drugi")];
});
afterEach(() => jest.useRealTimers());

it("opens the editor at the tapped text, also when it was tapped before the editor was ready", async () => {
  await show();
  await fireEvent.press(screen.getByText("Drugi"));
  expect(mockSent).toHaveLength(0);
  await say({ type: "ready" });
  expect(opened()).toMatchObject({ focus: "b", isWriting: true });
  expect(opened().doc.map(({ id }) => id)).toEqual(["a", "b"]);
});

it("saves what was written once, with the version it was made from", async () => {
  await show();
  await write();
  const { key } = opened();
  const version = mockPage.version;
  await say({ type: "doc", key, doc: [paragraph("a", "Pierw")] });
  await say({ type: "doc", key, doc: [paragraph("a", "Nowy tekst")] });
  await press("Gotowe");
  expect(commands().at(-1)).toEqual({ do: "done" });
  await say({ type: "closed", key });
  expect(saves()).toHaveLength(1);
  expect(saves()[0].slice(1, 4)).toEqual([mockPage.page.id, [paragraph("a", "Nowy tekst")], version]);
  expect(screen.getByText("Nowy tekst")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Gotowe" })).toBeNull();
});

it("keeps the text when the network breaks and sends the same again before anything newer", async () => {
  await show();
  await write();
  const { key } = opened();
  mockRun.mockImplementationOnce(async () => ({ ok: false }));
  await say({ type: "doc", key, doc: [paragraph("a", "Raz")] });
  await act(async () => jest.advanceTimersByTime(700));
  await settle();
  expect(screen.getByText("Raz")).toBeTruthy();
  await say({ type: "doc", key, doc: [paragraph("a", "Dwa")] });
  await act(async () => jest.advanceTimersByTime(700));
  await settle();
  expect(saves().map(([, , doc]) => doc[0].content[0].text)).toEqual(["Raz", "Raz", "Dwa"]);
});

it("gives way to a newer text from another device", async () => {
  await show();
  await write();
  mockRun.mockImplementationOnce(async () => ({ ok: true, result: { ok: false, code: "changed", message: "Zmieniono gdzie indziej" } }));
  await say({ type: "doc", key: opened().key, doc: [paragraph("a", "Raz")] });
  await act(async () => jest.advanceTimersByTime(700));
  await settle();
  expect(mockRefresh).toHaveBeenCalled();
  expect(screen.getByText("Pierwszy")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Gotowe" })).toBeNull();
});

it("adds a subpage only after the server has made it, and opens it", async () => {
  await show();
  await write();
  await press("Dodaj blok");
  await press("Podstrona");
  expect(commands().slice(-2)).toEqual([{ do: "insert", at: "a", item: "page", newRef: "pod" }, { do: "done" }]);
  await say({ type: "closed", key: opened().key });
  expect(mockGo).toHaveBeenCalledWith({ pathname: "/moduly/strony/[page]", params: { page: "pod" } });
});

it("puts a chosen photo into its block", async () => {
  await show();
  await write();
  await say({ type: "tap", key: opened().key, what: "photo", block: { ...block, id: "z", type: "image", props: { url: "" } } });
  expect(commands().at(-1)).toMatchObject({ do: "set", id: "z", props: { name: "x.png" } });
  expect(mockSent.some((order) => order.type === "files" && order.files["u/x.png"] === "https://pliki/x.png")).toBe(true);
});

it("takes out the copy of a database the plan does not allow and never saves it", async () => {
  await show();
  await write();
  const { key } = opened();
  mockRun.mockImplementation(async (name: string) => ({ ok: true, result: name === "cloneDatabase" ? { ok: false, message: "Nie da się." } : { ok: true, version: 8 } }));
  await say({ type: "clone", key, from: "one", id: "copy" });
  await say({ type: "doc", key, doc: [paragraph("a", "Raz"), { id: "d", type: "database", props: { ref: "copy" }, content: undefined, children: [] } as unknown as DocBlock] });
  await act(async () => jest.advanceTimersByTime(700));
  await settle();
  expect(commands().at(-1)).toEqual({ do: "dropDatabase", ref: "copy" });
  expect(saves()).toHaveLength(0);
});

it("does not open without the internet", async () => {
  mockOnline = false;
  await show();
  await fireEvent.press(screen.getByText("Drugi"));
  expect(await screen.findByText("Do tego potrzebujesz internetu.")).toBeTruthy();
  expect(mockSent).toHaveLength(0);
});
