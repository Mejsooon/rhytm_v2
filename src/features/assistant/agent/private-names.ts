import type { SupabaseClient } from "@supabase/supabase-js";

import { readAllPages } from "@/features/learn/load-learn";
import type { Database } from "@/types/database";
import type { PrivateNames } from "./query";

// The names that must not reach the search, of the whole account: a name can also come from the question or from an
// earlier answer, so it does not matter what was read now. They stay on the server. Throws on a read error, and then
// nothing is searched.
export async function loadPrivateNames(supabase: SupabaseClient<Database>, userId: string): Promise<PrivateNames> {
  const titles = async (table: "blocks" | "projects" | "project_tasks" | "learn_courses" | "trips") =>
    (await readAllPages((first, last) => supabase.from(table).select("title").eq("user_id", userId).order("id", { ascending: true }).range(first, last))).map((row) => row.title);
  const named = async (table: "habits" | "food_recipes") =>
    (await readAllPages((first, last) => supabase.from(table).select("name").eq("user_id", userId).order("id", { ascending: true }).range(first, last))).map((row) => row.name);
  const [blocks, projects, tasks, courses, trips, habits, recipes, profile, account] = await Promise.all([
    titles("blocks"),
    titles("projects"),
    titles("project_tasks"),
    titles("learn_courses"),
    titles("trips"),
    named("habits"),
    named("food_recipes"),
    supabase.from("profiles").select("display_name").eq("user_id", userId).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  if (profile.error || account.error) throw new Error("Assistant names: profile not read");
  const unique = (list: string[]) => [...new Set(list)];
  return {
    person: [profile.data?.display_name ?? "", account.data.user?.email?.split("@")[0] ?? ""],
    projects: unique(projects),
    plan: unique([...blocks, ...tasks, ...habits, ...recipes]),
    topics: unique([...courses, ...trips]),
  };
}
