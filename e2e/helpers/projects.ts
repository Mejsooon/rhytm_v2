import { expect, type Locator, type Page } from "@playwright/test";

import { seedBlock } from "./calendar";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./account";

const MONTHS_GENITIVE = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

// A time zone where it is noon now (12:00–12:59). Everything is counted in the profile's time zone, so tests with
// blocks today do not depend on the time of the run, and midnight is always far away. `today` is then also the UTC
// date.
export function noonTimeZone(): { timezone: string; today: string } {
  const now = new Date();
  const offset = 12 - now.getUTCHours();
  // In Etc/GMT names the sign is reversed: Etc/GMT-3 is UTC+3
  return { timezone: `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`, today: now.toISOString().slice(0, 10) };
}

export async function createNoonAccount(page: Page, projectName: string): Promise<{ userId: string; today: string; categoryId: string }> {
  const admin = adminClient();
  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password);
  const { timezone, today } = noonTimeZone();
  const { error } = await admin.from("profiles").update({ timezone, block_status_since: today, pending_pages: [] }).eq("user_id", userId);
  if (error) throw new Error(`Could not set the time zone: ${error.message}`);
  const { data, error: categoryError } = await admin.from("categories").insert({ user_id: userId, name: "Praca", color: "#7c3aed", position: 1 }).select("id").single();
  if (categoryError || !data) throw new Error(`Could not seed the categories: ${categoryError?.message}`);
  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/dzis$/);
  return { userId, today, categoryId: data.id };
}

// `milestone` is the milestone's index, from zero
export async function seedProject(
  userId: string,
  p: {
    title: string;
    status?: "plan" | "wip" | "hold" | "done";
    area?: string;
    start?: string;
    due?: string;
    finished?: string;
    // The day the project became "W toku" (the pace counts from it)
    resumed?: string;
    repo?: string;
    description?: string;
    // Weekly hours plan (3 by default) and the remembered fixed block; seedProjectBlock seeds the block itself
    hours?: number;
    series?: { days: number[]; startMin: number };
    milestones?: { name: string; from: string; to: string }[];
    tasks?: { title: string; status?: "todo" | "doing"; doneOn?: string; due?: string; priority?: "hi" | "mid" | "lo"; milestone?: number }[];
  },
): Promise<{ id: string; tasks: Record<string, string> }> {
  const admin = adminClient();
  // The app creates the areas on the first visit, and the sidebar loads after the address changes
  let areaId = "";
  await expect
    .poll(async () => {
      const { data } = await admin.from("project_areas").select("id").eq("user_id", userId).eq("name", p.area ?? "Własne");
      return (areaId = data?.[0]?.id ?? "");
    }, { message: "The app did not create the areas" })
    .not.toBe("");
  const { data: project, error } = await admin
    .from("projects")
    .insert({
      user_id: userId,
      title: p.title,
      area_id: areaId,
      status: p.status ?? "wip",
      start_on: p.start ?? null,
      due_on: p.due ?? null,
      finished_on: p.finished ?? null,
      resumed_on: p.resumed ?? null,
      repo: p.repo ?? "",
      description: p.description ?? "",
      plan_hours: p.hours ?? 3,
      block_plan: p.series ?? null,
    })
    .select("id")
    .single();
  if (error || !project) throw new Error(`Could not seed the project: ${error?.message}`);
  const milestones = (p.milestones ?? []).map((m, position) => ({ id: crypto.randomUUID(), user_id: userId, project_id: project.id, name: m.name, start_on: m.from, end_on: m.to, position }));
  if (milestones.length > 0) {
    const { error: insertError } = await admin.from("project_milestones").insert(milestones);
    if (insertError) throw new Error(`Could not seed the milestones: ${insertError.message}`);
  }
  const tasks = (p.tasks ?? []).map((t) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    project_id: project.id,
    title: t.title,
    status: t.doneOn ? "done" : (t.status ?? "todo"),
    done_on: t.doneOn ?? null,
    due_on: t.due ?? null,
    priority: t.priority ?? "mid",
    milestone_id: t.milestone === undefined ? null : milestones[t.milestone].id,
  }));
  if (tasks.length > 0) {
    const { error: insertError } = await admin.from("project_tasks").insert(tasks);
    if (insertError) throw new Error(`Could not seed the tasks: ${insertError.message}`);
  }
  return { id: project.id, tasks: Object.fromEntries(tasks.map((t) => [t.title, t.id])) };
}

export async function seedProjectBlock(
  userId: string,
  projectId: string,
  origin: "series" | "project" | "calendar",
  block: Parameters<typeof seedBlock>[1],
  task?: { id: string; title: string },
): Promise<string> {
  const admin = adminClient();
  const id = await seedBlock(userId, block);
  const { error } = await admin.from("project_blocks").insert({ block_id: id, user_id: userId, project_id: projectId, origin });
  if (error) throw new Error(`Could not pin the block: ${error.message}`);
  if (task) {
    const { error: insertError } = await admin
      .from("tasks")
      .insert({ user_id: userId, title: task.title, block_id: id, occurrence_date: block.date, due_date: block.date, project_task_id: task.id });
    if (insertError) throw new Error(`Could not seed the block task: ${insertError.message}`);
  }
  return id;
}

// Whole rows of everything a project save touches: "Cofnij" must give back exactly the same, with versions
const TABLES = ["project_areas", "projects", "project_milestones", "project_tasks", "project_log", "project_blocks", "blocks", "block_exceptions", "block_statuses", "tasks"];
export async function projectsSnapshot(userId: string): Promise<Record<string, string[]>> {
  const rows = await Promise.all(
    TABLES.map(async (table) => {
      const { data, error } = await adminClient().from(table).select("*").eq("user_id", userId);
      if (error) throw new Error(`${table}: ${error.message}`);
      return [table, data.map((row) => JSON.stringify(row)).sort()] as const;
    }),
  );
  return Object.fromEntries(rows);
}

// The month the calendar opens on comes from the field's label, and without a date it is the current one
export async function pickDate(page: Page, field: Locator, date: string, today: string) {
  const shown = /(\d{2})\.(\d{2})\.(\d{4})/.exec((await field.getAttribute("aria-label")) ?? "");
  const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const months = monthIndex(date) - monthIndex(shown ? `${shown[3]}-${shown[2]}` : today);
  await field.click();
  const calendar = page.getByRole("dialog", { name: "Wybierz datę" });
  for (let i = 0; i < Math.abs(months); i++) await calendar.locator(months > 0 ? ".rdp-button_next" : ".rdp-button_previous").click();
  // The day's name ends with the full date; "1 grudnia" must not match "21 grudnia"
  await calendar.getByRole("button", { name: new RegExp(`(^|\\D)${Number(date.slice(8))} ${MONTHS_GENITIVE[Number(date.slice(5, 7)) - 1]}`) }).click();
  await expect(field).toHaveAccessibleName(new RegExp(`${date.slice(8)}\\.${date.slice(5, 7)}\\.${date.slice(0, 4)}$`));
  // Closing the calendar moves the focus back, which can disturb typing in the next field
  await expect(calendar).toBeHidden();
}
