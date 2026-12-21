import "server-only";

import { z } from "zod";

import { closeRequest, finishRequest, refundAbandoned, secretClient } from "../requests";
import { VOICE_MODEL } from "./transcribe";

const reservationSchema = z.union([
  z.object({ ok: z.literal(true), id: z.string() }),
  z.object({ ok: z.literal(false), reason: z.enum(["disabled", "busy", "limit", "cost"]) }),
]);
export type VoiceReservation = z.infer<typeof reservationSchema>;

// The cost is known from the length, so it is stored at once and counts even when the function is killed
export async function reserveVoice(userId: string, usd: number): Promise<VoiceReservation> {
  await refundAbandoned(userId);
  const { data, error } = await secretClient().rpc("reserve_assistant_voice", { p_user: userId, p_cost: usd });
  if (error) throw new Error(`Assistant voice reservation: ${error.code}`);
  return reservationSchema.parse(data);
}

// Never throws. done: the stored cost stays, also of a silent recording. Otherwise the cost is taken back.
export async function finishVoice(id: string, userId: string, done: boolean): Promise<void> {
  try {
    if (done) await closeRequest(id, userId, { status: "done", model: VOICE_MODEL });
    else await finishRequest(id, userId, "refunded");
  } catch (error) {
    console.error("Assistant: voice request not finished", (error as Error).name);
  }
}
