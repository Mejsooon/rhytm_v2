import type { Locator, Page } from "@playwright/test";

import { askAssistant, call, openAssistantAccount } from "./helpers/assistant";
import { seedBlock, waitForGrid } from "./helpers/calendar";
import { shiftDate } from "./helpers/habits";
import { seedProject } from "./helpers/projects";
import { seedRun, seedTemplate, seedWorkout, weekdayOf } from "./helpers/sport";
import { expect, test } from "./helpers/test";

// Temporary: screenshots of made plans for the comparison with the mockups (21.12). Not a test of looks.
test.describe("assistant: screenshots of made plans", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 1300 } });
  test.describe.configure({ timeout: 180_000 });
  const ANSWERED = { timeout: 25_000 };
  const SAVED = { timeout: 90_000 };
  const CONVERSATION = /\/rozmowy\/[0-9a-f-]{36}$/;

  const shot = async (page: Page, name: string) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/assistant-plan-screens/${name}.png` });
  };
  const messages = (page: Page) => page.getByRole("region", { name: "Wiadomości" });
  const cardOf = (page: Page, name: string | RegExp) => messages(page).getByRole("group", { name });
  const nextMonday = (today: string) => shiftDate(today, 8 - weekdayOf(today));

  // The mock model needs marks in the question and answers with what the tool said, so the texts of the mockup take
  // their place. texts: all messages of the conversation, the oldest first
  async function rewrite(page: Page, { admin, userId }: Awaited<ReturnType<typeof openAssistantAccount>>, title: string, texts: string[]) {
    await expect(page).toHaveURL(CONVERSATION);
    const id = page.url().split("/").at(-1)!;
    const { data } = await admin.from("assistant_messages").select("id").eq("user_id", userId).eq("conversation_id", id).order("seq");
    expect(data).toHaveLength(texts.length);
    for (const [i, row] of data!.entries()) expect((await admin.from("assistant_messages").update({ text: texts[i] }).eq("id", row.id)).error).toBeNull();
    expect((await admin.from("assistant_conversations").update({ title }).eq("id", id)).error).toBeNull();
    await page.reload();
    await expect(messages(page).getByText(texts.at(-1)!)).toBeVisible();
  }

  async function openMenu(page: Page) {
    const menu = page.getByRole("menu");
    // The button comes from the server before the page listens to clicks
    await expect(async () => {
      if (!(await menu.isVisible())) await page.getByRole("button", { name: "Ułóż plan" }).click();
      await expect(menu).toBeVisible({ timeout: 1000 });
    }).toPass();
  }

  test("a week: menu, question, draft, saved, calendar, settings", async ({ page }, info) => {
    const account = await openAssistantAccount(page, info.project.name);
    const { userId, today } = account;
    const from = nextMonday(today);
    const day = (n: number) => shiftDate(from, n);
    await page.goto("/projekty");
    await seedProject(userId, { title: "Fanaberia", start: shiftDate(today, -20), due: day(7), resumed: shiftDate(today, -20), tasks: [{ title: "Formularz" }, { title: "Teksty" }] });
    await seedProject(userId, { title: "rhytm v3", start: shiftDate(today, -30), due: day(30), resumed: shiftDate(today, -30), milestones: [{ name: "Makiety", from: shiftDate(today, -30), to: day(1) }], tasks: [{ title: "Makieta tygodnia", milestone: 0 }] });
    const fixed: [string, number, number, number][] = [
      ["Wykład: systemy operacyjne", 0, 480, 120], ["Laboratorium", 0, 735, 90], ["Siłownia", 0, 1080, 90],
      ["Praca", 1, 600, 360], ["Wykład: bazy danych", 2, 720, 120], ["Basen", 2, 1020, 90],
      ["Praca", 3, 600, 360], ["Seminarium", 4, 720, 120], ["Siłownia", 4, 960, 90], ["Zakupy", 5, 600, 120], ["Obiad u rodziców", 6, 780, 90],
    ];
    for (const [title, n, startMin, durationMin] of fixed) await seedBlock(userId, { title, date: day(n), startMin, durationMin });

    await page.goto("/rozmowy");
    await openMenu(page);
    await shot(page, "01-menu");
    await page.keyboard.press("Escape");

    const QUESTION = "Najbliżej są Fanaberia i kamień w rhytm v3. Co ma mieć pierwszeństwo?";
    await askAssistant(page, `Ułóż mi następny tydzień ${call("ask", { title: "Co najważniejsze?", options: ["Fanaberia", "rhytm v3", "Po równo"] })}`);
    await expect(cardOf(page, "Co najważniejsze?")).toBeVisible(ANSWERED);
    await rewrite(page, account, "Plan na tydzień", ["Ułóż mi następny tydzień", QUESTION]);
    await expect(cardOf(page, "Co najważniejsze?")).toBeVisible();
    await shot(page, "02-question");

    const entry = (n: number, start: string, minutes: number, title: string, reason: string, project?: string) => ({ date: day(n), start, minutes, title, reason, ...(project && { project }) });
    const blocks = [
      entry(0, "10:30", 90, "Nauka: Systemy operacyjne", "rano kończysz najwięcej bloków"),
      entry(1, "08:00", 90, "rhytm: makiety", "kamień „Makiety” ma termin tego dnia", "@rhytm v3"),
      entry(2, "09:00", 120, "rhytm — kod", "tak jak w poprzednią środę", "@rhytm v3"),
      entry(3, "08:00", 90, "Strona Fanaberia", "blisko terminu, zostały 2 zadania", "@Fanaberia"),
      entry(3, "16:30", 90, "CCNA: kolejny moduł", "po teście modułu 7"),
      entry(4, "09:00", 120, "rhytm — kod", "wolne przedpołudnie", "@rhytm v3"),
      entry(5, "17:00", 60, "Strona Fanaberia: poprawki", "zapas przed terminem", "@Fanaberia"),
    ];
    await askAssistant(page, `Fanaberia ${call("read", { module: "projects" })} ${call("plan_week", { from, days: 7, blocks })}`);
    const card = cardOf(page, /^Tydzień /);
    await expect(card).toBeVisible(ANSWERED);
    await rewrite(page, account, "Plan na tydzień", ["Ułóż mi następny tydzień", QUESTION, "Fanaberia", "Stałe bloki zostają na miejscu, a niedziela jest bez nowych. Fanaberia dostała dwa podejścia przed terminem."]);
    await card.scrollIntoViewIfNeeded();
    await shot(page, "03-week");
    await card.getByRole("checkbox", { name: "Pomiń: Strona Fanaberia: poprawki" }).click();
    await shot(page, "04-week-one-unticked");
    await card.getByRole("button", { name: "Dodaj wybrane (6)" }).click();
    await expect(card.getByText("dodane: 6 bloków", { exact: true })).toBeVisible(SAVED);
    await shot(page, "05-week-saved");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/kalendarz?widok=tydzien&data=${from}`);
    await waitForGrid(page);
    await shot(page, "06-calendar");
    await page.goto("/ustawienia/asystent");
    await expect(page.getByTestId("assistant-limit-card")).toBeVisible();
    await shot(page, "07-settings");
  });

  test("four weeks of running", async ({ page }, info) => {
    const account = await openAssistantAccount(page, info.project.name);
    const { userId, today } = account;
    const from = nextMonday(today);
    // 25 km a week at 6:00 /km
    for (const week of [0, 1, 2, 3]) for (const [daysAgo, km, kind] of [[1, 8, "easy"], [3, 5, "easy"], [5, 12, "long"]] as const) await seedRun(userId, { daysAgo: 7 * week + daysAgo, km, seconds: km * 360, kind });

    await page.goto("/rozmowy");
    const [easy, recovery, long] = [[8, 8, 9, 7], [5, 6, 6, 5], [12, 13, 14, 10]];
    const weeks = [0, 1, 2, 3].map((n) => ({
      workouts: [
        { date: shiftDate(from, 7 * n + 1), start: "16:00", km: easy[n], kind: "easy", note: "tempo rozmowy, około 6:00 /km" },
        { date: shiftDate(from, 7 * n + 3), start: "07:00", km: recovery[n], kind: "easy", note: "luźno, dzień po nogach" },
        { date: shiftDate(from, 7 * n + 5), start: "09:00", km: long[n], kind: "long" },
      ],
    }));
    await askAssistant(page, `Bieganie, nic nie boli ${call("plan_training", { sport: "run", from, pain: "none", weeks })}`);
    const card = cardOf(page, /^Bieganie /);
    await expect(card).toBeVisible(ANSWERED);
    await rewrite(page, account, "Plan biegania", ["Ułóż mi plan biegania. Chcę przebiec 15 km, nic mnie nie boli", "Najdłużej biegasz teraz 12 km, więc od tego zaczynam. Na 15 km wystarczy tydzień po tym planie."]);
    await shot(page, "08-running");
    await card.getByRole("button", { name: /^Tydzień 4/ }).click();
    await shot(page, "09-running-week-4");
  });

  test("four weeks of gym", async ({ page }, info) => {
    const account = await openAssistantAccount(page, info.project.name);
    const { userId, today } = account;
    const from = nextMonday(today);
    const templates: [string, number, [string, number][]][] = [
      ["Push", 1, [["Wyciskanie", 60], ["Wyciskanie nad głowę", 40], ["Rozpiętki", 14]]],
      ["Pull", 3, [["Martwy ciąg", 100], ["Wiosłowanie", 55], ["Uginanie ramion", 12]]],
      ["Nogi", 5, [["Przysiad", 80], ["Wykroki", 24], ["Wspięcia", 50]]],
    ];
    for (const [i, [name, weekday, lifts]] of templates.entries()) {
      const { exercises } = await seedTemplate(userId, { name, weekdays: [weekday], exercises: lifts.map(([exercise]) => ({ name: exercise, sets: 3, reps: "8" })) });
      await seedWorkout(userId, { daysAgo: 2 + 2 * i, title: name, sets: lifts.map(([exercise, kg]) => Array.from({ length: 3 }, () => ({ exerciseId: exercises[exercise], kg, reps: 8 }))) });
    }

    await page.goto("/rozmowy");
    const weeks = [0, 1, 2, 3].map((n) => ({ workouts: templates.map(([name, weekday]) => ({ date: shiftDate(from, 7 * n + weekday - 1), start: "18:00", template: `@siłowni ${name}` })) }));
    await askAssistant(page, `Siłownia, nic nie boli ${call("read", { module: "sport" })} ${call("plan_training", { sport: "gym", from, pain: "none", weeks })}`);
    const card = cardOf(page, /^Siłownia /);
    await expect(card).toBeVisible(ANSWERED);
    await rewrite(page, account, "Plan siłowni", ["Ułóż mi siłownię na 4 tygodnie, nic mnie nie boli", "Zostają Twoje trzy szablony w ich stałe dni. Ciężary rosną przez trzy tygodnie, a czwarty jest lżejszy."]);
    await card.getByRole("button", { name: /^Tydzień 2/ }).click();
    await shot(page, "10-gym");
  });

  test("a meal plan with another dinner", async ({ page }, info) => {
    const account = await openAssistantAccount(page, info.project.name);
    const { userId, today } = account;
    const from = nextMonday(today);
    for (const [name, weekday] of [["Push", 1], ["Pull", 3], ["Nogi", 5]] as const) await seedTemplate(userId, { name, weekdays: [weekday], exercises: [{ name: `Ćwiczenie ${name}`, sets: 3, reps: "8" }] });

    await page.goto("/rozmowy");
    const item = (food: string, grams: number) => ({ food, grams });
    const dishes = [
      { name: "Owsianka", items: [item("Płatki owsiane", 90), item("Banan", 120), item("Jogurt grecki", 150)] },
      { name: "Kurczak", items: [item("Pierś z kurczaka", 200), item("Ryż biały długoziarnisty", 110)] },
      { name: "Makaron", items: [item("Makaron pszenny", 110), item("Tuńczyk w sosie własnym", 120)] },
      { name: "Łosoś", items: [item("Łosoś", 150), item("Ryż biały długoziarnisty", 80)] },
    ];
    const days = [0, 1, 2, 3, 4, 5, 6].map((n) => {
      const [dinner, other] = n % 2 === 0 ? ["Łosoś", "Makaron"] : ["Makaron", "Łosoś"];
      return { date: shiftDate(from, n), meals: [{ meal: "br", dish: "Owsianka", portions: 1 }, { meal: "lu", dish: "Kurczak", portions: n % 2 === 0 ? 1.5 : 1 }, { meal: "di", dish: dinner, portions: 1 }], swap: { dish: other, portions: 1 } };
    });
    await askAssistant(page, `Ułóż mi jadłospis ${call("plan_meals", { dishes, days })}`);
    const card = cardOf(page, /^Jadłospis /);
    await expect(card).toBeVisible(ANSWERED);
    await rewrite(page, account, "Jadłospis na tydzień", ["Ułóż mi jadłospis na przyszły tydzień", "Jadłospis jest na karcie. W dni z treningiem porcje są większe."]);
    await expect(card.getByRole("button", { name: /^Zamień kolację: / }).first()).toBeEnabled();
    await shot(page, "11-meals");
  });

  test("a week in the bubble of the ask mode", async ({ page }, info) => {
    const { userId, tomorrow: from } = await openAssistantAccount(page, info.project.name);
    await seedBlock(userId, { title: "Fryzjer", date: from, startMin: 600 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/kalendarz?widok=tydzien&data=${from}`);
    await waitForGrid(page);
    const toggle = page.getByRole("switch", { name: /Zapytaj/ });
    // The header comes from the server before the page listens to keys
    await expect(async () => {
      if (!(await toggle.isChecked())) await page.keyboard.press("Control+j");
      await expect(toggle).toBeChecked({ timeout: 1000 });
    }).toPass();
    await page.locator('#tresc [data-ask="block"][data-ask-label="Fryzjer"]').click();
    const bubble: Locator = page.getByRole("dialog", { name: "Pytanie o: Fryzjer" });
    const blocks = [{ date: from, start: "12:00", minutes: 60, title: "Nauka", reason: "zaraz po fryzjerze" }, { date: shiftDate(from, 1), start: "09:00", minutes: 90, title: "Porządki", reason: "wolne przedpołudnie" }];
    await bubble.getByRole("textbox", { name: "Pytanie albo prośba" }).fill(`Ułóż resztę ${call("plan_week", { from, days: 3, blocks })}`);
    await bubble.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(bubble.getByRole("group", { name: /^Tydzień / })).toBeVisible(ANSWERED);
    await shot(page, "12-bubble");
  });
});
