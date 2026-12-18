import { expect, test } from "./helpers/test";

import {
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./helpers/account";

// Legal pages are public: they need neither a session nor Supabase
test("/regulamin and /prywatnosc are available without signing in", async ({ page }) => {
  await page.goto("/regulamin");
  await expect(page).toHaveURL(/\/regulamin$/);
  await expect(page.getByRole("heading", { name: "Regulamin" })).toBeVisible();

  await page.goto("/prywatnosc");
  await expect(page).toHaveURL(/\/prywatnosc$/);
  await expect(
    page.getByRole("heading", { name: "Polityka prywatności" }),
  ).toBeVisible();
});

// Regression: pages with Suspense must not have a second copy of the form in the HTML (fallback = the same content)
test("account screens have exactly one form", async ({ page }) => {
  await page.goto("/logowanie");
  await expect(page.locator('input[name="email"]')).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Zaloguj się", exact: true }),
  ).toHaveCount(1);

  await page.goto("/link-wygasl");
  await expect(page.locator('input[name="email"]')).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Wyślij nowy link" }),
  ).toHaveCount(1);
});

test.describe("app shell", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("the sidebar stays at the top when long content scrolls (web)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    // The shell streams in (Suspense), and <main> is final only once the module content is there. An element injected
    // earlier would disappear on replacement, and the page would not scroll.
    const content = page
      .getByTestId("web-today")
      .getByRole("region", { name: "Odczyt dnia" });
    await expect(content).toBeVisible();
    const sidebar = page.getByRole("navigation", { name: "Główna nawigacja" });
    await expect(sidebar).toBeVisible();

    // Make the content longer, so the window scrolls (sidebar: sticky top-0 h-dvh, only the content scrolls)
    await page.evaluate(() => {
      const filler = document.createElement("div");
      filler.style.height = "3000px";
      document.querySelector("main")!.appendChild(filler);
    });
    const contentTop = (await content.boundingBox())!.y;
    await page.evaluate(() => window.scrollBy(0, 300));
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);

    // The content moved, and the sidebar stayed at the top, at full window height
    expect((await content.boundingBox())!.y).toBeLessThan(contentTop);
    const frame = (await sidebar.boundingBox())!;
    expect(frame.y).toBe(0);
    expect(frame.height).toBe(900);
  });

  test("the sidebar hides with the button, stays hidden after a reload and comes back with Ctrl+\\ (web)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    await createConfirmedUser(email, password);
    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);

    const navigation = page.getByRole("navigation", {
      name: "Główna nawigacja",
      exact: true,
    });
    await expect(navigation).toBeVisible();

    await page.getByRole("button", { name: "Schowaj pasek boczny" }).click();
    await expect(navigation).toBeHidden();
    // The hidden sidebar is a rail with icons (S2SidebarCollapsed); the "Pokaż pasek boczny" button is in the top bar,
    // not in the rail
    const rail = page.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" });
    await expect(rail).toBeVisible();
    await expect(rail.getByRole("button", { name: /pasek boczny/ })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Pokaż pasek boczny" }),
    ).toBeVisible();

    // The state lives in a cookie read on the server
    await page.reload();
    await expect(
      page
        .getByTestId("web-today")
        .getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    await expect(navigation).toBeHidden();

    // A shortcut pressed before hydration is lost, so press it again; it toggles, so only while still hidden
    await expect(async () => {
      if (await navigation.isHidden()) await page.keyboard.press("Control+\\");
      await expect(navigation).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
  });
});
