import type { Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { seedBlock, seedTask } from "./helpers/calendar";
import { createAccount as createSignedInAccount, shiftDate, warsawToday } from "./helpers/habits";
import { seedProject } from "./helpers/projects";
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
        .insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 5, read_modules: ["calendar"] });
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

  test("consent, an answer, a failed answer that is not counted, and deleting", async ({ page }, info) => {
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

    // A question: the model reads the calendar, which nobody attached
    await expect(page.getByText("Dane: dobierane automatycznie")).toBeVisible();
    const question = "Ile bloków zrobiłem w tym tygodniu?";
    await ask(page, question);
    await expect(page).toHaveURL(/\/rozmowy\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    const conversationUrl = page.url();
    expect((await admin.from("assistant_conversations").select("sources").eq("user_id", userId)).data).toEqual([{ sources: [] }]);
    // The list preview repeats the texts, so they are read inside the conversation itself
    const chat = page.getByRole("region", { name: question });
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible({ timeout: 15_000 });
    await expect(chat.getByRole("button", { name: /^Sprawdzono 1 rzecz/ })).toBeVisible();
    await expect(page.getByText("1 / 30", { exact: true })).toBeVisible();

    await page.reload();
    await expect(chat.getByText(question, { exact: true }).last()).toBeVisible();
    await expect(chat.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible();
    await expect(chat.getByRole("button", { name: /^Sprawdzono 1 rzecz/ })).toBeVisible();
    await expect(page.getByText("1 / 30", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Ile bloków zrobiłem/ })).toBeVisible();

    // A provider error keeps the message, offers a retry and gives the request back
    await ask(page, "[fail] Co dalej?");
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
    const requests = await admin.from("assistant_requests").select("status, cost_usd").eq("user_id", userId).neq("status", "refunded");
    expect(requests.data).toEqual([{ status: "done", cost_usd: expect.any(Number) }]);
    expect(requests.data![0].cost_usd).toBeGreaterThan(0);

    // The deleted conversation is gone also for its own address
    await page.goto(conversationUrl);
    await expect(notFound(page)).toBeVisible();
  });

  // What the mock model is told to do, see simple/mock-model.ts
  const call = (tool: string, input: object) => `[call ${tool} ${JSON.stringify(input)}]`;
  const READ_CALENDAR = call("read", { module: "calendar" });

  test("an answer reads two modules and keeps its steps", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    expect((await admin.from("assistant_settings").update({ read_modules: ["calendar", "habits"] }).eq("user_id", userId)).error).toBeNull();
    await signIn(page, email, password);
    await page.goto("/rozmowy");
    // The mock waits between the steps, so every line that the screen showed is written down
    await page.evaluate(() => {
      const shown: string[] = [];
      Object.assign(window, { shownSteps: shown });
      new MutationObserver(() => {
        for (const li of document.querySelectorAll('ul[aria-label="Co robi asystent"]:not([aria-hidden]) li')) if (!shown.includes(li.textContent!)) shown.push(li.textContent!);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await ask(page, `Jak spałem? ${READ_CALENDAR} ${call("read", { module: "sleep" })}`);
    const chat = page.getByRole("region", { name: "Wiadomości" });
    await expect(chat.getByText(/Za mało danych do wniosku/).first()).toBeVisible({ timeout: 15_000 });
    // Seen while it worked, folded into one row with the sources when the text came
    const row = chat.getByRole("button", { name: /^Sprawdzono 2 rzeczy · \d+ s$/ });
    await expect(row).toHaveAttribute("aria-expanded", "false", { timeout: 15_000 });
    await expect(chat.getByRole("list", { name: "Co robi asystent" })).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { shownSteps: string[] }).shownSteps)).toEqual(expect.arrayContaining(["Sprawdzam Twój kalendarz", "Sprawdzam Twój sen"]));

    const answer = (await admin.from("assistant_messages").select("sources, details").eq("user_id", userId).eq("role", "assistant").single()).data!;
    expect([...answer.sources].sort()).toEqual(["calendar", "sleep"]);
    const { steps } = answer.details as { steps: { text: string; seconds: number }[] };
    expect(steps.map((step) => step.text)).toEqual(["Zastanawiam się, czego potrzebuję", "Sprawdzam Twój kalendarz", "Łączę to w całość", "Sprawdzam Twój sen", "Łączę to w całość"]);

    await page.reload();
    await row.click();
    const done = chat.getByRole("list", { name: "Co było sprawdzane" });
    await expect(done.getByText("Sprawdzam Twój sen")).toBeVisible();
    await expect(done.getByRole("listitem")).toHaveCount(5);
    await expect(chat.getByText("Użyto 2 źródeł danych")).toBeVisible();
  });

  test("a module switched off in the settings is not read any more, also in an old conversation", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    await signIn(page, email, password);
    await page.goto("/rozmowy");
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
    // It is not read: the answer says why and leads to the settings
    await ask(page, "A teraz?");
    await expect(chat.getByText("To jest próbna odpowiedź bez żadnych danych. Kalendarz: wyłączone w Ustawieniach asystenta.")).toBeVisible({ timeout: 15_000 });
    await expect(chat.getByRole("link", { name: "Otwórz Ustawienia" }).last()).toBeVisible();
    // The text is on the screen before the row is saved
    const last = async () => (await admin.from("assistant_messages").select("status, sources, details").eq("user_id", userId).eq("role", "assistant").order("seq", { ascending: false }).limit(1).single()).data;
    await expect.poll(async () => (await last())?.status, { timeout: 15_000 }).toBe("done");
    const answer = (await last())!;
    expect(answer.sources).not.toContain("calendar");
    expect((answer.details as { counts: [string, string][] }).counts.map(([source]) => source)).not.toContain("calendar");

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

  test("the used cost of the month does the same with questions still left, and the server refuses too", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    await signIn(page, email, password);
    await page.goto("/rozmowy");
    await expect(field(page)).toBeEnabled();
    // Reached in another window
    expect((await admin.from("assistant_requests").insert({ user_id: userId, kind: "question", status: "refunded", cost_usd: 3.001 })).error).toBeNull();
    await ask(page, "Co mam jutro?");
    await expect(page.getByText("Limit zużycia na ten miesiąc wykorzystany")).toBeVisible({ timeout: 15_000 });
    await expect(field(page)).toBeDisabled();
    await expect(field(page)).toHaveValue("Co mam jutro?");
    expect((await admin.from("assistant_messages").select("id").eq("user_id", userId)).data).toEqual([]);
    await page.goto("/ustawienia/asystent");
    await expect(page.getByTestId("assistant-limit-card").getByText("/ 3 USD zużycia w tym miesiącu")).toBeVisible();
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

  // Changes of the plan. The mock only names the change; what happens next is decided by the real code.
  async function openPlan(page: Page, info: { project: { name: string } }, changeModules = ["calendar"]) {
    const userId = await createSignedInAccount(page, info.project.name);
    const admin = adminClient();
    const profile = await admin.from("profiles").update({ plan: "free", assistant_enabled: true }).eq("user_id", userId);
    expect(profile.error).toBeNull();
    const settings = await admin
      .from("assistant_settings")
      .insert({ user_id: userId, consented_at: new Date().toISOString(), consent_version: 5, read_modules: ["calendar"], change_modules: changeModules });
    expect(settings.error).toBeNull();
    const conversation = await admin.from("assistant_conversations").insert({ user_id: userId, title: "Mój plan", sources: ["calendar"] }).select("id").single();
    expect(conversation.error).toBeNull();
    const today = warsawToday();
    return { userId, admin, tomorrow: shiftDate(today, 1), dayAfter: shiftDate(today, 2), url: `/rozmowy/${conversation.data!.id}` };
  }
  const startOf = async (blockId: string) => (await adminClient().from("blocks").select("start_local").eq("id", blockId).single()).data?.start_local;
  const card = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
  const change = (input: object) => `${READ_CALENDAR} ${call("change", { changes: [input] })}`;
  const moveHairdresser = (date: string, start: string, more: object = {}) => change({ kind: "move_block", id: "@Fryzjer", date, start, ...more });
  // A card under an answer from before the simple agent, as it is in the database
  async function seedOldCard(userId: string, cardJson: { text: string } & Record<string, unknown>, shown: object, kind: string, ops: object[]) {
    const admin = adminClient();
    const conversation = (await admin.from("assistant_conversations").select("id").eq("user_id", userId).single()).data!.id;
    const [id, messageId] = [crypto.randomUUID(), crypto.randomUUID()];
    const own = { user_id: userId, conversation_id: conversation };
    const details = { citations: {}, counts: [], suggestions: [], unverified: [], change: { id, card: shown } };
    expect((await admin.from("assistant_messages").insert({ ...own, role: "user", text: "Dawne pytanie" })).error).toBeNull();
    expect((await admin.from("assistant_messages").insert({ ...own, id: messageId, role: "assistant", text: "Dawna odpowiedź.", details })).error).toBeNull();
    expect((await admin.from("assistant_changes").insert({ ...own, id, message_id: messageId, kind, state: "open", card: cardJson, ops })).error).toBeNull();
  }

  test("a requested move is carried out, undone and brought back, also from the settings", async ({ page }, info) => {
    const { userId, tomorrow, dayAfter, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: dayAfter, startMin: 600 });
    const [before, after] = [`${dayAfter}T10:00:00`, `${tomorrow}T12:00:00`];
    await page.goto(url);
    await ask(page, `Przesuń fryzjera ${moveHairdresser(tomorrow, "12:00")}`);
    const moved = card(page, "Blok przesunięty");
    await expect(moved.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(after);
    await expect(moved.getByRole("link", { name: "Pokaż w Kalendarzu" })).toBeVisible();
    // Asking again would carry it out twice
    await expect(page.getByRole("button", { name: "Odpowiedz jeszcze raz" })).toHaveCount(0);

    await moved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(moved.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(moved).toBeFocused();
    expect(await startOf(blockId)).toBe(before);
    await moved.getByRole("button", { name: "Przywróć zmianę" }).click();
    await expect(moved.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(after);

    await page.goto("/ustawienia/asystent");
    const recent = page.getByTestId("assistant-recent-card");
    await expect(recent.getByText("1 zmiana", { exact: true })).toBeVisible();
    await expect(recent.getByText(/na Twoją prośbę/)).toBeVisible();
    await recent.getByRole("button", { name: /^Cofnij: .*Fryzjer/ }).click();
    await expect(recent.getByRole("button", { name: /^Przywróć: .*Fryzjer/ })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(before);

    // The conversation knows it too
    await page.goto(url);
    await expect(moved.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
  });

  test("a taken hour changes nothing and is told, and goes through when the person knows", async ({ page }, info) => {
    const { userId, admin, tomorrow, dayAfter, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: dayAfter, startMin: 600 });
    await seedBlock(userId, { title: "Nauka", date: tomorrow, startMin: 840, durationMin: 90 });
    await page.goto(url);
    await ask(page, `Przesuń fryzjera ${moveHairdresser(tomorrow, "14:30")}`);
    await expect(page.getByRole("region", { name: "Wiadomości" }).getByText(/masz jeszcze „Nauka”, do 15:30/)).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${dayAfter}T10:00:00`);
    expect((await admin.from("assistant_changes").select("id").eq("user_id", userId)).data).toEqual([]);

    await ask(page, `Mimo to przesuń ${moveHairdresser(tomorrow, "14:30", { evenIfBusy: true })}`);
    await expect(card(page, "Blok przesunięty").getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${tomorrow}T14:30:00`);
  });

  test("an old card with a choice still works: the picked option is carried out and undone", async ({ page }, info) => {
    const { userId, tomorrow, dayAfter, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: dayAfter, startMin: 600, durationMin: 60 });
    const slot = (date: string, startMin: number) => ({ date, startMin, durationMin: 60 });
    const options = [840, 930].map((startMin) => ({ label: startMin === 840 ? "14:00" : "15:30, od razu po", note: null, text: "Przesuwam.", card: { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [["Fryzjer", "10:00", "później"]], link: { href: "/kalendarz", label: "Pokaż w Kalendarzu" } } }));
    const choiceCard = { type: "choice", modules: ["calendar"], title: "Kiedy „Fryzjer”?", options: [...options, { label: "Zostaw", note: null, text: "Zostaje tak, jak było.", card: null }] };
    const op = (startMin: number) => ({ kind: "move_block", name: "Fryzjer", blockId, date: dayAfter, scope: "this", before: slot(dayAfter, 600), after: slot(tomorrow, startMin) });
    await seedOldCard(userId, { ...choiceCard, text: "Kiedy?" }, choiceCard, "choice", [[op(840)], [op(930)], []]);
    await page.goto(url);
    const choice = card(page, "Kiedy „Fryzjer”?");
    await expect(choice.getByText("czekam na wybór", { exact: true })).toBeVisible({ timeout: 15_000 });
    await choice.getByRole("button", { name: "15:30, od razu po" }).click();
    const moved = card(page, "Blok przesunięty");
    await expect(moved.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(choice.getByText("wybrane", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(choice.getByRole("button")).toHaveCount(0);
    expect(await startOf(blockId)).toBe(`${tomorrow}T15:30:00`);

    await page.reload();
    await expect(choice.getByText("wybrane", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Wiadomości" }).getByText("15:30, od razu po", { exact: true })).toBeVisible();
    await moved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(moved.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${dayAfter}T10:00:00`);
  });

  test("a deletion waits for a click, can be put off, and one day of a series comes back with its task", async ({ page }, info) => {
    const { userId, admin, tomorrow, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Rozciąganie", date: tomorrow, startMin: 405, durationMin: 15, recurrence: { freq: "daily" } });
    await seedTask(userId, blockId, tomorrow, "Mata");
    const exceptions = async () => (await admin.from("block_exceptions").select("occurrence_date, kind").eq("block_id", blockId)).data;
    const tasks = async () => (await admin.from("tasks").select("title, occurrence_date").eq("user_id", userId)).data;
    await page.goto(url);
    await ask(page, `Usuń rozciąganie ${change({ kind: "delete_block", id: "@Rozciąganie" })}`);
    const proposal = card(page, "Usunąć blok?");
    await proposal.getByRole("button", { name: "Nie teraz" }).click({ timeout: 15_000 });
    await expect(proposal.getByText("nic się nie zmieniło", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await exceptions()).toEqual([]);
    await proposal.getByRole("button", { name: "Jednak zastosuj" }).click();
    const deleted = card(page, "Blok usunięty");
    await expect(deleted.getByText("zastosowane", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await exceptions()).toEqual([{ occurrence_date: tomorrow, kind: "cancelled" }]);
    expect(await tasks()).toEqual([]);

    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(page.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await exceptions()).toEqual([]);
    expect(await tasks()).toEqual([{ title: "Mata", occurrence_date: tomorrow }]);
  });

  test("the web: off it is only told, on it gives safe sources, and a change after it waits for a click", async ({ page }, info) => {
    const { userId, admin, dayAfter, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: dayAfter, startMin: 600 });
    const search = "[search ile snu potrzebuje dorosły]";
    const messages = page.getByRole("region", { name: "Wiadomości" });
    const webSwitch = page.getByRole("switch", { name: "Szukaj w internecie" });

    await page.goto(url);
    await ask(page, `Ile powinno się spać? ${search}`);
    await expect(messages.getByText("Szukanie w internecie jest wyłączone w Ustawieniach.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Znalezione strony" })).toHaveCount(0);
    await page.goto("/ustawienia/asystent");
    await expect(webSwitch).not.toBeChecked();
    await webSwitch.click();
    await expect.poll(async () => (await admin.from("assistant_settings").select("web_search").eq("user_id", userId)).data).toEqual([{ web_search: true }]);
    const logged = await admin.from("assistant_consents").select("web_search, consent_version").eq("user_id", userId).order("created_at", { ascending: false }).limit(1);
    expect(logged.data).toEqual([{ web_search: true, consent_version: 5 }]);

    await page.goto(url);
    await ask(page, `A co mówią badania? ${search}`);
    const sources = page.getByRole("region", { name: "Znalezione strony" });
    await expect(sources.getByRole("link")).toHaveCount(2, { timeout: 15_000 });
    await page.reload();
    const link = sources.getByRole("link", { name: "Ile snu potrzebuje dorosła osoba" });
    await expect(link).toHaveAttribute("href", "https://www.example.org/sen/dorosli?wersja=2");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
    // The model wrote an address of its own
    await expect(messages.getByText("made-up")).toHaveCount(0);
    await messages.getByRole("button", { name: /^Sprawdzono \d+ rzecz/ }).last().click();
    await expect(messages.getByText("Szukam: „ile snu potrzebuje dorosły”")).toBeVisible();

    await ask(page, `Przesuń fryzjera ${search} ${moveHairdresser(dayAfter, "18:00")}`);
    const proposal = card(page, "Przesunąć blok?");
    await expect(proposal.getByRole("button", { name: "Zastosuj" })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${dayAfter}T10:00:00`);
    await proposal.getByRole("button", { name: "Zastosuj" }).click();
    await expect(card(page, "Blok przesunięty")).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${dayAfter}T18:00:00`);
  });

  test("a consent to the text before is asked for again, and the conversation stays", async ({ page }, info) => {
    const { userId, admin, url } = await openPlan(page, info);
    const asked = await admin.from("assistant_conversations").select("id").eq("user_id", userId).single();
    expect((await admin.from("assistant_messages").insert({ user_id: userId, conversation_id: asked.data!.id, role: "user", status: "done", text: "Dawne pytanie" })).error).toBeNull();
    expect((await admin.from("assistant_settings").update({ consent_version: 1 }).eq("user_id", userId)).error).toBeNull();
    await page.goto(url);
    await expect(page.getByRole("region", { name: "Wiadomości" }).getByText("Dawne pytanie")).toBeVisible();
    await expect(field(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Wybierz" }).click();
    await expect(page.getByRole("heading", { name: "Zgoda ma nową treść" })).toBeVisible();
    await expect(page.getByRole("switch", { checked: true })).toHaveCount(0);
    await page.getByRole("switch", { name: "Może czytać: Kalendarz i Dziś" }).click();
    await page.getByRole("button", { name: "Zacznij", exact: true }).click();
    await expect(field(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Wiadomości" }).getByText("Dawne pytanie")).toBeVisible();
    expect((await admin.from("assistant_settings").select("consent_version, read_modules, change_modules, web_search").eq("user_id", userId)).data).toEqual([{ consent_version: 5, read_modules: ["calendar"], change_modules: [], web_search: false }]);
  });

  test("a block edited by hand after the change is not undone without a question", async ({ page }, info) => {
    const { userId, admin, tomorrow, dayAfter, url } = await openPlan(page, info);
    const blockId = await seedBlock(userId, { title: "Fryzjer", date: dayAfter, startMin: 600 });
    await page.goto(url);
    await ask(page, `Przesuń fryzjera ${moveHairdresser(tomorrow, "12:00")}`);
    const moved = card(page, "Blok przesunięty");
    await expect(moved.getByText("zrobione", { exact: true })).toBeVisible({ timeout: 15_000 });
    const edited = `${tomorrow}T15:00:00`;
    expect((await admin.from("blocks").update({ start_local: edited }).eq("id", blockId)).error).toBeNull();

    await moved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(moved.getByRole("alert")).toContainText("Po tej zmianie mogły dojść następne");
    expect(await startOf(blockId)).toBe(edited);
    await moved.getByRole("button", { name: "Zostaw" }).click();
    await expect(moved.getByRole("alert")).toHaveCount(0);
    await moved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await moved.getByRole("button", { name: "Cofnij mimo to" }).click();
    await expect(moved.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await startOf(blockId)).toBe(`${dayAfter}T10:00:00`);
  });

  test("an old card to fill in still works: two dates are saved and undone", async ({ page }, info) => {
    const { userId, admin, url } = await openPlan(page, info);
    const modules = ["projects"];
    expect((await admin.from("profiles").update({ modules: ["projekty"] }).eq("user_id", userId)).error).toBeNull();
    expect((await admin.from("assistant_settings").update({ read_modules: modules, change_modules: modules }).eq("user_id", userId)).error).toBeNull();
    expect((await admin.from("assistant_conversations").update({ sources: modules }).eq("user_id", userId)).error).toBeNull();
    const today = warsawToday();
    const titles = ["Makieta", "Logo", "Umowa", "Teksty", "Testy"];
    await seedProject(userId, { title: "Strona", status: "wip", start: shiftDate(today, -7), due: shiftDate(today, 30), tasks: titles.map((title) => ({ title })) });
    const dated = async () => (await admin.from("project_tasks").select("title, due_on").eq("user_id", userId).not("due_on", "is", null).order("title")).data;

    const { data: rows } = await admin.from("project_tasks").select("id, title, project_id").eq("user_id", userId);
    const due = shiftDate(today, 30);
    const ordered = titles.map((title) => rows!.find((row) => row.title === title)!);
    const fillCard = { type: "fill", gap: "due", modules, title: "Uzupełnij terminy", rows: titles.map((label) => ({ label, detail: "Strona · bez terminu", min: today, suggested: { value: due, label: "termin projektu" } })), total: titles.length };
    const link = { href: "/projekty", label: "Pokaż w Projektach" };
    const ops = ordered.map(({ id, title, project_id }) => ({ kind: "change_task_due", name: title, projectId: project_id, taskId: id, before: null }));
    await seedOldCard(userId, { type: "change", modules, title: "Terminy zapisane", openTitle: "Uzupełnij terminy", rows: [], link, text: "", fill: { card: fillCard, ops, link } }, fillCard, "proposal", ops);

    await page.goto(url);
    const fill = card(page, "Uzupełnij terminy");
    await expect(fill.getByText("czekam na Ciebie", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(fill.getByRole("button", { name: /^Termin: / })).toHaveCount(5);
    await expect(fill.getByRole("button", { name: "Zapisz (0)" })).toBeDisabled();
    // A hint and a day from the calendar
    await fill.getByRole("button", { name: /wybierz dla: Umowa$/ }).click();
    await fill.getByRole("button", { name: /^Termin: Logo/ }).click();
    await page.getByRole("button", { name: "Dziś", exact: true }).click();
    expect(await dated()).toEqual([]);
    await fill.getByRole("button", { name: "Zapisz (2)" }).click();

    const saved = card(page, "Terminy zapisane");
    await expect(saved.getByRole("button", { name: "Cofnij", exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await dated()).toEqual([{ title: "Logo", due_on: today }, { title: "Umowa", due_on: due }]);
    await page.reload();
    await saved.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(page.getByText("cofnięte", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await dated()).toEqual([]);
  });

  test("a meal plan: a day is unticked, the rest saved to Food and taken back", async ({ page }, info) => {
    const { email, password, userId, admin } = await createAccount(info, { consent: true });
    expect((await admin.from("profiles").update({ modules: ["odzywianie"] }).eq("user_id", userId)).error).toBeNull();
    expect((await admin.from("assistant_settings").update({ read_modules: ["food"], change_modules: ["food"] }).eq("user_id", userId)).error).toBeNull();
    const planned = async () => (await admin.from("food_entries").select("date").eq("user_id", userId)).data!.length;
    const recipes = async () => (await admin.from("food_recipes").select("name").eq("user_id", userId).is("deleted_at", null)).data!.length;
    await signIn(page, email, password);
    await page.goto("/rozmowy");

    const today = warsawToday();
    const dishes = [
      { name: "Owsianka próbna", items: [{ food: "płatki owsiane", grams: 80 }, { food: "banan", grams: 120 }] },
      { name: "Kurczak próbny", items: [{ food: "pierś z kurczaka", grams: 180 }, { food: "oliwa", grams: 10 }] },
    ];
    const days = [1, 2, 3].map((n) => ({ date: shiftDate(today, n), meals: [{ meal: "br", dish: "Owsianka próbna", portions: 1 }, { meal: "lu", dish: "Kurczak próbny", portions: 1.5 }] }));
    await ask(page, `Ułóż mi jedzenie ${call("plan_meals", { dishes, days })}`);
    const card = page.getByRole("group", { name: /^Jadłospis / });
    await expect(card.getByText("szkic", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect([await planned(), await recipes()]).toEqual([0, 0]);

    await card.getByRole("checkbox").last().click();
    await card.getByRole("button", { name: "Dodaj wybrane (2)", exact: true }).click();
    await expect(card.getByText("dodane: 2 dni", { exact: true })).toBeVisible();
    expect(await planned()).toBe(4);
    expect(await recipes()).toBe(2);

    // The card knows its state after a reload too
    await page.reload();
    await expect(card.getByText("dodane: 2 dni", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Cofnij wszystko", exact: true }).click();
    await expect(card.getByText("cofnięte", { exact: true })).toBeVisible();
    expect([await planned(), await recipes()]).toEqual([0, 0]);
    await expect(card.getByRole("button", { name: "Wróć do szkicu", exact: true })).toBeVisible();
  });

  test("without a permission nothing changes and the answer leads to the settings", async ({ page }, info) => {
    const { userId, admin, dayAfter, url } = await openPlan(page, info, []);
    await page.goto(url);
    await ask(page, `Dodaj zakupy ${call("change", { changes: [{ kind: "add_block", title: "Zakupy", date: dayAfter, start: "12:00" }] })}`);
    await page.getByRole("link", { name: "Otwórz Ustawienia" }).click({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/ustawienia\/asystent$/);
    await page.getByRole("switch", { name: "Może zmieniać: Kalendarz i Dziś" }).click();
    await expect.poll(async () => (await admin.from("assistant_settings").select("change_modules").eq("user_id", userId)).data).toEqual([{ change_modules: ["calendar"] }]);
    // The permission does not carry out the old request
    await page.goto(url);
    await expect(page.getByRole("link", { name: "Otwórz Ustawienia" })).toBeVisible();
    expect((await admin.from("blocks").select("title").eq("user_id", userId)).data).toEqual([]);
    expect((await admin.from("assistant_changes").select("id").eq("user_id", userId)).data).toEqual([]);
  });
});
