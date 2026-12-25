import { useLayoutEffect, useState } from "react";

import { startRecording } from "./record";
import { createVoice, IDLE, type OnText, type VoiceHost } from "./voice-core";

const NO_MICROPHONE: Record<string, string> = {
  NotAllowedError: "Przeglądarka nie ma zgody na mikrofon. Włącz go przy adresie strony i spróbuj jeszcze raz.",
  NotFoundError: "Nie widać mikrofonu. Podłącz go i spróbuj jeszcze raz.",
  NotReadableError: "Mikrofon jest zajęty przez inny program. Zamknij go i spróbuj jeszcze raz.",
};
const NOT_STARTED = "Nie udało się włączyć mikrofonu.";

const HOST: VoiceHost = {
  record: startRecording,
  microphoneError: ({ name }) => NO_MICROPHONE[name] ?? NOT_STARTED,
  toText: async (wav, signal) => {
    const response = await fetch("/api/rozmowy/glosowka", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav, signal });
    // Without a session the proxy answers with the sign-in page
    return response.ok && !response.headers.get("content-type")?.startsWith("application/json") ? { code: "session" } : await response.json();
  },
  consentHint: "Odśwież stronę.",
};

// A new resetKey, or leaving the screen, drops the recording and its text
export function useVoice({ onText, resetKey }: { onText: OnText; resetKey: string | null }) {
  const [view, setView] = useState(IDLE);
  // Why the server will take no more this month. Stays until the screen is loaded again.
  const [usedUp, setUsedUp] = useState<string | null>(null);
  const [voice] = useState(() => createVoice(HOST, setView, setUsedUp));
  useLayoutEffect(() => voice.setOnText(onText), [voice, onText]);
  // Next keeps the left screen in <Activity>, which cleans up only its effects
  useLayoutEffect(() => voice.cancel, [voice, resetKey]);
  return { ...view, usedUp, level: voice.level, start: voice.start, finish: voice.finish, cancel: voice.cancel, retry: voice.retry };
}
export type Voice = ReturnType<typeof useVoice>;
