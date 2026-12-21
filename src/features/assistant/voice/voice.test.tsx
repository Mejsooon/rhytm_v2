import { Activity } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { startRecording } = vi.hoisted(() => ({ startRecording: vi.fn() }));
vi.mock("./record", () => ({ startRecording }));

import { useVoice } from "./use-voice";
import { VoiceBar, VoiceError } from "./voice-bar";

const WAV = new Uint8Array([1, 2, 3]);
const recording = { level: () => 0, finish: vi.fn(), cancel: vi.fn() };
const onText = vi.fn();
const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

function Harness({ resetKey = "a" }: { resetKey?: string | null }) {
  const voice = useVoice({ onText, resetKey });
  return (
    <>
      <VoiceError voice={voice} disabled={false} />
      {voice.state === "idle" || voice.state === "failed" ? <button onClick={voice.start}>Nagraj</button> : <VoiceBar voice={voice} />}
      <button onClick={voice.retry}>Wyślij znowu</button>
    </>
  );
}
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const bar = () => screen.queryByRole("group", { name: "Nagrywanie" });
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", post);
  startRecording.mockResolvedValue(recording);
  recording.finish.mockResolvedValue(WAV);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a recording", () => {
  it("is posted as WAV, and its text comes back with whole seconds and the cost", async () => {
    post.mockResolvedValue(reply({ text: "Plecy.", usd: 0.002 }));
    render(<Harness />);
    await click("Nagraj");
    await settle(21_400);
    expect(bar()).toHaveTextContent("0:21");
    await click("Gotowe");
    expect(post).toHaveBeenCalledExactlyOnceWith("/api/rozmowy/glosowka", expect.objectContaining({ method: "POST", headers: { "content-type": "audio/wav" }, body: WAV }));
    expect(onText).toHaveBeenCalledExactlyOnceWith("Plecy.", 21, 0.002);
    expect(bar()).toBeNull();
  });

  it("counts as one second when it is shorter", async () => {
    post.mockResolvedValue(reply({ text: "Tak.", usd: 0.0001 }));
    render(<Harness />);
    await click("Nagraj");
    await click("Gotowe");
    expect(onText).toHaveBeenCalledExactlyOnceWith("Tak.", 1, 0.0001);
  });

  it("survives a second press of the same button", async () => {
    const answer = pending<Response>();
    post.mockReturnValue(answer.promise);
    render(<Harness />);
    await click("Nagraj");
    const status = screen.getByRole("status");
    await click("Gotowe");
    expect(screen.getByRole("status")).toBe(status);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Gotowe" }));
    fireEvent.click(document.activeElement!);
    await settle();
    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0][1].signal!.aborted).toBe(false);
    answer.resolve(reply({ text: "Plecy.", usd: 0.001 }));
    await settle();
    expect(onText).toHaveBeenCalledExactlyOnceWith("Plecy.", 1, 0.001);
  });

  it("finishes by itself after two minutes", async () => {
    post.mockResolvedValue(reply({ text: "Długo.", usd: 0.012 }));
    render(<Harness />);
    await click("Nagraj");
    await settle(119_000);
    expect(recording.finish).not.toHaveBeenCalled();
    await settle(5000);
    expect(recording.finish).toHaveBeenCalledOnce();
    expect(onText).toHaveBeenCalledExactlyOnceWith("Długo.", 120, 0.012);
  });
});

describe("cancelling", () => {
  it.each([
    ["the button", () => fireEvent.click(screen.getByRole("button", { name: "Anuluj" }))],
    ["Escape", () => fireEvent.keyDown(screen.getByRole("button", { name: "Gotowe" }), { key: "Escape" })],
  ])("with %s while recording sends nothing", async (_name, cancel) => {
    render(<Harness />);
    await click("Nagraj");
    cancel();
    await settle(130_000);
    expect(recording.cancel).toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(bar()).toBeNull();
  });

  it("while the text is being made aborts the request, and a late reply gives nothing", async () => {
    const late = pending<Response>();
    post.mockReturnValue(late.promise);
    render(<Harness />);
    await click("Nagraj");
    await click("Gotowe");
    expect(bar()).toHaveTextContent("Zamieniam na tekst…");
    await click("Anuluj");
    expect(post.mock.calls[0][1].signal!.aborted).toBe(true);
    late.resolve(reply({ text: "Za późno", usd: 0.001 }));
    await settle();
    expect(onText).not.toHaveBeenCalled();
    expect(bar()).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("while the browser asks for the microphone turns it off as soon as it is given", async () => {
    const asked = pending<typeof recording>();
    startRecording.mockReturnValue(asked.promise);
    render(<Harness />);
    await click("Nagraj");
    expect(bar()).toHaveTextContent("Zezwól na mikrofon w przeglądarce.");
    await click("Anuluj");
    expect(recording.cancel).not.toHaveBeenCalled();
    asked.resolve(recording);
    await settle();
    expect(recording.cancel).toHaveBeenCalledOnce();
    expect(bar()).toBeNull();
  });
});

describe("leaving", () => {
  const inScreen = (resetKey: string, mode: "visible" | "hidden" = "visible") => (
    <Activity mode={mode}>
      <Harness resetKey={resetKey} />
    </Activity>
  );
  const leave: [string, (view: ReturnType<typeof render>) => void][] = [
    ["the page", (view) => view.unmount()],
    ["the screen, which Next only hides,", (view) => view.rerender(inScreen("a", "hidden"))],
    ["the conversation", (view) => view.rerender(inScreen("b"))],
  ];
  it.each(leave)("%s turns the microphone off", async (_name, go) => {
    const view = render(inScreen("a"));
    await click("Nagraj");
    go(view);
    await settle(130_000);
    expect(recording.cancel).toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(bar()).toBeNull();
  });

  it.each(leave)("%s drops the text that is still on its way", async (_name, go) => {
    const late = pending<Response>();
    post.mockReturnValue(late.promise);
    const view = render(inScreen("a"));
    await click("Nagraj");
    await click("Gotowe");
    go(view);
    late.resolve(reply({ text: "Do innej rozmowy", usd: 0.001 }));
    await settle();
    expect(onText).not.toHaveBeenCalled();
  });
});

describe("errors", () => {
  const FAILED = "Nie udało się zamienić nagrania na tekst.";
  const retry = () => screen.queryByRole("button", { name: "Spróbuj ponownie" });

  it("the same recording can be sent again", async () => {
    post.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(reply({ code: "provider" }, 502)).mockResolvedValueOnce(reply({ text: "Plecy.", usd: 0.0005 }));
    render(<Harness />);
    await click("Nagraj");
    await settle(5000);
    await click("Gotowe");
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    await click("Spróbuj ponownie");
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    await click("Spróbuj ponownie");
    expect(startRecording).toHaveBeenCalledOnce();
    expect(post.mock.calls.map(([, init]) => init.body)).toEqual([WAV, WAV, WAV]);
    expect(onText).toHaveBeenCalledExactlyOnceWith("Plecy.", 5, 0.0005);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["busy", "Poprzednia głosówka jeszcze się zamienia. Poczekaj chwilę.", true],
    ["consent", "Zgoda ma nową treść. Odśwież stronę.", true],
    ["server", FAILED, true],
    ["limit", "Limit głosówek na ten miesiąc wykorzystany. Dalej możesz pisać.", false],
    ["cost", "Limit zużycia na ten miesiąc wykorzystany.", false],
  ])("a refusal: %s", async (code, text, again) => {
    post.mockResolvedValue(reply({ code }, 400));
    render(<Harness />);
    await click("Nagraj");
    await click("Gotowe");
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(retry() !== null).toBe(again);
    // Without the button the recording itself is gone too
    await click("Wyślij znowu");
    expect(post).toHaveBeenCalledTimes(again ? 2 : 1);
  });

  it("a silent recording gives no text but its cost, and is not sent again", async () => {
    post.mockResolvedValue(reply({ text: " ", usd: 0.001 }));
    render(<Harness />);
    await click("Nagraj");
    await click("Gotowe");
    expect(screen.getByRole("alert")).toHaveTextContent("Nic nie słychać. Nagraj jeszcze raz, bliżej mikrofonu.");
    expect(retry()).toBeNull();
    expect(onText).toHaveBeenCalledExactlyOnceWith("", 0, 0.001);
    await click("Wyślij znowu");
    expect(post).toHaveBeenCalledOnce();
  });

  it.each([
    ["NotAllowedError", "Przeglądarka nie ma zgody na mikrofon. Włącz go przy adresie strony i spróbuj jeszcze raz."],
    ["NotFoundError", "Nie widać mikrofonu. Podłącz go i spróbuj jeszcze raz."],
    ["NotReadableError", FAILED],
  ])("no microphone: %s", async (name, text) => {
    startRecording.mockRejectedValue(new DOMException("", name));
    render(<Harness />);
    await click("Nagraj");
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(retry()).toBeNull();
  });
});
