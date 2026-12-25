import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { CONSENT_VERSION } from "@/features/assistant/access";
import type { AnswerEvent } from "@/features/assistant/answer-store";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { Conversation, Message } from "@/features/assistant/load-conversations";
import type { PhoneAssistant } from "@/features/phone/contract";

import { ToastProvider } from "~/components/toast";

import { AssistantScreen } from ".";
import { forgetChat, forgetChats } from "./chat";

const C1 = "00000000-0000-4000-8000-000000000001";
const mockRun = jest.fn();
const mockRequest = jest.fn();
const mockRouter = { back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true, canDismiss: () => true };
let mockParams: object;
let mockData: PhoneAssistant | null;
let mockOnline: boolean;
const mockRefresh = jest.fn(async () => {});
const mockForgetScreen = jest.fn(async (..._args: unknown[]) => {});
jest.mock("expo-clipboard", () => ({ setStringAsync: async () => true }));
const mockStream = { hear: (_: object) => {}, stop: jest.fn(), release: jest.fn() };
const mockPermission = jest.fn(async () => ({ granted: true }));
jest.mock("expo-audio", () => ({
  requestRecordingPermissionsAsync: () => mockPermission(),
  AudioModule: {
    AudioStream: class {
      stop = mockStream.stop;
      release = mockStream.release;
      start = async () => {};
      addListener(name: string, listener: (part: object) => void) {
        if (name === "audioStreamBuffer") mockStream.hear = listener;
        return { remove: () => {} };
      }
    },
  },
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "r1", CryptoDigestAlgorithm: { SHA256: "sha" }, digestStringAsync: async (_: string, text: string) => text }));
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams, useRouter: () => mockRouter }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args), request: (...args: unknown[]) => mockRequest(...args), currentAccount: () => ({}), accountOwner: () => "u1" }));
jest.mock("~/auth/storage", () => {
  const values = new Map<string, string>();
  return { storage: { getItem: async (name: string) => values.get(name) ?? null, setItem: async (name: string, value: string) => void values.set(name, value), removeItem: async (name: string) => void values.delete(name), removeAll: async (prefix: string) => [...values.keys()].forEach((name) => name.startsWith(prefix) && values.delete(name)) } };
});
jest.mock("~/data/freshness", () => ({ markChanged: jest.fn() }));
jest.mock("~/data/network", () => ({ isOnline: () => mockOnline, onNetwork: () => () => {}, useNeedsInternet: () => (action: () => void) => action, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ forgetScreen: (...args: unknown[]) => mockForgetScreen(...args), useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: mockRefresh }) }));

const access: PhoneAssistant["access"] = {
  enabled: true,
  hasSettings: true,
  plan: "pro",
  consentedAt: "2026-11-01T00:00:00Z",
  consentVersion: CONSENT_VERSION,
  readModules: ["calendar"],
  accountModules: [],
  sources: ["calendar"],
  changeModules: ["calendar"],
  webSearch: false,
  addressForm: "neutral",
  returnsOn: true,
  habitReviewOn: true,
  memoryOn: true,
  lastCardOn: null,
};
const assistant = (change: Partial<PhoneAssistant> = {}): PhoneAssistant => ({
  access,
  conversations: [{ id: C1, title: "Bieg", sources: [], lastMessageAt: "2026-11-17T15:00:00Z", preview: "Gotowe", isNew: false }],
  usage: { question: 4, plan: 0, spent: 0, resetsOn: "2026-12-01" },
  clock: { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" },
  voiceOn: true,
  hasHealth: true,
  ...change,
});
const message = (id: string, role: Message["role"], text: string): Message => ({ id, role, status: "done", text, sources: [], details: null, rating: null, createdAt: "2026-11-17T15:00:00Z" });
const change: ChangeView = {
  id: "c1",
  kind: "proposal",
  state: "open",
  card: { type: "change", modules: ["calendar"], title: "Blok usunięty", openTitle: "Usunąć blok?", rows: [["Fryzjer", "pt. 15:30", "w Koszu"]], link: { href: "/ustawienia/kosz", label: "Otwórz Kosz" } },
  text: "Czekam na zgodę.",
  note: null,
  chosen: null,
  messageId: "m2",
  createdAt: "2026-11-17T15:00:00Z",
  appliedAt: null,
  canUndo: false,
  isExpired: false,
};
const conversation: Conversation = { id: C1, title: "Bieg", sources: [], messages: [message("m1", "user", "Usuń fryzjera"), message("m2", "assistant", "Czekam na zgodę.")], changes: [change], returns: [], memories: [] };

const reply = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
// The Response of the tests has no stream
const events = (...list: AnswerEvent[]) => {
  const chunks = list.map((event) => new TextEncoder().encode(`${JSON.stringify(event)}\n`));
  return { ok: true, status: 200, headers: new Headers({ "content-type": "application/x-ndjson" }), body: { getReader: () => ({ read: async () => ({ done: chunks.length === 0, value: chunks.shift() }) }) } };
};
const settle = (ms = 700) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const press = async (name: string | RegExp, role: "button" | "switch" = "button") => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await settle();
};
const METRICS = { frame: { x: 0, y: 0, width: 402, height: 874 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
async function show(params: object = {}, data: PhoneAssistant | null = assistant()) {
  mockParams = params;
  mockData = data;
  const view = await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <ToastProvider>
          <AssistantScreen />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await settle();
  return view;
}
const questions = () => mockRequest.mock.calls.flatMap(([, question]) => (question ? [question] : []));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-11-17T15:20:00Z") });
  jest.clearAllMocks();
  forgetChat();
  mockOnline = true;
  mockRun.mockResolvedValue({ ok: true, result: { ok: true } });
  mockRequest.mockImplementation(async (path: string) => reply(path.endsWith(C1) ? { conversation, usage: assistant().usage } : assistant()));
});

test("a question about the day goes out with the day, and its answer shows", async () => {
  await show({ kind: "today", about: JSON.stringify({ module: "calendar", label: "Dziś, wtorek 17.11" }) });
  mockRequest.mockResolvedValueOnce(
    events(
      { t: "start", conversationId: "c9", title: "Co mogę dziś odpuścić?", userMessageId: "m8", messageId: "m9", used: 5, max: 300 },
      { t: "done", message: message("m9", "assistant", "Możesz odpuścić **zakupy**."), returns: [], memories: [] },
    ),
  );
  await press("Co mogę dziś odpuścić?");
  expect(questions()).toEqual([{ kind: "new", text: "Co mogę dziś odpuścić?", sources: [], about: { module: "calendar", label: "Dziś, wtorek 17.11" } }]);
  expect(screen.getByText("Możesz odpuścić zakupy.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Skopiuj odpowiedź" })).toBeOnTheScreen();
});

test("a question that did not go out keeps its text and place", async () => {
  await show({ kind: "today", about: JSON.stringify({ module: "calendar", label: "Dziś" }) });
  mockRequest.mockRejectedValue(new Error("offline"));
  await press("Co mogę dziś odpuścić?");
  await settle(5000);
  expect(screen.getByDisplayValue("Co mogę dziś odpuścić?")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Usuń z rozmowy: Dziś" })).toBeOnTheScreen();
});

test("a place taken off is not sent", async () => {
  await show({ kind: "today", about: JSON.stringify({ module: "calendar", label: "Dziś" }) });
  await press("Usuń z rozmowy: Dziś");
  await fireEvent.changeText(screen.getByLabelText("Wiadomość do asystenta"), "Ile mam wolnego?");
  await press("Wyślij");
  expect(questions()).toEqual([{ kind: "new", text: "Ile mam wolnego?", sources: [] }]);
});

test("a broken address opens an ordinary question", async () => {
  await show({ kind: "today", about: "{" });
  expect(screen.getByLabelText("Wiadomość do asystenta")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: /^Usuń z rozmowy/ })).toBeNull();
});

test("a deletion waits for a tap, then has a way back", async () => {
  await show({ conversation: C1 });
  expect(mockRun).not.toHaveBeenCalledWith("applyChange", "c1");
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, change: { ...change, state: "applied", appliedAt: "2026-11-17T15:20:00Z", canUndo: true } } });
  await press("Do Kosza");
  expect(mockRun).toHaveBeenCalledWith("applyChange", "c1");
  await press("Cofnij");
  expect(mockRun).toHaveBeenLastCalledWith("undoChange", "c1", { force: false });
});

test("a change that lost its reply is not repeated by itself", async () => {
  await show({ conversation: C1 });
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  await press("Do Kosza");
  expect(screen.getByRole("alert")).toBeOnTheScreen();
  expect(mockRun.mock.calls.filter(([name]) => name === "applyChange")).toHaveLength(1);
});

test("without the internet a card changes nothing", async () => {
  await show({ conversation: C1 });
  mockOnline = false;
  mockRun.mockClear();
  await press("Do Kosza");
  expect(mockRun).not.toHaveBeenCalled();
  expect(screen.getByText("Do tego potrzebujesz internetu.")).toBeOnTheScreen();
});

test("a conversation read before opens without the internet", async () => {
  const { unmount } = await show({ conversation: C1 });
  await unmount();
  forgetChat();
  mockOnline = false;
  mockRequest.mockRejectedValue(new Error("offline"));
  await show({ conversation: C1 });
  expect(screen.getByText("Usuń fryzjera")).toBeOnTheScreen();
});

test("a deleted history is not on the phone any more", async () => {
  const { unmount } = await show({ conversation: C1 });
  await unmount();
  await act(() => forgetChats());
  expect(mockForgetScreen).toHaveBeenCalledWith("assistant");
  mockOnline = false;
  mockRequest.mockRejectedValue(new Error("offline"));
  await show({ conversation: C1 });
  expect(screen.queryByText("Usuń fryzjera")).toBeNull();
});

test("a first question whose reply was lost is found, not sent again", async () => {
  await show();
  const stored = { ...conversation, id: "c9", messages: [{ ...message("m8", "user", "Ile mam wolnego?"), createdAt: new Date().toISOString() }, message("m9", "assistant", "Dwie godziny.")], changes: [] };
  mockRequest.mockImplementation(async (path: string, question?: unknown) => {
    if (question) throw new Error("offline");
    if (path.endsWith("c9")) return reply({ conversation: stored, usage: assistant().usage });
    return new Response(JSON.stringify({ conversations: [{ ...assistant().conversations[0], id: "c9" }, ...assistant().conversations] }), { headers: { date: new Date().toUTCString() } });
  });
  await fireEvent.changeText(screen.getByLabelText("Wiadomość do asystenta"), "Ile mam wolnego?");
  await press("Wyślij");
  await settle(5000);
  expect(screen.getByText("Dwie godziny.")).toBeOnTheScreen();
  expect(screen.queryByDisplayValue("Ile mam wolnego?")).toBeNull();
});

test("a text that was not sent waits in its conversation", async () => {
  const { unmount } = await show({ conversation: C1 });
  await fireEvent.changeText(screen.getByLabelText("Wiadomość do asystenta"), "A jutro?");
  await unmount();
  await show({ kind: "today", about: JSON.stringify({ module: "calendar", label: "Dziś" }) });
  expect(screen.getByText("Usuń fryzjera")).toBeOnTheScreen();
  expect(screen.getByDisplayValue("A jutro?")).toBeOnTheScreen();
});

test("an answer that is being written comes back also from the day", async () => {
  const { unmount } = await show({ conversation: C1 });
  mockRequest.mockImplementation((_path: string, question?: unknown) => (question ? new Promise(() => {}) : Promise.resolve(reply({ conversation, usage: assistant().usage }))));
  await fireEvent.changeText(screen.getByLabelText("Wiadomość do asystenta"), "A jutro?");
  await press("Wyślij");
  await unmount();
  await show({ kind: "today", about: JSON.stringify({ module: "calendar", label: "Dziś" }) });
  expect(screen.getByRole("button", { name: "Zatrzymaj odpowiedź" })).toBeOnTheScreen();
});

test("without a consent the old conversations can still be read", async () => {
  await show({ conversation: C1 }, assistant({ access: { ...access, consentedAt: null, consentVersion: null, sources: [], readModules: [] } }));
  await press("Na razie tylko czytaj rozmowy");
  expect(screen.getByText("Usuń fryzjera")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Wiadomość do asystenta")).toBeNull();
});

test("nothing is chosen in the consent, and only the chosen is saved", async () => {
  await show({}, assistant({ access: { ...access, consentedAt: null, consentVersion: null, sources: [], readModules: [] } }));
  for (const toggle of screen.getAllByRole("switch")) expect(toggle).not.toBeChecked();
  await press(/^Kalendarz i Dziś/, "switch");
  await press(/^Zmieniaj plan/, "switch");
  await press("Zacznij");
  expect(mockRun.mock.calls).toEqual([["saveConsent", ["calendar"], null, CONSENT_VERSION, true, false]]);
  expect(mockRefresh).toHaveBeenCalled();
});

test("without anything to change the permission to change ends", async () => {
  await show({}, assistant({ access: { ...access, consentedAt: null, consentVersion: null, sources: [], readModules: [] } }));
  await press(/^Kalendarz i Dziś/, "switch");
  await press(/^Zmieniaj plan/, "switch");
  await press(/^Kalendarz i Dziś/, "switch");
  await press("Zacznij bez danych");
  expect(mockRun).toHaveBeenLastCalledWith("saveConsent", [], null, CONSENT_VERSION, false, false);
});

test("with an old consent the conversations can only be read", async () => {
  await show({}, assistant({ access: { ...access, consentVersion: CONSENT_VERSION - 1, sources: [] } }));
  await press("Na razie tylko czytaj rozmowy");
  await press(/^Bieg/);
  expect(screen.getByText("Usuń fryzjera")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Wiadomość do asystenta")).toBeNull();
  await press("Wybierz");
  expect(screen.getByRole("header", { name: "Zgoda ma nową treść" })).toBeOnTheScreen();
});

test("a used up limit takes the field away", async () => {
  const usage = { question: 100, plan: 0, spent: 0, resetsOn: "2026-12-01" } as const;
  mockRequest.mockResolvedValue(reply({ conversation, usage }));
  await show({ conversation: C1 }, assistant({ usage }));
  expect(screen.getByText("Limit pytań na ten miesiąc wykorzystany")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Wyślij" })).toBeNull();
});

test("a deleted conversation asks first", async () => {
  await show({ conversation: C1 });
  await press("Opcje rozmowy: Bieg");
  await press("Usuń rozmowę");
  expect(mockRun).not.toHaveBeenCalledWith("deleteConversation", C1);
  await press("Usuń rozmowę");
  expect(mockRun).toHaveBeenCalledWith("deleteConversation", C1);
});

test("consents and memory open in the settings, out of the assistant", async () => {
  await show({ conversation: C1 });
  await press("Opcje rozmowy: Bieg");
  await press(/^Zgody i pamięć/);
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith("/moduly/ustawienia/asystent"));
  expect(mockRouter.dismissAll).toHaveBeenCalled();
});

const hear = (seconds: number) => act(async () => mockStream.hear({ data: new Float32Array(16_000 * seconds).fill(0.2).buffer, sampleRate: 16_000 }));
const field = () => screen.getByLabelText("Wiadomość do asystenta");

test("a voice message becomes text in the field, and goes out with its length", async () => {
  await show();
  await press("Nagraj głosówkę");
  await hear(3);
  mockRequest.mockResolvedValueOnce(reply({ text: "Przesuń bieg na piątek", seconds: 3, usd: 0.001 }));
  await press("Gotowe, zamień na tekst");
  const [path, sound] = mockRequest.mock.calls.at(-1)!;
  expect(path).toBe("/api/rozmowy/glosowka");
  expect(sound).toBeInstanceOf(Uint8Array);
  expect(mockStream.release).toHaveBeenCalledTimes(1);
  expect(field().props.value).toBe("Przesuń bieg na piątek");
  await press("Wyślij");
  expect(mockRequest.mock.calls.at(-1)![1]).toMatchObject({ text: "Przesuń bieg na piątek", voice: 3 });
});

test("a cancelled recording is not sent, and the microphone is let go", async () => {
  await show();
  await press("Nagraj głosówkę");
  await hear(3);
  await press("Anuluj nagranie");
  expect(mockStream.release).toHaveBeenCalledTimes(1);
  expect(questions()).toEqual([]);
  expect(field()).toBeOnTheScreen();
});

test("leaving the app turns the microphone off at once and keeps what was said", async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  await show();
  await press("Nagraj głosówkę");
  await hear(3);
  mockRequest.mockResolvedValueOnce(reply({ text: "Przesuń bieg", seconds: 3, usd: 0.001 }));
  await act(async () => {
    listen.mock.calls.forEach(([, listener]) => (listener as (state: string) => void)("background"));
    expect(mockStream.release).toHaveBeenCalledTimes(1);
  });
  await settle();
  expect(field().props.value).toBe("Przesuń bieg");
});

test("a recording that went silent by itself ends, and what was heard before becomes text", async () => {
  await show();
  await press("Nagraj głosówkę");
  await hear(3);
  mockRequest.mockResolvedValueOnce(reply({ text: "Przesuń bieg", seconds: 3, usd: 0.001 }));
  await settle(3000);
  expect(mockStream.release).toHaveBeenCalledTimes(1);
  expect(field().props.value).toBe("Przesuń bieg");
});

test("without a consent for the microphone there is a way to the settings of the phone", async () => {
  mockPermission.mockResolvedValueOnce({ granted: false });
  await show();
  await press("Nagraj głosówkę");
  expect(screen.getByRole("button", { name: "Otwórz ustawienia" })).toBeOnTheScreen();
});

const slot = (date: string, startMin: number) => ({ date, startMin, durationMin: 90 });
const week: ChangeView = {
  ...change,
  card: { type: "change", modules: ["calendar"], title: "Plan dodany", openTitle: "Plan", rows: [], link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } },
  plan: { picks: null, card: { kind: "week", days: ["2026-11-23", "2026-11-24"], fixed: [60, 0], items: [{ name: "Nauka", detail: "", slots: [slot("2026-11-23", 630), slot("2026-11-24", 900)] }, { name: "Kod", detail: "", slots: [slot("2026-11-24", 540)] }] } },
};
const showCards = (...changes: ChangeView[]) => {
  mockRequest.mockImplementation(async (path: string) => reply(path.endsWith(C1) ? { conversation: { ...conversation, changes }, usage: assistant().usage } : assistant()));
  return show({ conversation: C1 });
};

test("a made week is saved with what was swapped and left out", async () => {
  await showCards(week);
  await press("Zamień: Nauka");
  expect(screen.getByRole("checkbox", { name: "Nauka, 15:00–16:30" })).toBeChecked();
  await fireEvent.press(screen.getByRole("checkbox", { name: /^Kod/ }));
  const picks = { off: [1], swaps: { 0: 1 } };
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, change: { ...week, state: "applied", appliedAt: "2026-11-17T15:20:00Z", canUndo: true, plan: { ...week.plan, picks } } } });
  await press("Dodaj 1 blok");
  expect(mockRun).toHaveBeenCalledWith("applyPlan", "c1", picks);
  expect(screen.getByRole("button", { name: "Cofnij wszystko" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Zamień: Nauka" })).toBeNull();
});

test("missing values are saved only where one was given", async () => {
  const gaps: ChangeView = { ...change, card: { type: "fill", gap: "blocks", modules: ["calendar"], title: "Bloki bez decyzji", total: 2, rows: [{ label: "Bieg", detail: "" }, { label: "Nauka", detail: "" }] } };
  await showCards(gaps);
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, change: { ...gaps, state: "applied", appliedAt: "2026-11-17T15:20:00Z", canUndo: true } } });
  expect(screen.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
  await fireEvent.press(screen.getAllByRole("radio", { name: "Częściowo" })[1]);
  await press("Zapisz (1)");
  expect(mockRun).toHaveBeenCalledWith("applyFill", "c1", [{ row: 1, value: "partial" }]);
});

test("a made plan starts from its ready question", async () => {
  await show();
  await press(/^Dodaj dane/);
  await press(/^Tydzień/);
  expect(questions()).toEqual([expect.objectContaining({ kind: "new", sources: ["calendar"] })]);
});
