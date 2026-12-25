import { AudioModule, requestRecordingPermissionsAsync } from "expo-audio";
import { useEffect, useLayoutEffect, useState } from "react";
import { AppState } from "react-native";

import { createVoice, IDLE, type OnText, type Recording, type VoiceHost, type VoiceReply } from "@/features/assistant/voice/voice-core";
import { encodeWav, SAMPLE_RATE } from "@/features/assistant/voice/wav";

import { request } from "~/auth/session";

// Speech rarely gets above a fifth of the full scale
const LEVEL_GAIN = 5;
// The microphone gives its sound in parts of 100 ms, and the last one is still on its way
const LAST_PART_MS = 150;
// A call, an alarm or other headphones stop the sound without a word about it
const SILENT_MS = 2000;

export const NO_PERMISSION = "Telefon nie ma zgody na mikrofon. Włącz go w ustawieniach telefonu i spróbuj jeszcze raz.";

// One piece at the rate of the server. A phone may record at another rate than it was asked for.
export function toSpeech(parts: Float32Array[], rate: number): Float32Array {
  const sound = new Float32Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    sound.set(part, at);
    at += part.length;
  }
  if (rate === SAMPLE_RATE) return sound;
  const step = rate / SAMPLE_RATE;
  return Float32Array.from({ length: Math.floor(sound.length / step) }, (_, i) => {
    // The mean of what one sample stands for, so that high tones do not come back as noise
    const from = Math.floor(i * step);
    const heard = sound.subarray(from, Math.max(from + 1, Math.floor((i + 1) * step)));
    return heard.reduce((sum, sample) => sum + sample, 0) / heard.length;
  });
}

export async function record(onEnded: () => void): Promise<Recording> {
  if (!(await requestRecordingPermissionsAsync()).granted) throw new Error(NO_PERMISSION);
  // The check reads the file for the browser, which has no streams
  // eslint-disable-next-line import/namespace
  const stream = new AudioModule.AudioStream({ sampleRate: SAMPLE_RATE, channels: 1, encoding: "float32" });
  const parts: Float32Array[] = [];
  let rate = SAMPLE_RATE;
  let level = 0;
  let heardAt = 0;
  let watch: ReturnType<typeof setInterval> | undefined;
  let isOff = false;
  const listeners = [
    stream.addListener("audioStreamBuffer", ({ data, sampleRate }) => {
      const part = new Float32Array(data);
      parts.push(part);
      heardAt = Date.now();
      rate = sampleRate;
      level = Math.min(1, Math.sqrt(part.reduce((sum, sample) => sum + sample * sample, 0) / part.length) * LEVEL_GAIN);
    }),
    stream.addListener("audioStreamStatus", ({ isStreaming }) => {
      if (!isStreaming && !isOff) onEnded();
    }),
    // At once: timers stop in the background on Android, and the microphone must not stay on there
    AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      off();
      onEnded();
    }),
  ];
  function off() {
    if (isOff) return;
    isOff = true;
    clearInterval(watch);
    stream.stop();
    listeners.forEach((listener) => listener.remove());
    stream.release();
  }
  try {
    await stream.start();
    // The app was left in the meantime
    if (isOff) throw new Error("background");
  } catch (error) {
    off();
    throw error;
  }
  heardAt = Date.now();
  watch = setInterval(() => {
    if (Date.now() - heardAt < SILENT_MS) return;
    clearInterval(watch);
    onEnded();
  }, SILENT_MS / 4);
  return {
    level: () => level,
    finish: async () => {
      if (!isOff) await new Promise((resolve) => setTimeout(resolve, LAST_PART_MS));
      off();
      return encodeWav(toSpeech(parts, rate));
    },
    cancel: off,
  };
}

const HOST: VoiceHost = {
  record,
  microphoneError: ({ message }) => (message === NO_PERMISSION ? message : "Nie udało się włączyć mikrofonu. Może używa go inna aplikacja."),
  toText: async (wav, signal) => (await (await request("/api/rozmowy/glosowka", wav, signal)).json()) as VoiceReply,
  consentHint: "Otwórz asystenta jeszcze raz.",
};

// A new resetKey, or leaving the screen, drops the recording and its text
export function useVoice({ onText, resetKey }: { onText: OnText; resetKey: number }) {
  const [view, setView] = useState(IDLE);
  // Why the server will take no more this month. Stays until the assistant is opened again.
  const [usedUp, setUsedUp] = useState<string | null>(null);
  const [voice] = useState(() => createVoice(HOST, setView, setUsedUp));
  useLayoutEffect(() => voice.setOnText(onText), [voice, onText]);
  useEffect(() => voice.cancel, [voice, resetKey]);
  return { ...view, usedUp, level: voice.level, start: voice.start, finish: voice.finish, cancel: voice.cancel, retry: voice.retry };
}
export type Voice = ReturnType<typeof useVoice>;
