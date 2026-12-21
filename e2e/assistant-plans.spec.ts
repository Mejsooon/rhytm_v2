import type { Page } from "@playwright/test";

import { askAssistant, call, openAssistantAccount } from "./helpers/assistant";
import { seedBlock } from "./helpers/calendar";
import { shiftDate } from "./helpers/habits";
import { seedProject } from "./helpers/projects";
import { dayLabel, seedTemplate, seedWorkout, weekdayOf } from "./helpers/sport";
import { expect, test } from "./helpers/test";

// Made plans on the real database, from the card to "Cofnij wszystko". Everything is planned from tomorrow on, so the
// hour of the run does not matter.
test.describe("assistant: made plans", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  // The items are saved one after another, each with a look at the whole plan
  test.describe.configure({ timeout: 180_000 });
  const SAVED = { timeout: 60_000 };
  const ANSWERED = { timeout: 20_000 };

  const READ_PROJECTS = call("read", { module: "projects" });
  const READ_SPORT = call("read", { module: "sport" });
  const WEEKS = [0, 1, 2, 3];
  const cards = (page: Page, name: RegExp) => page.getByRole("region", { name: "Wiadomości" }).getByRole("group", { name });

  async function openMenu(page: Page) {
    const menu = page.getByRole("menu");
    // The button comes from the server before the page listens to clicks
    await expect(async () => {
      if (!(await menu.isVisible())) await page.getByRole("button", { name: "Ułóż plan" }).click();
      await expect(menu).toBeVisible({ timeout: 1000 });
    }).toPass();
    return menu;
  }

  test("a week without one block and with another one swapped, and back", async ({ page }, info) => {
    const { admin, userId, snapshot, tomorrow: from } = await openAssistantAccount(page, info.project.name);
    await page.goto("/projekty");
    const project = await seedProject(userId, { title: "Remont", due: shiftDate(from, 20) });
    const [second, third] = [shiftDate(from, 1), shiftDate(from, 2)];
    // Takes the hour before the block that is swapped
    await seedBlock(userId, { title: "Fryzjer", date: second, startMin: 540 });
    const before = await snapshot();

    await page.goto("/rozmowy");
    const blocks = [
      { date: from, start: "10:00", minutes: 60, title: "Pomiary", project: "@Remont", reason: "termin projektu" },
      { date: second, start: "10:00", minutes: 60, title: "Angielski", reason: "rano jest spokój" },
      { date: third, start: "11:00", minutes: 60, title: "Porządki", reason: "luźny dzień" },
    ];
    await askAssistant(page, `Ułóż tydzień ${READ_PROJECTS} ${call("plan_week", { from, days: 5, blocks })}`);
    const card = cards(page, /^Tydzień /);
    await expect(card.getByText("szkic", { exact: true })).toBeVisible(ANSWERED);
    expect(await snapshot(), "nothing is saved before the click").toEqual(before);

    await card.getByRole("checkbox", { name: "Pomiń: Porządki" }).click();
    await card.getByRole("button", { name: "Zamień: Angielski" }).click();
    await card.getByRole("button", { name: "Dodaj wybrane (2)" }).click();
    await expect(card.getByText("dodane: 2 bloki", { exact: true })).toBeVisible(SAVED);
    const saved = await admin.from("blocks").select("id, title, start_local, duration_min").eq("user_id", userId).neq("title", "Fryzjer").order("start_local");
    expect(saved.data).toEqual([
      { id: expect.any(String), title: "Pomiary", start_local: `${from}T10:00:00`, duration_min: 60 },
      { id: expect.any(String), title: "Angielski", start_local: `${second}T11:00:00`, duration_min: 60 },
    ]);
    expect((await admin.from("project_blocks").select("block_id, project_id").eq("user_id", userId)).data).toEqual([{ block_id: saved.data![0].id, project_id: project.id }]);

    await card.getByRole("button", { name: "Cofnij wszystko" }).click();
    await expect(card.getByRole("button", { name: "Wróć do szkicu" })).toBeVisible(SAVED);
    expect(await snapshot()).toEqual(before);
  });

  test("four weeks of running without a history, and back", async ({ page }, info) => {
    const { admin, userId, snapshot, tomorrow: from } = await openAssistantAccount(page, info.project.name);
    const before = await snapshot();
    const day = (week: number, n: number) => shiftDate(from, 7 * week + n);
    const long = [4, 4, 5, 3];
    const weeks = WEEKS.map((n) => ({ workouts: [{ date: day(n, 1), start: "16:00", km: 3, kind: "easy", note: "swobodnie" }, { date: day(n, 4), start: "16:00", km: long[n], kind: "long" }] }));

    await page.goto("/rozmowy");
    await askAssistant(page, `Ułóż bieganie ${call("plan_training", { sport: "run", from, pain: "none", weeks })}`);
    const card = cards(page, /^Bieganie /);
    await expect(card.getByText("szkic", { exact: true })).toBeVisible(ANSWERED);
    await card.getByRole("checkbox", { name: "Pomiń: Bieg spokojny 3 km" }).click();
    await card.getByRole("button", { name: /^Tydzień 2/ }).click();
    await card.getByRole("button", { name: "Zamień: Długi bieg 4 km" }).click();
    await card.getByRole("button", { name: "Dodaj wybrane (7)" }).click();
    await expect(card.getByText("dodane: 7 biegów", { exact: true })).toBeVisible(SAVED);

    const sessions = await admin.from("sport_sessions").select("id, start_local, completed, note").eq("user_id", userId).order("start_local");
    const runs = await admin.from("runs").select("session_id, kind, distance_km").eq("user_id", userId);
    const easy = (n: number) => ({ start_local: `${day(n, 1)}T16:00:00`, completed: false, note: "swobodnie", kind: "easy", distance_km: 3 });
    const longRun = (n: number, start: string) => ({ start_local: `${day(n, 4)}T${start}:00`, completed: false, kind: "long", distance_km: long[n] });
    expect(sessions.data!.map(({ id, ...session }) => ({ ...session, ...runs.data!.find((r) => r.session_id === id) }))).toMatchObject([longRun(0, "16:00"), easy(1), longRun(1, "15:00"), easy(2), longRun(2, "16:00"), easy(3), longRun(3, "16:00")]);

    await card.getByRole("button", { name: "Cofnij wszystko" }).click();
    await expect(card.getByRole("button", { name: "Wróć do szkicu" })).toBeVisible(SAVED);
    expect(await snapshot()).toEqual(before);
  });

  test("four weeks of gym take the place of the template's own days, and typed results make the undo ask first", async ({ page }, info) => {
    const { admin, userId, snapshot, today, tomorrow: from } = await openAssistantAccount(page, info.project.name);
    const push = (week: number) => shiftDate(from, 7 * week + 1);
    const legs = (week: number) => shiftDate(from, 7 * week + 3);
    const { exercises: pushed } = await seedTemplate(userId, { name: "Push", weekdays: [weekdayOf(push(0))], startTime: "18:00", exercises: [{ name: "Wyciskanie", sets: 3, reps: "8" }] });
    const { exercises: squatted } = await seedTemplate(userId, { name: "Nogi", weekdays: [], exercises: [{ name: "Przysiad", sets: 2, reps: "5" }] });
    const set = (exerciseId: string, kg: number, reps: number) => ({ exerciseId, kg, reps });
    await seedWorkout(userId, { daysAgo: 3, title: "Trening", sets: [[set(pushed["Wyciskanie"], 60, 8)], [set(squatted["Przysiad"], 100, 5)]] });
    const before = await snapshot();

    await page.goto("/rozmowy");
    const weeks = WEEKS.map((n) => ({ workouts: [{ date: push(n), start: "17:00", template: "@siłowni Push" }, { date: legs(n), start: "17:00", template: "@siłowni Nogi" }] }));
    await askAssistant(page, `Ułóż siłownię ${READ_SPORT} ${call("plan_training", { sport: "gym", from, pain: "none", weeks })}`);
    const card = cards(page, /^Siłownia /);
    await expect(card.getByText("szkic", { exact: true })).toBeVisible(ANSWERED);
    await card.getByRole("checkbox", { name: "Pomiń: Push" }).click();
    await card.getByRole("button", { name: /^Tydzień 2/ }).click();
    await card.getByRole("button", { name: "Zamień: Nogi" }).click();
    await card.getByRole("button", { name: "Dodaj wybrane (7)" }).click();
    await expect(card.getByText("dodane: 7 treningów", { exact: true })).toBeVisible(SAVED);

    const { data: sessions } = await admin.from("sport_sessions").select("id, title, start_local, template_date").eq("user_id", userId).gt("start_local", `${today}T23:59:59`).order("start_local");
    const { data: sets } = await admin.from("gym_sets").select("session_id, weight_kg, reps, done").eq("user_id", userId);
    const workout = (title: string, date: string, start: string, kg: number) => ({ title, start_local: `${date}T${start}:00`, template_date: date, sets: Array.from({ length: title === "Push" ? 3 : 2 }, () => ({ weight_kg: kg, reps: null, done: false })) });
    expect(sessions!.map(({ id, ...session }) => ({ ...session, sets: sets!.filter((s) => s.session_id === id).map(({ weight_kg, reps, done }) => ({ weight_kg, reps, done })) }))).toEqual([
      workout("Nogi", legs(0), "17:00", 100),
      workout("Push", push(1), "17:00", 62.5),
      workout("Nogi", legs(1), "16:00", 102.5),
      workout("Push", push(2), "17:00", 65),
      workout("Nogi", legs(2), "17:00", 105),
      workout("Push", push(3), "17:00", 52.5),
      workout("Nogi", legs(3), "17:00", 90),
    ]);

    const typeReps = async (reps: number | null) => expect((await admin.from("gym_sets").update({ reps }).eq("session_id", sessions![1].id).eq("set_no", 1)).error).toBeNull();
    await typeReps(8);
    const filled = await snapshot();
    const undo = card.getByRole("button", { name: "Cofnij wszystko" });
    await undo.click();
    await expect(card.getByRole("alert")).toContainText("ma już wpisane serie", SAVED);
    expect(await snapshot(), "the first undo only asks").toEqual(filled);
    await expect(card.getByRole("button", { name: "Cofnij mimo to" })).toBeVisible();
    await card.getByRole("button", { name: "Zostaw" }).click();

    await typeReps(null);
    await undo.click();
    await expect(card.getByRole("button", { name: "Wróć do szkicu" })).toBeVisible(SAVED);
    expect(await snapshot()).toEqual(before);
    // The template has its own day again
    await page.goto(`/sport?miesiac=${push(1).slice(0, 7)}`);
    const sport = page.getByTestId("web-sport");
    await sport.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(sport.getByTestId("sport-calendar").getByRole("button", { name: `Push, ${dayLabel(push(1))}` })).toBeVisible();
  });

  test("Free makes one plan with corrections, and the menu starts a new conversation", async ({ page }, info) => {
    const { admin, userId, tomorrow: from } = await openAssistantAccount(page, info.project.name, "free");
    const CONVERSATION = /\/rozmowy\/[0-9a-f-]{36}$/;
    const messages = page.getByRole("region", { name: "Wiadomości" });
    const week = (title: string) => call("plan_week", { from, days: 3, blocks: [{ date: from, start: "12:00", minutes: 60, title, reason: "wolne miejsce" }] });
    const counted = async () => (await admin.from("assistant_requests").select("status").eq("user_id", userId).eq("kind", "plan")).data;

    await page.goto("/rozmowy");
    await askAssistant(page, "Co mam jutro?");
    await expect(messages.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible(ANSWERED);
    await expect(page).toHaveURL(CONVERSATION);
    const first = page.url();

    const menu = await openMenu(page);
    await expect(menu).toContainText("Zostało 1 z 1 w tym miesiącu");
    await menu.getByRole("menuitem", { name: /^Tydzień/ }).click();
    await expect(messages.getByText("Ułóż mi następny tydzień", { exact: true })).toBeVisible();
    await expect(messages.getByText("To jest próbna odpowiedź na podstawie Twoich danych.")).toBeVisible(ANSWERED);
    await expect(page).toHaveURL((url) => CONVERSATION.test(url.href) && url.href !== first);
    expect((await admin.from("assistant_conversations").select("sources").eq("user_id", userId).order("created_at")).data).toEqual([{ sources: [] }, { sources: ["calendar", "projects"] }]);
    expect(await counted(), "an answer without a card is no plan").toEqual([]);

    await askAssistant(page, `Plan ${week("Makieta")}`);
    const drafts = cards(page, /^Tydzień /);
    await expect(drafts.getByText("szkic", { exact: true })).toBeVisible(ANSWERED);
    await expect.poll(counted).toEqual([{ status: "done" }]);
    await askAssistant(page, `Poprawka ${week("Raport")}`);
    await expect(drafts).toHaveCount(2, ANSWERED);
    await expect(drafts.first().getByText("niżej jest nowszy", { exact: true })).toBeVisible();
    await expect(drafts.last().getByRole("checkbox", { name: "Pomiń: Raport" })).toBeVisible();

    // The same days in another conversation are a new plan
    await page.goto("/rozmowy");
    await askAssistant(page, `Nowy plan ${week("Raport")}`);
    await expect(messages.getByText(/^Limit ułożonych planów na ten miesiąc jest wykorzystany/)).toBeVisible(ANSWERED);
    await expect(drafts).toHaveCount(0);
    expect(await counted()).toEqual([{ status: "done" }]);
    expect((await admin.from("assistant_changes").select("id").eq("user_id", userId)).data).toHaveLength(2);

    const used = await openMenu(page);
    await expect(used).toContainText("Limit na ten miesiąc wykorzystany");
    for (const name of [/^Tydzień/, /^Trening/, /^Jadłospis/]) await expect(used.getByRole("menuitem", { name })).toHaveAttribute("aria-disabled", "true");
  });
});
