// Notification center list. A plain GET, not a Server Action: Next runs actions one by one, so a read on entry would
// hold back the user's saves. A cron job in the database adds the entries.
import type { Inbox, InboxItem } from "@/features/notifications/inbox";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const [entries, profile] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, kind, title, body, url, created_at, read_at")
      .eq("user_id", user.id)
      // Cron cleans up older entries; the filter is for when it is not running
      .gte("created_at", new Date(Date.now() - THIRTY_DAYS_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  if (entries.error) return Response.json({ error: "read failed" }, { status: 500 });

  const inbox: Inbox = {
    timeZone: safeTimezone(profile.data?.timezone),
    items: (entries.data ?? []).map((entry) => ({
      id: entry.id,
      kind: entry.kind as InboxItem["kind"],
      title: entry.title,
      body: entry.body,
      url: entry.url,
      createdAt: entry.created_at,
      read: entry.read_at !== null,
    })),
  };
  return Response.json(inbox, { headers: { "Cache-Control": "no-store" } });
}
