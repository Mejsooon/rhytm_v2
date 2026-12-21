import type { Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { seedBlock } from "./helpers/calendar";
import { seedHabit, shiftDate } from "./helpers/habits";
import { noonTimeZone } from "./helpers/projects";
import { expect, test } from "./helpers/test";

// Temporary, removed before the merge: screenshots of returns and memory for the comparison with the mockups CMChat,
// CMChatReview, CMChatEmpty, CMTodayAsk and CMSettingsAssistant (21.12). Not a test of looks. All data is made up.
test.describe("assistant: screenshots of returns and memory", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  test.use({ actionTimeout: 15_000 });
  test.describe.configure({ timeout: 180_000 });

  const shot = async (page: Page, name: string, fullPage = false) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/assistant-screens/${name}.png`, fullPage });
  };
  const thread = (page: Page) => page.getByRole("region", { name: "Wiadomości" });
  const returnCard = (page: Page) => page.locator("#tresc").getByRole("region", { name: /^Asystent · / });
  const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
  const AGREEMENT = "kładziesz się przed 23 w dni biegania";
  const details = (counts: [string, string][], rest: object = {}) => ({ citations: {}, counts, suggestions: [], unverified: [], ...rest });
  type Turn = { question: string; answer: string; details?: object };

  async function insert(table: string, row: Record<string, unknown>): Promise<string> {
    const { data, error } = await adminClient().from(table).insert(row).select("id").single();
    if (error) throw new Error(`${table}: ${error.message}`);
    return data.id;
  }

  async function openAccount(page: Page) {
    const email = uniqueEmail("screens");
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    const admin = adminClient();
    // Noon in the profile's time zone, so the blocks of today are still ahead
    const { timezone, today } = noonTimeZone();
    expect((await admin.from("profiles").update({ plan: "free", assistant_enabled: true, timezone, block_status_since: today, pending_pages: [] }).eq("user_id", userId)).error).toBeNull();
    const settings = await admin.from("assistant_settings").insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 6, read_modules: ["calendar", "projects", "sport", "habits"], change_modules: ["calendar", "habits"] });
    expect(settings.error).toBeNull();
    for (const [title, startMin] of [["Trening siłowy", 900], ["Spotkanie z promotorem", 1050], ["Czytanie", 1290]] as const) await seedBlock(userId, { title, date: today, startMin, durationMin: 60 });
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    // The ids of the answers, in order
    const seedConversation = async (title: string, sources: string[], turns: Turn[]) => {
      const id = await insert("assistant_conversations", { user_id: userId, title, sources });
      const own = { user_id: userId, conversation_id: id };
      const answers: string[] = [];
      for (const turn of turns) {
        await insert("assistant_messages", { ...own, role: "user", text: turn.question });
        answers.push(await insert("assistant_messages", { ...own, role: "assistant", text: turn.answer, sources, details: turn.details ?? details([]) }));
      }
      return { id, own, answers };
    };
    const seedDrones = () =>
      seedConversation("Drony: zdążę w terminie?", ["projects", "calendar"], [
        { question: "Zdążę w terminie?", answer: "Do terminu zostały 3 dni i 2 zadania. Przy obecnym tempie, jednym zadaniu tygodniowo, skończysz za dwa tygodnie.\n\nZanim coś policzę: co jest teraz trudniejsze, znaleźć czas czy ruszyć z implementacją?", details: details([["projects", "5 zadań"], ["calendar", "6 bloków"]]) },
        { question: "Czas, wieczorami nie mam siły", answer: "Dobrze, to brzmi jak sprawa czasu, nie motywacji. Twoje zrobione bloki kończą się zwykle przed 15:00.\n\nGdybyś miał na drony dwa poranki, środę i czwartek 8:00–10:00, zostawiłbyś w nich coś innego?", details: details([["calendar", "23 bloki"]]) },
        { question: "Czwartek ok, w środę rano robię rhytm", answer: "To czwartek 8:00–10:00. Jutro po wykładzie masz jeszcze wolne od 13:30 do 15:00.\n\nZapiszę to jako ustalenie. Za tydzień zapytam, jak poszło, i porównam z blokami.", details: details([["calendar", "9 bloków"]]) },
      ]);
    return { userId, admin, today, seedConversation, seedDrones };
  }

  test("a conversation with an agreement, the menu of the return, deleting", async ({ page }) => {
    const { today, seedConversation, seedDrones } = await openAccount(page);
    await seedConversation("Sen a poranne treningi", ["sleep", "sport"], [{ question: "Czy śpię lepiej, kiedy biegam rano?", answer: "Czyli raczej pora snu niż sam bieg." }]);
    const { id, own, answers } = await seedDrones();
    await insert("assistant_returns", { ...own, message_id: answers[2], kind: "agreement", text: "środa 13:30–15:00 i czwartek 8:00–10:00 na drony", due_on: shiftDate(today, 7) });
    await insert("assistant_memories", { ...own, message_id: answers[2], text: "W środy rano pracujesz nad rhytm" });
    await page.goto(`/rozmowy/${id}`);
    await expect(thread(page).getByRole("note")).toBeVisible();
    await expect(thread(page).getByRole("button", { name: /^Zapomnij: / })).toBeVisible();
    await shot(page, "20-chat-agreement");
    await page.getByRole("button", { name: /^Wrócę / }).click();
    await expect(page.getByRole("menu", { name: "Kiedy mam wrócić?" })).toBeVisible();
    await shot(page, "21-chat-return-menu");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.getByRole("button", { name: "Usuń rozmowę", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await shot(page, "22-chat-delete");
  });

  test("missing data, before and after the click", async ({ page }) => {
    const { today, seedConversation } = await openAccount(page);
    const need = { rows: [{ key: "nights", have: 3, need: 10 }, { key: "blocks", have: 6, need: 20 }], expectedOn: shiftDate(today, 7) };
    const { id } = await seedConversation("Najlepsza pora na pracę", ["calendar", "sleep"], [
      { question: "O której porze dnia pracuje mi się najlepiej?", answer: "Jeszcze tego nie wiem i nie chcę zgadywać. Do takiego wniosku potrzebuję więcej Twoich dni.\n\nOd razu mogę za to pomóc z planem albo coś zapisać.", details: details([], { need }) },
    ]);
    await page.goto(`/rozmowy/${id}`);
    const card = thread(page).getByRole("group", { name: "Czego mi brakuje" });
    await expect(card).toBeVisible();
    await shot(page, "23-need");
    await card.getByRole("button", { name: "Daj znać, gdy się uzbiera" }).click();
    await expect(card.getByText("dam znać", { exact: true })).toBeVisible();
    await shot(page, "24-need-waiting");
  });

  test("the today screen with a return", async ({ page }) => {
    const { userId, admin, today, seedConversation } = await openAccount(page);
    const { own } = await seedConversation("Sen a poranne treningi", ["sleep", "sport"], [{ question: "Czy śpię lepiej, kiedy biegam rano?", answer: "Na razie mało danych." }]);
    const card = {
      since: shiftDate(today, -4),
      lead: "Miałem sprawdzić sen w dni biegania po 3 nocach.",
      body: "Za każdym razem zasypiałeś przed 23:00 i spałeś średnio 7:35. Czyli raczej pora snu niż sam bieg.",
      question: "Spróbujesz przez tydzień kłaść się przed 23 także w dni bez biegania?",
      sources: ["sleep", "sport"],
    };
    await insert("assistant_returns", { ...own, kind: "agreement", text: AGREEMENT, due_on: today, state: "ready", card, days_shown: 1, last_shown_on: today });
    expect((await admin.from("assistant_settings").update({ last_card_on: today }).eq("user_id", userId)).error).toBeNull();
    await page.goto("/dzis");
    await expect(returnCard(page)).toBeVisible();
    await shot(page, "25-today-return", true);
  });

  test("the today screen with the card without a model", async ({ page }) => {
    const { userId, today, seedConversation } = await openAccount(page);
    const { own } = await seedConversation("Sen a poranne treningi", ["sleep", "sport"], [{ question: "Czy śpię lepiej, kiedy biegam rano?", answer: "Na razie mało danych." }]);
    await insert("assistant_returns", { ...own, kind: "agreement", text: AGREEMENT, due_on: today });
    // The preparation of today is used up
    await insert("assistant_requests", { user_id: userId, kind: "return", status: "done" });
    await page.goto("/dzis");
    await expect(returnCard(page).getByText("Jak poszło?")).toBeVisible({ timeout: 30_000 });
    await shot(page, "26-today-fallback");
  });

  test("the review of habits", async ({ page }) => {
    const { userId, admin, today } = await openAccount(page);
    for (const [name, done] of [["Suplementy", 29], ["Bez telefonu po 23:00", 17]] as const) {
      const habitId = await seedHabit(userId, { name, sinceDaysAgo: 60 });
      // The days with a check are the last ones before today
      const checks = Array.from({ length: done }, (_, i) => ({ habit_id: habitId, user_id: userId, date: shiftDate(today, -i - 1) }));
      expect((await admin.from("habit_checks").insert(checks)).error).toBeNull();
    }
    await page.goto("/dzis");
    await expect(returnCard(page)).toBeVisible({ timeout: 30_000 });
    await shot(page, "27-today-review");
    await returnCard(page).getByRole("link", { name: "Odpowiedz" }).click();
    const choice = thread(page).getByRole("group", { name: "Co robimy z tym nawykiem?" });
    await expect(choice.getByRole("button", { name: "Odłóż na miesiąc" })).toBeVisible();
    await shot(page, "28-review");
    await choice.getByRole("button", { name: "Odłóż na miesiąc" }).click();
    await expect(thread(page).getByRole("group", { name: "Nawyk wstrzymany" }).getByText("zrobione", { exact: true })).toBeVisible({ timeout: 20_000 });
    await shot(page, "29-review-put-off");
  });

  test("the settings with three memories", async ({ page }) => {
    const { today, seedConversation, seedDrones } = await openAccount(page);
    const sleep = await seedConversation("Sen a poranne treningi", ["sleep", "sport"], [{ question: "Czy śpię lepiej, kiedy biegam rano?", answer: "Na razie mało danych." }]);
    const drones = await seedDrones();
    const [running, evenings, wednesdays] = ["W dni z porannym biegiem kładziesz się przed 23:00", "Po 19:00 rzadko masz siłę na projekty", "W środy rano pracujesz nad rhytm"];
    await insert("assistant_memories", { ...sleep.own, text: running, created_at: `${shiftDate(today, -4)}T12:00:00Z` });
    await insert("assistant_memories", { ...drones.own, text: evenings });
    await insert("assistant_memories", { ...drones.own, text: wednesdays });
    await page.goto("/ustawienia/asystent");
    const card = page.getByTestId("assistant-memory-card");
    await expect(card.getByText("3 rzeczy", { exact: true })).toBeVisible();
    await shot(page, "30-settings", true);
    await card.getByRole("button", { name: `Zapomnij: ${running}` }).click();
    await expect(card.getByRole("button", { name: `Cofnij: ${running}` })).toBeVisible();
    await card.getByRole("button", { name: `Popraw: ${evenings}` }).click();
    await expect(card.getByRole("textbox", { name: "Popraw zapamiętaną rzecz" })).toBeVisible();
    await shot(page, "31-settings-memory-edited", true);
  });

  test("the bubble on the today screen with an agreement and a memory", async ({ page }) => {
    const { userId, admin, today } = await openAccount(page);
    await page.goto("/dzis");
    const toggle = page.getByRole("switch", { name: /Zapytaj/ });
    // The header comes from the server before the page listens to keys
    await expect(async () => {
      if (!(await toggle.isChecked())) await page.keyboard.press("Control+j");
      await expect(toggle).toBeChecked({ timeout: 1000 });
    }).toPass();
    await expect(page.getByText("Kliknij to, o co chcesz zapytać")).toBeVisible();
    await page.locator('#tresc [data-ask="block"][data-ask-label="Trening siłowy"]').click();
    const bubble = page.getByRole("dialog", { name: "Pytanie o: Trening siłowy" });
    const question = "Wieczorem nie mam siły na trening";
    await bubble.getByRole("textbox", { name: "Pytanie albo prośba" }).fill(`${question} ${call("set_return", { text: "treningi przed 17:00 do końca tygodnia", date: shiftDate(today, 7) })} ${call("remember", { text: "Wieczorem nie masz siły na trening", quote: question })}`);
    await bubble.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(bubble.getByRole("note")).toBeVisible({ timeout: 30_000 });
    await expect(bubble.getByRole("button", { name: /^Zapomnij: / })).toBeVisible();
    // Without the marks of the mock model. The bubble reads the conversation again when the window gets the focus.
    for (const [role, text] of [["user", question], ["assistant", "To przesuńmy treningi przed 17:00. Za tydzień zapytam, jak poszło, i porównam z blokami."]])
      expect((await admin.from("assistant_messages").update({ text }).eq("user_id", userId).eq("role", role)).error).toBeNull();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(bubble.getByText(/^To przesuńmy treningi/)).toBeVisible();
    await shot(page, "32-today-bubble");
  });
});
