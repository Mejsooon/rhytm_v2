import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

// Signed for 1 hour; null (initials) without a path or on an error
export async function getAvatarUrl(
  supabase: SupabaseClient<Database>,
  avatarPath: string | null | undefined,
): Promise<string | null> {
  if (!avatarPath) return null;
  try {
    const { data, error } = await supabase.storage
      .from("avatars")
      .createSignedUrl(avatarPath, 3600);
    if (error || !data) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}
