import type { Page } from "@playwright/test";

import { adminClient } from "./helpers/account";
import { seedBlock, waitForGrid } from "./helpers/calendar";
import { createNoonAccount } from "./helpers/projects";
import { expect, test } from "./helpers/test";

// Accounts from createNoonAccount: it is noon in the profile's time zone, so 15:00 and 17:00 today are always ahead
test.describe("assistant: the ask mode", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
  const READ_CALENDAR = call("read", { module: "calendar" });
  const toggle = (page: Page) => page.getByRole("switch", { name: /Zapytaj/ });

  // The header comes from the server before the page listens to keys, so a press too early is pressed again
  async function switchOn(page: Page) {
    await expect(async () => {
      if (!(await toggle(page).isChecked())) await page.keyboard.press("Control+j");
      await expect(toggle(page)).toBeChecked({ timeout: 1000 });
    }).toPass();
  }

  async function openAccount(page: Page, projectName: string) {
    const { userId, today } = await createNoonAccount(page, projectName);
    const admin = adminClient();
    expect((await admin.from("profiles").update({ plan: "free", assistant_enabled: true }).eq("user_id", userId)).error).toBeNull();
    const settings = await admin
      .from("assistant_settings")
      .insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 5, read_modules: ["calendar"], change_modules: ["calendar"] });
    expect(settings.error).toBeNull();
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: today, startMin: 900 });
    return { userId, today, blockId };
  }

  // The place is clicked in the mode, the move asked in the bubble, carried out on the screen underneath and undone
  async function moveFromBubble(page: Page, today: string) {
    const block = page.locator('#tresc [data-ask="block"][data-ask-label="Fryzjer"]');
    await switchOn(page);
    await expect(page.getByText("Kliknij to, o co chcesz zapytać")).toBeVisible();
    await expect(block).toHaveAttribute("data-ask-detail", /15:00/);
    await block.click();

    const bubble = page.getByRole("dialog", { name: "Pytanie o: Fryzjer" });
    await expect(bubble).toBeVisible();
    const move = call("change", { changes: [{ kind: "move_block", id: "@Fryzjer", date: today, start: "17:00" }] });
    await bubble.getByRole("textbox", { name: "Pytanie albo prośba" }).fill(`Przesuń na 17:00 ${READ_CALENDAR} ${move}`);
    await bubble.getByRole("button", { name: "Wyślij", exact: true }).click();

    const moved = bubble.getByRole("group", { name: "Blok przesunięty", exact: true });
    await expect(moved.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 20_000 });
    // Without a reload
    await expect(block).toHaveAttribute("data-ask-detail", /17:00/, { timeout: 15_000 });

    await moved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(moved.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(block).toHaveAttribute("data-ask-detail", /15:00/, { timeout: 15_000 });
    return bubble;
  }

  test("in the calendar a block is moved from the bubble and back, and the conversation opens with the place", async ({ page }, info) => {
    const { today } = await openAccount(page, info.project.name);
    await page.goto(`/kalendarz?widok=tydzien&data=${today}`);
    await waitForGrid(page);
    const bubble = await moveFromBubble(page, today);

    await bubble.getByRole("link", { name: "Otwórz w Rozmowach" }).last().click();
    await expect(page).toHaveURL(/\/rozmowy\/[0-9a-f-]{36}$/);
    await expect(page.locator("#tresc").getByTitle(/15:00/).filter({ hasText: "Fryzjer" }).first()).toBeVisible();
    await expect(page.locator("#tresc").getByRole("group", { name: "Blok przesunięty", exact: true }).getByText("cofnięte", { exact: true })).toBeVisible();
  });

  test("on the today screen a row of the day is moved from the bubble and back", async ({ page }, info) => {
    const { today } = await openAccount(page, info.project.name);
    await page.goto("/dzis");
    await moveFromBubble(page, today);
    // Esc closes the bubble, then the mode
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Pytanie o: Fryzjer" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(toggle(page)).not.toBeChecked();
  });

  test("an account without the assistant has no ask switch and Ctrl J does nothing", async ({ page }, info) => {
    await createNoonAccount(page, info.project.name);
    await page.goto("/kalendarz");
    await waitForGrid(page);
    await expect(toggle(page)).toHaveCount(0);
    await page.keyboard.press("Control+j");
    await expect(page.getByText("Kliknij to, o co chcesz zapytać")).toHaveCount(0);
  });
});
