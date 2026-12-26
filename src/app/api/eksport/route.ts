import type { SupabaseClient } from "@supabase/supabase-js";

import { takeExport } from "@/lib/auth/attempt-limit";
import { APP_NAME } from "@/lib/brand";
import { safeTimezone } from "@/lib/time/timezones";
import { createClient } from "@/lib/supabase/server";

// Exports the user's data as JSON with the user's session and RLS, without the secret key. Secrets (values of secret
// fields, the wrapped vault key) are ciphertexts in the database and go to the file as such. The profile picture and
// images from row content (their paths stay) are not exported (decision C10).

// Tables in a fixed order: [name, key columns for sorting (stable pages), selected columns]
const TABLES: [string, string[], string][] = [
  ["profiles", ["user_id"], "*"],
  ["health_consents", ["id"], "*"],
  ["notification_settings", ["user_id"], "*"],
  ["categories", ["id"], "*"],
  ["blocks", ["id"], "*"],
  ["block_exceptions", ["block_id", "occurrence_date"], "*"],
  ["block_statuses", ["block_id", "occurrence_date"], "*"],
  ["tasks", ["id"], "*"],
  ["habits", ["id"], "*"],
  ["habit_schedules", ["habit_id", "valid_from"], "*"],
  ["habit_checks", ["habit_id", "date"], "*"],
  ["habit_progress", ["habit_id", "date"], "*"],
  ["habit_blocks", ["habit_id", "valid_from"], "*"],
  ["habit_notes", ["id"], "*"],
  ["sleep_logs", ["user_id", "date"], "*"],
  ["workout_templates", ["id"], "*"],
  ["workout_template_items", ["id"], "*"],
  ["template_skips", ["template_id", "date"], "*"],
  ["sport_sessions", ["id"], "*"],
  ["runs", ["session_id"], "*"],
  ["activities", ["session_id"], "*"],
  ["activity_kinds", ["id"], "*"],
  ["exercises", ["id"], "*"],
  ["gym_sets", ["id"], "*"],
  ["pages", ["id"], "*"],
  ["page_blocks", ["id"], "*"],
  ["page_fields", ["id"], "*"],
  ["page_rows", ["id"], "*"],
  ["money_settings", ["user_id"], "*"],
  ["money_accounts", ["id"], "*"],
  ["money_categories", ["id"], "*"],
  ["money_limits", ["category_id", "month"], "*"],
  ["money_transactions", ["id"], "*"],
  ["money_subscriptions", ["row_id"], "*"],
  ["learn_settings", ["user_id"], "*"],
  ["learn_genres", ["id"], "*"],
  ["learn_books", ["id"], "*"],
  ["learn_courses", ["id"], "*"],
  ["learn_lesson_log", ["id"], "*"],
  ["learn_course_blocks", ["block_id"], "*"],
  ["learn_terms", ["id"], "*"],
  ["project_settings", ["user_id"], "*"],
  ["project_areas", ["id"], "*"],
  ["projects", ["id"], "*"],
  ["project_milestones", ["id"], "*"],
  ["project_tasks", ["id"], "*"],
  ["project_blocks", ["block_id"], "*"],
  ["project_log", ["id"], "*"],
  ["food_goals", ["valid_from"], "*"],
  ["food_products", ["id"], "*"],
  ["food_recipes", ["id"], "*"],
  ["food_recipe_items", ["id"], "*"],
  ["food_entries", ["id"], "*"],
  ["food_shopping", ["product_id"], "*"],
  ["trips", ["id"], "*"],
  ["trip_points", ["id"], "*"],
  ["trip_bookings", ["id"], "*"],
  ["trip_items", ["id"], "*"],
  ["assistant_settings", ["user_id"], "*"],
  ["assistant_consents", ["id"], "*"],
  ["assistant_conversations", ["id"], "*"],
  ["assistant_messages", ["id"], "*"],
  ["assistant_requests", ["id"], "*"],
  ["assistant_changes", ["id"], "*"],
  ["assistant_returns", ["id"], "*"],
  ["assistant_memories", ["id"], "*"],
  ["assistant_habit_reviews", ["habit_id"], "*"],
  // Deleted habits and blocks in the trash; the rest of the trash lives in its own tables
  ["trash_items", ["id"], "*"],
  ["notifications", ["id"], "*"],
  // Feedback and bug reports sent from "Pomoc i opinie"
  ["feedback", ["id"], "*"],
  ["vaults", ["user_id"], "*"],
  // Without device keys (endpoint, p256dh, auth): outside the browser they are useless
  [
    "push_subscriptions",
    ["id"],
    "id, label, enabled, created_at, last_seen_at",
  ],
];

// Closed by the database without the consent to health data; the export reads them through export_health_data()
const HEALTH_TABLES = [
  "sleep_logs",
  "workout_templates",
  "workout_template_items",
  "template_skips",
  "sport_sessions",
  "runs",
  "activities",
  "gym_sets",
  "food_goals",
  "food_entries",
];

// Read page = PostgREST's max_rows limit (supabase/config.toml)
const PAGE_SIZE = 1000;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return Response.json(
      { error: "Brak sesji" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );

  // The whole account goes through memory here
  if (!(await takeExport(user.id)))
    return Response.json(
      { error: "Za dużo eksportów" },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );

  // Table names come from the list (some may not exist yet in the types and the database), so the client is untyped
  const db = supabase as unknown as SupabaseClient;
  const tables: Record<string, unknown[]> = {};
  const skipped: string[] = [];

  for (const [table, keyColumns, columns] of TABLES) {
    const rows: unknown[] = [];
    let failed = false;
    for (let start = 0; ; start += PAGE_SIZE) {
      // Explicit owner filter next to RLS (defense in depth): every table on the list has user_id
      let query = db.from(table).select(columns).eq("user_id", user.id);
      for (const column of keyColumns)
        query = query.order(column, { ascending: true });
      const { data, error } = await query.range(start, start + PAGE_SIZE - 1);
      // An error in one table (for example a missing table on an old database) does not stop the export
      if (error) {
        failed = true;
        break;
      }
      // Ends on an empty page, not on an incomplete one: the server limit can be lower than PAGE_SIZE
      if (!data || data.length === 0) break;
      rows.push(...data);
    }
    if (failed) skipped.push(table);
    else tables[table] = rows;
  }

  // The date in the file name uses the profile's time zone
  const profile = tables.profiles?.[0] as
    | { timezone?: string | null; health_consent?: boolean | null }
    | undefined;

  // After a withdrawal the policies return empty tables, but the data still exists until it is deleted
  if (profile?.health_consent === false) {
    const { data, error } = await db.rpc("export_health_data");
    for (const table of HEALTH_TABLES) {
      const rows = (data as Record<string, unknown[]> | null)?.[table];
      if (!error && rows) tables[table] = rows;
      else {
        delete tables[table];
        if (!skipped.includes(table)) skipped.push(table);
      }
    }
  }

  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTimezone(profile?.timezone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const body = JSON.stringify(
    {
      format: "rhytm-eksport",
      wersja: 1,
      utworzono: now.toISOString(),
      konto: { id: user.id, email: user.email ?? null },
      tabele: tables,
      pominiete: skipped,
    },
    null,
    2,
  );

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${APP_NAME.toLowerCase()}-export-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
