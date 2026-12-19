import type { Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { expect, test } from "./helpers/test";

test.describe("assistant: Rozmowy", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  // Free plan: the counter shows "/ 30". The plan and the switch are set before the first login, so the screen loads
  // with them.
  async function createAccount(info: { project: { name: string } }, { enabled = true, consent = false } = {}) {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    const admin = adminClient();
    const profile = await admin.from("profiles").update({ plan: "free", assistant_enabled: enabled }).eq("user_id", userId);
    expect(profile.error).toBeNull();
    if (consent) {
      const settings = await admin
        .from("assistant_settings")
        .insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 1, read_modules: ["calendar"] });
      expect(settings.error).toBeNull();
    }
    return { email, password, userId, admin };
  }

  async function signIn(page: Page, email: string, password: string) {
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
  }

  const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość" });

  async function ask(page: Page, text: string) {
    await field(page).fill(text);
    await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  }

  const notFound = (page: Page) => page.getByRole("heading", { name: "Tej strony nie ma" });

  test("an account without the assistant has no Rozmowy and gets the 404 screen", async ({ page }, info) => {
    const { email, password } = await createAccount(info, { enabled: false });
    await signIn(page, email, password);

    await expect(page.getByRole("navigation", { name: "Główna nawigacja", exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: "Rozmowy" })).toHaveCount(0);
    await page.goto("/rozmowy");
    await expect(notFound(page)).toBeVisible();
  });

  test("consent, a cited answer, a failed answer that is not counted, and deleting", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info);
    await signIn(page, email, password);
    await expect(page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: "Rozmowy" })).toBeVisible();

    // First run: nothing is chosen in advance
    await page.goto("/rozmowy");
    const calendarSwitch = page.getByRole("switch", { name: "Może czytać: Kalendarz i Dziś" });
    await expect(calendarSwitch).not.toBeChecked();
    await expect(page.getByRole("switch", { checked: true })).toHaveCount(0);
    await calendarSwitch.click();
    await page.getByRole("button", { name: "Zacznij", exact: true }).click();
    await expect(field(page)).toBeVisible();
    const settings = await admin.from("assistant_settings").select("read_modules").eq("user_id", userId);
    expect(settings.data).toEqual([{ read_modules: ["calendar"] }]);
    const consents = await admin.from("assistant_consents").select("id").eq("user_id", userId);
    expect(consents.data).toHaveLength(1);

    // A question: the mock answers with a citation of the calendar facts
    const question = "Ile bloków zrobiłem w tym tygodniu?";
    await ask(page, question);
    await expect(page).toHaveURL(/\/rozmowy\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    const conversationUrl = page.url();
    // The list preview repeats the texts, so they are read inside the conversation itself
    const chat = page.getByRole("region", { name: question });
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible({ timeout: 15_000 });
    await expect(chat.getByRole("button", { name: /^Kalendarz/ })).toBeVisible();
    await expect(page.getByText("1 / 30", { exact: true })).toBeVisible();

    await page.reload();
    await expect(chat.getByText(question, { exact: true }).last()).toBeVisible();
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible();
    await expect(chat.getByRole("button", { name: /^Kalendarz/ })).toBeVisible();
    await expect(page.getByText("1 / 30", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Ile bloków zrobiłem/ })).toBeVisible();

    // A provider error keeps the message, offers a retry and gives the request back
    await ask(page, "[błąd] Co dalej?");
    await expect(page.getByRole("alert").filter({ hasText: "Twoja wiadomość została" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "Twoja wiadomość została" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
    await expect(page.getByText("1 / 30", { exact: true })).toBeVisible();

    // Deleting asks first; the request stays counted
    await page.getByRole("button", { name: "Usuń rozmowę" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Usunąć rozmowę na zawsze?")).toBeVisible();
    await dialog.getByRole("button", { name: "Anuluj" }).click();
    await expect(dialog).toBeHidden();
    expect((await admin.from("assistant_conversations").select("id").eq("user_id", userId)).data).toHaveLength(1);

    await page.getByRole("button", { name: "Usuń rozmowę" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Usuń rozmowę" }).click();
    await expect(page.getByRole("link", { name: /^Ile bloków zrobiłem/ })).toHaveCount(0);
    await expect
      .poll(async () => (await admin.from("assistant_conversations").select("id").eq("user_id", userId)).data?.length)
      .toBe(0);
    const requests = await admin.from("assistant_requests").select("status").eq("user_id", userId).neq("status", "refunded");
    expect(requests.data).toEqual([{ status: "done" }]);

    // The deleted conversation is gone also for its own address
    await page.goto(conversationUrl);
    await expect(notFound(page)).toBeVisible();
  });

  test("a module switched off in the settings is not read any more, also in an old conversation", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    await signIn(page, email, password);
    await page.goto("/rozmowy");
    // A suggestion that comes with the calendar
    const question = "Jak minął mi tydzień?";
    await page.getByRole("button", { name: question }).click();
    const chat = page.getByRole("region", { name: question });
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible({ timeout: 15_000 });
    const conversationUrl = page.url();

    await page.getByRole("link", { name: "Ustawienia asystenta" }).click();
    await expect(page).toHaveURL(/\/ustawienia\/asystent$/);
    await page.getByRole("switch", { name: "Może czytać: Kalendarz i Dziś" }).click();
    await expect.poll(async () => (await admin.from("assistant_settings").select("read_modules").eq("user_id", userId)).data).toEqual([{ read_modules: [] }]);
    // The second change is written over the first one
    const sportSwitch = page.getByRole("switch", { name: "Może czytać: Sport" });
    await sportSwitch.click();
    await expect.poll(async () => (await admin.from("assistant_settings").select("read_modules").eq("user_id", userId)).data).toEqual([{ read_modules: ["sport"] }]);

    await page.goto(conversationUrl);
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible();
    await ask(page, "A teraz?");
    await expect(chat.getByText("To jest próbna odpowiedź bez żadnych danych.")).toBeVisible({ timeout: 15_000 });

    // A consent withdrawn in another window does not come back from a screen that still shows it
    await page.goto("/ustawienia/asystent");
    await expect(sportSwitch).toBeChecked();
    await admin.from("assistant_settings").update({ consented_at: null, read_modules: [] }).eq("user_id", userId);
    await sportSwitch.click();
    await expect(page.getByText("Zgody zmieniły się w innym oknie. Sprawdź i wybierz jeszcze raz.")).toBeVisible();
    expect((await admin.from("assistant_settings").select("consented_at, read_modules").eq("user_id", userId)).data).toEqual([{ consented_at: null, read_modules: [] }]);
  });

  test("the used limit turns the field off and offers the plans", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    const used = await admin.from("assistant_requests").insert(Array.from({ length: 30 }, () => ({ user_id: userId, kind: "question", status: "done" })));
    expect(used.error).toBeNull();
    await signIn(page, email, password);

    await page.goto("/rozmowy");
    await expect(page.getByText("Limit pytań na ten miesiąc wykorzystany")).toBeVisible();
    await expect(field(page)).toBeDisabled();
    await expect(page.getByRole("link", { name: "Porównaj plany" })).toBeVisible();
  });

  test("another account gets the 404 screen for a conversation that is not its own", async ({ page }, info) => {
    const owner = await createAccount(info, { consent: true });
    const created = await owner.admin
      .from("assistant_conversations")
      .insert({ user_id: owner.userId, title: "Cudza rozmowa", sources: ["calendar"] })
      .select("id")
      .single();
    expect(created.error).toBeNull();
    const visitor = await createAccount(info, { consent: true });
    await signIn(page, visitor.email, visitor.password);

    await page.goto(`/rozmowy/${created.data?.id}`);
    await expect(notFound(page)).toBeVisible();
    await expect(page.getByText("Cudza rozmowa")).toHaveCount(0);
  });
});
