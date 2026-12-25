// One voice message, from the microphone to its text, for the web and the phone
import { MAX_VOICE_SECONDS, wavSeconds } from "./wav";

// "" with 0 seconds: nothing was heard, but it still cost
export type OnText = (text: string, seconds: number, usd: number) => void;
export type VoiceView = {
  state: "idle" | "asking" | "recording" | "transcribing" | "failed";
  seconds: number;
  error: string | null;
  // The recording is still here, so it can be sent again
  canRetry: boolean;
};
// One recording, from the microphone to its text
type Run = { recording?: Recording; timer?: ReturnType<typeof setTimeout>; wav?: Uint8Array<ArrayBuffer>; request?: AbortController };

export const IDLE: VoiceView = { state: "idle", seconds: 0, error: null, canRetry: false };
const TICK_MS = 250;
// Longer than the server can work on it
const GIVE_UP_MS = 160_000;

const FAILED = "Nie udało się zamienić nagrania na tekst.";
const SILENT = "Nic nie słychać. Nagraj jeszcze raz, bliżej mikrofonu.";
const REFUSED: Record<string, string> = {
  limit: "Limit głosówek na ten miesiąc wykorzystany. Dalej możesz pisać.",
  cost: "Limit zużycia na ten miesiąc wykorzystany.",
  busy: "Poprzednia głosówka jeszcze się zamienia. Poczekaj chwilę.",
  session: "Sesja wygasła. Zaloguj się ponownie.",
};
// Another recording would be refused too
const isUsedUp = (code: string) => code === "limit" || code === "cost";

// level: how loud it is now, 0 to 1. finish and cancel both turn the microphone off.
export type Recording = { level(): number; finish(): Promise<Uint8Array<ArrayBuffer>>; cancel(): void };
export type VoiceReply = { text?: string; usd?: number; code?: string } | null;
// What the browser and the phone do each in their own way
export type VoiceHost = {
  // Rejects when the microphone does not start. onEnded: it stopped by itself; what was heard until then waits for finish.
  record: (onEnded: () => void) => Promise<Recording>;
  microphoneError: (error: Error) => string;
  // May throw, which is a failure like any other
  toText: (wav: Uint8Array<ArrayBuffer>, signal: AbortSignal) => Promise<VoiceReply>;
  // How to get the new consent on the screen
  consentHint: string;
};

export function createVoice(host: VoiceHost, setView: (view: VoiceView) => void, setUsedUp: (reason: string) => void) {
  let onText: OnText = () => {};
  // Whatever comes late belongs to another run and is dropped
  let run: Run | null = null;

  const show = (state: VoiceView["state"], seconds = 0) => setView({ ...IDLE, state, seconds });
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
      recording = await host.record(() => {
        if (run === current) void finish();
      });
    } catch (error) {
      if (run === current) fail(host.microphoneError(error as Error));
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
    let reply: VoiceReply = null;
    try {
      reply = await host.toText(wav, request.signal);
    } catch {
      // Told below like any other failure
    }
    clearTimeout(current.timer);
    if (run !== current) return;
    if (typeof reply?.text !== "string") {
      const code = reply?.code ?? "";
      if (isUsedUp(code)) setUsedUp(REFUSED[code]);
      return fail(code === "consent" ? `Zgoda ma nową treść. ${host.consentHint}` : (REFUSED[code] ?? FAILED), !isUsedUp(code) && code !== "session");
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
