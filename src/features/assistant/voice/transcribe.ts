import "server-only";

import { transcribe as transcribeWith } from "ai";

import { isMock } from "../simple/mock-model";

const MODEL = "microsoft/mai-transcribe-2.5";
const TIMEOUT_MS = 60_000;

export const isVoiceOn = () => isMock() || Boolean(process.env.AI_GATEWAY_API_KEY);
export const voiceModel = () => (isMock() ? "mock" : MODEL);

// USD, the list price of 0.10 an hour. shortcut: a fixed price, change it here when the provider does
export const voiceCost = (seconds: number) => (seconds * 0.1) / 3600;

// The provider answered with an error, so nothing was billed. Any other failure may have been.
export class VoiceRefused extends Error {}

// "" = nothing heard. Every error is "Assistant voice: <code>", without the original, which could quote what was said.
export async function transcribe(wav: Uint8Array<ArrayBuffer>): Promise<string> {
  if (isMock()) return "Wczoraj na siłowni robiłem plecy. Podciąganie cztery serie po osiem.";
  try {
    const { text } = await transcribeWith({
      model: MODEL,
      audio: wav,
      // The consent promises that the recording is neither kept nor used for training
      providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true }, azure: { locales: ["pl"] } },
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      // The person has a button for it, and a second try could be billed twice
      maxRetries: 0,
    });
    return text.trim();
  } catch (error) {
    const { name, statusCode } = error as { name?: string; statusCode?: number };
    // GatewayResponseError is an unreadable answer: a refusal with a 4xx, unknown with a 200 or a broken connection
    const isRefused = statusCode !== undefined && name !== "GatewayTimeoutError" && (name !== "GatewayResponseError" || (statusCode >= 400 && statusCode < 500));
    if (isRefused) throw new VoiceRefused(`Assistant voice: ${statusCode}`);
    throw new Error(`Assistant voice: ${name ?? "unknown"}`);
  }
}
