import "server-only";

import { isMock } from "../simple/mock-model";

// Only the mock for now. The provider comes after the trial on real recordings (Task 5 of the plan), with a timeout of
// 60 s: the route has maxDuration 90.
export const isVoiceOn = isMock;
export const VOICE_MODEL = "mock";

// USD
export const voiceCost = (seconds: number) => seconds * 0.0001;

// "" = nothing heard. Throws Error("Assistant voice: <code>"), never with a word of what was said.
export async function transcribe(wav: Uint8Array<ArrayBuffer>): Promise<string> {
  void wav;
  return "Wczoraj na siłowni robiłem plecy. Podciąganie cztery serie po osiem.";
}
