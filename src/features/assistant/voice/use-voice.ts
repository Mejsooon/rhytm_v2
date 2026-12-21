import { useLayoutEffect, useState } from "react";

import { startRecording, type Recording } from "./record";
import { MAX_VOICE_SECONDS } from "./wav";

// "" with 0 seconds: nothing was heard, but it still cost
type OnText = (text: string, seconds: number, usd: number) => void;
type View = {
  state: "idle" | "asking" | "recording" | "transcribing" | "failed";
  seconds: number;
  error: string | null;
  // The recording is still here, so it can be sent again
  canRetry: boolean;
};
// One recording, from the microphone to its text
type Run = { seconds: number; recording?: Recording; timer?: ReturnType<typeof setInterval>; wav?: Uint8Array<ArrayBuffer>; request?: AbortController };

const IDLE: View = { state: "idle", seconds: 0, error: null, canRetry: false };
const TICK_MS = 250;

const FAILED = "Nie udało się zamienić nagrania na tekst.";
const SILENT = "Nic nie słychać. Nagraj jeszcze raz, bliżej mikrofonu.";
const NO_MICROPHONE: Record<string, string> = {
  NotAllowedError: "Przeglądarka nie ma zgody na mikrofon. Włącz go przy adresie strony i spróbuj jeszcze raz.",
  NotFoundError: "Nie widać mikrofonu. Podłącz go i spróbuj jeszcze raz.",
};
const REFUSED: Record<string, string> = {
  limit: "Limit głosówek na ten miesiąc wykorzystany. Dalej możesz pisać.",
  cost: "Limit zużycia na ten miesiąc wykorzystany.",
  busy: "Poprzednia głosówka jeszcze się zamienia. Poczekaj chwilę.",
  consent: "Zgoda ma nową treść. Odśwież stronę.",
};

function createVoice(setView: (view: View) => void) {
  let onText: OnText = () => {};
  // Whatever comes late belongs to another run and is dropped
  let run: Run | null = null;

  const show = (state: View["state"], { seconds }: Run) => setView({ ...IDLE, state, seconds });
  function fail(error: string, canRetry = false) {
    // Not needed any more, and the screen promises to delete it at once
    if (run && !canRetry) run.wav = undefined;
    setView({ ...IDLE, state: "failed", error, canRetry });
  }

  function cancel() {
    if (!run) return;
    clearInterval(run.timer);
    run.recording?.cancel();
    run.request?.abort();
    run = null;
    setView(IDLE);
  }

  async function start() {
    cancel();
    const current: Run = { seconds: 0 };
    run = current;
    show("asking", current);
    let recording: Recording;
    try {
      recording = await startRecording();
    } catch (error) {
      if (run === current) fail(NO_MICROPHONE[(error as Error).name] ?? FAILED);
      return;
    }
    if (run !== current) return recording.cancel();
    current.recording = recording;
    show("recording", current);
    const startedAt = Date.now();
    current.timer = setInterval(() => {
      current.seconds = Math.min(MAX_VOICE_SECONDS, Math.floor((Date.now() - startedAt) / 1000));
      if (current.seconds === MAX_VOICE_SECONDS) void finish();
      else show("recording", current);
    }, TICK_MS);
  }

  async function finish() {
    const current = run;
    const recording = current?.recording;
    if (!current || !recording) return;
    // From here finish() of the recording turns the microphone off, and a second click finds nothing
    current.recording = undefined;
    clearInterval(current.timer);
    show("transcribing", current);
    try {
      current.wav = await recording.finish();
    } catch {
      if (run === current) fail(FAILED);
      return;
    }
    if (run === current) await send(current);
  }

  async function send(current: Run) {
    show("transcribing", current);
    current.request = new AbortController();
    let reply: { text?: string; usd?: number; code?: string } | null = null;
    try {
      const response = await fetch("/api/rozmowy/glosowka", { method: "POST", headers: { "content-type": "audio/wav" }, body: current.wav, signal: current.request.signal });
      reply = await response.json();
    } catch {
      // Told below like any other failure
    }
    if (run !== current) return;
    if (typeof reply?.text !== "string") {
      const code = reply?.code ?? "";
      return fail(REFUSED[code] ?? FAILED, code !== "limit" && code !== "cost");
    }
    const text = reply.text.trim();
    const usd = reply.usd ?? 0;
    if (!text) {
      onText("", 0, usd);
      return fail(SILENT);
    }
    run = null;
    onText(text, Math.max(1, current.seconds), usd);
    setView(IDLE);
  }

  return {
    setOnText(listener: OnText) {
      onText = listener;
    },
    level: () => run?.recording?.level() ?? 0,
    start: () => void start(),
    finish: () => void finish(),
    cancel,
    retry: () => void (run?.wav && send(run)),
  };
}

// A new resetKey, or leaving the screen, drops the recording and its text
export function useVoice({ onText, resetKey }: { onText: OnText; resetKey: string | null }) {
  const [view, setView] = useState(IDLE);
  const [voice] = useState(() => createVoice(setView));
  useLayoutEffect(() => voice.setOnText(onText), [voice, onText]);
  // Next keeps the left screen in <Activity>, which cleans up only its effects
  useLayoutEffect(() => voice.cancel, [voice, resetKey]);
  return { ...view, level: voice.level, start: voice.start, finish: voice.finish, cancel: voice.cancel, retry: voice.retry };
}
export type Voice = ReturnType<typeof useVoice>;
