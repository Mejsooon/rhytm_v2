import "server-only";

import { z } from "zod";

import { SupabaseUnavailableError } from "@/lib/supabase/token-client";
import type { PhoneAccountFunction } from "./account-functions";
import { checkPhone, NO_STORE, refuse } from "./check-phone";
import type { PhoneFunction } from "./functions";

const bodySchema = z.object({ name: z.string(), args: z.array(z.unknown()).max(10) });

const readBody = async (request: Request) => bodySchema.safeParse(await request.json().catch(() => null));

// Web functions end some paths with redirect(), which throws. The digest is "NEXT_REDIRECT;<type>;<url>;<status>;".
function redirectTarget(error: unknown): string | null {
  const digest = String((error as { digest?: unknown } | null)?.digest ?? "");
  return digest.startsWith("NEXT_REDIRECT;") ? digest.split(";").slice(2, -2).join(";") : null;
}

async function answer(name: string, run: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json({ result: await run() }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof SupabaseUnavailableError) return refuse("unavailable");
    const target = redirectTarget(error);
    // A deleted account ends here too, and the phone has something to say about it
    if (target?.split("?")[0] === "/logowanie" && !target.includes("konto=usuniete")) return refuse("session");
    if (target) return Response.json({ redirect: target }, { headers: NO_STORE });
    // Without the message, which can hold the user's data
    console.error("Phone function failed", name, (error as Error)?.name);
    return refuse("server");
  }
}

export async function handlePhone(request: Request, functions: Record<string, PhoneFunction>): Promise<Response> {
  const account = await checkPhone(request.headers);
  if (typeof account === "string") return refuse(account);

  const body = await readBody(request);
  if (!body.success) return refuse("arguments");
  const { name } = body.data;
  if (!Object.hasOwn(functions, name)) return refuse("missing");
  const { stages, args, run } = functions[name];
  if (!stages.includes(account.stage)) return refuse(account.stage === "active" ? "missing" : account.stage);
  const parsed = args.safeParse(body.data.args);
  if (!parsed.success) return refuse("arguments");
  return answer(name, () => run(parsed.data, account));
}

// Signing in and registration, open to everyone
export async function handleAccount(request: Request, functions: Record<string, PhoneAccountFunction>): Promise<Response> {
  const body = await readBody(request);
  if (!body.success) return refuse("arguments");
  const { name } = body.data;
  if (!Object.hasOwn(functions, name)) return refuse("missing");
  const { args, run } = functions[name];
  const parsed = args.safeParse(body.data.args);
  if (!parsed.success) return refuse("arguments");
  return answer(name, () => run(parsed.data, request.headers));
}
