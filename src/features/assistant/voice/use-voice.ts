import { useLayoutEffect, useState } from "react";

import { startRecording, type Recording } from "./record";
import { MAX_VOICE_SECONDS, wavSeconds } from "./wav";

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
type Run = { recording?: Recording; timer?: ReturnType<typeof setTimeout>; wav?: Uint8Array<ArrayBuffer>; request?: AbortController };

const IDLE: View = { state: "idle", seconds: 0, error: null, canRetry: false };
const TICK_MS = 250;
// Longer than the server can work on it
const GIVE_UP_MS = 160_000;

const FAILED = "Nie udało się zamienić nagrania na tekst.";
const SILENT = "Nic nie słychać. Nagraj jeszcze raz, bliżej mikrofonu.";
const NO_MICROPHONE: Record<string, string> = {
  NotAllowedError: "Przeglądarka nie ma zgody na mikrofon. Włącz go przy adresie strony i spróbuj jeszcze raz.",
  NotFoundError: "Nie widać mikrofonu. Podłącz go i spróbuj jeszcze raz.",
  NotReadableError: "Mikrofon jest zajęty przez inny program. Zamknij go i spróbuj jeszcze raz.",
};
const NOT_STARTED = "Nie udało się włączyć mikrofonu.";
const REFUSED: Record<string, string> = {
  limit: "Limit głosówek na ten miesiąc wykorzystany. Dalej możesz pisać.",
  cost: "Limit zużycia na ten miesiąc wykorzystany.",
  busy: "Poprzednia głosówka jeszcze się zamienia. Poczekaj chwilę.",
  consent: "Zgoda ma nową treść. Odśwież stronę.",
  session: "Sesja wygasła. Zaloguj się ponownie.",
};
// Another recording would be refused too
const isUsedUp = (code: string) => code === "limit" || code === "cost";

function createVoice(setView: (view: View) => void, setUsedUp: (reason: string) => void) {
  let onText: OnText = () => {};
  // Whatever comes late belongs to another run and is dropped
  let run: Run | null = null;

  const show = (state: View["state"], seconds = 0) => setView({ ...IDLE, state, seconds });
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
    const current: Run = {};
    run = current;
    show("asking");
    let recording: Recording;
    try {
      recording = await startRecording(() => {
        if (run === current) void finish();
      });
    } catch (error) {
      if (run === current) fail(NO_MICROPHONE[(error as Error).name] ?? NOT_STARTED);
      return;
    }
    if (run !== current) return recording.cancel();
    current.recording = recording;
    show("recording");
    const startedAt = Date.now();
    current.timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      if (seconds >= MAX_VOICE_SECONDS) void finish();
      else show("recording", seconds);
    }, TICK_MS);
  }

  async function finish() {
    const current = run;
    const recording = current?.recording;
    if (!current || !recording) return;
    // From here finish() of the recording turns the microphone off, and a second click finds nothing
    current.recording = undefined;
    clearInterval(current.timer);
    show("transcribing");
    try {
      current.wav = await recording.finish();
    } catch {
      if (run === current) fail(FAILED);
      return;
    }
    if (run === current) await send(current, current.wav);
  }

  async function send(current: Run, wav: Uint8Array<ArrayBuffer>) {
    show("transcribing");
    const request = new AbortController();
    current.request = request;
    current.timer = setTimeout(() => request.abort(), GIVE_UP_MS);
    let reply: { text?: string; usd?: number; code?: string } | null = null;
    try {
      const response = await fetch("/api/rozmowy/glosowka", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav, signal: request.signal });
      // Without a session the proxy answers with the sign-in page
      reply = response.ok && !response.headers.get("content-type")?.startsWith("application/json") ? { code: "session" } : await response.json();
    } catch {
      // Told below like any other failure
    }
    clearTimeout(current.timer);
    if (run !== current) return;
    if (typeof reply?.text !== "string") {
      const code = reply?.code ?? "";
      if (isUsedUp(code)) setUsedUp(REFUSED[code]);
      return fail(REFUSED[code] ?? FAILED, !isUsedUp(code) && code !== "session");
    }
    const text = reply.text.trim();
    const usd = reply.usd ?? 0;
    if (!text) {
      onText("", 0, usd);
      return fail(SILENT);
    }
    run = null;
    onText(text, Math.max(1, Math.round(wavSeconds(wav) ?? 0)), usd);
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
    retry: () => void (run?.wav && send(run, run.wav)),
  };
}

// A new resetKey, or leaving the screen, drops the recording and its text
export function useVoice({ onText, resetKey }: { onText: OnText; resetKey: string | null }) {
  const [view, setView] = useState(IDLE);
  // Why the server will take no more this month. Stays until the screen is loaded again.
  const [usedUp, setUsedUp] = useState<string | null>(null);
  const [voice] = useState(() => createVoice(setView, setUsedUp));
  useLayoutEffect(() => voice.setOnText(onText), [voice, onText]);
  // Next keeps the left screen in <Activity>, which cleans up only its effects
  useLayoutEffect(() => voice.cancel, [voice, resetKey]);
  return { ...view, usedUp, level: voice.level, start: voice.start, finish: voice.finish, cancel: voice.cancel, retry: voice.retry };
}
export type Voice = ReturnType<typeof useVoice>;
