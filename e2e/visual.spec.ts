import { mkdirSync } from "node:fs";

import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import {
  createCalendarAccount,
  seedBlock,
  seedRenewal,
  seedTask,
  TUESDAY,
} from "./helpers/calendar";
import {
  warsawToday,
  shiftDate,
  createAccount,
  seedHabit,
  seedSleep,
} from "./helpers/habits";
import { createNoonAccount, seedProject } from "./helpers/projects";
import {
  weekdayOf,
  seedRun,
  seedTemplate,
  seedWorkout,
} from "./helpers/sport";
import {
  createPage,
  subscriptionsPageId,
  openSubscriptions,
  createPagesAccount,
  seedRows,
  seedFromTemplate,
} from "./helpers/pages";
import {
  adminClient,
  createConfirmedUser,
  createUserAtOnboardingEnd,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./helpers/account";

// Screenshots for manual comparison with the mockups. A test fails only when the page does not render. Screenshots:
// test-results/visual/<screen>-web.png; mockup shots: `pnpm mockups:shots` → test-results/mockups/<Mockup>.png.
const OUT_DIR = "test-results/visual";
// Screenshots without JS animations (card entrance, NumberTicker): a stable image, like the reduced-motion rule in
// globals.css
test.use({ reducedMotion: "reduce" });

async function screenshot(page: Page, screen: string, projectName: string) {
  mkdirSync(OUT_DIR, { recursive: true });
  // Fonts from the `geist` package must load before the screenshot
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${OUT_DIR}/${screen}-${projectName}.png`,
    fullPage: true,
  });
}

// Screens without a session: address, page heading (proof of rendering) and mockups (web / phone)
const PUBLIC_SCREENS = [
  {
    screen: "logowanie",
    pathname: "/logowanie",
    text: /Zaloguj się do Humaday|Witaj z powrotem/,
    mockup: "CLogin / CMLogin",
  },
  {
    screen: "rejestracja",
    pathname: "/rejestracja",
    text: "Załóż konto",
    mockup: "CRegister / CMRegister",
  },
  {
    screen: "reset-hasla",
    pathname: "/reset-hasla",
    text: /Nie pamiętasz hasła\?|Reset hasła/,
    mockup: "CForgot / CMForgot",
  },
  {
    screen: "link-wygasl",
    pathname: "/link-wygasl",
    text: "Link wygasł",
    mockup: "CEmailConfirmed / CMEmailLink (state \"Link wygasł\")",
  },
];

for (const { screen, pathname, text, mockup } of PUBLIC_SCREENS) {
  test(`screenshot of ${pathname} (mockup ${mockup})`, async ({ page }, info) => {
    await page.goto(pathname);
    await expect(
      page.getByRole("heading", { level: 1, name: text }),
    ).toBeVisible();
    await screenshot(page, screen, info.project.name);
  });
}

test("screenshot of 404 for a guest (mockup CNotFound)", async ({ page }, info) => {
  // /dev/* passes the proxy without signing in, so a guest sees the ordinary 404 without a redirect
  const response = await page.goto("/dev/nie-ma-takiej-strony");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Tej strony nie ma" }),
  ).toBeVisible();
  await screenshot(page, "404", info.project.name);
});

test("screenshot of /potwierdzono (mockups CEmailConfirmed, CMEmailLink)", async ({
  page,
}, info) => {
  await page.goto("/potwierdzono");
  await expect(
    page.getByRole("heading", { name: "E-mail potwierdzony" }),
  ).toBeVisible();
  await screenshot(page, "potwierdzono", info.project.name);
});

test("screenshot of /dev/kontrolki (no mockup)", async ({ page }, info) => {
  // The page exists only outside production; on `pnpm start` it returns 404
  const response = await page.goto("/dev/kontrolki");
  test.skip(
    response?.status() === 404,
    "/dev/kontrolki works only in dev mode",
  );
  await screenshot(page, "kontrolki", info.project.name);
});

test.describe("screens with a session", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("screenshot of /dzis, empty (mockup S2EmptyToday)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    await expect(
      page.getByTestId("web-today").getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    await screenshot(page, "dzis", info.project.name);
  });

  test("screenshots of /dzis, full (mockup S2Today)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const { userId, categories } = await createCalendarAccount(page, projectName);
    const today = warsawToday();
    // Blocks of the day (one with tasks), habits, a run and a gym workout, sleep from a few nights
    // Something to decide at any hour: in the morning no block of today is over yet
    await seedBlock(userId, { title: "Fizyka", date: shiftDate(today, -1), startMin: 480 });
    const { error: sinceError } = await adminClient()
      .from("profiles")
      .update({ block_status_since: shiftDate(today, -7) })
      .eq("user_id", userId);
    if (sinceError) throw new Error(`Could not set the start of the status history: ${sinceError.message}`);
    const mathsId = await seedBlock(userId, {
      title: "Matematyka",
      date: today,
      startMin: 600,
      durationMin: 90,
      categoryId: categories["Nauka"],
    });
    await seedTask(userId, mathsId, today, "Zadania z analizy", true);
    await seedTask(userId, mathsId, today, "Powtórka wzorów");
    await seedTask(userId, mathsId, today, "Lista 4");
    await seedBlock(userId, {
      title: "Projekt",
      date: today,
      startMin: 780,
      durationMin: 120,
      categoryId: categories["Praca"],
    });
    await seedBlock(userId, {
      title: "Angielski",
      date: today,
      startMin: 1200,
      durationMin: 60,
      categoryId: categories["Nauka"],
    });
    await seedRun(userId, { daysAgo: 0, km: 8, seconds: 2880 });
    await seedRun(userId, {
      daysAgo: 2,
      km: 6,
      seconds: 1860,
      kind: "tempo",
    });
    await seedTemplate(userId, {
      name: "Push",
      weekdays: [weekdayOf(today)],
      startTime: "18:00",
      exercises: [{ name: "Wyciskanie leżąc", sets: 3, reps: "8" }],
    });
    const water = await seedHabit(userId, { name: "Woda 2 l" });
    await seedHabit(userId, { name: "Czytanie" });
    await seedHabit(userId, { name: "Rozciąganie" });
    const { error } = await adminClient()
      .from("habit_checks")
      .insert(
        [0, 1, 2].map((i) => ({
          habit_id: water,
          user_id: userId,
          date: shiftDate(today, -i),
        })),
      );
    if (error)
      throw new Error(`Could not seed the habit checks: ${error.message}`);
    for (let i = 0; i < 4; i++)
      await seedSleep(userId, i, i % 2 === 0 ? "23:15" : "00:05", "07:00");
    await page.goto("/dzis");
    const web = page.getByTestId("web-today");
    await expect(
      web.getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    await screenshot(page, "dzis-pelne", projectName);

    // "Podsumuj dzień" dialog (CMDaySummary)
    await web.getByRole("button", { name: /^Podsumuj dzień/ }).first().click();
    await expect(page.getByRole("dialog", { name: "Podsumuj dzień" })).toBeVisible();
    await screenshot(page, "dzis-podsumuj-dzien", projectName);
  });

  test("screenshots of /onboarding/1–3 (mockups CMOnboarding*)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createUserAtOnboardingEnd(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/onboarding\/3$/);
    for (const step of [1, 2, 3]) {
      await page.goto(`/onboarding/${step}`);
      await expect(
        page.getByRole("button", { name: /^(Dalej|Zacznij dzień)/ }).locator("visible=true"),
      ).toBeVisible();
      await screenshot(page, `onboarding-${step}`, info.project.name);
    }
  });

  test("screenshots of /ustawienia/ogolne (mockups Settings, CMSettingsGeneral)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/ustawienia/ogolne");
    await expect(
      page.getByRole("heading", { name: "Profil", exact: true }),
    ).toBeVisible();
    await screenshot(page, "ustawienia-ogolne", info.project.name);
  });

  test("screenshots of /ustawienia/konto and /ustawienia/powiadomienia (mockups S2SettingsAccount, S2SettingsNotifications, CMSettingsAccount, CMSettingsNotifications)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const userId = await createAccount(page, projectName);
    // Three habits as in the mockup; two with a reminder
    const water = await seedHabit(userId, { name: "Woda 2 l" });
    await seedHabit(userId, {
      name: "Rozciąganie",
      type: "weekdays",
      weekdays: [1, 3, 5, 7],
    });
    await seedHabit(userId, {
      name: "Angielski",
      type: "times_per_week",
      timesPerWeek: 4,
    });
    const admin = adminClient();
    await admin.from("habits").update({ remind_at: "12:00" }).eq("id", water);
    await admin
      .from("notification_settings")
      .upsert(
        { user_id: userId, habits_enabled: true, quiet_enabled: true },
        { onConflict: "user_id" },
      );

    await page.goto("/ustawienia/konto");
    await expect(
      page.getByRole("heading", { name: "Sesje", exact: true }),
    ).toBeVisible();
    await screenshot(page, "ustawienia-konto", projectName);

    await page.goto("/ustawienia/powiadomienia");
    await expect(
      page.getByRole("heading", { name: "Przypomnienia nawyków" }),
    ).toBeVisible();
    // The push state is detected in the browser (in CI without VAPID: "nieskonfigurowany")
    await expect(
      page
        .getByTestId("notification-channels-card")
        .getByRole("switch", { name: "Push na tym urządzeniu" }),
    ).toBeDisabled();
    await screenshot(page, "ustawienia-powiadomienia", projectName);
  });

  test("screenshot of 404 after signing in (mockup CNotFound)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/xyz");
    await expect(
      page.getByRole("heading", { name: "Tej strony nie ma" }),
    ).toBeVisible();
    await screenshot(page, "404-zalogowany", info.project.name);
  });

  test("screenshots of /kalendarz and /ustawienia/kalendarz (mockups Calendar…, BlockDialog, ScopeDialog, CategoryDialog, Settings)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const { userId, categories } = await createCalendarAccount(page, projectName);
    // The fixed week with a few blocks: a series with tasks, a one-off block and two overlapping ones
    const mathsId = await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
      categoryId: categories["Nauka"],
      recurrence: { freq: "weekly" },
    });
    await seedTask(userId, mathsId, TUESDAY, "Zadania z analizy", true);
    await seedTask(userId, mathsId, TUESDAY, "Powtórka wzorów");
    await seedBlock(userId, {
      title: "Bieg",
      date: "2027-01-13",
      startMin: 420,
      categoryId: categories["Sport"],
    });
    await seedBlock(userId, {
      title: "Projekt",
      date: TUESDAY,
      startMin: 840,
      durationMin: 120,
      categoryId: categories["Praca"],
    });
    await seedBlock(userId, {
      title: "Siłownia",
      date: "2027-01-14",
      startMin: 1080,
      categoryId: categories["Sport"],
    });

    const week = `/kalendarz?widok=tydzien&data=${TUESDAY}`;
    const block = page.getByRole("button", { name: /Matematyka/ });

    await page.goto(week);
    await expect(block).toBeVisible();
    await screenshot(page, "kalendarz-tydzien", projectName);

    // Block popover and scope dialog (editing a block of a series)
    await block.click();
    await expect(
      page.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toContainText("Powtórka wzorów");
    await screenshot(page, "kalendarz-dymek-bloku", projectName);
    await page.getByRole("button", { name: "Edytuj" }).click();
    await expect(
      page.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(
      page.getByRole("dialog", {
        name: "Zapisać zmianę w bloku cyklicznym?",
      }),
    ).toBeVisible();
    await screenshot(page, "kalendarz-okno-zakresu", projectName);
    await page.getByRole("button", { name: "Anuluj" }).click();
    // "Anuluj" in the scope dialog returns to the block form
    await expect(
      page.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByRole("button", { name: "Dodaj blok", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeVisible();
    await screenshot(page, "kalendarz-okno-nowy-blok", projectName);

    // The web has no categories panel: the category dialog comes from "+ Nowa" in the block dialog
    await page.getByRole("button", { name: "+ Nowa" }).click();
    await expect(
      page.getByRole("dialog", { name: "Nowa kategoria" }),
    ).toBeVisible();
    await screenshot(page, "kalendarz-okno-kategorii", projectName);
    // "Anuluj" in the category dialog returns to the block dialog
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog", { name: "Nowy blok" })).toBeVisible();
    await page.getByRole("button", { name: "Anuluj" }).click();

    await page.goto(`/kalendarz?widok=dzien&data=${TUESDAY}`);
    await expect(page.locator("#tresc").getByTestId("grid-scroll")).toBeVisible();
    await screenshot(page, "kalendarz-dzien", projectName);

    await page.goto(`/kalendarz?widok=miesiac&data=${TUESDAY}`);
    await expect(page.getByTestId(`cell-${TUESDAY}`)).toBeVisible();
    await screenshot(page, "kalendarz-miesiac", projectName);

    await page.goto("/ustawienia/kalendarz");
    await expect(
      page
        .getByTestId("categories-card")
        .getByRole("heading", { name: "Kategorie" }),
    ).toBeVisible();
    await screenshot(page, "ustawienia-kategorie", projectName);
  });

  test("screenshots of renewals in the calendar (mockups S2Calendar, S2CalendarRenewal, S2CalendarMonth)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const { userId, categories } = await createCalendarAccount(page, projectName);
    await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
      categoryId: categories["Nauka"],
    });
    // Netflix on Saturday of the fixed week (16 Jan 2027), "43 zł" every month
    await seedRenewal(page, userId, {
      title: "Netflix",
      amount: 43,
      date: "2027-01-16",
    });

    await page.goto(`/kalendarz?widok=tydzien&data=${TUESDAY}`);
    const entry = page.getByRole("button", { name: "Netflix · 43,00 zł" });
    await expect(entry).toBeVisible();
    await entry.click();
    // Popover from the CMCalendarRenewal mockup (a renewal is read-only in the calendar)
    await expect(
      page.getByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toContainText("w kalendarzu tylko je widać");
    await screenshot(page, "kalendarz-dymek-odnowienia", projectName);

    await page.goto(`/kalendarz?widok=miesiac&data=${TUESDAY}`);
    await expect(
      page
        .getByTestId("cell-2027-01-16")
        .getByRole("button", { name: "Netflix · 43,00 zł" }),
    ).toBeVisible();
    await screenshot(page, "kalendarz-miesiac-odnowienie", projectName);
  });

  test("screenshots of /nawyki and /nawyki/[id] (mockups Habits, HabitDetail, HabitDialog, SleepDialog)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const userId = await createAccount(page, projectName);
    // Two habits with checks from the last days and 10 nights of sleep; dates relative to today, because the screen
    // always shows today
    const today = warsawToday();
    const water = await seedHabit(userId, { name: "Woda 2 l", sinceDaysAgo: 40 });
    const reading = await seedHabit(userId, {
      name: "Czytanie",
      sinceDaysAgo: 40,
      type: "weekdays",
      weekdays: [1, 2, 3, 4, 5],
    });
    const checks = [];
    for (let i = 1; i <= 20; i++) {
      if (i % 4 !== 0)
        checks.push({
          habit_id: water,
          user_id: userId,
          date: shiftDate(today, -i),
        });
      if (i % 3 !== 0)
        checks.push({
          habit_id: reading,
          user_id: userId,
          date: shiftDate(today, -i),
        });
    }
    const { error } = await adminClient()
      .from("habit_checks")
      .insert(checks);
    if (error)
      throw new Error(`Could not seed the habit checks: ${error.message}`);
    for (let i = 0; i < 10; i++)
      await seedSleep(
        userId,
        i,
        i % 3 === 0 ? "00:10" : "23:15",
        i % 2 === 0 ? "07:05" : "06:40",
      );

    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");
    await expect(web.getByRole("link", { name: "Woda 2 l" })).toBeVisible();
    await screenshot(page, "nawyki", projectName);

    await web
      .getByRole("button", { name: "Dodaj nawyk", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Jaki nawyk?" }),
    ).toBeVisible();
    await screenshot(page, "nawyki-okno-nawyku", projectName);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    // The last three nights have entries, so the dialog opens the last one for editing
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Edytuj wpis snu" }),
    ).toBeVisible();
    await screenshot(page, "nawyki-okno-snu", projectName);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.goto(`/nawyki/${water}`);
    await expect(
      page
        .getByTestId("web-habit")
        .getByRole("heading", { name: "Woda 2 l", level: 1 }),
    ).toBeVisible();
    await screenshot(page, "nawyk-szczegoly", projectName);
  });

  test("screenshots of /sport and its subpages (mockups CMSport, CMRunDialog, CMRunStats, CMGymSummary, CMGymLog, CMWorkoutTemplates, CMExerciseDetail)", async ({
    page,
  }, info) => {
    const projectName = info.project.name;
    const userId = await createAccount(page, projectName);
    // A template for the day after tomorrow (plan in the calendar), runs from the last weeks and two gym workouts with
    // sets
    const today = warsawToday();
    const { id: templateId, exercises } = await seedTemplate(userId, {
      name: "Push",
      weekdays: [weekdayOf(shiftDate(today, 2))],
      startTime: "18:30",
      exercises: [
        { name: "Wyciskanie leżąc", sets: 3, reps: "8–10" },
        { name: "Wyciskanie nad głowę", sets: 3, reps: "10" },
      ],
    });
    for (const [daysAgo, km, seconds, kind] of [
      [1, 8, 2880, "easy"],
      [4, 6, 1860, "tempo"],
      [8, 12, 4500, "long"],
      [12, 8, 2850, "easy"],
      [19, 10, 3420, "easy"],
      [26, 5, 1500, "intervals"],
    ] as const) {
      await seedRun(userId, { daysAgo, km, seconds, kind });
    }
    const benchPress = exercises["Wyciskanie leżąc"];
    const overheadPress = exercises["Wyciskanie nad głowę"];
    await seedWorkout(userId, {
      daysAgo: 7,
      title: "Push",
      sets: [
        [60, 60, 57.5].map((kg) => ({ exerciseId: benchPress, kg, reps: 8 })),
        [35, 35, 35].map((kg) => ({ exerciseId: overheadPress, kg, reps: 10 })),
      ],
    });
    const workout = await seedWorkout(userId, {
      daysAgo: 2,
      title: "Push",
      sets: [
        [62.5, 62.5, 60].map((kg) => ({ exerciseId: benchPress, kg, reps: 8 })),
        [35, 37.5, 37.5].map((kg) => ({ exerciseId: overheadPress, kg, reps: 9 })),
      ],
    });

    await page.goto("/sport");
    const web = page.getByTestId("web-sport");
    await expect(
      web.getByRole("heading", { name: "Sport", level: 1, exact: true }),
    ).toBeVisible();
    await screenshot(page, "sport", projectName);

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Bieg/ }).click();
    await expect(
      page.getByRole("dialog", { name: "Jaki bieg?" }),
    ).toBeVisible();
    await screenshot(page, "sport-okno-biegu", projectName);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(web.getByTestId("sport-calendar")).toBeVisible();
    await screenshot(page, "sport-kalendarz", projectName);

    await page.goto("/sport/bieg");
    await expect(
      page.getByRole("heading", { name: "Bieg / statystyki", level: 1 }),
    ).toBeVisible();
    await screenshot(page, "sport-bieg", projectName);

    // Completed gym workout: the summary, and the entry after "Edytuj"
    await page.goto(`/sport/trening/${workout}`);
    await expect(page.getByTestId("gym-summary")).toBeVisible();
    await screenshot(page, "sport-podsumowanie", projectName);
    await page.getByRole("button", { name: "Edytuj", exact: true }).click();
    await expect(page.getByRole("button", { name: "Gotowe" })).toBeVisible();
    await screenshot(page, "sport-trening", projectName);

    await page.goto("/sport/szablony");
    await expect(
      page.getByRole("heading", { name: "Szablony", level: 1 }),
    ).toBeVisible();
    await screenshot(page, "sport-szablony", projectName);

    await page.goto(`/sport/szablony/${templateId}`);
    await expect(
      page.getByRole("heading", { name: /^Edytuj: /, level: 1 }),
    ).toBeVisible();
    await screenshot(page, "sport-szablon-edytor", projectName);

    await page.goto(`/sport/cwiczenia/${benchPress}`);
    await expect(
      page.getByRole("heading", { name: "Wyciskanie leżąc", level: 1 }),
    ).toBeVisible();
    await screenshot(page, "sport-cwiczenie", projectName);

    // Main calendar with the workout preview (the week of the workout from 2 days ago)
    await page.goto(`/kalendarz?widok=tydzien&data=${shiftDate(today, -2)}`);
    await expect(
      page.getByRole("link", { name: /Push/ }).first(),
    ).toBeVisible();
    await screenshot(page, "kalendarz-sport", projectName);
  });

  test("screenshots of /hasla (mockups CMVaultSetup, CMPasswordAdd, CMPasswords, CMPasswordCategories, CMVaultLocked, CMVaultReset)", async ({
    page,
  }, info) => {
    // PBKDF2 while setting up the vault
    test.setTimeout(90_000);
    const projectName = info.project.name;
    await createPagesAccount(page, projectName);

    // Setting up the vault (CMVaultSetup)
    await page.goto("/hasla");
    const setupDialog = page.getByRole("dialog", {
      name: "Ustaw hasło główne sejfu",
    });
    await expect(setupDialog).toBeVisible();
    await screenshot(page, "hasla-ustawianie", projectName);
    const masterPassword = `Glowne-${Date.now()}-Kl3ucz!Dluuugie`;
    await setupDialog.getByLabel("Hasło główne", { exact: true }).fill(masterPassword);
    await setupDialog.getByLabel("Powtórz hasło", { exact: true }).fill(masterPassword);
    await setupDialog
      .getByRole("checkbox", {
        name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać.",
      })
      .click();
    await setupDialog.getByRole("button", { name: "Utwórz sejf" }).click();
    const vaultBar = page.getByRole("region", { name: "Stan sejfu" });
    await expect(vaultBar).toBeVisible({ timeout: 20_000 });

    // Password dialog with the generator (CMPasswordAdd)
    await page.locator("header").getByRole("button", { name: "Dodaj hasło", exact: true }).click();
    const dialog = page.getByRole("dialog").filter({ hasText: "nowe hasło · krok" });
    await dialog.getByLabel("Serwis", { exact: true }).fill("GitHub");
    await dialog.getByLabel("Adres", { exact: true }).fill("github.com");
    await dialog.getByLabel("Login", { exact: true }).fill("mejson");
    await dialog.getByRole("button", { name: "Dalej", exact: true }).click();
    await dialog.getByLabel("Hasło", { exact: true }).fill("Przykladowe-Haslo-1!");
    await screenshot(page, "hasla-dodawanie", projectName);
    await dialog.getByRole("button", { name: "Dalej", exact: true }).click();
    await dialog.getByRole("button", { name: "Dodaj do sejfu", exact: true }).click();

    // Open vault with the report ready and entry details (CMPasswords)
    await expect(
      page.getByRole("region", { name: "GitHub" }).getByText(/^siła: mocne/),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await screenshot(page, "hasla-odblokowane", projectName);

    // Categories (CMPasswordCategories)
    await page.getByRole("button", { name: "Edytuj kategorie", exact: true }).click();
    const categories = page.getByRole("dialog", { name: "Kategorie" });
    await expect(categories).toBeVisible();
    await screenshot(page, "hasla-kategorie", projectName);
    await categories.getByRole("button", { name: "Gotowe", exact: true }).click();

    // Locked vault (CMVaultLocked): the card over a blurred skeleton without entry names
    await vaultBar.getByRole("button", { name: "Zablokuj teraz" }).click();
    const card = page.getByRole("dialog", { name: "Sejf jest zablokowany" });
    await expect(card).toBeVisible();
    await screenshot(page, "hasla-zablokowane", projectName);

    // Vault reset (CMVaultReset) from the lock card
    await card.getByRole("button", { name: "Nie pamiętasz hasła głównego?" }).click();
    const reset = page.getByRole("alertdialog", { name: "Zresetować sejf?" });
    await expect(reset.getByText("1 hasło i 0 notatek", { exact: true })).toBeVisible();
    await screenshot(page, "hasla-reset", projectName);
  });

  test("screenshots of Pages (mockups CMPage, CMPageNew, CMPageColumnEdit, CMPageFilter, CMPageRow, CMPageBoard)", async ({ page }, info) => {
    const projectName = info.project.name;
    const userId = await createPagesAccount(page, projectName);

    await createPage(page, "Mieszkanie");
    await screenshot(page, "strony-nowa", projectName);

    await seedFromTemplate(page, userId, "plugins", "Pluginy Claude Code", [
      { Nazwa: "Superpowers", Repozytorium: "github.com/obra/superpowers", Status: "Używam", "Do czego": "Workflow", Dodano: "2026-11-02", Ocena: 5 },
      { Nazwa: "Security Review", Repozytorium: "github.com/anthropics/claude-code", Status: "Do sprawdzenia", "Do czego": "Bezpieczeństwo", Dodano: "2026-11-12" },
      { Nazwa: "Task Master", Status: "Porzucone", "Do czego": "Workflow", Dodano: "2026-10-01", Ocena: 2 },
    ]);
    await screenshot(page, "strony-tabela", projectName);
    await page.getByRole("button", { name: "Edytuj kolumnę: Status", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Kolumna „Status”" })).toBeVisible();
    await screenshot(page, "strony-kolumna", projectName);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Filtr", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Filtry" })).toBeVisible();
    await screenshot(page, "strony-filtr", projectName);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Menu strony Pluginy Claude Code", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Strona Pluginy Claude Code" })).toBeVisible();
    await screenshot(page, "strony-menu-strony", projectName);
    await page.keyboard.press("Escape");
    // Hide the sidebar, then show it again, so later screenshots have it
    await page.keyboard.press("Control+\\");
    await expect(page.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" })).toBeVisible();
    await screenshot(page, "strony-schowany-pasek", projectName);
    await page.keyboard.press("Control+\\");
    // "Otwórz" appears when the row is hovered
    await page.getByRole("row").filter({ hasText: "Superpowers" }).hover();
    await page.getByRole("button", { name: "Otwórz: Superpowers" }).click();
    await expect(page.getByRole("dialog", { name: "Wiersz: Superpowers" })).toBeVisible();
    await screenshot(page, "strony-wiersz", projectName);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Dodaj widok" }).click();
    await page.getByRole("menuitem", { name: "Tablica" }).click();
    await expect(page.getByRole("region", { name: "Porzucone" })).toBeVisible();
    await screenshot(page, "strony-tablica", projectName);

    await page.goto("/ustawienia/kosz");
    // Two "Kosz" headings (top bar and page title)
    await expect(page.getByRole("heading", { name: "Kosz" }).filter({ visible: true }).first()).toBeVisible();
    await screenshot(page, "ustawienia-kosz", projectName);
  });

  test("screenshots of /projekty and a project page (mockups CMProjects, CMProjectsBoard, CMProject, CMProjectList)", async ({ page }, info) => {
    const projectName = info.project.name;
    const { userId, today } = await createNoonAccount(page, projectName);
    const day = (n: number) => shiftDate(today, n);
    const { id } = await seedProject(userId, {
      title: "rhytm v3",
      start: day(-30),
      due: day(25),
      resumed: day(-30),
      repo: "mejson/rhytm",
      description: "Przebudowa aplikacji na nowy układ i własny system projektów.",
      milestones: [
        { name: "Fundament", from: day(-30), to: day(-12) },
        { name: "Moduły", from: day(-11), to: day(8) },
        { name: "Wydanie", from: day(9), to: day(25) },
      ],
      tasks: [
        { title: "Model danych", doneOn: day(-20), milestone: 0 },
        { title: "Logowanie", doneOn: day(-13), milestone: 0 },
        { title: "Kalendarz", doneOn: day(-6), milestone: 1 },
        { title: "Przegląd tygodnia", doneOn: day(-1), milestone: 1 },
        { title: "Ustawienia i kosz", status: "doing", due: day(2), priority: "hi", milestone: 1 },
        { title: "Eksport danych", due: day(6), milestone: 1 },
        { title: "Testy z użytkownikami", due: day(15), priority: "lo", milestone: 2 },
      ],
    });
    await seedProject(userId, { title: "Projekt z baz danych", area: "Studia", start: day(-20), due: day(5), resumed: day(-20), tasks: [{ title: "Schemat", doneOn: day(-9) }, { title: "Zapytania" }, { title: "Raport" }] });
    await seedProject(userId, { title: "Portfolio", status: "plan", area: "Klient", start: day(12), due: day(60) });
    await seedProject(userId, { title: "Strona Fanaberii", status: "done", area: "Klient", start: day(-60), due: day(-10), finished: day(-12), tasks: [{ title: "Wdrożenie", doneOn: day(-12) }] });

    await page.goto("/projekty");
    await expect(page.getByRole("tabpanel").getByRole("row").filter({ hasText: "rhytm v3" })).toHaveCount(1);
    await screenshot(page, "projekty", projectName);
    await page.getByRole("radio", { name: "Tablica" }).click();
    await expect(page.getByRole("article", { name: "Portfolio", exact: true })).toBeVisible();
    await screenshot(page, "projekty-tablica", projectName);

    await page.goto(`/projekty/${id}`);
    await expect(page.getByRole("article", { name: "Ustawienia i kosz", exact: true })).toBeVisible();
    await screenshot(page, "projekt", projectName);
    await page.getByRole("radio", { name: "Lista" }).click();
    await expect(page.getByText("Testy z użytkownikami")).toBeVisible();
    await screenshot(page, "projekt-lista", projectName);
  });

  test("screenshots of /pieniadze and /pieniadze/subskrypcje", async ({ page }, info) => {
    const projectName = info.project.name;
    const userId = await createPagesAccount(page, projectName);
    await openSubscriptions(page);
    const today = warsawToday();
    const price = (amount: number, cycle: "month" | "year") => ({ amount, cycle });
    await seedRows(userId, await subscriptionsPageId(userId), [
      { Nazwa: "Spotify", "Kwota cykliczna": price(23.99, "month"), "Data odnowienia": today, Kategoria: "Rozrywka", Aktywna: true },
      { Nazwa: "Netflix", "Kwota cykliczna": price(43, "month"), "Data odnowienia": shiftDate(today, 6), Kategoria: "Rozrywka", Aktywna: true },
      { Nazwa: "Strava", "Kwota cykliczna": price(249.99, "year"), "Data odnowienia": shiftDate(today, 40), Kategoria: "Sport", Aktywna: true },
      { Nazwa: "Disney+", "Kwota cykliczna": price(37.99, "month"), "Data odnowienia": shiftDate(today, 9), Kategoria: "Rozrywka", Aktywna: false },
    ]);

    await page.goto("/pieniadze");
    await expect(page.getByRole("row").filter({ hasText: "Spotify" })).toHaveCount(1);
    await screenshot(page, "pieniadze", projectName);

    await page.goto("/pieniadze/subskrypcje");
    // The "Subskrypcje" table, not the split by kind above it
    await expect(page.getByRole("row").filter({ hasText: /Spotify|Netflix|Strava|Disney/ })).toHaveCount(4);
    await screenshot(page, "pieniadze-subskrypcje", projectName);
    await page.getByRole("radio", { name: "Karty" }).click();
    await expect(page.getByRole("article")).toHaveCount(4);
    await screenshot(page, "pieniadze-subskrypcje-karty", projectName);
  });
});
