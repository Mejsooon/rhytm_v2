import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./account";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";

// Habits always work on today (no date navigation), and the server's clock cannot be replaced. So the data is seeded
// relative to the real today in the profile's time zone (test accounts have the default Europe/Warsaw), the same way as
// in the app.
const TIME_ZONE = "Europe/Warsaw";

export function warsawToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// Counted in UTC, so a clock change has no effect
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Signed-in account after onboarding (default profile: Europe/Warsaw, week from Monday, 24 h clock, 8 h sleep goal)
export async function createAccount(
  page: Page,
  projectName: string,
): Promise<string> {
  // The server counts today in the profile's time zone, and the test (Node) seeds data by its own clock. Just before
  // midnight in Warsaw the two could drift apart during the test, so wait for midnight (and extend the test timeout by
  // that time).
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const secondsSinceMidnight =
    Number(parts.find((p) => p.type === "hour")!.value) * 3600 +
    Number(parts.find((p) => p.type === "minute")!.value) * 60 +
    Number(parts.find((p) => p.type === "second")!.value);
  const secondsToMidnight = 86400 - secondsSinceMidnight;
  if (secondsToMidnight < 180) {
    test.info().setTimeout(test.info().timeout + (secondsToMidnight + 5) * 1000);
    await new Promise((y) => setTimeout(y, (secondsToMidnight + 5) * 1000));
  }

  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password);
  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/dzis$/);
  return userId;
}

// The schedule is valid from `sinceDaysAgo` days ago (10 by default), so changing it today creates a new version
// instead of overwriting the first one
export async function seedHabit(
  userId: string,
  habit: {
    name: string;
    sinceDaysAgo?: number;
    type?: "daily" | "weekdays" | "times_per_week";
    weekdays?: number[];
    timesPerWeek?: number;
  },
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("habits")
    .insert({ user_id: userId, name: habit.name })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Could not seed the habit: ${error?.message}`);
  const { error: scheduleError } = await admin.from("habit_schedules").insert({
    habit_id: data.id,
    user_id: userId,
    valid_from: shiftDate(warsawToday(), -(habit.sinceDaysAgo ?? 10)),
    schedule_type: habit.type ?? "daily",
    weekdays: habit.weekdays ?? [],
    times_per_week:
      habit.type === "times_per_week" ? (habit.timesPerWeek ?? 3) : null,
  });
  if (scheduleError)
    throw new Error(`Could not seed the schedule: ${scheduleError.message}`);
  return data.id;
}

export async function seedHabitBlock(userId: string, habitId: string, blockId: string) {
  const { error } = await adminClient()
    .from("habit_blocks")
    .insert({ user_id: userId, habit_id: habitId, block_id: blockId, valid_from: warsawToday() });
  if (error) throw new Error(`Could not link the habit to the block: ${error.message}`);
}

// `daysAgo` counts from the wake-up date: 0 is last night
export async function seedSleep(
  userId: string,
  daysAgo: number,
  sleptAt: string,
  wokeAt: string,
) {
  const { error } = await adminClient()
    .from("sleep_logs")
    .insert({
      user_id: userId,
      date: shiftDate(warsawToday(), -daysAgo),
      slept_at: sleptAt,
      woke_at: wokeAt,
    });
  if (error) throw new Error(`Could not seed the sleep entry: ${error.message}`);
}

export async function countHabits(
  userId: string,
  name?: string,
): Promise<number> {
  let query = adminClient()
    .from("habits")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (name) query = query.eq("name", name);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function loadSleepEntries(userId: string) {
  const { data, error } = await adminClient()
    .from("sleep_logs")
    .select("date, slept_at, woke_at")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return data ?? [];
}
