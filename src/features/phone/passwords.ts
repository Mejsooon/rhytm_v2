import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { loadPasswords } from "@/features/passwords/load-passwords";
import { loadPlan } from "@/features/plan/load-plan";
import type { VaultResponse } from "@/features/vault/get-vault";
import { loadVault } from "@/features/vault/load-vault";
import type { Database } from "@/types/database";
import type { PhonePasswords } from "./contract";

type Db = SupabaseClient<Database>;

export async function loadPhoneVault(supabase: Db, userId: string): Promise<VaultResponse> {
  const vault = await loadVault(supabase, userId);
  if (!vault) throw new Error("vault");
  return vault;
}

// Ciphertexts only, so the phone may keep them for reading without the internet
export async function loadPhonePasswords(supabase: Db, userId: string): Promise<PhonePasswords> {
  const [vault, data, plan] = await Promise.all([loadPhoneVault(supabase, userId), loadPasswords(), loadPlan(supabase, userId)]);
  if (!data) throw new Error("passwords");
  return { vault, data, plan: plan ?? null };
}
