import { expect, type Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./account";
import { shiftDate, warsawToday } from "./habits";

const TABLES = [
  "blocks", "block_exceptions", "block_statuses", "tasks", "categories", "habits", "habit_schedules", "habit_blocks", "habit_checks", "habit_progress", "habit_notes", "sleep_logs", "trash_items",
  "projects", "project_milestones", "project_tasks", "project_log", "project_blocks", "sport_sessions", "runs", "activities", "gym_sets", "workout_templates", "workout_template_items", "template_skips",
  "money_transactions", "money_categories", "money_limits", "money_subscriptions", "learn_courses", "learn_lesson_log", "learn_course_blocks", "learn_terms", "learn_books",
  "trips", "trip_points", "trip_items", "trip_bookings", "food_entries", "food_recipes", "food_recipe_items",
];
// Set with every write, or by looking at a screen
const VOLATILE = ["updated_at", "last_used_at", "packing_seen", "route"];

// The app makes these with the first block of a project or a course, and they stay, as after "Cofnij" on the screen
const MADE_BY_THE_APP = ["Projekty", "Kursy"];

// A signed-in account whose assistant may read and change everything. snapshot: every row of the account.
export async function openAssistantAccount(page: Page, projectName: string, plan: "free" | "pro" = "pro") {
  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password);
  const admin = adminClient();
  const profile = await admin.from("profiles").update({ plan, assistant_enabled: true, modules: ["projekty", "pieniadze", "nauka", "podroze", "odzywianie"] }).eq("user_id", userId);
  expect(profile.error).toBeNull();
  const all = ["calendar", "projects", "sport", "habits", "money", "learn", "travel", "food"];
  const settings = await admin.from("assistant_settings").insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 7, read_modules: all, change_modules: all });
  expect(settings.error).toBeNull();
  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/dzis$/);

  const snapshot = async () =>
    Object.fromEntries(
      await Promise.all(
        TABLES.map(async (table) => {
          const { data, error } = await admin.from(table).select("*").eq("user_id", userId);
          if (error) throw new Error(`${table}: ${error.message}`);
          return [table, data.filter((row) => table !== "categories" || !MADE_BY_THE_APP.includes(row.name)).map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => !VOLATILE.includes(key))))).sort()] as const;
        }),
      ),
    );
  const today = warsawToday();
  return { admin, userId, snapshot, today, tomorrow: shiftDate(today, 1), nextWeek: shiftDate(today, 7) };
}

export async function askAssistant(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Wiadomość" }).fill(text);
  await page.getByRole("button", { name: "Wyślij", exact: true }).click();
}

// What the mock model is told to do, see simple/mock-model.ts
export const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
