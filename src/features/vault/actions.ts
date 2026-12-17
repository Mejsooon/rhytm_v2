"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import type { Json } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { VaultMaterial } from "./crypto";
import { updatedAtSchema, vaultMaterialSchema } from "./schemas";
import { vaultSettingsSchema, type VaultSettings } from "./settings";

type Failure = { ok: false; message: string };

const VAULT_EXISTS = "Sejf już istnieje.";
const OTHER_TAB = "Sejf zmienił się w innej karcie. Odblokuj go ponownie.";

// The server stores only material wrapped in the browser; it never sees the master password or the data key, and error
// messages never contain the material that was sent.

// The first vault (INSERT) or a new one after a reset (UPDATE reset → active; reset_vault already raised generation)
export async function createVault(
  m: VaultMaterial,
): Promise<{ ok: true; generation: number } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const material = vaultMaterialSchema.safeParse(m);
  if (!material.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: existing, error: readError } = await supabase
    .from("vaults")
    .select("status, generation")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) return { ok: false, message: BLAD_ZAPISU };
  if (existing && existing.status === "active") return { ok: false, message: VAULT_EXISTS };

  if (!existing) {
    const { error } = await supabase.from("vaults").insert({
      user_id: user.id,
      status: "active",
      generation: 1,
      kdf: material.data.kdf as Json,
      wrapped_key: material.data.wrapped_key,
      wrap_iv: material.data.wrap_iv,
    });
    // A race of two tabs: the unique user_id rejects the second INSERT
    if (error) return { ok: false, message: error.code === "23505" ? VAULT_EXISTS : BLAD_ZAPISU };
    return { ok: true, generation: 1 };
  }

  // The condition status = 'reset' guards against a race: the second UPDATE hits no row
  const { data: recreated, error } = await supabase
    .from("vaults")
    .update({
      status: "active",
      kdf: material.data.kdf as Json,
      wrapped_key: material.data.wrapped_key,
      wrap_iv: material.data.wrap_iv,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .eq("status", "reset")
    .select("generation")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!recreated) return { ok: false, message: VAULT_EXISTS };
  return { ok: true, generation: recreated.generation };
}

// A change of the master password: new material that wraps the same data key. Optimistic, by updated_at.
export async function rewrapVault(
  m: VaultMaterial,
  expectedUpdatedAt: string,
): Promise<{ ok: true; updated_at: string } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const material = vaultMaterialSchema.safeParse(m);
  const expected = updatedAtSchema.safeParse(expectedUpdatedAt);
  if (!material.success || !expected.success) return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("vaults")
    .update({
      kdf: material.data.kdf as Json,
      wrapped_key: material.data.wrapped_key,
      wrap_iv: material.data.wrap_iv,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .eq("status", "active")
    .eq("updated_at", expected.data)
    .select("updated_at")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  // No row matches: the vault was changed (another tab, a password change) or reset
  if (!data) return { ok: false, message: OTHER_TAB };
  return { ok: true, updated_at: data.updated_at };
}

// Reset: the SQL function clears the secrets (also in the trash), raises generation and returns the number of cleared
// values
export async function resetVault(): Promise<{ ok: true; cleared: number } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data, error } = await supabase.rpc("reset_vault");
  if (error || typeof data !== "number") return { ok: false, message: BLAD_ZAPISU };
  return { ok: true, cleared: data };
}

// Non-empty secrets counted separately: passwords and notes (the reset dialog shows how many will be removed)
export async function countSecrets(): Promise<{ ok: true; passwords: number; notes: number } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const { data, error } = await supabase.rpc("count_vault_secrets");
  const counts = z.object({ passwords: z.number().int().min(0), notes: z.number().int().min(0) }).safeParse(data);
  if (error || !counts.success) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true, ...counts.data };
}

export async function saveVaultSettings(patch: Partial<VaultSettings>): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = vaultSettingsSchema.safeParse(patch);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return { ok: false, message: BLAD_ZAPISU };

  const { lockMin, clearClipboard, askOnReveal } = parsed.data;
  // Fields with an undefined value do not go into the query
  const { error } = await supabase
    .from("profiles")
    .update({ vault_lock_min: lockMin, vault_clear_clipboard: clearClipboard, vault_ask_on_reveal: askOnReveal })
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true };
}
