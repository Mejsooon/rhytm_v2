import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./account";
import { expect, type Page, type Response } from "@playwright/test";
import { subscriptionsPageId, openSubscriptions } from "./pages";

// Fixed test week: Monday 11 Jan 2027, Tuesday 12 Jan, next Tuesday 19 Jan. The dates are in the future and independent
// of today, so the tests do not depend on the clock.
export const TUESDAY = "2027-01-12";
export const WEDNESDAY = "2027-01-13";
export const NEXT_TUESDAY = "2027-01-19";

// Categories as after onboarding (test accounts skip the wizard, so they are created here)
export const CATEGORIES = [
  { name: "Nauka", color: "#0070f3" },
  { name: "Sport", color: "#15803d" },
  { name: "Praca", color: "#7c3aed" },
];

// Signed-in account after onboarding, with three categories; returns the user id and category ids by name
export async function createCalendarAccount(page: Page, projectName: string) {
  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password);
  const { data, error } = await adminClient()
    .from("categories")
    .insert(
      CATEGORIES.map((c, i) => ({
        user_id: userId,
        name: c.name,
        color: c.color,
        position: i + 1,
      })),
    )
    .select("id, name");
  if (error || !data)
    throw new Error(`Could not seed the categories: ${error?.message}`);
  const categories = Object.fromEntries(data.map((c) => [c.name, c.id]));

  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/dzis$/);
  return { userId, categories };
}

export async function seedBlock(
  userId: string,
  block: {
    title: string;
    date: string;
    startMin: number;
    durationMin?: number;
    categoryId?: string;
    recurrence?: {
      freq: "daily" | "weekdays" | "weekly" | "custom";
      byWeekday?: number[];
      until?: string;
    } | null;
    note?: string;
  },
): Promise<string> {
  const time = `${String(Math.floor(block.startMin / 60)).padStart(2, "0")}:${String(block.startMin % 60).padStart(2, "0")}:00`;
  const { data, error } = await adminClient()
    .from("blocks")
    .insert({
      user_id: userId,
      title: block.title,
      category_id: block.categoryId ?? null,
      note: block.note ?? null,
      start_local: `${block.date}T${time}`,
      duration_min: block.durationMin ?? 60,
      timezone: "Europe/Warsaw",
      recurrence: block.recurrence ?? null,
      remind: true,
    })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Could not seed the block: ${error?.message}`);
  return data.id;
}

// A task pinned to a block occurrence (date = the original date of the occurrence)
export async function seedTask(
  userId: string,
  blockId: string,
  date: string,
  title: string,
  done = false,
) {
  const { error } = await adminClient()
    .from("tasks")
    .insert({
      user_id: userId,
      title,
      block_id: blockId,
      occurrence_date: date,
      due_date: date,
      done,
    });
  if (error) throw new Error(`Could not seed the task: ${error.message}`);
}

// Waits until the grid (a whole day with a fixed hour height) makes its first scroll to 07:00. `#tresc`: while loading,
// Next keeps a temporary hidden copy of the screen from the stream next to it, and that copy must not count. A click or
// a drag before that would hit another hour, and measured block frames would be shifted.
export async function waitForGrid(page: Page) {
  await expect(page.locator("#tresc").getByTestId("grid-scroll")).toHaveAttribute("data-ready", "true", { timeout: 10_000 });
}

// A day column always has the full 24 hours
export async function measureHourHeight(page: Page, day: string) {
  await waitForGrid(page);
  return (await page.locator("#tresc").getByTestId(`column-${day}`).boundingBox())!.height / 24;
}

// `minute` counts from midnight; a quarter of an hour further down is the middle of the first half hour
export async function clickSlot(page: Page, day: string, minute: number) {
  const hourHeight = await measureHourHeight(page, day);
  await page.locator("#tresc").getByTestId(`column-${day}`).click({ position: { x: 40, y: (minute / 60) * hourHeight + hourHeight / 4 } });
}

// Response of a server action that saves something: a POST with the next-action header and arguments. Actions without
// arguments (body "[]") are reads. Next sends actions one by one, so a save waits for a read: catching the read ended
// the wait before the save reached the server, and a reload cut it off.
export const isSaveAction = (response: Response) =>
  response.request().method() === "POST" &&
  response.request().headers()["next-action"] !== undefined &&
  response.request().postData() !== "[]";

// Waits for the whole response, together with the refreshed data, so a page reload does not cut the save off
export async function waitForSave(page: Page) {
  const response = await page.waitForResponse(isSaveAction);
  await response.finished();
}

// The system page with subscriptions is created on the first visit to /pieniadze/subskrypcje; its row is seeded through
// the admin API (values by field ids; "Data odnowienia" anchors the series). Returns the page id.
export async function seedRenewal(
  page: Page,
  userId: string,
  row: {
    title: string;
    amount: number;
    cycle?: "month" | "year";
    date: string;
    active?: boolean;
  },
) {
  await openSubscriptions(page);
  const pageId = await subscriptionsPageId(userId);
  const admin = adminClient();
  const { data: block, error: blockError } = await admin
    .from("page_blocks")
    .select("id")
    .eq("page_id", pageId)
    .eq("type", "table")
    .single();
  if (blockError || !block)
    throw new Error(`No table on the page: ${blockError?.message}`);
  const { data: fields, error: fieldsError } = await admin
    .from("page_fields")
    .select("id, name")
    .eq("block_id", block.id);
  if (fieldsError || !fields)
    throw new Error(`Could not load the fields: ${fieldsError?.message}`);
  const fieldId = (name: string) => {
    const field = fields.find((f) => f.name === name);
    if (!field) throw new Error(`No field ${name}`);
    return field.id;
  };
  const { error } = await admin.from("page_rows").insert({
    user_id: userId,
    block_id: block.id,
    values: {
      [fieldId("Nazwa")]: row.title,
      [fieldId("Kwota cykliczna")]: {
        amount: row.amount,
        cycle: row.cycle ?? "month",
      },
      [fieldId("Data odnowienia")]: row.date,
      [fieldId("Aktywna")]: row.active ?? true,
    },
  });
  if (error)
    throw new Error(`Could not seed the subscription: ${error.message}`);
  return pageId;
}
