import type { Page } from "@playwright/test";

import { adminClient } from "./helpers/account";
import { seedBlock } from "./helpers/calendar";
import { createNoonAccount } from "./helpers/projects";
import { expect, test } from "./helpers/test";

// Chromium gives a beep for a microphone and does not ask for it. The provider is replaced, so the text is always the same.
test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

test.describe("assistant: voice messages", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  // From voice/transcribe.ts
  const TRANSCRIPT = "Wczoraj na siłowni robiłem plecy. Podciąganie cztery serie po osiem.";

  const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość" });
  const microphone = (page: Page) => page.getByRole("button", { name: "Nagraj głosówkę" });
  const bar = (page: Page) => page.getByRole("group", { name: "Nagrywanie" });
  const done = (page: Page) => bar(page).getByRole("button", { name: "Gotowe" });

  async function openAccount(page: Page, projectName: string) {
    const { userId, today } = await createNoonAccount(page, projectName);
    const admin = adminClient();
    expect((await admin.from("profiles").update({ plan: "free", assistant_enabled: true }).eq("user_id", userId)).error).toBeNull();
    const settings = await admin.from("assistant_settings").insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 7, read_modules: ["calendar"] });
    expect(settings.error).toBeNull();
    const requests = async (kind: string) => {
      const { data, error } = await admin.from("assistant_requests").select("status, cost_usd").eq("user_id", userId).eq("kind", kind);
      expect(error).toBeNull();
      return data;
    };
    return { userId, today, requests };
  }

  // At least a second of sound
  async function record(page: Page) {
    await microphone(page).click();
    await expect(bar(page).getByText(/^0:(?!00)\d\d$/)).toBeVisible({ timeout: 15_000 });
  }

  test("a recording becomes text that can be corrected, and the sent message keeps its note", async ({ page }, info) => {
    const { requests } = await openAccount(page, info.project.name);
    await page.goto("/rozmowy");
    await record(page);
    await done(page).click();
    await expect(field(page)).toHaveValue(TRANSCRIPT, { timeout: 15_000 });
    const voice = await requests("voice");
    expect(voice).toEqual([{ status: "done", cost_usd: expect.any(Number) }]);
    expect(voice![0].cost_usd).toBeGreaterThan(0);
    // The text alone takes no question
    expect(await requests("question")).toEqual([]);

    const corrected = TRANSCRIPT.replace("plecy", "barki");
    await field(page).fill(corrected);
    await page.getByRole("button", { name: "Wyślij", exact: true }).click();
    const chat = page.getByRole("region", { name: "Wiadomości" });
    const message = chat.getByText(corrected);
    await expect(message).toContainText(/^Głosówka · 0:\d\d/);
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/rozmowy\/[0-9a-f-]{36}$/);
    await expect(page.getByText("1 / 10", { exact: true })).toBeVisible();

    await page.reload();
    await expect(message).toContainText(/^Głosówka · 0:\d\d/);
    await expect(page.getByText("1 / 10", { exact: true })).toBeVisible();
    await expect.poll(async () => (await requests("question"))?.map((r) => r.status)).toEqual(["done"]);
    expect(await requests("voice")).toHaveLength(1);
  });

  test("a cancelled recording leaves the typed text and is never sent", async ({ page }, info) => {
    const { requests } = await openAccount(page, info.project.name);
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/rozmowy/glosowka")) sent.push(request.url());
    });
    await page.goto("/rozmowy");
    await field(page).fill("Notatka z siłowni");
    await record(page);
    await bar(page).getByRole("button", { name: "Anuluj" }).click();
    await expect(field(page)).toHaveValue("Notatka z siłowni");
    await expect(microphone(page)).toBeEnabled();
    expect(sent).toEqual([]);
    expect(await requests("voice")).toEqual([]);
  });

  test("after a failure the same recording can be sent again", async ({ page }, info) => {
    const { requests } = await openAccount(page, info.project.name);
    await page.route("**/api/rozmowy/glosowka", (route) => route.fulfill({ status: 502, json: { code: "provider" } }), { times: 1 });
    await page.goto("/rozmowy");
    await record(page);
    await done(page).click();
    const error = page.getByRole("alert").filter({ hasText: "Nie udało się zamienić nagrania na tekst." });
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(field(page)).toHaveValue("");
    expect(await requests("voice")).toEqual([]);

    await error.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(field(page)).toHaveValue(TRANSCRIPT, { timeout: 15_000 });
    await expect(error).toBeHidden();
    expect(await requests("voice")).toHaveLength(1);
  });

  test("in the bubble of the ask mode a recording becomes the text of the question", async ({ page }, info) => {
    const { userId, today } = await openAccount(page, info.project.name);
    await seedBlock(userId, { title: "Fryzjer", date: today, startMin: 900 });
    await page.goto("/dzis");
    const toggle = page.getByRole("switch", { name: /Zapytaj/ });
    // The header comes from the server before the page listens to keys
    await expect(async () => {
      if (!(await toggle.isChecked())) await page.keyboard.press("Control+j");
      await expect(toggle).toBeChecked({ timeout: 1000 });
    }).toPass();
    await page.locator('#tresc [data-ask="block"][data-ask-label="Fryzjer"]').click();
    const bubble = page.getByRole("dialog", { name: "Pytanie o: Fryzjer" });
    await expect(bubble.getByRole("button", { name: "Wyślij", exact: true })).toBeVisible();
    await record(page);
    // Only the recording, not the bubble
    await page.keyboard.press("Escape");
    await expect(bar(page)).toBeHidden();
    await expect(bubble).toBeVisible();
    await record(page);
    await done(page).click();
    await expect(bubble.getByRole("textbox", { name: "Pytanie albo prośba" })).toHaveValue(TRANSCRIPT, { timeout: 15_000 });
    await bubble.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(bubble.getByText(TRANSCRIPT)).toContainText(/^Głosówka · 0:\d\d/);
  });
});
