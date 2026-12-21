import { expect, test } from "./helpers/test";

import { waitForSave, seedRenewal } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import { warsawToday, createAccount } from "./helpers/habits";

// Money counts from the real today in the profile's time zone (Europe/Warsaw). createAccount waits for the new day just
// before midnight, and all entries are from today, so they always belong to the current month.
test.describe("Money", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("an expense changes \"Zostało do wydania\", \"Cofnij\" restores it", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    const leftToSpend = page.getByRole("group", { name: "Zostało do wydania", exact: true });

    // The first visit creates accounts and categories; the income of "500 zł" goes through the admin API
    await page.goto("/pieniadze");
    await expect(leftToSpend).toContainText("0,00");
    const admin = adminClient();
    const { data: account, error: accountError } = await admin
      .from("money_accounts")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "card")
      .single();
    if (accountError || !account) throw new Error(`No Karta account: ${accountError?.message}`);
    const { error } = await admin
      .from("money_transactions")
      .insert({ user_id: userId, kind: "income", date: warsawToday(), description: "Stypendium", amount: 500, account_id: account.id });
    if (error) throw new Error(`Could not seed the income: ${error.message}`);
    await page.reload();
    await expect(leftToSpend).toContainText("500,00");

    await page.getByRole("button", { name: "Dodaj transakcję", exact: true }).click();
    // Two steps, each with its own title
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Kwota" }).fill("24,50");
    await dialog.getByRole("textbox", { name: "Opis" }).fill("Biedronka");
    await dialog.getByRole("button", { name: "Dalej", exact: true }).click();
    const saved = waitForSave(page);
    await dialog.getByRole("button", { name: "Dodaj transakcję", exact: true }).click();
    await saved;
    await expect(dialog).toBeHidden();
    const row = page.getByRole("row").filter({ hasText: "Biedronka" });
    await expect(row).toContainText("−24,50 zł");
    await expect(leftToSpend).toContainText("475,50");

    const undone = waitForSave(page);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    await expect(row).toHaveCount(0);
    await expect(leftToSpend).toContainText("500,00");
    await page.reload();
    await expect(leftToSpend).toContainText("500,00");
    await expect(row).toHaveCount(0);
  });

  test("today's renewal is a transaction with the \"subskrypcja\" badge and does not double after a reload", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    await seedRenewal(page, userId, { title: "Netflix", amount: 43, date: warsawToday() });

    const row = page.getByRole("row").filter({ hasText: "Netflix" });
    const fixedCosts = page
      .getByRole("region", { name: /Budżety kategorii/ })
      .getByRole("listitem")
      .filter({ hasText: "Stałe płatności" });
    await page.goto("/pieniadze");
    // The second visit looks for missing renewals once more
    for (const visit of ["first visit", "after a reload"]) {
      await test.step(visit, async () => {
        if (visit === "after a reload") await page.reload();
        await expect(row).toHaveCount(1);
        await expect(row.getByText("subskrypcja", { exact: true })).toBeVisible();
        await expect(row).toContainText("Stałe płatności");
        await expect(row).toContainText("−43,00 zł");
        await expect(fixedCosts).toContainText("1 odnowienie");
        // Spent and the automatic limit (paid + until the end of the month); a doubled renewal would give "86,00 zł"
        await expect(fixedCosts).toContainText("43,00 zł/43,00 zł");
      });
    }
  });
});
