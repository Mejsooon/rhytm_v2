import "server-only";

import { z } from "zod";

import { SupabaseUnavailableError } from "@/lib/supabase/token-client";
import { checkPhone, NO_STORE, refuse } from "./check-phone";
import type { PhoneFunction } from "./functions";

const bodySchema = z.object({ name: z.string(), args: z.array(z.unknown()).max(10) });

// Web functions end some paths with redirect(), which throws. The digest is "NEXT_REDIRECT;<type>;<url>;<status>;".
function redirectTarget(error: unknown): string | null {
  const digest = String((error as { digest?: unknown } | null)?.digest ?? "");
  return digest.startsWith("NEXT_REDIRECT;") ? digest.split(";").slice(2, -2).join(";") : null;
}

export async function handlePhone(request: Request, functions: Record<string, PhoneFunction>): Promise<Response> {
  const account = await checkPhone(request.headers);
  if (typeof account === "string") return refuse(account);

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return refuse("arguments");
  const { name } = body.data;
  if (!Object.hasOwn(functions, name)) return refuse("missing");
  const { stages, args, run } = functions[name];
  if (!stages.includes(account.stage)) return refuse(account.stage === "active" ? "missing" : account.stage);
  const parsed = args.safeParse(body.data.args);
  if (!parsed.success) return refuse("arguments");

  try {
    return Response.json({ result: await run(parsed.data, account) }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof SupabaseUnavailableError) return refuse("unavailable");
    const target = redirectTarget(error);
    if (target?.split("?")[0] === "/logowanie") return refuse("session");
    if (target) return Response.json({ redirect: target }, { headers: NO_STORE });
    // Without the message, which can hold the user's data
    console.error("Phone function failed", name, (error as Error)?.name);
    return refuse("server");
  }
}
