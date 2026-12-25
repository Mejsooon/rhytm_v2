// The active vault and its settings for VaultProvider (why GET: get-vault.ts)
import { loadVault } from "@/features/vault/load-vault";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const body = await loadVault(supabase, user.id);
  if (!body) return Response.json({ error: "read failed" }, { status: 500 });
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
