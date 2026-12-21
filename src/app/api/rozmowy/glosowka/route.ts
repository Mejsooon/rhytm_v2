import { hasConsent, loadAccess } from "@/features/assistant/access";
import { errorText } from "@/features/assistant/error-text";
import { isVoiceOn, transcribe, voiceCost, VoiceRefused } from "@/features/assistant/voice/transcribe";
import { finishVoice, reserveVoice } from "@/features/assistant/voice/voice-requests";
import { MAX_WAV_BYTES, wavSeconds } from "@/features/assistant/voice/wav";
import { createClient } from "@/lib/supabase/server";

// The 60 s of the provider, a slow upload and the database. Below ABANDONED_AFTER_MS, or a running one would be refunded.
export const maxDuration = 150;

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (status: number, code: string) => Response.json({ code }, { status, headers: NO_STORE });
const REFUSALS = { disabled: [404, "missing"], busy: [409, "busy"], limit: [429, "limit"], cost: [429, "cost"] } as const;

// A voice message to text. The recording lives only in the memory of this request, and the text only in the reply.
export async function POST(request: Request): Promise<Response> {
  try {
    return await toText(request);
  } catch (error) {
    console.error("Assistant voice failed", errorText(error));
    return refuse(500, "server");
  }
}

async function toText(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(401, "session");

  // A form on another site cannot send this type
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "audio/wav") return refuse(415, "input");

  const access = await loadAccess(supabase, user.id);
  if (!access.enabled) return refuse(404, "missing");
  if (!hasConsent(access)) return refuse(403, "consent");
  if (!isVoiceOn()) return refuse(503, "off");

  const wav = await readWav(request);
  if (!wav) return refuse(413, "size");
  const seconds = wavSeconds(wav);
  if (seconds === null) return refuse(400, "input");

  const usd = voiceCost(seconds);
  const reservation = await reserveVoice(user.id, usd);
  if (!reservation.ok) {
    const [status, code] = REFUSALS[reservation.reason];
    return refuse(status, code);
  }

  const start = Date.now();
  let text: string;
  try {
    text = await transcribe(wav);
  } catch (error) {
    console.error("Assistant voice not transcribed", errorText(error), { seconds, ms: Date.now() - start });
    await finishVoice(reservation.id, user.id, !(error instanceof VoiceRefused));
    return refuse(502, "provider");
  }
  await finishVoice(reservation.id, user.id, true);
  return Response.json({ text, usd }, { headers: NO_STORE });
}

// null = too big. Counted while reading, because content-length can lie or be missing
async function readWav(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > MAX_WAV_BYTES) return null;
  if (!request.body) return new Uint8Array();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > MAX_WAV_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
