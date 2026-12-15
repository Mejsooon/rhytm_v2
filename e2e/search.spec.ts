import { expect, test } from "@playwright/test";

import { zasiejBlok } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import { dzisWarszawa, przesunDate, zasiejNawyk } from "./helpers/nawyki";
import { utworzTabele, zalozKontoStron } from "./helpers/strony";

// Dane: blok „Matematyka”, nawyk „Czytanie”, strona „Książki” z wierszem „Dune” oraz wiersz „GitHub” w module Hasła.
// Wyszukiwanie (okno ⌘K), Pomoc i opinie oraz dzwonek powiadomień w pasku.
test.describe("szukaj", () => {
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("web: ⌘K — wyniki w grupach, wiersz tabeli, brak wierszy Haseł i pusty stan", async ({
    page,
  }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const jutro = przesunDate(dzisWarszawa(), 1);
    await zasiejBlok(userId, { title: "Matematyka", date: jutro, startMin: 10 * 60 });
    await zasiejNawyk(userId, { name: "Czytanie" });
    await utworzTabele(page, userId);

    const admin = adminClient();

    // Wiersz „Dune” w tabeli strony: pole tytułowe jej bloku
    const { data: strona, error: bladStrony } = await admin
      .from("pages")
      .select("id, page_blocks(id, page_fields(id, is_title))")
      .eq("user_id", userId)
      .eq("title", "Książki")
      .single();
    if (bladStrony || !strona) throw new Error(`Brak strony Książki: ${bladStrony?.message}`);
    // Strona z szablonu może mieć też bloki bez tabeli; bierzemy blok z polem tytułowym
    const blokTabeli = strona.page_blocks.find((b) => b.page_fields.some((p) => p.is_title));
    if (!blokTabeli) throw new Error("Strona Książki nie ma bloku z polem tytułowym");
    const poleTytulu = blokTabeli.page_fields.find((p) => p.is_title);
    const { error: bladDune } = await admin.from("page_rows").insert({
      user_id: userId,
      block_id: blokTabeli.id,
      position: 0,
      values: { [poleTytulu!.id]: "Dune" },
    });
    if (bladDune) throw new Error(`Nie udało się zasiać wiersza: ${bladDune.message}`);

    // Moduł Hasła: odwiedziny zakładają stronę systemową, potem zasiewamy wiersz „GitHub” (Serwis + Login)
    await page.goto("/hasla");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("pages")
          .select("id")
          .eq("user_id", userId)
          .eq("is_system", true);
        return data?.length ?? 0;
      })
      .toBe(1);
    const { data: hasla, error: bladHasel } = await admin
      .from("pages")
      .select("id, page_blocks(id, page_fields(id, name))")
      .eq("user_id", userId)
      .eq("is_system", true)
      .single();
    if (bladHasel || !hasla) throw new Error(`Brak strony Hasła: ${bladHasel?.message}`);
    const blokHasel = hasla.page_blocks.find((b) => b.page_fields.some((p) => p.name === "Serwis"));
    if (!blokHasel) throw new Error("Strona Hasła nie ma bloku z polem Serwis");
    const pole = (nazwa: string) => blokHasel.page_fields.find((p) => p.name === nazwa)!.id;
    const { error: bladGithub } = await admin.from("page_rows").insert({
      user_id: userId,
      block_id: blokHasel.id,
      position: 0,
      values: { [pole("Serwis")]: "GitHub", [pole("Login")]: "git-konto" },
    });
    if (bladGithub) throw new Error(`Nie udało się zasiać wiersza Haseł: ${bladGithub.message}`);

    await page.goto("/dzis");
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    const szukaj = okno.getByRole("combobox", { name: "Szukaj" });
    const wyniki = okno.getByRole("listbox", { name: "Wyniki" });
    // Skrót naciśnięty przed hydratacją przepada, więc powtarzamy go do skutku
    const otworz = async () => {
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(okno).toBeVisible({ timeout: 1000 });
      }).toPass();
    };

    // „mat” → blok w grupie „Kalendarz”, wybór prowadzi do dnia bloku
    await otworz();
    await szukaj.fill("mat");
    const blok = wyniki.getByRole("option", { name: /Matematyka/ });
    await expect(blok).toContainText("10:00");
    await blok.click();
    await expect(page).toHaveURL(new RegExp(`/kalendarz\\?widok=dzien&data=${jutro}`));

    // „dune” → wiersz w grupie „Wiersze stron”, wybór otwiera go na tej stronie (adres traci ?wiersz= po otwarciu)
    await otworz();
    await szukaj.fill("dune");
    const wiersz = wyniki.getByRole("option", { name: /Dune/ });
    await expect(wiersz).toContainText("w Książki");
    await wiersz.click();
    await expect(page).toHaveURL(new RegExp(`/strony/${strona.id}$`));
    await expect(page.getByRole("dialog", { name: "Wiersz: Dune" })).toBeVisible();

    // „czyt” → nawyk z serią
    await otworz();
    await szukaj.fill("czyt");
    await expect(wyniki.getByRole("option", { name: /Czytanie/ })).toContainText("seria");

    // „git”: wiersz „GitHub” i login „git-konto” z Haseł nie trafiają do wyników
    await szukaj.fill("git");
    await expect(okno.getByText("Brak wyników")).toBeVisible();
    await expect(wyniki.getByText("GitHub")).toHaveCount(0);
    await expect(wyniki.getByText("git-konto")).toHaveCount(0);

    // „xyz” → pusty stan
    await szukaj.fill("xyz");
    await expect(okno.getByText("Brak wyników")).toBeVisible();
  });

  test("web: ⌘K — akcje „Zapisz sen” i „Dodaj blok” otwierają okna w modułach", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    const szukaj = okno.getByRole("combobox", { name: "Szukaj" });
    const wyniki = okno.getByRole("listbox", { name: "Wyniki" });
    // Skrót naciśnięty przed hydratacją przepada, więc powtarzamy go do skutku
    const otworz = async () => {
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(okno).toBeVisible({ timeout: 1000 });
      }).toPass();
    };

    await page.goto("/dzis");
    await otworz();
    await szukaj.fill("zapisz sen");
    await wyniki.getByRole("option", { name: /Zapisz sen/ }).click();
    await expect(page).toHaveURL(/\/nawyki/);
    await expect(page.getByRole("dialog", { name: "Wpis snu" })).toBeVisible();

    await page.goto("/dzis");
    await otworz();
    await szukaj.fill("dodaj blok");
    await wyniki.getByRole("option", { name: /Dodaj blok/ }).first().click();
    await expect(page).toHaveURL(/\/dzis/);
    await expect(
      page.getByRole("dialog", { name: /^(Nowy blok|Szybko dodaj)$/ }),
    ).toBeVisible();
  });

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
    await okno.getByRole("combobox", { name: "Szukaj" }).fill("zapisz sen");
    await expect(okno.getByRole("option", { name: /Zapisz sen/ }).first()).toBeVisible();
    // Akcje widać od razu, ale Enter działa dopiero po odpowiedzi serwera
    await expect(okno.getByRole("listbox", { name: "Wyniki" })).toHaveAttribute("aria-busy", "false");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/nawyki/);
    await expect(okno).toHaveCount(0);
  });

  test("web: ⌘K — zakres Sport zawęża listę, „Wszystko” ją przywraca", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejNawyk(userId, { name: "Czytanie" });
    await page.reload();
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      .getByRole("button", { name: /^Szukaj/ })
      .click();
    await expect(okno).toBeVisible();
    const zakresy = okno.getByRole("group", { name: "Zakres", exact: true });
    const opcje = okno.getByRole("listbox", { name: "Wyniki" }).getByRole("option");

    // Pusta fraza, „Wszystko”: Szybkie akcje i dzisiejszy kontekst (nawyk z serią)
    await expect(zakresy.getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
    await expect(opcje.filter({ hasText: "Dodaj blok" })).toHaveCount(1);
    await expect(opcje.filter({ hasText: "Czytanie" })).toHaveCount(1);

    // „Sport” chowa nawyki; Szybkie akcje zostają
    await zakresy.getByRole("button", { name: /^Sport/ }).click();
    await expect(zakresy.getByRole("button", { name: /^Sport/ })).toHaveAttribute("aria-pressed", "true");
    await expect(opcje.filter({ hasText: "Czytanie" })).toHaveCount(0);
    await expect(opcje.filter({ hasText: "Dodaj blok" })).toHaveCount(1);

    await zakresy.getByRole("button", { name: /^Wszystko/ }).click();
    await expect(opcje.filter({ hasText: "Czytanie" })).toHaveCount(1);
  });

  test("web: „Szukaj w kalendarzu” otwiera ⌘K z zakresem „Kalendarz”", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    await page.goto("/kalendarz");
    await page.getByRole("button", { name: /^Szukaj w kalendarzu/ }).click();
    const okno = page.getByRole("dialog", { name: "Szukaj" });
    const zakresy = okno.getByRole("group", { name: "Zakres", exact: true });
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
    await page.getByRole("menuitem", { name: "Wyślij opinię" }).click();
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
