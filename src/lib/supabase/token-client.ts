import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

export class SupabaseUnavailableError extends Error {
  name = "SupabaseUnavailableError";
}

// Works as the owner of the token, so RLS applies as with cookies. There is no session here, and the library wants one
// for signing out and for changing the e-mail or the password, though the server needs only the token.
export function createTokenClient(token: string, userAgent: string | null) {
  const client = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}`, ...(userAgent && { "User-Agent": userAgent }) } },
  });
  const getUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = async (jwt) => {
    // Without an argument it would look for a session and find none
    const answer = await getUser(jwt ?? token);
    // The callers take "no user" for a lost session. Only a clear answer that the token is bad may sign the phone out,
    // not an outage or a rate limit.
    const status = answer.error?.status ?? 0;
    if (answer.error && !(status >= 400 && status < 500 && status !== 429)) throw new SupabaseUnavailableError();
    return answer;
  };
  // Without a session the library reports success here and signs nobody out
  client.auth.signOut = async ({ scope = "global" } = {}) => ({ error: (await client.auth.admin.signOut(token, scope)).error });
  const updateUser = client.auth.updateUser.bind(client.auth);
  client.auth.updateUser = async (...change) => {
    // Nothing can be refreshed with this session: an expired token is refused, and the phone comes back with a new one
    const { error } = await client.auth.setSession({ access_token: token, refresh_token: "none" });
    return error ? { data: { user: null }, error } : updateUser(...change);
  };
  return client;
}
