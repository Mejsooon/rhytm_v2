import { expect, test } from "@playwright/test";

import { poZapisie, zasiejOdnowienie } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import { dzisWarszawa, zalozKontoNawykow } from "./helpers/nawyki";

// Pieniądze liczą od prawdziwego „dziś” w strefie profilu (Europe/Warsaw). Konto zakłada zalozKontoNawykow,
// bo tuż przed północą czeka na nowy dzień, a wszystkie wpisy są z dziś, więc zawsze należą do bieżącego miesiąca.
test.describe("Pieniądze", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("wydatek zmienia Zostało do wydania, Cofnij je przywraca", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const zostalo = page.getByRole("group", { name: "Zostało do wydania", exact: true });

    // Pierwsze wejście zakłada konta i kategorie; przychód 500 zł dopisujemy przez API administratora
    await page.goto("/pieniadze");
    await expect(zostalo).toContainText("0,00");
    const admin = adminClient();
    const { data: konto, error: bladKonta } = await admin
      .from("money_accounts")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "card")
      .single();
    if (bladKonta || !konto) throw new Error(`Brak konta Karta: ${bladKonta?.message}`);
    const { error } = await admin
      .from("money_transactions")
      .insert({ user_id: userId, kind: "income", date: dzisWarszawa(), description: "Stypendium", amount: 500, account_id: konto.id });
    if (error) throw new Error(`Nie udało się zasiać przychodu: ${error.message}`);
    await page.reload();
    await expect(zostalo).toContainText("500,00");

    await page.getByRole("button", { name: "Dodaj transakcję", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Dodaj transakcję" });
    await okno.getByRole("textbox", { name: "Kwota" }).fill("24,50");
    await okno.getByRole("textbox", { name: "Opis" }).fill("Biedronka");
    const zapis = poZapisie(page);
    await okno.getByRole("button", { name: "Dodaj transakcję", exact: true }).click();
    await zapis;
    await expect(okno).toBeHidden();
    const wiersz = page.getByRole("row").filter({ hasText: "Biedronka" });
    await expect(wiersz).toContainText("−24,50 zł");
    await expect(zostalo).toContainText("475,50");

    const cofniecie = poZapisie(page);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    await expect(wiersz).toHaveCount(0);
    await expect(zostalo).toContainText("500,00");
    await page.reload();
    await expect(zostalo).toContainText("500,00");
    await expect(wiersz).toHaveCount(0);
  });

  test("odnowienie z dziś jest transakcją z odznaką subskrypcja i nie dubluje się po odświeżeniu", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await zasiejOdnowienie(page, userId, { title: "Netflix", amount: 43, date: dzisWarszawa() });

    const wiersz = page.getByRole("row").filter({ hasText: "Netflix" });
    const stale = page
      .getByRole("region", { name: /Budżety kategorii/ })
      .getByRole("listitem")
      .filter({ hasText: "Stałe płatności" });
    await page.goto("/pieniadze");
    // Drugie wejście jeszcze raz szuka brakujących odnowień
    for (const wejscie of ["pierwsze", "po odświeżeniu"]) {
      await test.step(wejscie, async () => {
        if (wejscie === "po odświeżeniu") await page.reload();
        await expect(wiersz).toHaveCount(1);
        await expect(wiersz.getByText("subskrypcja", { exact: true })).toBeVisible();
        await expect(wiersz).toContainText("Stałe płatności");
        await expect(wiersz).toContainText("−43,00 zł");
        await expect(stale).toContainText("1 odnowienie");
        // Wydane i automatyczny limit (zapłacone + do końca miesiąca); zdublowane odnowienie dałoby 86,00 zł
        await expect(stale).toContainText("43,00 zł/43,00 zł");
      });
    }
  });
});
