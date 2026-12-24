import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

// Works as the owner of the token, so RLS applies as with cookies. There is no session here: changing the email or the
// password and signing out fail (Supabase needs the refresh token for them).
export function createTokenClient(token: string, userAgent: string | null) {
  const client = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}`, ...(userAgent && { "User-Agent": userAgent }) } },
  });
  const getUser = client.auth.getUser.bind(client.auth);
  // Without an argument it would look for a session and find none
  client.auth.getUser = (jwt) => getUser(jwt ?? token);
  return client;
}
