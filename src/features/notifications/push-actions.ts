"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { describeUserAgent } from "@/lib/user-agent";

// Saving goes only through save_push_subscription, which checks the list of allowed push servers; everything else
// relies on RLS

// Same limits as in the database (push_subscriptions_lengths)
const text = z.string().min(1).max(1000);

const deviceSchema = z.object({
  endpoint: text,
  p256dh: text,
  auth: text,
});

export async function savePushDevice(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "Nie udało się zapisać urządzenia." };

  const ua = (await headers()).get("user-agent");
  const { label } = describeUserAgent(ua);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.p256dh,
    p_auth: parsed.data.auth,
    p_label: label,
  });
  if (error || typeof data !== "string")
    return { ok: false, message: "Nie udało się zapisać urządzenia." };

  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true, id: data };
}

// save_phone_device checks the token
export async function savePhoneDevice(input: { token: string; label: string }): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_phone_device", { p_token: input.token, p_label: input.label });
  return error ? { ok: false, message: "Nie udało się zapisać urządzenia." } : { ok: true };
}

export async function removePushDevice(
  endpoint: string,
): Promise<{ ok: boolean }> {
  const parsed = text.safeParse(endpoint);
  if (!parsed.success) return { ok: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data);
  if (error) return { ok: false };

  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}

const enabledSchema = z.object({ id: z.uuid(), enabled: z.boolean() });

export async function setDeviceEnabled(
  id: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = enabledSchema.safeParse({ id, enabled });
  if (!parsed.success)
    return { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .update({ enabled: parsed.data.enabled })
    .eq("id", parsed.data.id)
    .select("id");
  if (error)
    return { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
  // The device was deleted in the meantime, or belongs to someone else (RLS)
  if (!data || data.length === 0)
    return { ok: false, message: "To urządzenie zostało już usunięte." };

  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}
