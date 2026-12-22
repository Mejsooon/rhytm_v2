import { ReadableStream } from "node:stream/web";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, waitForData } = vi.hoisted(() => ({ refresh: vi.fn(), waitForData: vi.fn() }));
vi.mock("../actions", () => ({ openConversation: vi.fn(async () => ({ ok: true })), stopAnswer: vi.fn(), waitForData }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/projekty", useRouter: () => ({ refresh }) }));

const { startRecording } = vi.hoisted(() => ({ startRecording: vi.fn() }));
vi.mock("../voice/record", () => ({ startRecording }));

import { bubbleAt, type AskData } from "./ask-bubble";
import { findAgain } from "./ask-layer";
import { AskProvider } from "./ask-provider";
import { AskSwitch } from "./ask-switch";

const DATA: AskData = {
  conversations: [],
  usage: { question: 3, plan: 0, spent: 0, resetsOn: "2027-01-01" },
  access: { plan: "free", consented: true, returnsOn: true },
  clock: { timezone: "Europe/Warsaw", today: "2026-12-20", weekStart: "mon", clock: "24" },
  voiceOn: false,
};
const followed = vi.fn();
let data: AskData;
const post = vi.fn();
// null: the answer comes at once
let held: { enqueue: (chunk: Uint8Array) => void; close: () => void } | null;
let holding: boolean;
const lines = (list: object[]) => new TextEncoder().encode(list.map((e) => `${JSON.stringify(e)}\n`).join(""));
const answer = { id: "a1", role: "assistant", status: "done", text: "Do terminu zostały 3 dni.", sources: [], details: null, rating: null, createdAt: "2026-12-20T10:00:00Z" };
const question = { ...answer, id: "q1", role: "user", text: "Co tu widać?" };
const events = [
  { t: "start", conversationId: "c1", title: "Drony", userMessageId: "q1", messageId: "a1", used: 4, max: 30 },
  { t: "done", message: answer },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/projekty");
  data = DATA;
  held = null;
  holding = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("glosowka")) return Response.json({ text: "Przesuń na osiemnastą.", usd: 0.01 });
    if (init?.method === "POST") {
      post(JSON.parse(init.body as string));
      const body = holding ? new ReadableStream<Uint8Array>({ start: (c) => void (held = c) }) : lines(events);
      return new Response(body as BodyInit, { headers: { "content-type": "application/x-ndjson" } });
    }
    if (url === "/api/rozmowy") return new Response(JSON.stringify(data));
    return new Response(JSON.stringify({ conversation: { id: "c1", title: "Drony", sources: [], changes: [], returns: [], memories: [], messages: [question, answer] }, usage: DATA.usage }));
  });
});

function screenWithAsk() {
  render(
    <AskProvider>
      <main>
        <header data-ask-keep="">
          <AskSwitch />
        </header>
        <section aria-labelledby="h">
          <header>
            <h2 id="h">:: 02 · Projekty</h2>
            <button type="button" onClick={followed}>
              Sortuj
            </button>
          </header>
          <table>
            <tbody>
              <tr>
                <td>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the browser's own navigation is what must not happen */}
                  <a href="/projekty/1" onClick={followed}>
                    Projekt z baz danych — drony
                  </a>
                </td>
                <td>3/5</td>
              </tr>
              <tr>
                <td>Strona Fanaberia</td>
              </tr>
            </tbody>
          </table>
        </section>
      </main>
    </AskProvider>,
  );
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ctrlJ = () =>
  act(async () => {
    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    await settle();
  });
const escape = () => act(() => void fireEvent.keyDown(document, { key: "Escape" }));
const toggle = () => screen.getByRole("switch", { name: /Zapytaj/ });
const bar = () => screen.queryByText("Kliknij to, o co chcesz zapytać");
async function clickProject(name = "Projekt z baz danych — drony") {
  const link = screen.getAllByText(name)[0];
  let followedByBrowser = true;
  await act(async () => void (followedByBrowser = fireEvent.click(link)));
  return followedByBrowser;
}

describe("the ask mode", () => {
  it("Ctrl J turns it on and off", async () => {
    screenWithAsk();
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    await ctrlJ();
    expect(toggle()).toHaveAttribute("aria-checked", "true");
    expect(bar()).toBeInTheDocument();
    expect(document.body).toHaveClass("ak-on");
    await ctrlJ();
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    expect(bar()).toBeNull();
    expect(document.body).not.toHaveClass("ak-on");
  });

  it("a click on a link inside main does not follow it, but opens the bubble about its row", async () => {
    screenWithAsk();
    await ctrlJ();
    expect(await clickProject()).toBe(false);
    expect(followed).not.toHaveBeenCalled();
    const bubble = screen.getByRole("dialog", { name: "Pytanie o: Projekt z baz danych — drony" });
    expect(within(bubble).getByRole("button", { name: "Co tu widać?" })).toBeInTheDocument();
    expect(within(bubble).getByRole("textbox", { name: "Pytanie albo prośba" })).toBeEnabled();
    expect(bar()).toBeNull();
  });

  it("without the mode a click does its own thing", async () => {
    screenWithAsk();
    expect(await clickProject()).toBe(true);
    expect(followed).toHaveBeenCalledOnce();
  });

  it("Esc closes the bubble first, then the mode", async () => {
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    await escape();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toggle()).toHaveAttribute("aria-checked", "true");
    expect(toggle()).toHaveFocus();
    await escape();
    expect(toggle()).toHaveAttribute("aria-checked", "false");
  });

  it("with the limit used up the field is off and the plans are offered", async () => {
    data = { ...DATA, usage: { ...DATA.usage, question: 30 } };
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    const bubble = screen.getByRole("dialog");
    expect(within(bubble).getByRole("textbox", { name: "Pytanie albo prośba" })).toBeDisabled();
    expect(within(bubble).getByText("Limit pytań na ten miesiąc wykorzystany")).toBeInTheDocument();
    expect(within(bubble).getByRole("link", { name: "Porównaj plany" })).toHaveAttribute("href", "/ustawienia/plan");
  });

  it("without a consent the bubble sends to Rozmowy, where the consent is given", async () => {
    data = { ...DATA, access: { plan: "free", consented: false, returnsOn: false } };
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    const bubble = screen.getByRole("dialog");
    expect(within(bubble).getByText(/wybierz w Rozmowach, co asystent może czytać/)).toBeInTheDocument();
    expect(within(bubble).getByRole("link", { name: "Przejdź do Rozmów" })).toHaveAttribute("href", "/rozmowy");
    expect(within(bubble).queryByRole("textbox")).toBeNull();
  });

  it("the first question carries the place, and the same place leads back to its conversation", async () => {
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Co tu widać?" }));
      await settle();
    });
    expect(post).toHaveBeenCalledExactlyOnceWith({ kind: "new", text: "Co tu widać?", sources: [], about: { module: "projects", label: "Projekt z baz danych — drony", detail: "3/5" } });
    expect(screen.getByText("Do terminu zostały 3 dni.")).toBeInTheDocument();
    // The list in Rozmowy learns about it once
    expect(refresh).toHaveBeenCalledOnce();
    for (const link of screen.getAllByRole("link", { name: "Otwórz w Rozmowach" })) expect(link).toHaveAttribute("href", "/rozmowy/c1");

    await escape();
    await clickProject();
    await act(settle);
    expect(screen.getByText("Do terminu zostały 3 dni.")).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Otwórz w Rozmowach" })) expect(link).toHaveAttribute("href", "/rozmowy/c1");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("a header inside a section is part of it: its button is swallowed and asks about the section", async () => {
    screenWithAsk();
    await ctrlJ();
    expect(await clickProject("Sortuj")).toBe(false);
    expect(followed).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pytanie o: Projekty" })).toBeInTheDocument();
  });

  it("shows what the answer agreed, remembered and lacks, as in Rozmowy", async () => {
    holding = true;
    waitForData.mockResolvedValue({ ok: true });
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Co tu widać?" }));
      await settle();
    });
    const details = { citations: {}, counts: [], suggestions: [], unverified: [], need: { rows: [{ key: "nights", have: 3, need: 10 }], expectedOn: null } };
    const own = { conversationId: "c1", messageId: "a1", createdAt: answer.createdAt };
    await act(async () => {
      held!.enqueue(lines([events[0], { t: "done", message: { ...answer, details }, returns: [{ ...own, id: "r", kind: "agreement", text: "bieg w piątek", dueOn: "2026-12-28", state: "waiting" }], memories: [{ ...own, id: "m", text: "Ma psa", conversationTitle: "Drony" }] }]));
      held!.close();
      await settle();
    });
    const bubble = within(screen.getByRole("dialog"));
    expect(bubble.getByRole("note")).toHaveTextContent("bieg w piątek");
    expect(bubble.getByRole("button", { name: "Zapomnij: Ma psa" })).toBeInTheDocument();
    await act(async () => void fireEvent.click(bubble.getByRole("button", { name: "Daj znać, gdy się uzbiera" })));
    expect(waitForData).toHaveBeenCalledExactlyOnceWith("a1");
  });

  it("another place opened before the first question has its id does not take over that conversation", async () => {
    holding = true;
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Co tu widać?" }));
      await settle();
    });
    await clickProject("Strona Fanaberia");
    const other = screen.getByRole("dialog", { name: "Pytanie o: Strona Fanaberia" });
    // One answer at a time
    expect(within(other).getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await act(async () => {
      held!.enqueue(lines(events));
      held!.close();
      await settle();
    });
    expect(screen.getByRole("dialog", { name: "Pytanie o: Strona Fanaberia" })).not.toHaveTextContent("Do terminu zostały 3 dni.");
    for (const link of within(screen.getByRole("dialog")).getAllByRole("link", { name: "Otwórz w Rozmowach" })) expect(link).toHaveAttribute("href", "/rozmowy");
    expect(refresh).toHaveBeenCalledOnce();

    await clickProject();
    await act(settle);
    expect(screen.getByRole("dialog", { name: "Pytanie o: Projekt z baz danych — drony" })).toHaveTextContent("Do terminu zostały 3 dni.");
  });
});

describe("a recording in the bubble", () => {
  const recording = { finish: vi.fn(), cancel: vi.fn(), level: () => 0 };
  const field = () => screen.getByRole("textbox", { name: "Pytanie albo prośba" });
  const microphone = () => screen.getByRole("button", { name: "Nagraj głosówkę" });
  const click = (el: HTMLElement) =>
    act(async () => {
      fireEvent.click(el);
      await settle();
    });
  async function record() {
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    fireEvent.change(field(), { target: { value: "Moje" } });
    await click(microphone());
    expect(screen.getByRole("group", { name: "Nagrywanie" })).toBeInTheDocument();
  }

  beforeEach(() => {
    data = { ...DATA, voiceOn: true };
    startRecording.mockResolvedValue(recording);
    recording.finish.mockResolvedValue(new Uint8Array([1]));
  });

  it("has no microphone until the voice is on", async () => {
    data = DATA;
    screenWithAsk();
    await ctrlJ();
    await clickProject();
    expect(field()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nagraj głosówkę" })).toBeNull();
  });

  it("joins what was typed, and is sent about the place with its note", async () => {
    await record();
    expect(screen.getByRole("button", { name: "Co tu widać?" })).toBeDisabled();
    await click(screen.getByRole("button", { name: "Gotowe" }));
    expect(field()).toHaveValue("Moje Przesuń na osiemnastą.");
    expect(field()).toHaveFocus();
    expect(post).not.toHaveBeenCalled();
    await click(screen.getByRole("button", { name: "Wyślij" }));
    expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "new", text: "Moje Przesuń na osiemnastą.", voice: 1, about: expect.objectContaining({ module: "projects" }) }));
  });

  it("Esc drops the recording and leaves the bubble with the typed text", async () => {
    await record();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(recording.cancel).toHaveBeenCalled();
    expect(field()).toHaveValue("Moje");
    expect(microphone()).toHaveFocus();
    await escape();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("another place, or closing the bubble, turns the microphone off", async () => {
    await record();
    await clickProject("Strona Fanaberia");
    expect(recording.cancel).toHaveBeenCalledOnce();
    expect(field()).toBeInTheDocument();
    await click(microphone());
    await click(screen.getByRole("button", { name: "Zamknij" }));
    expect(recording.cancel).toHaveBeenCalledTimes(2);
  });
});

describe("the pinned place after a change", () => {
  const block = (top: number, ref = "#a1b2c3d4", label = "Trening") => `<div data-ask="block" data-ask-module="calendar" data-ask-label="${label}" data-ask-ref="${ref}" style="top:${top}px"></div>`;
  const shown = () =>
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: Number((this as HTMLElement).style.top.replace("px", "") || 0), height: 40 } as DOMRect;
    });
  const opened = (el: Element) => ({ el, key: "calendar|#a1b2c3d4", about: { module: "calendar" as const, label: "Trening", ref: "#a1b2c3d4" } });

  it("finds the moved block by its number, and nothing when it is gone", () => {
    const rect = shown();
    document.body.innerHTML = `<main>${block(100)}</main>`;
    const old = document.querySelector("[data-ask]")!;
    document.body.innerHTML = `<main>${block(100, "#ffff0000")}${block(500)}</main>`;
    expect((findAgain(opened(old)) as HTMLElement).style.top).toBe("500px");
    document.body.innerHTML = `<main>${block(100, "#ffff0000")}</main>`;
    expect(findAgain(opened(old))).toBeNull();
    rect.mockRestore();
  });
});

describe("the place of the bubble", () => {
  it("never reaches below the screen, so its field can be clicked", () => {
    Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
    for (const y of [100, 400, 700]) {
      const { top, maxHeight } = bubbleAt({ x: 200, y, w: 300, h: 60 }, false);
      expect(top + maxHeight).toBeLessThanOrEqual(900 - 16);
      expect(maxHeight).toBeGreaterThanOrEqual(440);
    }
  });
});
