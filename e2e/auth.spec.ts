import type { Page } from "@playwright/test";
import { expect, settleNavigations, test } from "./helpers/test";

import { countMailsFor, latestCodeFor, latestLinkFor } from "./helpers/mailpit";
import {
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
  waitForTurnstile,
} from "./helpers/account";

// All account tests need a local Supabase (supabase start) and Mailpit; in CI E2E_SUPABASE=1 turns them on
test.describe("account", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  async function expectNavigation(page: Page) {
    await expect(
      page.getByRole("navigation", { name: "Główna nawigacja" }),
    ).toBeVisible();
  }

  test("registration → wrong code → code from the email → onboarding", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();

    await page.goto("/rejestracja");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByRole("checkbox").click();
    await waitForTurnstile(page);
    await page.getByRole("button", { name: "Utwórz konto" }).click();

    await expect(
      page.getByRole("heading", { name: "Sprawdź skrzynkę" }),
    ).toBeVisible();

    // The code comes from Mailpit; first try one that is certainly different
    const code = await latestCodeFor(email);
    await page.getByLabel("Kod z e-maila").fill(code === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Potwierdź e-mail" }).click();
    await expect(page.getByText("Ten kod się nie zgadza.")).toBeVisible();
    await page.getByLabel("Kod z e-maila").fill(code);
    await page.getByRole("button", { name: "Potwierdź e-mail" }).click();
    await expect(
      page.getByRole("heading", { name: "E-mail potwierdzony" }),
    ).toBeVisible();

    // The whole wizard is covered in e2e/onboarding.spec.ts
    await page.getByRole("link", { name: "Dalej" }).click();
    await expect(page).toHaveURL(/\/zanim-zaczniesz$/);
    await page.getByRole("checkbox", { name: "Mam ukończone 16 lat" }).click();
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(page).toHaveURL(/\/onboarding\/1$/);
  });

  test("sign-in with an email with spaces and capital letters", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);

    await logInViaForm(page, ` ${email} `, password, "real");
    await expect(page).toHaveURL(/\/dzis$/);
    await expectNavigation(page);
  });

  test("sign-out from the account popover, then signing in again", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);

    await logInViaForm(page, email, password, "real");
    await expect(page).toHaveURL(/\/dzis$/);

    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      .getByRole("button", { name: /Mejson E2E/ })
      .click();
    await page.getByRole("button", { name: "Wyloguj się" }).click();
    await expect(page).toHaveURL(/\/logowanie$/);

    // Without a page reload: the form is empty and works at once
    await expect(page.locator('input[name="password"]')).toHaveValue("");
    await expect(page.getByRole("button", { name: "Zaloguj się", exact: true })).toBeEnabled();

    await page.goto("/dzis");
    await expect(page).toHaveURL(/\/logowanie$/);

    await logInViaForm(page, ` ${email} `, password, "real");
    await expect(page).toHaveURL(/\/dzis$/);
  });

  test("wrong password → \"Nieprawidłowy e-mail albo hasło\"", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    await createConfirmedUser(email, randomPassword());

    await logInViaForm(page, email, "to-nie-jest-haslo-123", "real");
    await expect(
      page.getByText("Nieprawidłowy e-mail albo hasło"),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/logowanie$/);
  });

  test("five wrong passwords lock sign-in in this browser, also after a reload", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    await createConfirmedUser(email, randomPassword());

    await logInViaForm(page, email, "to-nie-jest-haslo-123", "real");
    for (const text of ["Zostały 4 próby", "Zostały 3 próby", "Zostały 2 próby", "Została 1 próba"]) {
      await expect(page.getByText(text)).toBeVisible();
      // Every attempt needs a fresh Turnstile token
      await expect(page.getByText("Weryfikacja zakończona")).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    }
    await expect(page.getByText("Za dużo nieudanych prób")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Za dużo nieudanych prób")).toBeVisible();
    await expect(page.getByRole("button", { name: "Zaloguj się", exact: true })).toBeDisabled();
  });

  test("password reset: email → link → new password → /dzis", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    await createConfirmedUser(email, randomPassword());

    await page.goto("/reset-hasla");
    await page.locator('input[name="email"]').fill(email);
    await waitForTurnstile(page);
    await page.getByRole("button", { name: "Wyślij link" }).click();
    await expect(
      page.getByRole("heading", { name: "Sprawdź skrzynkę" }),
    ).toBeVisible();

    // Opening the link alone uses nothing up; the button sets the signed rhytm_recovery cookie
    const link = await latestLinkFor(email);
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Reset hasła" })).toBeVisible();
    await page.goto(link);
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(page).toHaveURL(/\/nowe-haslo$/);

    const newPassword = randomPassword();
    await page.locator('input[name="password"]').fill(newPassword);
    await page.locator('input[name="confirm"]').fill(newPassword);
    await page.getByRole("button", { name: "Zapisz i zaloguj się" }).click();
    await expect(page).toHaveURL(/\/dzis$/);

    // A clean context = no session
    const context = await browser.newContext({
      baseURL,
      viewport: page.viewportSize(),
    });
    settleNavigations(context);
    const secondPage = await context.newPage();
    await logInViaForm(secondPage, email, newPassword, "real");
    await expect(secondPage).toHaveURL(/\/dzis$/);
    // An ordinary session (password sign-in, without the reset link) cannot change the password without the old one
    await secondPage.goto("/nowe-haslo");
    await expect(
      secondPage.getByRole("heading", { name: "Link wygasł" }),
    ).toBeVisible();
    await context.close();
  });

  test("the same link a second time → \"Link wygasł\" → \"Wyślij nowy link\"", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();

    // The account goes through the form to get a real confirmation email
    await page.goto("/rejestracja");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByRole("checkbox").click();
    await waitForTurnstile(page);
    await page.getByRole("button", { name: "Utwórz konto" }).click();
    await expect(
      page.getByRole("heading", { name: "Sprawdź skrzynkę" }),
    ).toBeVisible();

    // The password given with the confirmation is the one that signs in, not the one from the first form
    const link = await latestLinkFor(email);
    const ownPassword = randomPassword();
    await page.goto(link);
    await page.locator('input[name="password"]').fill(ownPassword);
    await page.getByRole("button", { name: "Potwierdź e-mail" }).click();
    await expect(
      page.getByRole("heading", { name: "E-mail potwierdzony" }),
    ).toBeVisible();
    const context = await browser.newContext({ baseURL, viewport: page.viewportSize() });
    settleNavigations(context);
    const secondPage = await context.newPage();
    await logInViaForm(secondPage, email, password, "real");
    await expect(secondPage.getByText("Nieprawidłowy e-mail albo hasło")).toBeVisible();
    await logInViaForm(secondPage, email, ownPassword, "real");
    await expect(secondPage).toHaveURL(/\/zanim-zaczniesz$/);
    await context.close();

    // The link works once
    await page.goto(link);
    await page.locator('input[name="password"]').fill(ownPassword);
    await page.getByRole("button", { name: "Potwierdź e-mail" }).click();
    await expect(
      page.getByRole("heading", { name: "Link wygasł" }),
    ).toBeVisible();
    await page.locator('input[name="email"]').fill(email);
    await waitForTurnstile(page);
    await page.getByRole("button", { name: "Wyślij nowy link" }).click();
    await expect(
      page.getByText(
        "Jeśli konto z tym adresem istnieje, wysłaliśmy nowy link.",
      ),
    ).toBeVisible();
  });

  test("\"Wyślij nowy link\" for an expired reset link sends a new email", async ({
    page,
  }, info) => {
    // For a confirmed account, sending the confirmation link again sends nothing (on purpose), so the password reset
    // link checks that a new email goes out
    const email = uniqueEmail(info.project.name);
    await createConfirmedUser(email, randomPassword());
    const before = await countMailsFor(email.toLowerCase());

    await page.goto("/link-wygasl?type=recovery");
    await page.locator('input[name="email"]').fill(email);
    await waitForTurnstile(page);
    await page.getByRole("button", { name: "Wyślij nowy link" }).click();
    await expect(
      page.getByText(
        "Jeśli konto z tym adresem istnieje, wysłaliśmy nowy link.",
      ),
    ).toBeVisible();

    const link = await latestLinkFor(email, before + 1);
    expect(link).toContain("/auth/confirm");
    expect(link).toContain("type=recovery");
  });

  test("/xyz after signing in → \"Tej strony nie ma\"", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);

    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/xyz");
    await expect(
      page.getByRole("heading", { name: "Tej strony nie ma" }),
    ).toBeVisible();
    await expectNavigation(page);
  });
});
