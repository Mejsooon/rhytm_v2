import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { warsawToday } from "./helpers/habits";

// Next keeps previous routes in the DOM (hidden), so locators are narrowed to visible elements
const visible = (l: Locator) => l.locator("visible=true");
const button = (page: Page, name: string | RegExp) => visible(page.getByRole("button", { name }));

// Free account before onboarding, without modules (as after registration)
async function createFreeAccount(page: Page, projectName: string) {
  const email = uniqueEmail(projectName);
  const password = randomPassword();
  const userId = await createConfirmedUser(email, password, false);
  const { error } = await adminClient().from("profiles").update({ plan: "free", modules: [] }).eq("user_id", userId);
  if (error) throw new Error(error.message);
  await logInViaForm(page, email, password);
  await expect(page).toHaveURL(/\/onboarding\/1$/);
  // The browser sees 10:00, so step 2 lays out today regardless of the time of the run. Only after signing in, because
  // Turnstile gives no token with a stopped clock.
  await page.clock.setFixedTime(new Date(`${warsawToday()}T09:00:00Z`));
  await page.reload();
  return userId;
}

test.describe("onboarding", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  test.use({ timezoneId: "Europe/Warsaw" });

  test("3 steps: goals, blocks, a habit and Today with the day laid out", async ({ page }, info) => {
    const userId = await createFreeAccount(page, info.project.name);
    const admin = adminClient();

    // Step 1: without a goal "Dalej" says what is missing; a fourth module cannot be selected in the Free plan
    await visible(page.getByLabel("Mów mi")).fill("Mejson");
    // Playwright does not click a button with aria-disabled, so press Enter in the field
    await visible(page.getByLabel("Mów mi")).press("Enter");
    await expect(page.getByText("Wybierz co najmniej jedną rzecz.")).toBeVisible();
    for (const goal of ["Regularnie trenować", "Uczyć się i więcej czytać", "Kończyć swoje projekty", "Pilnować wydatków"])
      await page.getByRole("checkbox", { name: goal }).click();
    await page.getByRole("checkbox", { name: "Jeść lepiej" }).click();
    await expect(page.getByRole("checkbox", { name: "Jeść lepiej" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Plan Free ma 3 moduły do wyboru.")).toBeVisible();
    await button(page, "Siłownia").click();
    await button(page, /^Dalej/).click();

    // Step 2 appears at once, and step 1 is saved in the background
    await expect(page).toHaveURL(/\/onboarding\/2$/);
    await expect
      .poll(async () => (await admin.from("profiles").select("goals, modules, onboarding_step").eq("user_id", userId).single()).data)
      .toEqual({ goals: ["train", "learn", "proj", "money"], modules: ["pieniadze", "nauka", "projekty"], onboarding_step: 2 });

    // A click inserts into the nearest free place, a custom block at its time
    await button(page, /^Siłownia/).click();
    await page.getByLabel("Własny blok: godzina i nazwa").fill("12:00 obiad");
    await page.getByLabel("Własny blok: godzina i nazwa").press("Enter");
    await expect(page.getByRole("group", { name: /^Obiad, 12:00–13:00/ })).toBeVisible();
    // Dragging from the list to the axis
    const axis = (await page.getByRole("group", { name: "Oś dnia" }).boundingBox())!;
    const projectCard = (await button(page, /^Mój projekt/).boundingBox())!;
    await page.mouse.move(projectCard.x + 40, projectCard.y + 18);
    await page.mouse.down();
    await page.mouse.move(axis.x + 150, axis.y + 8 * 32 + 24, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByRole("group", { name: /^Mój projekt, 15:/ })).toBeVisible();
    await button(page, /^Dalej/).click();

    // A reload remembers the blocks, and going back and pressing "Dalej" again does not double them
    await expect(page).toHaveURL(/\/onboarding\/3$/);
    const countBlocks = async () => (await admin.from("blocks").select("id").eq("user_id", userId)).data?.length;
    await expect.poll(countBlocks).toBe(3);
    await expect
      .poll(async () => (await admin.from("profiles").select("onboarding_step").eq("user_id", userId).single()).data?.onboarding_step)
      .toBe(3);
    await page.reload();
    await button(page, "Wstecz").click();
    await expect(page.getByRole("group", { name: /^Obiad, 12:00–13:00/ })).toBeVisible();
    await button(page, /^Dalej/).click();
    await page.getByRole("radio", { name: "Czytanie 20 min" }).click();
    await page.getByRole("radio", { name: "po: Siłownia" }).click();
    await expect(page.getByText("Codziennie zaraz po bloku „Siłownia”: Czytanie 20 min.")).toBeVisible();
    await button(page, /^Zacznij dzień/).click();

    // Today: the plan is in place, the sidebar has only the chosen modules, the list of steps only what is still
    // missing
    await expect(page).toHaveURL(/\/dzis$/);
    expect(await countBlocks()).toBe(3);
    const sidebar = page.getByRole("navigation", { name: "Główna nawigacja" });
    await expect(sidebar.getByRole("link", { name: /^Nauka/ })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: /^Odżywianie/ })).toHaveCount(0);
    const steps = visible(page.getByRole("region", { name: "Pierwsze kroki" }));
    await expect(steps.getByText("Zapisz pierwszą noc")).toBeVisible();
    await expect(steps.getByText("Utwórz pierwszy nawyk")).toHaveCount(0);

    const { data: habits } = await admin.from("habits").select("name, remind_at").eq("user_id", userId);
    expect(habits).toEqual([{ name: "Czytanie 20 min", remind_at: "19:00:00" }]);

    await page.goto("/onboarding/2");
    await expect(page).toHaveURL(/\/dzis$/);
  });

  test("modules: limit of 3 in the Free plan, removing one from the account and adding another", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    await adminClient().from("profiles").update({ plan: "free", modules: ["pieniadze", "nauka", "projekty"] }).eq("user_id", userId);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    const sidebar = page.getByRole("navigation", { name: "Główna nawigacja" });

    await sidebar.getByRole("button", { name: "Dodaj moduł" }).click();
    await page.getByRole("menuitem", { name: /Podróże/ }).click();
    await expect(page.getByRole("dialog", { name: "Masz już 3 z 3 modułów" })).toBeVisible();
    await page.getByRole("button", { name: "Nie teraz" }).click();

    await sidebar.getByRole("link", { name: /^Projekty/ }).hover();
    await sidebar.getByRole("button", { name: "Menu modułu Projekty" }).click();
    await page.getByRole("menuitem", { name: "Usuń z konta…" }).click();
    await page.getByRole("button", { name: "Usuń z konta", exact: true }).click();
    // An open dialog hides the sidebar from getByRole, so the link would count as gone before the removal
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole("link", { name: /^Projekty/ })).toHaveCount(0);

    await sidebar.getByRole("button", { name: "Dodaj moduł" }).click();
    await page.getByRole("menuitem", { name: /Podróże/ }).click();
    await expect(page).toHaveURL(/\/podroze$/);
    await expect(sidebar.getByRole("link", { name: /^Podróże/ })).toBeVisible();

    // The address of a removed module does not show its screen
    await page.goto("/projekty");
    await expect(page.getByRole("heading", { name: "Modułu „Projekty” nie ma na Twoim koncie" })).toBeVisible();
  });
});
