import type { Page } from "@playwright/test";

import { adminClient } from "./helpers/account";
import { shiftDate } from "./helpers/habits";
import { createNoonAccount } from "./helpers/projects";
import { expect, test } from "./helpers/test";

// Temporary: screenshots of voice messages for the comparison with the mockups (21.12). Not a test of looks.
test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

test.describe("assistant: screenshots of voice messages", () => {
  test.use({ actionTimeout: 15_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  const VOICE_ROUTE = "**/api/rozmowy/glosowka";
  const shot = async (page: Page, name: string) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/assistant-screens/${name}.png` });
  };
  const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość" });
  const bar = (page: Page) => page.getByRole("group", { name: "Nagrywanie" });
  const send = (page: Page) => page.getByRole("button", { name: "Wyślij", exact: true }).click();

  async function openChat(page: Page) {
    const { userId, today } = await createNoonAccount(page, "screens");
    const admin = adminClient();
    expect((await admin.from("profiles").update({ assistant_enabled: true }).eq("user_id", userId)).error).toBeNull();
    const modules = ["calendar", "sport"];
    const settings = await admin.from("assistant_settings").insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 6, read_modules: modules, change_modules: modules });
    expect(settings.error).toBeNull();
    await page.goto("/rozmowy");
    return today;
  }
  // Three seconds fill the whole wave
  async function record(page: Page) {
    await page.getByRole("button", { name: "Nagraj głosówkę" }).click();
    await expect(bar(page).getByText(/^0:0[3-9]$/)).toBeVisible({ timeout: 15_000 });
  }
  const finish = (page: Page) => bar(page).getByRole("button", { name: "Gotowe" }).click();

  test("from the recording to the sent message", async ({ page }) => {
    await openChat(page);
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(VOICE_ROUTE, async (route) => {
      await released;
      await route.continue();
    });
    await record(page);
    await shot(page, "voice-01-recording");
    await finish(page);
    await expect(bar(page).getByText("Zamieniam na tekst…")).toBeVisible();
    await shot(page, "voice-02-transcribing");
    release();
    await expect(field(page)).toHaveValue(/^Wczoraj na siłowni/, { timeout: 15_000 });
    await shot(page, "voice-03-text");
    await send(page);
    const chat = page.getByRole("region", { name: "Wiadomości" });
    await expect(chat.getByText(/^Głosówka · 0:/)).toBeVisible();
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible({ timeout: 15_000 });
    await shot(page, "voice-04-sent");
  });

  test("an error", async ({ page }) => {
    await openChat(page);
    await page.route(VOICE_ROUTE, (route) => route.fulfill({ status: 502, json: { code: "provider" } }));
    await record(page);
    await finish(page);
    await expect(page.getByRole("alert").filter({ hasText: "Nie udało się zamienić nagrania na tekst." })).toBeVisible({ timeout: 15_000 });
    await shot(page, "voice-05-error");
  });

  test("a workout card", async ({ page }) => {
    const today = await openChat(page);
    const input = {
      date: shiftDate(today, -1),
      exercises: [
        { name: "Podciąganie", sets: 4, reps: 8 },
        { name: "Wiosłowanie sztangą", each: [10, 10, 8].map((reps) => ({ reps, kg: 60 })) },
        { name: "Martwy ciąg rumuński", sets: 3, reps: 8, kg: 80 },
      ],
    };
    await field(page).fill(`[actions] ${JSON.stringify([{ action: "log_workout", input }])}`);
    await send(page);
    const card = page.getByRole("group", { name: "Trening zapisany", exact: true });
    await expect(card.getByRole("button", { name: "Cofnij", exact: true })).toBeVisible({ timeout: 20_000 });
    await shot(page, "voice-06-workout-card");
  });
});
