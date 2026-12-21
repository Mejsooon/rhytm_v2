import type { Page } from "@playwright/test";

import { adminClient } from "./helpers/account";
import { createAccount, seedHabit, seedSleep, shiftDate, warsawToday } from "./helpers/habits";
import { expect, test } from "./helpers/test";

// An account prepares one return a day, so every scenario has its own. The model is replaced (simple/mock-model.ts).
test.describe("assistant: returns and memory", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  // Several answers one after another, and the card waits for a second without input
  test.describe.configure({ timeout: 180_000 });

  const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
  const thread = (page: Page) => page.getByRole("region", { name: "Wiadomości" });
  const dailyCard = (page: Page, name: RegExp | string) => page.locator("#tresc").getByRole("region", { name });
  const anyCard = (page: Page) => page.getByTestId("return-card");
  const PREPARED = { timeout: 30_000 };
  const ANSWERED = { timeout: 20_000 };

  async function openAccount(page: Page, info: { project: { name: string } }, { modules = ["calendar"], enabled = true } = {}) {
    const userId = await createAccount(page, info.project.name);
    const admin = adminClient();
    expect((await admin.from("profiles").update({ plan: "free", assistant_enabled: enabled }).eq("user_id", userId)).error).toBeNull();
    const settings = await admin.from("assistant_settings").insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 6, read_modules: modules, change_modules: modules });
    expect(settings.error).toBeNull();
    return { userId, admin, today: warsawToday() };
  }

  async function seedDueAgreement(userId: string, today: string) {
    const admin = adminClient();
    const conversation = await admin.from("assistant_conversations").insert({ user_id: userId, title: "Plan nauki" }).select("id").single();
    expect(conversation.error).toBeNull();
    const own = { user_id: userId, conversation_id: conversation.data!.id };
    expect((await admin.from("assistant_messages").insert({ ...own, role: "user", text: "Kiedy mam się uczyć?" })).error).toBeNull();
    expect((await admin.from("assistant_messages").insert({ ...own, role: "assistant", text: "W czwartek o 8:00." })).error).toBeNull();
    expect((await admin.from("assistant_returns").insert({ ...own, kind: "agreement", text: "nauka w czwartek o 8:00", due_on: today })).error).toBeNull();
    return conversation.data!.id as string;
  }

  async function ask(page: Page, text: string) {
    await page.getByRole("textbox", { name: "Wiadomość" }).fill(text);
    await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  }

  test("an agreement comes back on the today screen and the answer opens its conversation", async ({ page }, info) => {
    const { userId, admin, today } = await openAccount(page, info);
    const stateOf = async () => (await admin.from("assistant_returns").select("state").eq("user_id", userId)).data;
    await page.goto("/rozmowy");
    await ask(page, `Umówmy się na czwartek ${call("set_return", { text: "nauka w czwartek o 8:00", date: shiftDate(today, 7) })}`);
    await expect(thread(page).getByRole("note")).toHaveText(/Ustalenie\s+nauka w czwartek o 8:00/, ANSWERED);
    await expect(page.getByRole("button", { name: /^Wrócę / })).toBeVisible();
    const conversationUrl = page.url();
    const made = await admin.from("assistant_returns").update({ due_on: today }).eq("user_id", userId).select("kind, state");
    expect(made.data).toEqual([{ kind: "agreement", state: "waiting" }]);

    await page.goto("/dzis");
    const card = dailyCard(page, /^Asystent · wracam do ustalenia z /);
    await expect(card.getByText("Próbny powrót: dane są sprawdzone.")).toBeVisible(PREPARED);
    // The same card again, not another one
    await page.reload();
    await expect(card.getByText("Zostawiamy to tak na kolejny tydzień?")).toBeVisible();
    expect((await admin.from("assistant_requests").select("status").eq("user_id", userId).eq("kind", "return")).data).toEqual([{ status: "done" }]);

    await card.getByRole("link", { name: "Odpowiedz" }).click();
    await expect(page).toHaveURL(conversationUrl);
    await expect(thread(page).getByText("Zostawiamy to tak na kolejny tydzień?")).toBeVisible({ timeout: 15_000 });
    await expect.poll(stateOf).toEqual([{ state: "done" }]);
    // The conversation goes on after a message that the assistant started
    await ask(page, "Tak, zostawiamy");
    await expect(thread(page).getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible(ANSWERED);
    await page.goto("/dzis");
    await expect(page.getByTestId("web-today")).toBeVisible();
    await expect(anyCard(page)).toHaveCount(0);
  });

  test("a card put off is gone until the next day, and then comes without another preparation", async ({ page }, info) => {
    const { userId, admin, today } = await openAccount(page, info);
    await seedDueAgreement(userId, today);
    await page.goto("/dzis");
    const card = dailyCard(page, /^Asystent · wracam do ustalenia z /);
    await card.getByRole("button", { name: "Jutro", exact: true }).click(PREPARED);
    await expect(card).toHaveCount(0);
    await expect(page.getByText("Wrócę do tego jutro")).toBeVisible();
    expect((await admin.from("assistant_returns").select("state, due_on").eq("user_id", userId)).data).toEqual([{ state: "ready", due_on: shiftDate(today, 1) }]);
    await page.reload();
    await expect(page.getByTestId("web-today")).toBeVisible();
    await expect(anyCard(page)).toHaveCount(0);

    // The next day
    expect((await admin.from("assistant_settings").update({ last_card_on: shiftDate(today, -1) }).eq("user_id", userId)).error).toBeNull();
    expect((await admin.from("assistant_returns").update({ due_on: today }).eq("user_id", userId)).error).toBeNull();
    await page.reload();
    await expect(card.getByText("Próbny powrót: dane są sprawdzone.")).toBeVisible(PREPARED);
    expect((await admin.from("assistant_requests").select("id").eq("user_id", userId).eq("kind", "return")).data).toHaveLength(1);
  });

  test("what was remembered is forgotten in the conversation and in the settings", async ({ page }, info) => {
    const { userId, admin } = await openAccount(page, info);
    const stored = async () => (await admin.from("assistant_memories").select("text").eq("user_id", userId)).data?.map((row) => row.text);
    const [work, dog] = ["W środy rano pracuje nad projektem", "Ma psa"];
    await page.goto("/rozmowy");
    await ask(page, `W środy rano pracuję nad projektem i mam psa ${call("remember", { text: work, quote: "W środy rano pracuję" })} ${call("remember", { text: dog, quote: "i mam psa" })}`);
    await thread(page).getByRole("button", { name: `Zapomnij: ${dog}` }).click(ANSWERED);
    await expect(thread(page).getByText("Zapomniane", { exact: true })).toBeVisible();
    await expect.poll(stored).toEqual([work]);

    await page.goto("/ustawienia/asystent");
    const memories = page.getByTestId("assistant-memory-card");
    await expect(memories.getByText("1 rzecz", { exact: true })).toBeVisible();
    await memories.getByRole("button", { name: `Zapomnij: ${work}` }).click();
    await expect.poll(stored).toEqual([]);
    await memories.getByRole("button", { name: `Cofnij: ${work}` }).click();
    await expect.poll(stored).toEqual([work]);
    await memories.getByRole("button", { name: `Zapomnij: ${work}` }).click();
    await expect.poll(stored).toEqual([]);
    await page.reload();
    await expect(memories.getByText("nic nie pamiętam", { exact: true })).toBeVisible();
  });

  test("missing data is waited for, and the card comes once there is enough", async ({ page }, info) => {
    const { userId, admin } = await openAccount(page, info, { modules: ["habits"] });
    for (const daysAgo of [1, 2, 3]) await seedSleep(userId, daysAgo, "23:00", "07:00");
    await page.goto("/rozmowy");
    await ask(page, `Kiedy śpię najlepiej? ${call("missing_data", { needs: ["nights"] })}`);
    const need = thread(page).getByRole("group", { name: "Czego mi brakuje" });
    await expect(need.getByText("3 / 10", { exact: true })).toBeVisible(ANSWERED);
    await need.getByRole("button", { name: "Daj znać, gdy się uzbiera" }).click();
    await expect(need.getByText("dam znać", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Wrócę, gdy się uzbiera" })).toBeVisible();
    await expect.poll(async () => (await admin.from("assistant_returns").select("kind, needs, state").eq("user_id", userId)).data).toEqual([{ kind: "data", needs: ["nights"], state: "waiting" }]);

    for (const daysAgo of [4, 5, 6, 7, 8, 9, 10]) await seedSleep(userId, daysAgo, "23:00", "07:00");
    await page.goto("/dzis");
    await expect(dailyCard(page, "Asystent · uzbierało się").getByRole("link", { name: "Odpowiedz" })).toBeVisible(PREPARED);
  });

  test("the review puts a weak habit off for a month, and undoing brings it back", async ({ page }, info) => {
    const { userId, admin, today } = await openAccount(page, info, { modules: ["calendar", "habits"] });
    const habitId = await seedHabit(userId, { name: "Bez telefonu po 23:00", sinceDaysAgo: 60 });
    const checks = [2, 6, 11, 17, 23].map((daysAgo) => ({ habit_id: habitId, user_id: userId, date: shiftDate(today, -daysAgo) }));
    expect((await admin.from("habit_checks").insert(checks)).error).toBeNull();
    const pauses = async () => (await admin.from("habit_schedules").select("valid_from").eq("habit_id", habitId).eq("schedule_type", "paused")).data?.length;
    const resumeOn = async () => (await admin.from("assistant_habit_reviews").select("resume_on").eq("habit_id", habitId).single()).data?.resume_on;

    await page.goto("/dzis");
    const card = dailyCard(page, "Asystent · przegląd nawyków");
    await expect(card.getByText(/Najsłabiej idzie „Bez telefonu po 23:00”: 5 z 30 dni/)).toBeVisible(PREPARED);
    await card.getByRole("link", { name: "Odpowiedz" }).click();
    await expect(page).toHaveURL(/\/rozmowy\/[0-9a-f-]{36}$/);
    const choice = thread(page).getByRole("group", { name: "Co robimy z tym nawykiem?" });
    await choice.getByRole("button", { name: "Odłóż na miesiąc" }).click({ timeout: 15_000 });
    const paused = thread(page).getByRole("group", { name: "Nawyk wstrzymany" });
    await expect(paused.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(choice.getByText("wybrane", { exact: true })).toBeVisible();
    expect(await pauses()).toBe(1);
    expect(await resumeOn() > shiftDate(today, 27)).toBe(true);

    await paused.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(paused.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await pauses()).toBe(0);
    expect(await resumeOn()).toBeNull();
  });

  test("an account without the assistant has no card, also when asked for directly", async ({ page }, info) => {
    const { userId, admin, today } = await openAccount(page, info, { enabled: false });
    await seedDueAgreement(userId, today);
    await page.goto("/dzis");
    await expect(page.getByTestId("web-today")).toBeVisible();
    const reply = await page.request.post("/api/rozmowy/powrot", { data: {} });
    expect(await reply.json()).toEqual({ card: null });
    await page.reload();
    await expect(page.getByTestId("web-today")).toBeVisible();
    await expect(anyCard(page)).toHaveCount(0);
    expect((await admin.from("assistant_returns").select("state").eq("user_id", userId)).data).toEqual([{ state: "waiting" }]);
  });
});
