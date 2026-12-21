import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ answerReturn: vi.fn(), postponeReturn: vi.fn(), endReturn: vi.fn() }));
const { refresh, toast } = vi.hoisted(() => ({ refresh: vi.fn(), toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("@/features/assistant/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));

import type { DailyCard } from "@/features/assistant/returns/shown-card";
import type { ReturnCardData } from "./load-return-card";
import { ReturnCard } from "./return-card";

const CARD: DailyCard = { id: "r1", conversationId: "c1", kind: "agreement", since: "2026-11-13", lead: "Miałem sprawdzić sen.", body: "Było dobrze.", question: "Tak zostaje?" };
const data = (o: Partial<ReturnCardData> = {}): ReturnCardData => ({ today: "2026-11-17", card: CARD, mayPrepare: false, ...o });
const toPrepare = () => data({ card: null, mayPrepare: true });
const fetchMock = vi.fn();
const card = () => screen.queryByRole("region");
const later = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await later();
};

// jsdom cannot open a page
const stay = (e: Event) => e.preventDefault();

beforeEach(() => {
  window.addEventListener("click", stay);
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => Response.json({ card: CARD }));
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});
afterEach(() => {
  window.removeEventListener("click", stay);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("a card of the page is there at once, without a fetch", async () => {
  render(<ReturnCard data={data()} />);
  expect(screen.getByRole("region", { name: "Asystent · wracam do ustalenia z 13.11" })).toHaveTextContent("Miałem sprawdzić sen. Było dobrze.Tak zostaje?");
  await later();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("nothing is fetched when nothing may be prepared", async () => {
  render(<ReturnCard data={data({ card: null })} />);
  await later();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(card()).toBeNull();
});

it("postponing and ending close the card and keep the focus on the screen", async () => {
  for (const [name, action] of [["Jutro", actions.postponeReturn], ["Nie wracaj do tego", actions.endReturn]] as const) {
    const { unmount } = render(<ReturnCard data={data()} />);
    await press(name);
    expect(action).toHaveBeenCalledExactlyOnceWith("r1");
    expect(card()).toBeNull();
    expect(document.body).not.toHaveFocus();
    unmount();
  }
  expect(toast.error).not.toHaveBeenCalled();
});

it("answering opens the conversation and closes the card, also in a new tab", async () => {
  for (const click of [
    (link: HTMLElement) => fireEvent.click(link, { ctrlKey: true }),
    (link: HTMLElement) => fireEvent(link, new MouseEvent("auxclick", { bubbles: true, button: 1 })),
  ]) {
    actions.answerReturn.mockClear();
    const { unmount } = render(<ReturnCard data={data()} />);
    const link = screen.getByRole("link", { name: "Odpowiedz" });
    expect(link).toHaveAttribute("href", "/rozmowy/c1");
    click(link);
    // The browser still has to follow it
    expect(link).toBeInTheDocument();
    await later();
    expect(actions.answerReturn).toHaveBeenCalledExactlyOnceWith("r1");
    expect(card()).toBeNull();
    unmount();
  }
});

it("a failed save brings the card back and says so", async () => {
  actions.postponeReturn.mockResolvedValue({ ok: false, message: "Nie udało się." });
  actions.answerReturn.mockRejectedValue(new Error("offline"));
  render(<ReturnCard data={data()} />);
  await press("Jutro");
  expect(card()).toBeInTheDocument();
  expect(toast.error).toHaveBeenLastCalledWith("Nie udało się.");
  fireEvent.click(screen.getByRole("link"), { ctrlKey: true });
  await later();
  expect(card()).toBeInTheDocument();
  expect(toast.error).toHaveBeenLastCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
});

it("prepares a card and tells about it", async () => {
  render(<ReturnCard data={toPrepare()} />);
  await later();
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/rozmowy/powrot", expect.objectContaining({ method: "POST", headers: { "content-type": "application/json" } }));
  expect(card()).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Miałem sprawdzić sen.");
});

it("a prepared card waits until nobody is aiming at anything", async () => {
  let reply!: (r: Response) => void;
  fetchMock.mockReturnValue(new Promise((resolve) => (reply = resolve)));
  render(<ReturnCard data={toPrepare()} />);
  window.dispatchEvent(new MouseEvent("pointerdown", { buttons: 1 }));
  reply(Response.json({ card: CARD }));
  await later(5000);
  expect(card()).toBeNull();
  window.dispatchEvent(new MouseEvent("pointerup", { buttons: 0 }));
  await later(500);
  expect(card()).toBeNull();
  await later(1000);
  expect(card()).toBeInTheDocument();
});

it("a failed fetch, an error of the server and no card show nothing", async () => {
  for (const reply of [() => Promise.reject(new Error("offline")), async () => Response.json({ code: "server" }, { status: 500 }), async () => Response.json({ card: null })]) {
    fetchMock.mockImplementation(reply);
    const { unmount } = render(<ReturnCard data={toPrepare()} />);
    await later(2000);
    expect(card()).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    unmount();
  }
});

it("coming back to the screen neither fetches again nor shows a finished card", async () => {
  const props = toPrepare();
  const screenOf = (mode: "visible" | "hidden", shown = props) => (
    <Activity mode={mode}>
      <ReturnCard data={shown} />
    </Activity>
  );
  const { rerender } = render(screenOf("visible"));
  await later();
  await press("Jutro");
  rerender(screenOf("hidden"));
  rerender(screenOf("visible"));
  await later();
  expect(card()).toBeNull();
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("a refresh read before the card was prepared does not hide it", async () => {
  const { rerender } = render(<ReturnCard data={toPrepare()} />);
  await later();
  rerender(<ReturnCard data={toPrepare()} />);
  await later();
  expect(card()).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("a fetched card closed in Rozmowy goes away with the next data of the page", async () => {
  const { rerender } = render(<ReturnCard data={toPrepare()} />);
  await later();
  expect(card()).toBeInTheDocument();
  rerender(<ReturnCard data={data({ card: null })} />);
  expect(card()).toBeNull();
});
