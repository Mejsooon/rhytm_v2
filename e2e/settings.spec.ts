import { readFile } from "node:fs/promises";

import type { Browser } from "@playwright/test";
import { expect, settleNavigations, test } from "./helpers/test";

import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./helpers/account";
import { isSaveAction, waitForSave } from "./helpers/calendar";
import { latestLinkFor } from "./helpers/mailpit";
import { openSubscriptions, trashRow, createPagesAccount, seedPage, seedTables } from "./helpers/pages";
import { warsawToday, createAccount, seedHabit } from "./helpers/habits";

test.describe("general settings", () => {
  // Shorter action timeout: an error shows which line got stuck (instead of the general test timeout)
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("changing the name, weight validation and the sleep goal", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/ogolne");
    // Regression: the tab bar must not widen the page
    await expect(
      page.getByRole("heading", { name: "Profil", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    // Every change saves itself after a moment: wait for the server action's response
    const card = (name: string) => page.getByTestId(name).filter({ visible: true });
    const save = () => waitForSave(page);

    // There is no picture yet
    await expect(card("profile-card").getByText(/Bez zdjęcia pokażemy inicjał/)).toBeVisible();
    await expect(card("profile-card").getByRole("button", { name: "Wgraj zdjęcie" })).toBeVisible();
    await expect(card("profile-card").getByRole("button", { name: "Usuń" })).toHaveCount(0);
    await Promise.all([save(), card("profile-card").getByLabel("Wyświetlana nazwa").fill("Nowa Nazwa")]);
    await expect(page.getByText("Zapisano · przed chwilą")).toBeVisible();

    const counter = (name: string) => page.getByRole("group", { name, exact: true }).filter({ visible: true });
    await expect(counter("Cel snu")).toContainText("8 h");
    await Promise.all([save(), page.getByRole("button", { name: "Cel snu: więcej" }).click()]);
    await expect(counter("Cel snu")).toContainText("8 h 15 min");
    await expect(counter("Treningi w tygodniu")).toContainText("3 treningi");
    await Promise.all([save(), page.getByRole("button", { name: "Treningi w tygodniu: więcej" }).click()]);

    // Running switched off has no kilometre goal; the last sport cannot be switched off
    await expect(counter("Kilometry biegu w tygodniu")).toContainText("25 km");
    const running = card("sport-card").getByRole("switch", { name: "Bieganie" });
    await Promise.all([save(), running.click()]);
    await expect(counter("Kilometry biegu w tygodniu")).toHaveCount(0);

    // After a reload everything comes from the database, the name in the sidebar too
    await page.reload();
    await expect(card("profile-card").getByLabel("Wyświetlana nazwa")).toHaveValue("Nowa Nazwa");
    await expect(page.getByRole("navigation", { name: "Główna nawigacja" }).getByText("Nowa Nazwa")).toBeVisible();
    await expect(counter("Cel snu")).toContainText("8 h 15 min");
    await expect(counter("Treningi w tygodniu")).toContainText("4 treningi");
    await expect(running).toHaveAttribute("aria-checked", "false");

    await card("profile-card").getByLabel("Waga").fill("20");
    await expect(card("profile-card").getByText("Podaj liczbę 30–250.")).toBeVisible();
    await page.waitForTimeout(1500);
    const { data } = await adminClient().from("profiles").select("weight_kg, sleep_goal_min").eq("user_id", userId).single();
    expect(data).toEqual({ weight_kg: null, sleep_goal_min: 495 });
  });
  test("\"Wygląd i region\": the 12 h format is saved and stays after a reload (web)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/ogolne");
    const card = page.getByTestId("appearance-card");
    const g24 = card.getByRole("radio", { name: "24 h", exact: true });
    const g12 = card.getByRole("radio", { name: "12 h", exact: true });
    await expect(g24).toHaveAttribute("aria-checked", "true");

    await Promise.all([waitForSave(page), g12.click()]);
    await expect(g12).toHaveAttribute("aria-checked", "true");

    await page.reload();
    await expect(
      page.getByTestId("appearance-card").getByRole("radio", { name: "12 h", exact: true }),
    ).toHaveAttribute("aria-checked", "true");
    const { data } = await adminClient().from("profiles").select("clock").eq("user_id", userId).single();
    expect(data?.clock).toBe("12");
  });

  test("email card: changing the address through links sent to both addresses", async ({
    page,
  }, info) => {
    const oldEmail = uniqueEmail(info.project.name);
    const newEmail = uniqueEmail(`${info.project.name}-nowy`);
    const password = randomPassword();
    await createConfirmedUser(oldEmail, password);
    await logInViaForm(page, oldEmail, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const card = page.getByTestId("email-card").filter({ visible: true });
    await expect(card.getByText(oldEmail.toLowerCase())).toBeVisible();
    await card.getByRole("button", { name: "Zmień e-mail" }).click();
    await card.getByLabel("Nowy e-mail").fill(newEmail);
    await card.getByRole("button", { name: "Wyślij link potwierdzający" }).click();
    await expect(card.getByText(/^Kliknij link w obu wiadomościach/)).toBeVisible();
    await expect(card.getByText("czeka na potwierdzenie")).toBeVisible();

    // double_confirm_changes: one email to each address; the change takes effect after both clicks
    const oldLink = await latestLinkFor(oldEmail);
    const newLink = await latestLinkFor(newEmail);
    await page.goto(oldLink);
    await page.getByRole("button", { name: "Potwierdź zmianę" }).click();
    // The card removes `?email=potwierdzono` from the address right after loading
    await expect(page).toHaveURL(/\/ustawienia\/konto(\?email=potwierdzono)?$/);
    await expect(
      page
        .getByTestId("email-card").filter({ visible: true })
        .getByText(
          "Link potwierdzony. Kliknij jeszcze link na drugim adresie.",
        ),
    ).toBeVisible();
    await page.goto(newLink);
    await page.getByRole("button", { name: "Potwierdź zmianę" }).click();
    await expect(page).toHaveURL(/\/ustawienia\/konto(\?email=potwierdzono)?$/);
    await expect(
      page.getByTestId("email-card").filter({ visible: true }).getByText(newEmail.toLowerCase()),
    ).toBeVisible();
  });

  test("\"Usuń konto\": typing \"USUŃ\" → sign-out with a message, sign-in → /konto-usuniete → \"Przywróć konto\"", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const card = page.getByTestId("delete-account-card").filter({ visible: true });
    await expect(
      card.getByText(/Masz 30 dni na zmianę decyzji|usunięte na stałe po 30 dniach/).filter({ visible: true }),
    ).toBeVisible();
    await card.getByRole("button", { name: "Usuń konto…" }).click();
    const dialog = page.getByRole("dialog", { name: "Usunąć konto?" });
    const confirmButton = dialog.getByRole("button", { name: "Usuń konto", exact: true });
    await expect(confirmButton).toBeDisabled();
    await dialog.getByLabel("Wpisz USUŃ, żeby potwierdzić").fill("USUŃ");
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();

    await expect(page).toHaveURL(/\/logowanie\?konto=usuniete$/);
    await expect(
      page.getByText(
        "Konto oznaczone do usunięcia. Przez 30 dni możesz je przywrócić — wystarczy się zalogować.",
      ),
    ).toBeVisible();

    // Signing in leads to the restore screen; the app is closed
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/konto-usuniete$/);
    await expect(
      page.getByRole("heading", {
        name: /Konto (zaplanowane do usunięcia|czeka na usunięcie)/,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(email.toLowerCase()).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Eksportuj dane/ }),
    ).toHaveAttribute("href", "/api/eksport");
    await page.goto("/ustawienia/ogolne");
    await expect(page).toHaveURL(/\/konto-usuniete$/);

    await page.getByRole("button", { name: "Przywróć konto" }).click();
    await page.getByRole("link", { name: "Przejdź do aplikacji" }).click();
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/ustawienia/ogolne");
    await expect(page.getByLabel("Wyświetlana nazwa")).toHaveValue(
      "Mejson E2E",
    );
    await page.goto("/ustawienia/konto");
    await expect(
      page.getByTestId("email-card").filter({ visible: true }).getByText(email.toLowerCase()),
    ).toBeVisible();
    await page.goto("/konto-usuniete");
    await expect(page).toHaveURL(/\/dzis$/);
  });
});

// A separate browser context = a separate session (another user agent → another label on the session list)
async function openSecondBrowser(
  browser: Browser,
  baseURL: string | undefined,
  userAgent?: string,
) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    userAgent,
  });
  settleNavigations(context);
  const otherPage = await context.newPage();
  return { context, otherPage };
}

test.describe("settings: account and security", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  // Settings cards stream in Suspense: when they are revealed, the DOM for a moment has a hidden copy from the server
  // HTML (id with `_R_`) next to the client's copy (`_r_`), so tests narrow to the visible card.
  test("password change: wrong current one → message, right one → success, signing in with the new password", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const card = page.getByTestId("password-card").filter({ visible: true });
    await card.getByRole("button", { name: "Zmień hasło…" }).click();
    const dialog = page.getByRole("dialog", { name: "Zmień hasło do konta" });
    const newPassword = randomPassword();
    await dialog.getByLabel("Obecne hasło").fill("Zle-Haslo-12345");
    await dialog.getByLabel("Nowe hasło", { exact: true }).fill(newPassword);
    await dialog.getByLabel("Powtórz nowe").fill(newPassword);
    await dialog.getByRole("button", { name: "Zmień hasło" }).click();
    await expect(dialog.getByText("Obecne hasło jest nieprawidłowe.")).toBeVisible();

    await dialog.getByLabel("Obecne hasło").fill(password);
    await dialog.getByRole("button", { name: "Zmień hasło" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(card.getByText("Hasło zmienione. Wylogowaliśmy inne urządzenia.")).toBeVisible();

    const fresh = await openSecondBrowser(browser, baseURL);
    await logInViaForm(fresh.otherPage, email, newPassword);
    await expect(fresh.otherPage).toHaveURL(/\/dzis$/);
    await fresh.context.close();

    const { context, otherPage } = await openSecondBrowser(browser, baseURL);
    await logInViaForm(otherPage, email, password);
    await expect(
      otherPage.getByText("Nieprawidłowy e-mail albo hasło"),
    ).toBeVisible();
    await context.close();
  });

  test("sessions: a second browser on the list, \"Wyloguj\" for one and \"Wyloguj wszystkie inne\"", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    const iphone = await openSecondBrowser(
      browser,
      baseURL,
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    await logInViaForm(iphone.otherPage, email, password);
    await expect(iphone.otherPage).toHaveURL(/\/dzis$/);
    const windows = await openSecondBrowser(
      browser,
      baseURL,
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
    );
    await logInViaForm(windows.otherPage, email, password);
    await expect(windows.otherPage).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const sessions = page.getByTestId("sessions-card");
    await expect(sessions.getByText("3 aktywne sesje")).toBeVisible();
    await expect(sessions.getByText("Ta sesja", { exact: true })).toBeVisible();
    await expect(sessions.getByText("Safari · iPhone")).toBeVisible();
    await expect(sessions.getByText("Firefox · Windows")).toBeVisible();

    await sessions
      .getByRole("button", { name: "Wyloguj: Safari · iPhone" })
      .click();
    await expect(
      sessions.getByRole("status").getByText("Wylogowano: Safari · iPhone"),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByTestId("sessions-card").getByText("Safari · iPhone"),
    ).toHaveCount(0);

    const sessionsAgain = page.getByTestId("sessions-card");
    await sessionsAgain
      .getByRole("button", { name: "Wyloguj wszystkie inne" })
      .click();
    await expect(
      sessionsAgain.getByText("Wylogowano wszystkie inne urządzenia"),
    ).toBeVisible();
    await page.reload();
    const sessionsLast = page.getByTestId("sessions-card");
    await expect(sessionsLast.getByText("1 aktywna sesja")).toBeVisible();
    await expect(sessionsLast.getByText("Firefox · Windows")).toHaveCount(0);
    await expect(
      sessionsLast.getByRole("button", { name: "Wyloguj wszystkie inne" }),
    ).toBeDisabled();

    await expect(page).toHaveURL(/\/ustawienia\/konto$/);
    await iphone.context.close();
    await windows.context.close();
  });

  test("the export downloads a .json file with the \"tabele\" key", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const card = page.getByTestId("export-card");
    await expect(card.getByText("Ostatni eksport: nigdy")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      card.getByRole("button", { name: "Pobierz .json" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^humaday-export-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const json = JSON.parse(await readFile(await download.path(), "utf8"));
    expect(json.format).toBe("rhytm-eksport");
    expect(json.konto.email).toBe(email.toLowerCase());
    expect(Array.isArray(json.tabele.profiles)).toBe(true);
    expect(json.tabele.profiles).toHaveLength(1);
    await expect(card.getByText(/^Pobrano humaday-export-/)).toBeVisible();
    await expect(
      card.getByRole("button", { name: "Pobierz ponownie" }),
    ).toBeVisible();
  });
});

test.describe("settings: notifications", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("without VAPID: the push note; renewals, quiet hours and a habit reminder are saved", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const id = await seedHabit(userId, { name: "Czytanie" });

    await page.goto("/ustawienia/powiadomienia");
    const card = page.getByTestId("notification-channels-card");
    // CI has no VAPID keys → push is not configured, the switch is locked
    await expect(
      card.getByText("Push nie jest jeszcze skonfigurowany"),
    ).toBeVisible();
    await expect(
      card.getByRole("switch", { name: "Push na tym urządzeniu" }),
    ).toBeDisabled();
    await expect(
      card.getByRole("button", { name: "Wyślij testowe" }),
    ).toBeDisabled();

    // There is no "Zapisz" button: wait for the server action's response
    const saveResponse = () => page.waitForResponse(isSaveAction);

    const kinds = page.getByTestId("notification-kinds-card");
    const renewals = kinds.getByRole("switch", {
      name: "Odnowienia subskrypcji",
    });
    await expect(renewals).toHaveAttribute("aria-checked", "true");
    await Promise.all([saveResponse(), renewals.click()]);
    await expect(renewals).toHaveAttribute("aria-checked", "false");

    const quietHours = card.getByRole("switch", { name: "Cicha noc" });
    await Promise.all([saveResponse(), quietHours.click()]);
    await expect(card.getByText(/^Od 23:00 do 07:00 bez pusha/)).toBeVisible();
    await card.getByRole("combobox", { name: "Cicha noc od" }).click();
    await Promise.all([saveResponse(), page.getByRole("option", { name: "22:00" }).click()]);
    await expect(card.getByText(/^Od 22:00 do 07:00 bez pusha/)).toBeVisible();

    // Habit reminders need their kind switched on
    await Promise.all([
      saveResponse(),
      kinds.getByRole("switch", { name: "Przypomnienia nawyków" }).click(),
    ]);
    const habits = page.getByTestId("habit-reminders-card");
    await expect(habits.getByText("bez przypomnienia")).toBeVisible();
    await Promise.all([
      saveResponse(),
      habits.getByRole("switch", { name: "Przypomnienie: Czytanie" }).click(),
    ]);
    const time = habits.getByRole("combobox", { name: "Czytanie: godzina przypomnienia" });
    await expect(time).toHaveText("20:30");
    await time.click();
    await Promise.all([saveResponse(), page.getByRole("option", { name: "21:30" }).click()]);
    await expect(time).toHaveText("21:30");

    await page.reload();
    await expect(renewals).toHaveAttribute("aria-checked", "false");
    await expect(quietHours).toHaveAttribute("aria-checked", "true");
    await expect(card.getByText(/^Od 22:00 do 07:00 bez pusha/)).toBeVisible();
    await expect(time).toHaveText("21:30");

    // The habits module shows the reminder time (badge "przypomnienie 21:30")
    await page.goto(`/nawyki/${id}`);
    // The reminder is in the block under the button
    await page.getByRole("button", { name: "Harmonogram", exact: true }).click();
    await expect(
      page
        .getByText(/przypomnienie 21:30|21:30 przypomnienie/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });
});

test.describe("Trash", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("a habit with history goes to the trash, comes back from it with its entries, and \"Opróżnij kosz\" requires typing the word", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    const id = await seedHabit(userId, { name: "Medytacja" });
    const admin = adminClient();
    const { error } = await admin.from("habit_checks").insert({ user_id: userId, habit_id: id, date: warsawToday() });
    expect(error).toBeNull();
    const habit = async () => (await admin.from("habits").select("id, habit_checks(date)").eq("user_id", userId)).data;

    const remove = async () => {
      await page.goto(`/nawyki/${id}`);
      await page.getByTestId("web-habit").getByRole("button", { name: "Więcej akcji" }).click();
      await page.getByRole("menuitem", { name: "Usuń nawyk…" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Usuń nawyk", exact: true }).click();
      await expect(page).toHaveURL(/\/nawyki$/);
      await page.goto("/ustawienia/kosz");
      await expect(trashRow(page, "Medytacja")).toContainText("Nawyk · 1 wpis");
    };

    await remove();
    expect(await habit()).toEqual([]);
    await trashRow(page, "Medytacja").getByRole("button", { name: /^Przywróć/ }).click();
    await expect(page.getByText("Przywrócono „Medytacja” do modułu Nawyki")).toBeVisible();
    expect(await habit()).toEqual([{ id, habit_checks: [{ date: warsawToday() }] }]);

    await remove();
    await page.getByRole("button", { name: "Opróżnij kosz" }).click();
    const dialog = page.getByRole("dialog", { name: "Opróżnić kosz?" });
    const emptyTrashButton = dialog.getByRole("button", { name: "Opróżnij kosz" });
    await expect(emptyTrashButton).toBeDisabled();
    await dialog.getByLabel("Wpisz OPRÓŻNIJ, żeby potwierdzić").fill("OPRÓŻNIJ");
    await emptyTrashButton.click();
    await expect(page.getByText("Nic tu nie leży")).toBeVisible();
    expect((await admin.from("trash_items").select("id").eq("user_id", userId)).data).toEqual([]);
  });
});

test.describe("Free plan", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("restoring a page with a 4th database from the trash shows the limit dialog, which leads to the plan", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    // Three databases within the limit; the system page, a former catalog page and a page without a database do not
    // count
    await openSubscriptions(page);
    await seedTables(userId, await seedPage(userId, "websites", "Strony WWW"), "websites");
    await seedPage(userId, null, "bez bazy");
    for (let i = 1; i <= 3; i++) await seedTables(userId, await seedPage(userId, null, `s${i}`), "people");
    // The fourth one is in the trash, so the limit is checked by restoring, not by "+"
    const fourthPageId = await seedPage(userId, null, "s4");
    await seedTables(userId, fourthPageId, "people");
    const { error: trashError } = await adminClient().from("pages").update({ deleted_at: new Date().toISOString() }).eq("id", fourthPageId);
    expect(trashError).toBeNull();
    // Test accounts are on Pro; go back to Free here
    const { error } = await adminClient().from("profiles").update({ plan: "free" }).eq("user_id", userId);
    expect(error).toBeNull();

    await page.goto("/ustawienia/kosz");
    await trashRow(page, "s4").getByRole("button", { name: /^Przywróć/ }).click();
    const dialog = page.getByRole("dialog", { name: "Masz już 3 z 3 baz danych" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: /^Porównaj plany/ }).click();
    await expect(page).toHaveURL(/\/ustawienia\/plan$/);
    // In the plan screen's content (the sidebar no longer has a plan card)
    await expect(page.locator("main").getByText("3 / 3", { exact: true })).toBeVisible();
  });
});
