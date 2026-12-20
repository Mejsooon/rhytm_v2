import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("../actions", () => ({ openConversation: vi.fn(async () => ({ ok: true })), stopAnswer: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/projekty", useRouter: () => ({ refresh }) }));

import type { AskData } from "./ask-bubble";
import { AskProvider } from "./ask-provider";
import { AskSwitch } from "./ask-switch";

const DATA: AskData = {
  conversations: [],
  usage: { question: 3, plan: 0, spent: 0, resetsOn: "2027-01-01" },
  access: { plan: "free", consented: true },
  clock: { timezone: "Europe/Warsaw", today: "2026-12-20", weekStart: "mon", clock: "24" },
};
const followed = vi.fn();
let data: AskData;
const post = vi.fn();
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
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      post(JSON.parse(init.body as string));
      return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { headers: { "content-type": "application/x-ndjson" } });
    }
    if (url === "/api/rozmowy") return new Response(JSON.stringify(data));
    return new Response(JSON.stringify({ conversation: { id: "c1", title: "Drony", sources: [], changes: [], messages: [question, answer] }, usage: DATA.usage }));
  });
});

function screenWithAsk() {
  render(
    <AskProvider>
      <main>
        <header>
          <AskSwitch />
        </header>
        <section aria-labelledby="h">
          <h2 id="h">:: 02 · Projekty</h2>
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
async function clickProject() {
  const link = screen.getByRole("link", { name: "Projekt z baz danych — drony" });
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
    data = { ...DATA, access: { plan: "free", consented: false } };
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
});
