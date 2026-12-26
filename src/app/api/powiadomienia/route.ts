// Notification center list. A plain GET, not a Server Action: Next runs actions one by one, so a read on entry would
// hold back the user's saves. A cron job in the database adds the entries.
import type { Inbox, InboxItem } from "@/features/notifications/inbox";
import { loadNotifications } from "@/features/notifications/load-inbox";
import { currentTitle } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const [entries, profile] = await Promise.all([
    loadNotifications(supabase, user.id).catch(() => null),
    supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!entries) return Response.json({ error: "read failed" }, { status: 500 });

  const inbox: Inbox = {
    timeZone: safeTimezone(profile.data?.timezone),
    items: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind as InboxItem["kind"],
      title: currentTitle(entry.title),
      body: entry.body,
      url: entry.url,
      createdAt: entry.created_at,
      read: entry.read_at !== null,
    })),
  };
  return Response.json(inbox, { headers: { "Cache-Control": "no-store" } });
}
