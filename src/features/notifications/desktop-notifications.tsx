"use client";

// The desktop app has no push, so once a minute it asks the page to look for new entries under the bell, and the page
// has the system show them. The query goes straight to Supabase: through Vercel it would be a call every minute for
// every person.
import { useEffect } from "react";

import { currentTitle } from "@/lib/brand";
import { desktopBridge, type DesktopBridge } from "@/lib/desktop";
import { createClient } from "@/lib/supabase/client";
import { safeTimezone } from "@/lib/time/timezones";

const STORAGE_KEY = "rhytm:powiadomienia-pokazane";
// As long as push waits for a device (TTL in the cron route)
const HOUR_MS = 60 * 60 * 1000;
// The same as in the database (claim_due_notifications)
// A reminder from the quiet hours still comes after they end while it is this fresh, as in push
const freshFor = (kind: string) => (kind === "block" ? 5 : 15) * 60 * 1000;
const ALSO_IN_QUIET_HOURS = ["habit", "flight", "bedtime"];

// Without the list the next check shows nothing and only remembers what is already there
export function forgetShownNotifications() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage nothing is shown anyway
  }
}

function readShown(userId: string): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { user: string; ids: string[] } | null;
    return saved?.user === userId ? saved.ids : null;
  } catch {
    return null;
  }
}

async function loadQuietHours(supabase: ReturnType<typeof createClient>, userId: string) {
  const [settings, profile] = await Promise.all([
    supabase.from("notification_settings").select("quiet_enabled, quiet_from, quiet_to").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle(),
  ]);
  if (settings.error || profile.error) return null;
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: safeTimezone(profile.data?.timezone), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const from = settings.data?.quiet_from.slice(0, 5) ?? "";
  const to = settings.data?.quiet_to.slice(0, 5) ?? "";
  return (at: Date) => {
    if (!settings.data?.quiet_enabled || from === to) return false;
    const time = format.format(at);
    return from < to ? time >= from && time < to : time >= from || time < to;
  };
}

async function showNew(notify: NonNullable<DesktopBridge["notify"]>) {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const userId = data.session.user.id;
  const now = new Date();
  const { data: entries, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, url, created_at")
    .eq("user_id", userId)
    .is("read_at", null)
    .gte("created_at", new Date(now.getTime() - HOUR_MS).toISOString())
    .order("created_at");
  if (error) return;

  const shown = readShown(userId);
  const fresh = shown ? entries.filter((entry) => !shown.includes(entry.id)) : [];
  const isQuiet = fresh.length > 0 ? await loadQuietHours(supabase, userId) : () => false;
  // The next check tries again
  if (!isQuiet) return;
  const keepsQuiet = (kind: string) => !ALSO_IN_QUIET_HOURS.includes(kind);
  // Not saved as shown, so the first check after the quiet hours looks at them again
  const waiting = isQuiet(now) ? fresh.filter((entry) => keepsQuiet(entry.kind)) : [];
  // Before showing: when it cannot be saved, the same ones would come back every minute
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ user: userId, ids: entries.filter((entry) => !waiting.includes(entry)).map((entry) => entry.id) }));
  for (const entry of fresh) {
    const { kind, title, body, url } = entry;
    const createdAt = new Date(entry.created_at);
    // An older one stays only under the bell, also when the computer wakes up after the quiet hours
    const late = keepsQuiet(kind) && isQuiet(createdAt) && now.getTime() - createdAt.getTime() >= freshFor(kind);
    if (!waiting.includes(entry) && !late) await notify({ title: currentTitle(title), body, url });
  }
}

export function DesktopNotifications() {
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.notify) return;
    const { notify } = bridge;
    let checking = false;
    return bridge.onCommand((command) => {
      if (command !== "check-notifications" || checking) return;
      checking = true;
      void showNew(notify)
        .catch(() => {})
        .finally(() => (checking = false));
    });
  }, []);

  return null;
}
