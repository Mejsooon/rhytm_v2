import { expect, type Locator, type Page } from "@playwright/test";

import { buildTemplateBlocks, type TemplateKey } from "../../src/features/pages/templates";
import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./account";

// With no pages waiting to be created (pending_pages = []), the sidebar is deterministic: loadPages creates no pages
// from onboarding
export async function createPagesAccount(
  page: Page,
  projectName: string,
): Promise<string> {
  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password);
  const { error } = await adminClient()
    .from("profiles")
    .update({ pending_pages: [] })
    .eq("user_id", userId);
  if (error)
    throw new Error(`Could not clear pending_pages: ${error.message}`);
  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/dzis$/);
  return userId;
}

// A click before hydration is lost: wait until React takes the element over
export async function waitForHydration(element: Locator): Promise<void> {
  await expect.poll(() => element.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps")))).toBe(true);
}

export async function openPage(page: Page, id: string, title: string): Promise<void> {
  await page.goto(`/strony/${id}`);
  await waitForPage(page, title);
}
export async function waitForPage(page: Page, title: string): Promise<void> {
  await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
  // The editor is created in the browser, and the database block with it
  await waitForHydration(page.getByRole("button", { name: "Filtr", exact: true }).first());
}

// The page text and title are in the database. The label changes the moment typing starts, so waiting for it to come
// back is enough.
export async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByRole("status").filter({ hasText: /^Zapisano$/ })).toBeVisible({ timeout: 15_000 });
}
export const pageContent = (page: Page): Locator => page.getByRole("textbox", { name: "Treść strony", exact: true });

// "+" next to the "Strony" group creates an empty page at once, with the cursor in the title
export async function createPage(page: Page, title: string): Promise<string> {
  const plus = page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("button", { name: "Nowa strona" });
  await waitForHydration(plus);
  const before = page.url();
  await plus.click();
  await expect(page).toHaveURL((url) => /\/strony\/[0-9a-f-]{36}$/.test(url.href) && url.href !== before);
  const field = page.getByRole("textbox", { name: "Tytuł strony" });
  await expect(field).toBeFocused();
  await expect(pageContent(page)).toBeVisible();
  await field.fill(title);
  await expectSaved(page);
  return page.url().split("/").at(-1)!;
}

export async function seedFromTemplate(page: Page, userId: string, template: "plugins" | "shop" | "people", title: string, rows: Record<string, unknown>[] = []): Promise<string> {
  const id = await seedPage(userId, template, title);
  await seedTables(userId, id, template);
  if (rows.length > 0) await seedRows(userId, id, rows);
  await openPage(page, id, title);
  return id;
}

// "Książki" page with the fields of the former Books. Its kind is "websites" (former catalog), because the app no
// longer shows "books" pages (books are in Learn).
export async function openBooksPage(page: Page, userId: string): Promise<void> {
  const id = await seedPage(userId, "websites", "Książki", "lucide:book-open");
  await seedTables(userId, id, "books");
  await openPage(page, id, "Książki");
}

// The first visit to /pieniadze/subskrypcje creates the system page from a template
export async function openSubscriptions(page: Page): Promise<void> {
  await page.goto("/pieniadze/subskrypcje");
  // The web has the title in the header bar too, so take the first one
  await expect(page.getByRole("heading", { name: "Subskrypcje", level: 1 }).filter({ visible: true }).first()).toBeVisible();
}

export async function subscriptionsPageId(userId: string): Promise<string> {
  const { data, error } = await adminClient()
    .from("pages")
    .select("id")
    .eq("user_id", userId)
    .eq("template_key", "subscriptions")
    .eq("is_system", true)
    .single();
  if (error || !data) throw new Error(`No system page for subscriptions: ${error?.message}`);
  return data.id;
}

// Page without blocks (for example for the plan limit). The former kinds books, projects and websites can have only one
// live page per account and do not count towards the limit.
export async function seedPage(
  userId: string,
  templateKey: TemplateKey | null,
  title = "",
  icon = "",
): Promise<string> {
  const { data, error } = await adminClient()
    .from("pages")
    .insert({ user_id: userId, title, icon, template_key: templateKey })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Could not seed the page: ${error?.message}`);
  return data.id as string;
}

// Template table as in create_page
export async function seedTables(userId: string, pageId: string, template: TemplateKey): Promise<void> {
  const admin = adminClient();
  for (const block of buildTemplateBlocks(template, () => crypto.randomUUID())) {
    const { error: blockError } = await admin
      .from("page_blocks")
      .insert({ id: block.id, page_id: pageId, user_id: userId, type: block.type, content: block.content });
    if (blockError) throw new Error(`Could not seed the table: ${blockError.message}`);
    const { error: fieldsError } = await admin
      .from("page_fields")
      .insert(block.fields.map((f, i) => ({ ...f, block_id: block.id, user_id: userId, position: i })));
    if (fieldsError) throw new Error(`Could not seed the fields: ${fieldsError.message}`);
  }
}

// Values are given by field name, and for select and status fields by option label. Returns row ids; parentId makes the
// rows subrows.
export async function seedRows(
  userId: string,
  pageId: string,
  rows: Record<string, unknown>[],
  parentId: string | null = null,
): Promise<string[]> {
  const admin = adminClient();
  const { data: block, error: blockError } = await admin
    .from("page_blocks")
    .select("id")
    .eq("page_id", pageId)
    .eq("type", "table")
    .single();
  if (blockError || !block)
    throw new Error(`No table block: ${blockError?.message}`);
  const { data: fields, error: fieldsError } = await admin
    .from("page_fields")
    .select("id, name, type, config")
    .eq("block_id", block.id);
  if (fieldsError || !fields) throw new Error(`No fields: ${fieldsError?.message}`);
  const ids = rows.map(() => crypto.randomUUID());
  const { error } = await admin.from("page_rows").insert(
    rows.map((row, i) => {
      const values: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(row)) {
        const field = fields.find((f) => f.name === name);
        if (!field) throw new Error(`No field ${name}`);
        const options = (field.config?.options ?? []) as { id: string; label: string }[];
        values[field.id] =
          (field.type === "select" || field.type === "status") && typeof value === "string"
            ? options.find((o) => o.label === value)?.id ?? null
            : value;
      }
      // The admin API has no auth.uid(), so user_id is given explicitly (NOT NULL column)
      return { id: ids[i], user_id: userId, block_id: block.id, parent_id: parentId, position: i, values };
    }),
  );
  if (error) throw new Error(`Could not seed the rows: ${error.message}`);
  return ids;
}

// The row of this item in the trash table
export const trashRow = (page: Page, name: string) =>
  page.getByRole("main").getByRole("row").filter({ has: page.getByRole("button", { name: `Przywróć: ${name}`, exact: true }) });
