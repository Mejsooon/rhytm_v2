import { useLayoutEffect, useRef, type RefObject } from "react";

import type { AssistantChat } from "../use-assistant-chat";
import { useVoice } from "./use-voice";

// A recording that joins the draft of the chat, and the focus around it: the recording bar stands in place of the
// field. A new resetKey drops the recording.
export function useDictation({ chat, resetKey, fieldRef }: { chat: AssistantChat; resetKey: string | null; fieldRef: RefObject<HTMLTextAreaElement | null> }) {
  const microphoneRef = useRef<HTMLButtonElement>(null);
  // Where the focus goes when the recording bar gives its place back
  const focusAfter = useRef<"field" | "microphone" | null>(null);
  const voice = useVoice({
    onText(text, seconds, usd) {
      if (text) focusAfter.current = "field";
      chat.addVoice(text, seconds, usd);
    },
    resetKey,
  });
  const voiceOpen = voice.state !== "idle" && voice.state !== "failed";
  useLayoutEffect(() => {
    if (voiceOpen) {
      focusAfter.current = "microphone";
      return;
    }
    // Someone who went to another field in the meantime stays there
    if (focusAfter.current && document.activeElement === document.body) (focusAfter.current === "field" || microphoneRef.current?.disabled ? fieldRef : microphoneRef).current?.focus();
    focusAfter.current = null;
  }, [voiceOpen, fieldRef]);
  return { voice, voiceOpen, microphoneRef };
}
