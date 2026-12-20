import type { Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { seedBlock, waitForGrid } from "./helpers/calendar";
import { shiftDate } from "./helpers/habits";
import { noonTimeZone, seedProject } from "./helpers/projects";
import { expect, test } from "./helpers/test";

// Temporary: screenshots of the assistant for the comparison with the mockups (20.12). Not a test of looks.
test.describe("assistant: screenshots for the mockup comparison", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  test.use({ actionTimeout: 15_000 });

  const shot = async (page: Page, name: string, fullPage = false) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/assistant-screens/${name}.png`, fullPage });
  };
  const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość" });
  const ask = async (page: Page, text: string) => {
    await field(page).fill(text);
    await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  };
  const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
  const READ_CALENDAR = call("read", { module: "calendar" });

  async function account({ plan = "free", consent = true, modules = ["calendar", "habits"] } = {}) {
    const email = uniqueEmail("screens");
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    const admin = adminClient();
    // Noon in the profile's time zone, so the blocks of today are still ahead
    const { timezone, today } = noonTimeZone();
    expect((await admin.from("profiles").update({ plan, assistant_enabled: true, timezone, pending_pages: [] }).eq("user_id", userId)).error).toBeNull();
    if (consent) {
      const settings = await admin
        .from("assistant_settings")
        .insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 5, read_modules: modules, change_modules: ["calendar", "food"] });
      expect(settings.error).toBeNull();
    }
    const blocks = [["Trening siłowy", 0, 900], ["Spotkanie z promotorem", 0, 1050], ["Bieg regeneracyjny 6 km", 1, 420], ["Fryzjer", 2, 960], ["Nauka do kolokwium", 1, 1110]] as const;
    for (const [title, day, start] of blocks)
      await seedBlock(userId, { title, date: shiftDate(today, day), startMin: start, durationMin: 60 });
    for (const title of ["Sen a poranne treningi", "Wydatki na jedzenie", "Plan nauki na sesję"]) {
      const conversation = await admin.from("assistant_conversations").insert({ user_id: userId, title, sources: ["calendar"] }).select("id").single();
      const own = { user_id: userId, conversation_id: conversation.data!.id };
      await admin.from("assistant_messages").insert({ ...own, role: "user", text: title });
      await admin.from("assistant_messages").insert({ ...own, role: "assistant", text: "Czyli raczej pora snu niż sam bieg. Spróbujesz przez tydzień?" });
    }
    await logInViaForm(page_, email, password);
    await expect(page_).toHaveURL(/\/dzis$/);
    return { userId, admin, today };
  }
  let page_: Page;
  test.beforeEach(({ page }) => {
    page_ = page;
  });

  test("first run and an empty conversation", async ({ page }) => {
    await account({ consent: false });
    await page.goto("/rozmowy");
    await expect(page.getByText("Zanim zaczniemy")).toBeVisible();
    await shot(page, "01-start");
    await shot(page, "01-start-full", true);
  });

  test("empty, an answer with steps, the web off, an error", async ({ page }) => {
    await account();
    await page.goto("/rozmowy");
    await expect(field(page)).toBeVisible();
    await shot(page, "02-new");
    await ask(page, `Jak spałem w tym tygodniu? ${READ_CALENDAR} ${call("read", { module: "sleep" })}`);
    await expect(page.getByRole("button", { name: /^Użyto 2 źródeł danych/ })).toBeVisible({ timeout: 20_000 });
    await shot(page, "03-answer");
    await page.getByRole("button", { name: /^Użyto 2 źródeł danych/ }).click();
    await shot(page, "04-answer-steps-open");
    await ask(page, "[fail] Co dalej?");
    await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible({ timeout: 20_000 });
    await shot(page, "05-error");
  });

  test("change cards: done, waiting for a deletion, sources from the web", async ({ page }) => {
    const { userId, admin, today } = await account();
    await admin.from("assistant_settings").update({ web_search: true }).eq("user_id", userId);
    await page.goto("/rozmowy");
    const tomorrow = shiftDate(today, 1);
    await ask(page, `Przesuń bieg na jutro na 7:30 ${READ_CALENDAR} ${call("change", { changes: [{ kind: "move_block", id: "@Bieg", date: tomorrow, start: "07:30" }] })}`);
    await expect(page.getByRole("group", { name: "Blok przesunięty", exact: true })).toBeVisible({ timeout: 20_000 });
    await shot(page, "06-change-done");
    await ask(page, `Usuń fryzjera ${READ_CALENDAR} ${call("change", { changes: [{ kind: "delete_block", id: "@Fryzjer" }] })}`);
    await expect(page.getByRole("group", { name: "Usunąć blok?", exact: true })).toBeVisible({ timeout: 20_000 });
    await shot(page, "07-change-waiting");
    await ask(page, "Ile snu potrzebuje dorosły? [search ile snu potrzebuje dorosły]");
    await expect(page.getByRole("region", { name: "Znalezione strony" }).last()).toBeVisible({ timeout: 20_000 });
    await shot(page, "08-web-sources");
  });

  test("limits: questions and cost", async ({ page }) => {
    const { userId, admin } = await account();
    await admin.from("assistant_requests").insert(Array.from({ length: 30 }, () => ({ user_id: userId, kind: "question", status: "done" })));
    await page.goto("/rozmowy");
    await expect(page.getByText("Limit pytań na ten miesiąc wykorzystany")).toBeVisible();
    await shot(page, "09-limit");
    await page.getByRole("link", { name: /^Sen a poranne/ }).click();
    await shot(page, "09-limit-in-conversation");
  });

  test("a meal plan card", async ({ page }) => {
    const { userId, admin, today } = await account({ modules: ["food"] });
    await admin.from("profiles").update({ modules: ["odzywianie"] }).eq("user_id", userId);
    await page.goto("/rozmowy");
    const dishes = [
      { name: "Owsianka z bananem", items: [{ food: "płatki owsiane", grams: 80 }, { food: "banan", grams: 120 }] },
      { name: "Kurczak z ryżem", items: [{ food: "pierś z kurczaka", grams: 180 }, { food: "ryż biały", grams: 90 }] },
      { name: "Twarożek z pieczywem", items: [{ food: "twaróg półtłusty", grams: 150 }, { food: "chleb żytni", grams: 80 }] },
    ];
    const days = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      date: shiftDate(today, n),
      meals: [{ meal: "br", dish: "Owsianka z bananem", portions: 1 }, { meal: "lu", dish: "Kurczak z ryżem", portions: 1.5 }, { meal: "di", dish: "Twarożek z pieczywem", portions: 1 }],
    }));
    await ask(page, `Ułóż mi jadłospis na tydzień ${call("plan_meals", { dishes, days })}`);
    await expect(page.getByRole("group", { name: /^Jadłospis / })).toBeVisible({ timeout: 20_000 });
    await shot(page, "10-meal-plan");
    await shot(page, "10-meal-plan-full", true);
  });

  test("settings: Free and Ultra", async ({ page }) => {
    const { userId, admin } = await account();
    await page.goto("/ustawienia/asystent");
    await expect(page.getByTestId("assistant-limit-card")).toBeVisible();
    await shot(page, "11-settings-free", true);
    await admin.from("profiles").update({ plan: "ultra" }).eq("user_id", userId);
    await page.reload();
    await expect(page.getByTestId("assistant-limit-card")).toBeVisible();
    await shot(page, "12-settings-ultra", true);
  });

  // The ask mode on the screens
  const bubbleOf = (page: Page) => page.getByRole("dialog", { name: /^Pytanie o: / });
  async function openBubble(page: Page, place: ReturnType<Page["locator"]>, prefix: string) {
    const toggle = page.getByRole("switch", { name: /Zapytaj/ });
    // The header comes from the server before the page listens to keys
    await expect(async () => {
      if (!(await toggle.isChecked())) await page.keyboard.press("Control+j");
      await expect(toggle).toBeChecked({ timeout: 1000 });
    }).toPass();
    await expect(page.getByText("Kliknij to, o co chcesz zapytać")).toBeVisible();
    await place.hover();
    await shot(page, `${prefix}-hover`);
    await place.click();
    await expect(bubbleOf(page)).toBeVisible();
    return bubbleOf(page);
  }
  async function askInBubble(page: Page, bubble: ReturnType<Page["locator"]>, text: string) {
    await bubble.getByRole("textbox", { name: "Pytanie albo prośba" }).fill(text);
    await bubble.getByRole("button", { name: "Wyślij", exact: true }).click();
  }
  const block = (page: Page, title: string) => page.locator(`#tresc [data-ask="block"][data-ask-label="${title}"]`);

  async function bubbleScreens(page: Page, prefix: string, today: string) {
    const bubble = await openBubble(page, block(page, "Trening siłowy"), prefix);
    await shot(page, `${prefix}-empty`);
    await askInBubble(page, bubble, "Jak mi idą treningi?");
    await expect(bubble.getByRole("button", { name: /^Użyto 1 źródła danych/ })).toBeVisible({ timeout: 20_000 });
    await shot(page, `${prefix}-answer`);
    await askInBubble(page, bubble, `Przesuń na 19:00 ${READ_CALENDAR} ${call("change", { changes: [{ kind: "move_block", id: "@Trening siłowy", date: today, start: "19:00" }] })}`);
    await expect(bubble.getByRole("group", { name: "Blok przesunięty", exact: true })).toBeVisible({ timeout: 20_000 });
    // The page refreshed, so the pinned outline stands at the new hour
    await expect(block(page, "Trening siłowy")).toHaveAttribute("data-ask-detail", /19:00/, { timeout: 15_000 });
    await shot(page, `${prefix}-card`);
  }

  test("ask mode on the today screen", async ({ page }) => {
    const { today } = await account();
    await page.goto("/dzis");
    await bubbleScreens(page, "13-today", today);
  });

  test("ask mode in the calendar", async ({ page }) => {
    const { today } = await account();
    await page.goto(`/kalendarz?widok=tydzien&data=${today}`);
    await waitForGrid(page);
    await bubbleScreens(page, "14-calendar", today);
  });

  test("ask mode in projects", async ({ page }) => {
    const { userId, today } = await account({ modules: ["calendar", "projects"] });
    await seedProject(userId, { title: "Praca inżynierska", start: shiftDate(today, -20), due: shiftDate(today, 40), resumed: shiftDate(today, -20), tasks: [{ title: "Rozdział pierwszy", doneOn: shiftDate(today, -3) }, { title: "Rozdział drugi" }] });
    await seedProject(userId, { title: "Strona koła naukowego", status: "plan" });
    await page.goto("/projekty");
    // The row of the table, not the same name in the summary above it
    const place = page.locator('#tresc tr[data-ask="project"]').getByRole("link", { name: "Praca inżynierska" });
    await expect(place).toBeVisible();
    const bubble = await openBubble(page, place, "15-projects");
    await expect(page.getByRole("dialog", { name: "Pytanie o: Praca inżynierska" })).toBeVisible();
    await shot(page, "15-projects-empty");
    await askInBubble(page, bubble, "Czy zdążę z tym projektem?");
    await expect(bubble.getByRole("button", { name: /^Użyto 1 źródła danych/ })).toBeVisible({ timeout: 20_000 });
    await shot(page, "15-projects-answer");
  });

  test("ask mode with the limit used", async ({ page }) => {
    const { userId, admin } = await account();
    await admin.from("assistant_requests").insert(Array.from({ length: 30 }, () => ({ user_id: userId, kind: "question", status: "done" })));
    await page.goto("/dzis");
    const bubble = await openBubble(page, block(page, "Trening siłowy"), "16-limit");
    await expect(bubble.getByText("Limit pytań na ten miesiąc wykorzystany")).toBeVisible();
    await shot(page, "16-limit-in-bubble");
  });
});
