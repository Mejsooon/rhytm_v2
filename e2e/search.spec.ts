import { expect, test } from "@playwright/test";

import { adminClient } from "./helpers/konto";
import { dzisWarszawa } from "./helpers/nawyki";
import { zalozKontoStron } from "./helpers/strony";

// Wyszukiwanie (okno ⌘K), Pomoc i opinie oraz dzwonek powiadomień w pasku.
test.describe("szukaj", () => {
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("wejście z aplikacji: pole w pasku bocznym i Ctrl+K", async ({
    page,
  }, info) => {
    await zalozKontoStron(page, info.project.name);
    // Pole w pasku bocznym i Ctrl+K otwierają okno nad bieżącym ekranem
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      // Pozycja „Szukaj” z klawiszem „Ctrl K” w nazwie
      .getByRole("button", { name: /^Szukaj/ })
      .click();
    await expect(okno).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(okno).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await okno.getByRole("combobox", { name: "Szukaj" }).fill("kosz");
    await expect(okno.getByRole("option", { name: /Kosz/ }).first()).toBeVisible();
    // „Przejdź do” widać od razu, ale Enter działa dopiero po odpowiedzi serwera
    await expect(okno.getByRole("listbox", { name: "Wyniki" })).toHaveAttribute("aria-busy", "false");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/ustawienia\/kosz$/);
    await expect(okno).toHaveCount(0);
  });

  test("web: ⌘K — zakres Sport zawęża listę, „Wszystko” ją przywraca", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      .getByRole("button", { name: /^Szukaj/ })
      .click();
    await expect(okno).toBeVisible();
    const zakresy = okno.getByRole("group", { name: "Zakres wyszukiwania" });
    const opcje = okno.getByRole("listbox", { name: "Wyniki" }).getByRole("option");

    // Pusta fraza, „Wszystko”: akcje, m.in. „Nowy blok”
    await expect(zakresy.getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
    await expect(opcje.filter({ hasText: "Nowy blok" })).toHaveCount(1);

    // „Sport” zostawia tylko przejście do Sportu
    await zakresy.getByRole("button", { name: /^Sport/ }).click();
    await expect(zakresy.getByRole("button", { name: /^Sport/ })).toHaveAttribute("aria-pressed", "true");
    await expect(opcje).toHaveCount(1);
    await expect(opcje.first()).toContainText("Sport");
    await expect(opcje.filter({ hasText: "Nowy blok" })).toHaveCount(0);

    await zakresy.getByRole("button", { name: /^Wszystko/ }).click();
    await expect(opcje.filter({ hasText: "Nowy blok" })).toHaveCount(1);
  });

  test("web: „Szukaj w kalendarzu” otwiera ⌘K z zakresem „Kalendarz”", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    await page.goto("/kalendarz");
    await page.getByRole("button", { name: /^Szukaj w kalendarzu/ }).click();
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    const zakresy = okno.getByRole("group", { name: "Zakres wyszukiwania" });
    await expect(zakresy.getByRole("button", { name: /^Kalendarz/ })).toHaveAttribute("aria-pressed", "true");
    // Globalne Ctrl+K dalej zaczyna od „Wszystko”
    await page.keyboard.press("Escape");
    await expect(okno).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await expect(zakresy.getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("web: „Pomoc i opinie” zapisuje opinię w bazie", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    await page.getByRole("button", { name: "Pomoc i opinie" }).click();
    await page.getByRole("button", { name: "Wyślij opinię" }).click();
    await page.getByRole("textbox", { name: "Co by Ci pomogło?" }).fill("Widok tablicy");
    await page.getByRole("button", { name: "Wyślij" }).click();
    await expect(page.getByRole("dialog", { name: "Dzięki, dostaliśmy to" })).toBeVisible();
  });

  test("web: dzwonek pokazuje wpis z bazy i oznacza go jako przeczytany", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const { error } = await adminClient().from("notifications").insert({
      user_id: userId,
      kind: "habit",
      ref: userId,
      for_date: dzisWarszawa(),
      title: "Pora na: Czytanie",
      body: "Przypomnienie nawyku",
      url: "/nawyki",
    });
    if (error) throw new Error(`Nie udało się zasiać powiadomienia: ${error.message}`);

    await page.goto("/dzis");
    await page.getByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" }).click();
    await page.getByRole("button", { name: /Pora na: Czytanie/ }).click();
    await expect(page).toHaveURL(/\/nawyki$/);
    await page.reload();
    await expect(page.getByRole("button", { name: "Powiadomienia", exact: true })).toBeVisible();
  });
});
