import { readFileSync } from "node:fs";

import { expect, test, type Response } from "@playwright/test";

import { adminClient } from "./helpers/konto";

import {
  utworzBooks,
  utworzProjekty,
  utworzSubscriptions,
  zalozKontoStron,
  zasiejWiersze,
} from "./helpers/strony";

// Moduły z katalogu: Books z tabelą, dodawanie z „+”, kosz i telefon (Więcej, Moduły).
// Tabela edytuje się wprost w komórkach. Zmiany widać od razu, a zapis to akcja serwera Next.
// Gdy liczy się kolejność zapisów albo jest potem przeładowanie, czekamy na odpowiedź tej jednej akcji
// (AKCJA_SERWERA); gdzie wystarczy, czekamy na stan widoku.

// Odpowiedź akcji serwera Next: POST z nagłówkiem next-action (a nie dowolne żądanie POST)
const AKCJA_SERWERA = (o: Response) =>
  o.request().method() === "POST" &&
  o.request().headers()["next-action"] !== undefined;
test.describe("strony", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("Books z szablonu: wiersz „Czytam” w komórkach, ocena, usunięcie i cofnięcie", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    // „Nowy wiersz” zakłada wiersz na serwerze (pojawia się po odpowiedzi) i stawia kursor w komórce tytułu
    await page.getByRole("button", { name: "Nowy wiersz", exact: true }).last().click();
    const wiersz = page.locator("tbody tr:has(input)");
    await expect(wiersz).toHaveCount(1);
    const tytul = wiersz.getByRole("textbox", { name: "Tytuł", exact: true });
    await expect(tytul).toBeFocused();

    // Tytuł: wpis i Enter (zapis od razu, bez czekania 600 ms)
    const zapisTytulu = page.waitForResponse(AKCJA_SERWERA);
    await tytul.fill("Diuna");
    await tytul.press("Enter");
    await zapisTytulu;
    await expect(tytul).toHaveValue("Diuna");
    await expect(tytul).not.toBeFocused();

    // Status: okienko opcji → „Szukaj lub dodaj opcję” → wybór „Czytam”
    const status = wiersz.getByRole("button", { name: /^Status: / });
    await status.click();
    await page
      .getByRole("textbox", { name: "Szukaj lub dodaj opcję" })
      .fill("Czyt");
    const zapisStatusu = page.waitForResponse(AKCJA_SERWERA);
    await page.getByRole("option", { name: "Czytam", exact: true }).click();
    await zapisStatusu;
    await expect(status).toHaveText("Czytam");

    // Ocena: czwarta gwiazdka w komórce
    const gwiazdka = wiersz.getByRole("button", { name: "Ocena 4 na 5" });
    const zapisOceny = page.waitForResponse(AKCJA_SERWERA);
    await gwiazdka.click();
    await zapisOceny;
    await expect(gwiazdka).toHaveAttribute("aria-pressed", "true");
    await expect(
      wiersz.getByRole("button", { name: "Ocena 5 na 5" }),
    ).toHaveAttribute("aria-pressed", "false");

    // Kosz „Usuń wiersz” → wiersz znika, „Cofnij” → wraca z tytułem i statusem
    await wiersz.hover();
    await wiersz.getByRole("button", { name: "Usuń wiersz" }).click();
    await expect(wiersz).toHaveCount(0);
    // „Cofnij” pojawia się dopiero po zapisanym usunięciu
    await page.getByRole("button", { name: "Cofnij" }).click();
    await expect(wiersz).toHaveCount(1);
    await expect(tytul).toHaveValue("Diuna");
    await expect(status).toHaveText("Czytam");
  });

  // Cztery książki w różnych statusach (zasiew przez API administratora) i odświeżenie strony
  const KSIAZKI = [
    { Tytuł: "Atomic Habits", Autor: "James Clear", Status: "Czytam" },
    { Tytuł: "Deep Work", Autor: "Cal Newport", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-10-12" },
    { Tytuł: "Diuna", Autor: "Frank Herbert", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-06-15" },
    { Tytuł: "Clean Code", Autor: "Robert C. Martin", Status: "Chcę przeczytać" },
  ];

  test("widoki: zakładka szablonu i nowy widok z filtra zostają wybrane po odświeżeniu", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);
    await zasiejWiersze(userId, page.url().split("/").at(-1)!, KSIAZKI);
    await page.reload();
    const wiersze = page.locator("tbody tr:has(input)");
    await expect(wiersze).toHaveCount(4);

    // Zakładki szablonu z liczbą wierszy; „Czytam” zawęża tabelę
    const zakladki = page.getByRole("group", { name: "Zapisane widoki" });
    const czytam = zakladki.getByRole("button", { name: /^Czytam\s*1$/ });
    const zapisWidoku = page.waitForResponse(AKCJA_SERWERA);
    await czytam.click();
    await zapisWidoku;
    await expect(czytam).toHaveAttribute("aria-pressed", "true");
    await expect(wiersze).toHaveCount(1);
    await page.reload();
    await expect(czytam).toHaveAttribute("aria-pressed", "true");
    await expect(wiersze).toHaveCount(1);

    // „Wszystkie” → filtr Status „Czytam” → „Zapisz jako widok” → „Mój widok 1” z jedną książką
    await zakladki.getByRole("button", { name: /^Wszystkie/ }).click();
    await expect(wiersze).toHaveCount(4);
    await page.getByRole("button", { name: "Filtruj", exact: true }).click();
    const filtr = page.getByRole("dialog", { name: "Filtr" });
    await filtr.getByRole("checkbox", { name: "Czytam" }).click();
    await expect(wiersze).toHaveCount(1);
    const zapisNowego = page.waitForResponse(AKCJA_SERWERA);
    await filtr.getByRole("button", { name: "Zapisz jako widok" }).click();
    await zapisNowego;
    const moj = zakladki.getByRole("button", { name: /^Mój widok 1\s*1$/ });
    await expect(moj).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(moj).toHaveAttribute("aria-pressed", "true");
    await expect(wiersze).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: "Tytuł", exact: true })).toHaveValue("Atomic Habits");
    // „Wszystkie” bez filtra (zapis jako widok czyści filtr „Wszystkich”)
    await zakladki.getByRole("button", { name: /^Wszystkie/ }).click();
    await expect(wiersze).toHaveCount(4);
  });

  test("grupy: Książki grupowane po Statusie, zwinięcie grupy zostaje po odświeżeniu", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);
    await zasiejWiersze(userId, page.url().split("/").at(-1)!, KSIAZKI);
    await page.reload();
    const wiersze = page.locator("tbody tr:has(input)");
    await expect(wiersze).toHaveCount(4);
    await expect(page.getByRole("button", { name: /^Grupuj: Status/ })).toBeVisible();
    // Nagłówek grupy „Przeczytane”: liczba i średnia ocena grupy
    await expect(page.getByText("śr. ocena 4,5", { exact: true })).toBeVisible();

    const zapisZwiniecia = page.waitForResponse(AKCJA_SERWERA);
    await page.getByRole("button", { name: "Zwiń grupę Przeczytane" }).click();
    await zapisZwiniecia;
    await expect(wiersze).toHaveCount(2);
    await expect(page.getByText("zwinięte · 2 ukryte", { exact: true })).toBeVisible();
    // Zapis ustawień może iść w kilku akcjach (kolejka magazynu): czekamy, aż sieć ucichnie
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(wiersze).toHaveCount(2);
    await page.getByRole("button", { name: "Rozwiń grupę Przeczytane" }).click();
    await expect(wiersze).toHaveCount(4);

    // Bez grupowania: jedna lista bez nagłówków grup
    await page.getByRole("button", { name: /^Grupuj: Status/ }).click();
    await page.getByRole("menuitemradio", { name: "Bez grupowania" }).click();
    await expect(page.getByRole("button", { name: /grupę Przeczytane/ })).toHaveCount(0);
    await expect(wiersze).toHaveCount(4);
  });

  test("tablica: Projekty, przeciągnięcie karty do „Zrobione” zmienia Status i zostaje po odświeżeniu", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);
    await utworzProjekty(page);
    await zasiejWiersze(userId, page.url().split("/").at(-1)!, [
      { Nazwa: "rhytm", Status: "W toku", Obszar: "Własne" },
      { Nazwa: "Projekt z baz danych", Status: "Do zrobienia", Obszar: "Studia" },
    ]);
    await page.reload();
    await page.getByRole("button", { name: "Tablica", exact: true }).click();
    const wToku = page.getByRole("region", { name: "W toku" });
    const zrobione = page.getByRole("region", { name: "Zrobione" });
    await expect(wToku.getByRole("article", { name: "rhytm" })).toBeVisible();

    const zapis = page.waitForResponse(AKCJA_SERWERA);
    await wToku.getByRole("article", { name: "rhytm" }).dragTo(zrobione);
    await zapis;
    await expect(zrobione.getByRole("article", { name: "rhytm" })).toBeVisible();
    await expect(wToku.getByRole("article", { name: "rhytm" })).toHaveCount(0);

    // Układ „Tablica” i nowy Status zostają po odświeżeniu
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Tablica", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("region", { name: "Zrobione" }).getByRole("article", { name: "rhytm" }),
    ).toBeVisible();
  });

  test("CSV: import pliku z Excela (BOM, „;”, polskie liczby i daty) i eksport całej tabeli", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);
    const idStrony = page.url().split("/").at(-1)!;

    // Import: „⋯” → „Importuj z CSV…” → plik → dopasowanie (Cena jako nowe pole Liczba) → „Importuj 2 wiersze”
    await page.getByRole("button", { name: "Menu tabeli" }).click();
    await page.getByRole("menuitem", { name: "Importuj z CSV…" }).click();
    const okno = page.getByRole("dialog", { name: "Importuj z CSV" });
    await okno.getByLabel("Plik CSV").setInputFiles({
      name: "ksiazki.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "\uFEFFTytuł;Autor;Przeczytana;Cena\r\nDiuna;Frank Herbert;15.06.2026;43,50\r\n„Sapiens”;Yuval Noah Harari;11.12.2025;1 234,99\r\n;;;\r\n\r\n",
        "utf8",
      ),
    });
    await expect(okno.getByText("ksiazki.csv")).toBeVisible();
    await okno
      .getByRole("combobox", { name: "Pole dla kolumny Cena" })
      .selectOption({ label: "Nowe pole · Liczba" });
    const zapisImportu = page.waitForResponse(AKCJA_SERWERA);
    await okno.getByRole("button", { name: "Importuj 2 wiersze" }).click();
    await zapisImportu;
    await okno.getByRole("button", { name: "Gotowe" }).click();
    const wiersze = page.locator("tbody tr:has(input)");
    await expect(wiersze).toHaveCount(2);
    await expect(
      page.getByRole("columnheader").getByRole("button", { name: "Cena", exact: true }),
    ).toBeVisible();

    // W bazie: liczby i daty przeliczone z zapisu polskiego, bez pustych wierszy z końca pliku
    const admin = adminClient();
    const { data: blok } = await admin
      .from("page_blocks")
      .select("id")
      .eq("page_id", idStrony)
      .eq("type", "table")
      .single();
    const { data: pola } = await admin
      .from("page_fields")
      .select("id, name")
      .eq("block_id", blok!.id);
    const id = (nazwa: string) => pola!.find((f) => f.name === nazwa)!.id;
    const { data: zapisane } = await admin
      .from("page_rows")
      .select("values")
      .eq("block_id", blok!.id)
      .is("deleted_at", null);
    const poTytule = new Map(
      zapisane!.map((r) => [(r.values as Record<string, unknown>)[id("Tytuł")], r.values as Record<string, unknown>]),
    );
    expect(poTytule.size).toBe(2);
    expect(poTytule.get("Diuna")?.[id("Cena")]).toBe(43.5);
    expect(poTytule.get("Diuna")?.[id("Przeczytana")]).toBe("2026-06-15");
    expect(poTytule.get("„Sapiens”")?.[id("Cena")]).toBe(1234.99);

    // Eksport całej tabeli: plik „Książki.csv” z nagłówkiem pól i obiema książkami
    await page.getByRole("button", { name: "Menu tabeli" }).click();
    const pobranie = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Eksportuj całą tabelę (CSV)" }).click();
    const plik = await pobranie;
    expect(plik.suggestedFilename()).toBe("Książki.csv");
    const csv = readFileSync(await plik.path(), "utf8").replace(/^\uFEFF/, "");
    const [naglowek, ...reszta] = csv.split("\r\n").filter((l) => l !== "");
    expect(naglowek.split(",")).toEqual(expect.arrayContaining(["Tytuł", "Autor", "Status", "Cena"]));
    expect(reszta).toHaveLength(2);
    expect(csv).toContain("Diuna");
  });

  test("zaznaczanie: trzy wiersze → „Usuń” → „Cofnij” przywraca wszystkie", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);
    await zasiejWiersze(userId, page.url().split("/").at(-1)!, KSIAZKI);
    await page.reload();
    const wiersze = page.locator("tbody tr:has(input)");
    await expect(wiersze).toHaveCount(4);

    for (const tytul of ["Atomic Habits", "Deep Work", "Clean Code"])
      await page.getByRole("checkbox", { name: `Zaznacz: ${tytul}` }).check();
    const pasek = page.getByRole("toolbar", { name: "Akcje dla zaznaczonych" });
    await expect(pasek).toContainText("3");
    const usuniecie = page.waitForResponse(AKCJA_SERWERA);
    await pasek.getByRole("button", { name: "Usuń" }).click();
    await usuniecie;
    await expect(wiersze).toHaveCount(1);
    await expect(pasek).toHaveCount(0);
    await expect(page.getByText("Usunięto 3 wiersze")).toBeVisible();

    await page.getByRole("button", { name: "Cofnij" }).click();
    await expect(wiersze).toHaveCount(4);
    await page.reload();
    await expect(wiersze).toHaveCount(4);
  });

  test("Books: cel roczny z kafelka „Przeczytane” zostaje po odświeżeniu", async ({ page }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    const kafelek = page.getByRole("button", { name: /^Ustaw cel roczny: Przeczytane w \d{4}/ });
    await expect(kafelek).toContainText("/ 12");
    await kafelek.click();
    const okno = page.getByRole("dialog", { name: "Cel roczny" });
    await okno.getByRole("textbox", { name: "Cel na rok" }).fill("0");
    await okno.getByRole("button", { name: "Zapisz" }).click();
    await expect(okno.getByText("Wpisz liczbę od 1 do 1000.")).toBeVisible();
    await okno.getByRole("textbox", { name: "Cel na rok" }).fill("20");
    const zapis = page.waitForResponse(AKCJA_SERWERA);
    await okno.getByRole("button", { name: "Zapisz" }).click();
    await zapis;
    await expect(okno).toBeHidden();
    await expect(kafelek).toContainText("/ 20");
    await page.reload();
    await expect(kafelek).toContainText("/ 20");
  });

  test("Subscriptions: szablon, kwota, cykl, sumy", async ({ page }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzSubscriptions(page);
    // Moduł startuje w widoku „Karty” (NWMain); pełna tabela jest pod „Tabela”
    await page.getByRole("radio", { name: "Tabela" }).click();

    const sumaMiesieczna = page.getByTestId("karta").filter({ hasText: "Miesięcznie łącznie" }).filter({ visible: true });
    const sumaRoczna = page.getByTestId("karta").filter({ hasText: "Rocznie łącznie" }).filter({ visible: true });
    const najblizsze = page.getByTestId("karta").filter({ hasText: "Najbliższe odnowienie" }).filter({ visible: true });

    // „Nowy wiersz”: nazwa „Netflix” (Enter zapisuje od razu), potem kwota 43 (zapis przy pisaniu)
    await page.getByRole("button", { name: "Nowy wiersz", exact: true }).last().click();
    const wiersz = page.locator("tbody tr:has(input)");
    await expect(wiersz).toHaveCount(1);
    const nazwa = wiersz.getByRole("textbox", { name: "Nazwa", exact: true });
    const zapisNazwy = page.waitForResponse(AKCJA_SERWERA);
    await nazwa.fill("Netflix");
    await nazwa.press("Enter");
    await zapisNazwy;
    const kwota = wiersz.getByRole("textbox", { name: "Kwota cykliczna", exact: true });
    const zapisKwoty = page.waitForResponse(AKCJA_SERWERA);
    await kwota.fill("43");
    await zapisKwoty;
    await expect(sumaMiesieczna).toContainText("43,00");
    await expect(sumaRoczna).toContainText("516,00");

    // Cykl „/ rok”: 43 zł rocznie to 3,58 zł miesięcznie
    const zapisCyklu = page.waitForResponse(AKCJA_SERWERA);
    await wiersz.getByRole("button", { name: /^Cykl: mies\./ }).click();
    await zapisCyklu;
    await expect(wiersz.getByRole("button", { name: /^Cykl: rok/ })).toBeVisible();
    await expect(sumaMiesieczna).toContainText("3,58");

    // Nowy wiersz jest „Aktywna”; odznaczenie zeruje sumy i daje plakietkę „anulowana”
    const aktywna = wiersz.getByRole("checkbox", { name: "Aktywna" });
    await expect(aktywna).toBeChecked();
    const zapisAktywnej = page.waitForResponse(AKCJA_SERWERA);
    await aktywna.click();
    await zapisAktywnej;
    await expect(sumaMiesieczna).toContainText("0,00");
    await expect(sumaRoczna).toContainText("0,00");
    await expect(wiersz.getByText("anulowana")).toBeVisible();

    // Data odnowienia „Dziś”: wiersz nieaktywny, więc karta pokazuje „brak”
    await wiersz.getByRole("button", { name: /^Data odnowienia: / }).click();
    const zapisDaty = page.waitForResponse(AKCJA_SERWERA);
    await page.getByRole("button", { name: "Dziś", exact: true }).click();
    await zapisDaty;
    await expect(najblizsze).toContainText("brak");

    // Po zaznaczeniu „Aktywna” karta pokazuje Netflix i „dziś”
    const zapisPonowny = page.waitForResponse(AKCJA_SERWERA);
    await aktywna.click();
    await zapisPonowny;
    await expect(najblizsze).toContainText("Netflix");
    await expect(najblizsze).toContainText("dziś");
  });

  test("pole „Kwota cykliczna” z „+” i stopka „Suma / mies.”", async ({ page }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);

    // Moduł Książki z jednym wierszem (nowe pole dostaje wartość w tym wierszu)
    await utworzBooks(page);
    await zasiejWiersze(userId, page.url().split("/").at(-1)!, [{ Tytuł: "Diuna" }]);
    await page.reload();
    await expect(page.locator("tbody tr:has(input)")).toHaveCount(1);

    // „+” → okno „Nowe pole” → grupa „Inteligentne” → Kwota cykliczna (domyślna nazwa „Cena”)
    await page.getByRole("button", { name: "Dodaj kolumnę" }).click();
    const okno = page.getByRole("dialog", { name: "Nowe pole" });
    await expect(okno.getByText("Inteligentne", { exact: true })).toBeVisible();
    await okno.getByRole("button", { name: /Kwota cykliczna/ }).click();
    await expect(okno.getByRole("textbox", { name: "Nazwa pola" })).toHaveValue("Cena");
    const dodanie = page.waitForResponse(AKCJA_SERWERA);
    await okno.getByRole("button", { name: "Dodaj pole" }).click();
    await dodanie;
    const naglowek = page.getByRole("columnheader");
    await expect(naglowek.getByRole("button", { name: "Cena", exact: true })).toBeVisible({ timeout: 20_000 });

    // Kwota 43 w pierwszym wierszu, podsumowanie „Suma / mies.” → stopka „Σ 43,00 zł / mies.”
    const kwota = page.locator("tbody tr:has(input)").first().getByRole("textbox", { name: "Cena", exact: true });
    const zapisKwoty = page.waitForResponse(AKCJA_SERWERA);
    await kwota.fill("43");
    await zapisKwoty;
    await naglowek.getByRole("button", { name: "Cena", exact: true }).click();
    await page.getByRole("dialog", { name: "Kolumna Cena" }).getByRole("menuitem", { name: /^Podsumowanie/ }).click();
    await page
      .getByRole("menu", { name: "Podsumowanie" })
      .getByRole("menuitem", { name: "Suma / mies.", exact: true })
      .click();
    await expect(page.locator("tfoot").getByRole("cell", { name: "Σ 43,00 zł / mies." })).toBeVisible();
  });

  test("opcje z komórki: „Utwórz «Porzucone»” od razu ją wybiera, zmiana koloru i usunięcie", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    const userId = await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    // Stan kolumny Status i wiersza w bazie: „Utwórz” i „Usuń opcję” wysyłają po dwie akcje
    // (pole i komórka), więc zamiast liczyć odpowiedzi czekamy, aż baza pokaże ich wynik
    async function stanWBazie() {
      const { data: pola, error: bladPol } = await adminClient()
        .from("page_fields")
        .select("id, config")
        .eq("user_id", userId)
        .eq("name", "Status");
      if (bladPol) throw bladPol;
      const { data: wiersze, error: bladWierszy } = await adminClient()
        .from("page_rows")
        .select("values")
        .eq("user_id", userId)
        .is("deleted_at", null);
      if (bladWierszy) throw bladWierszy;
      const pole = pola?.[0] as
        | { id: string; config: { options?: { id: string; label: string; color: string }[] } }
        | undefined;
      const opcja = pole?.config.options?.find((o) => o.label === "Porzucone");
      const wartosc = pole
        ? (wiersze?.[0]?.values as Record<string, unknown> | undefined)?.[pole.id]
        : undefined;
      return {
        opcja: opcja?.color ?? "brak",
        komorka:
          opcja !== undefined && wartosc === opcja.id ? "Porzucone" : (wartosc ?? null),
      };
    }

    // „Nowy wiersz” zakłada wiersz na serwerze: wiersz pojawia się dopiero po odpowiedzi
    await page.getByRole("button", { name: "Nowy wiersz", exact: true }).last().click();
    const wiersz = page.locator("tbody tr:has(input)");
    await expect(wiersz).toHaveCount(1);
    const status = wiersz.getByRole("button", { name: /^Status: / });
    await expect(status).toHaveText("Chcę przeczytać");

    // „Utwórz «Porzucone»”: nowa (szara) opcja od razu trafia do komórki, okienko się zamyka
    await status.click();
    const szukaj = page.getByRole("textbox", { name: "Szukaj lub dodaj opcję" });
    await szukaj.fill("Porzucone");
    await page.getByRole("button", { name: "Utwórz «Porzucone»" }).click();
    await expect(szukaj).toHaveCount(0);
    await expect(status).toHaveText("Porzucone");
    await expect
      .poll(stanWBazie, { timeout: 10_000 })
      .toEqual({ opcja: "#525252", komorka: "Porzucone" });

    // „⋯” przy opcji → panel „Edycja opcji” → kolor Czerwony (jedna akcja: zapis pola)
    await status.click();
    const opcja = page.getByRole("option", { name: "Porzucone", exact: true });
    await opcja.hover();
    await page.getByRole("button", { name: "Edytuj opcję „Porzucone”" }).click();
    const panel = page.getByRole("group", { name: "Edycja opcji" });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("textbox", { name: "Nazwa opcji" })).toHaveValue(
      "Porzucone",
    );
    await expect(
      panel.getByRole("button", { name: "Szary", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await panel.getByRole("button", { name: "Czerwony", exact: true }).click();
    await expect(
      panel.getByRole("button", { name: "Czerwony", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    // Kolor musi być zapisany przed usunięciem: inaczej spóźniony zapis koloru mógłby przywrócić opcję
    await expect
      .poll(stanWBazie, { timeout: 10_000 })
      .toEqual({ opcja: "#b91c1c", komorka: "Porzucone" });

    // „Usuń opcję”: komórka pustoszeje, panel wraca do listy, opcji nie ma
    await panel.getByRole("button", { name: "Usuń opcję" }).click();
    await expect(panel).toHaveCount(0);
    await expect(opcja).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(status).toHaveText("—");
    await expect
      .poll(stanWBazie, { timeout: 10_000 })
      .toEqual({ opcja: "brak", komorka: null });

    // Po przeładowaniu opcji nadal nie ma, a pozostałe są
    await page.reload();
    await expect(wiersz).toHaveCount(1);
    await expect(status).toHaveText("—");
    await status.click();
    await expect(
      page.getByRole("option", { name: "Czytam", exact: true }),
    ).toBeVisible();
    await expect(opcja).toHaveCount(0);
  });

  test("szerokość kolumny: strzałka w prawo na uchwycie, trwała po przeładowaniu", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    // Autor to kolumna tekstowa: domyślnie 220 px, krok klawiatury 20 px
    const uchwyt = page.getByRole("separator", {
      name: "Zmień szerokość kolumny Autor (strzałki w lewo i w prawo)",
    });
    await expect(uchwyt).toHaveAttribute("aria-valuenow", "220");
    await uchwyt.focus();
    const zapis = page.waitForResponse(AKCJA_SERWERA);
    await uchwyt.press("ArrowRight");
    await zapis;
    await expect(uchwyt).toHaveAttribute("aria-valuenow", "240");

    await page.reload();
    await expect(uchwyt).toHaveAttribute("aria-valuenow", "240");
  });

  test("„+” przy „Moduły” w pasku bocznym dodaje moduł z katalogu", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);

    const pasek = page.getByRole("navigation", { name: "Główna nawigacja", exact: true });
    const plus = pasek.getByRole("button", { name: "Dodaj moduł" });
    const menu = page.getByRole("menu", { name: "Dostępne moduły" });
    await plus.click();
    // Katalog: trzy rodzaje, pozycja ma nazwę i opis
    await expect(menu.getByRole("menuitem")).toHaveCount(3);
    for (const nazwa of [/^Książki/, /^Projekty/, /^Strony WWW/])
      await expect(menu.getByRole("menuitem", { name: nazwa })).toBeVisible();

    await menu.getByRole("menuitem", { name: /^Projekty/ }).click();
    await expect(menu).toHaveCount(0);
    const projekty = pasek.getByRole("link", { name: "Projekty", exact: true });
    await expect(projekty).toBeVisible();

    // Dodany moduł znika z katalogu i zostaje po odświeżeniu
    await page.reload();
    await expect(projekty).toBeVisible();
    await plus.click();
    await expect(menu.getByRole("menuitem")).toHaveCount(2);
    await expect(menu.getByRole("menuitem", { name: /^Projekty/ })).toHaveCount(0);
  });

  test("tabela modułu: zmiana typu kolumny Autor Tekst → Liczba, stopka sumy", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    const wiersze = page.locator("tbody tr:has(input)");
    await expect(wiersze).toHaveCount(0);
    const naglowek = page.getByRole("columnheader");
    const menuKolumny = page.getByRole("dialog", { name: "Kolumna Autor" });

    // „Nowy wiersz”; w jego komórce Autor wpisujemy „5” i Enter
    await page.getByRole("button", { name: "Nowy wiersz", exact: true }).last().click();
    await expect(wiersze).toHaveCount(1);
    const komorka = wiersze.first().getByRole("textbox", { name: "Autor", exact: true });
    const zapisKomorki = page.waitForResponse(AKCJA_SERWERA);
    await komorka.fill("5");
    await komorka.press("Enter");
    await zapisKomorki;
    await expect(komorka).toHaveValue("5");

    // Typ Liczba, podsumowanie „Suma” → stopka pokazuje 5
    await naglowek.getByRole("button", { name: "Autor", exact: true }).click();
    await menuKolumny.getByRole("menuitem", { name: /^Typ:/ }).click();
    const zmianaNaLiczbe = page.waitForResponse(AKCJA_SERWERA);
    await page
      .getByRole("menu", { name: "Typ pola" })
      .getByRole("menuitem", { name: "Liczba", exact: true })
      .click();
    await zmianaNaLiczbe;
    await expect(menuKolumny).toHaveCount(0);
    await naglowek.getByRole("button", { name: "Autor", exact: true }).click();
    await menuKolumny.getByRole("menuitem", { name: /^Podsumowanie/ }).click();
    await page
      .getByRole("menu", { name: "Podsumowanie" })
      .getByRole("menuitem", { name: "Suma", exact: true })
      .click();
    await expect(
      page.locator("tfoot").getByRole("cell", { name: "5", exact: true }),
    ).toBeVisible();
  });

  test("ikona strony: menu strony w pasku → „Zmień ikonę” → „rakieta” → rocket → ikona w sidebarze", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    // Ikona z szablonu Książki to book-open; wybieramy rakietę z wyszukiwarki ikon w menu strony paska (S2PageMenu)
    const wSidebarze = page.getByRole("link", { name: "Książki", exact: true });
    await expect(wSidebarze.locator("svg.lucide-book-open")).toBeVisible();
    await page.getByRole("button", { name: "Menu strony Książki", exact: true }).click();
    await page.getByRole("menuitem", { name: "Zmień ikonę" }).click();
    await page.getByRole("textbox", { name: "Szukaj ikony" }).fill("rakieta");
    await page.getByRole("button", { name: "rocket", exact: true }).click();

    // Zapis `lucide:rocket` widać po odświeżeniu: ikona ładuje się dynamicznie
    await expect(wSidebarze.locator("svg.lucide-rocket")).toBeVisible();
    await page.reload();
    await expect(wSidebarze.locator("svg.lucide-rocket")).toBeVisible();
  });

  test("kosz: usunięcie strony → znika z sidebaru → Ustawienia → Kosz → Przywróć → wraca", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);

    const wSidebarze = page.getByRole("link", { name: "Książki", exact: true });
    await expect(wSidebarze).toBeVisible();
    // Menu strony „⋯” jest w pasku bocznym (S2PageMenu)
    await page.getByRole("button", { name: "Menu strony Książki", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń stronę" }).click();
    const potwierdzenie = page.getByRole("alertdialog", { name: /Usunąć stronę/ });
    await expect(potwierdzenie).toBeVisible();
    await potwierdzenie
      .getByRole("button", { name: "Usuń", exact: true })
      .click();
    await expect(wSidebarze).toHaveCount(0);

    await page.goto("/ustawienia/ogolne");
    await page.getByRole("link", { name: "Otwórz kosz (1)" }).click();
    await expect(page).toHaveURL(/\/ustawienia\/kosz$/);
    const pozycja = page.getByRole("listitem", { name: "Książki" }).filter({ visible: true });
    await expect(pozycja).toContainText("zostało 30 dni");
    await pozycja.getByRole("button", { name: "Przywróć" }).click();
    await expect(page.getByText("Kosz jest pusty.")).toBeVisible();

    await page.goto("/dzis");
    await expect(wSidebarze).toBeVisible();

    // Ponownie do kosza i „Usuń na zawsze”
    await page.getByRole("button", { name: "Menu strony Książki", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń stronę" }).click();
    await potwierdzenie.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(wSidebarze).toHaveCount(0);
    await page.goto("/ustawienia/kosz");
    await pozycja.getByRole("button", { name: "Usuń na zawsze" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Usuń na zawsze" }).click();
    await expect(page.getByText("Usunięto na zawsze „Książki”.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Kosz jest pusty.")).toBeVisible();
  });

  // MNBooks i MRowDetail (Książki): „+” zakłada wiersz i otwiera arkusz, pola zapisują się od razu
  test("telefon 390 px: Książki — „+”, tytuł w arkuszu, Status „Czytam” i Postęp 40 → wiersz w grupie Czytam z 40%", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
    await zalozKontoStron(page, info.project.name);
    await utworzBooks(page);
    await expect(page.getByText("Brak książek. Dodaj pierwszą przyciskiem +.")).toBeVisible();

    await page.getByRole("button", { name: "Dodaj książkę", exact: true }).filter({ visible: true }).click();
    const arkusz = page.getByRole("dialog", { name: "Książka" });
    await expect(arkusz).toBeVisible();

    // Tytuł: stuknięcie zmienia go w pole, Enter zapisuje
    await arkusz.getByRole("button", { name: "Bez tytułu" }).click();
    const tytul = arkusz.getByRole("textbox", { name: "Tytuł", exact: true });
    await tytul.fill("Diuna");
    await tytul.press("Enter");
    await expect(arkusz.getByRole("button", { name: "Diuna" })).toBeVisible();

    // Status: lista opcji, wybór zapisuje i zamyka
    await arkusz.getByRole("button", { name: /^Status: / }).click();
    await arkusz.getByRole("button", { name: "Czytam", exact: true }).click();
    await expect(arkusz.getByRole("button", { name: "Status: Czytam" })).toBeVisible();

    // Postęp: pole liczby
    await arkusz.getByRole("button", { name: /^Postęp: / }).click();
    const postep = arkusz.getByRole("textbox", { name: "Postęp", exact: true });
    await postep.fill("40");
    await postep.press("Enter");
    await expect(arkusz.getByRole("button", { name: "Postęp: 40%" })).toBeVisible();
    await arkusz.getByRole("button", { name: "Zamknij" }).click();
    await expect(arkusz).toBeHidden();

    // Grupa „Czytam” (plakietka z nazwą statusu) z wierszem i postępem; także po odświeżeniu
    const czytam = page.locator("section").filter({ has: page.getByText("Czytam", { exact: true }) }).filter({ visible: true });
    await expect(czytam.getByRole("button", { name: /Diuna/ })).toContainText("40%");
    // Trzy zapisy (tytuł, Status, Postęp) muszą dojść przed odświeżeniem
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(czytam.getByRole("button", { name: /Diuna/ })).toContainText("40%");
  });

  // MNSubs i MNSubAdd (Subskrypcje): ekran telefonu z tego samego magazynu co tabela, nowa subskrypcja w arkuszu
  test("telefon 390 px: Subskrypcje — ekran MNSubs, subskrypcja dodana w arkuszu „Nowa subskrypcja”, suma miesięczna", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
    await zalozKontoStron(page, info.project.name);
    await utworzSubscriptions(page);

    await expect(page.getByRole("heading", { name: "Subskrypcje", level: 1 }).filter({ visible: true }).first()).toBeVisible();
    // Dwa układy są w DOM, więc zawężamy do widocznych
    const suma = page.getByRole("region", { name: "Suma subskrypcji" }).filter({ visible: true });
    await expect(suma).toContainText("0,00 zł");

    // Czarny „+” otwiera arkusz; zły format ceny daje błąd i nic nie zapisuje
    await page.getByRole("button", { name: "Dodaj subskrypcję" }).filter({ visible: true }).click();
    const arkusz = page.getByRole("dialog", { name: "Nowa subskrypcja" });
    await arkusz.getByLabel("Nazwa", { exact: true }).fill("Netflix");
    await arkusz.getByLabel("Cena", { exact: true }).fill("1e3");
    await arkusz.getByRole("button", { name: "Dodaj subskrypcję" }).click();
    await expect(arkusz.getByText("Podaj cenę większą od zera, np. 29,99.")).toBeVisible();
    await arkusz.getByLabel("Cena", { exact: true }).fill("43,5");
    await arkusz.getByRole("button", { name: "Dodaj subskrypcję" }).click();
    await expect(arkusz).toBeHidden();

    // Wiersz na liście i suma w karcie
    const lista = page.getByRole("group", { name: "Lista subskrypcji" }).filter({ visible: true });
    await expect(lista.getByRole("button", { name: /Netflix/ })).toContainText("43,50 zł/ mies.");
    await expect(suma).toContainText("43,50 zł");
    await expect(page.getByText("1 aktywna", { exact: true }).filter({ visible: true })).toBeVisible();

    // Cykl „Co rok”: 12,00 zł rocznie to 1,00 zł miesięcznie; przełącznik „Rok” pokazuje 43,50 × 12 + 12,00 = 534,00 zł
    await page.getByRole("button", { name: "Dodaj subskrypcję" }).filter({ visible: true }).click();
    await arkusz.getByLabel("Nazwa", { exact: true }).fill("Domena");
    await arkusz.getByLabel("Cena", { exact: true }).fill("12");
    await arkusz.getByRole("radio", { name: "Co rok" }).click();
    await arkusz.getByRole("button", { name: "Dodaj subskrypcję" }).click();
    await expect(arkusz).toBeHidden();
    await expect(lista.getByRole("button", { name: /Domena/ })).toContainText("12,00 zł/ rok");
    await expect(suma).toContainText("44,50 zł");
    await suma.getByRole("radio", { name: "Rok" }).click();
    await expect(suma).toContainText("Rocznie");
    await expect(suma).toContainText("534,00 zł");
  });

  test("/strony i /strony/nowa prowadzą do ekranu „Więcej”", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    await page.goto("/strony/nowa");
    await expect(page).toHaveURL(/\/wiecej$/);
    await page.goto("/strony");
    await expect(page).toHaveURL(/\/wiecej$/);
  });

  test("telefon 390 px: moduł dodany na ekranie Moduły, ukryty przełącznikiem i przywrócony", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
    const userId = await zalozKontoStron(page, info.project.name);
    // Żywe moduły Książki w bazie (ukrycie nie usuwa, przywrócenie nie zakłada nowego)
    const stan = async () => {
      const { data, error } = await adminClient()
        .from("pages")
        .select("id, hidden")
        .eq("user_id", userId)
        .eq("template_key", "books")
        .is("deleted_at", null);
      if (error) throw error;
      return data;
    };

    await page.goto("/wiecej/moduly");
    const dodaj = page.getByRole("button", { name: "Dodaj: Książki" });
    const przelacznik = page.getByRole("switch", { name: "Książki" });
    await dodaj.click();
    await expect(przelacznik).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await stan()).length).toBe(1);
    const [{ id }] = await stan();

    // Przełącznik ukrywa moduł: wraca do „Do dodania”, znika z „Więcej”, dane zostają
    await przelacznik.click();
    await expect(dodaj).toBeVisible();
    await expect(przelacznik).toHaveCount(0);
    await expect.poll(stan).toEqual([{ id, hidden: true }]);
    await page.goto("/wiecej");
    await expect(page.getByRole("link", { name: /^Hasła/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Książki/ })).toHaveCount(0);

    // „Dodaj” przywraca ten sam moduł
    await page.goto("/wiecej/moduly");
    await dodaj.click();
    await expect(przelacznik).toHaveAttribute("aria-checked", "true");
    await expect.poll(stan).toEqual([{ id, hidden: false }]);
    await page.goto("/wiecej");
    await expect(page.getByRole("link", { name: /^Książki/ })).toHaveAttribute("href", `/strony/${id}`);
  });

  test("telefon 390 px: przeciągnięcie modułu w dół za uchwyt zmienia kolejność na stałe", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
    await zalozKontoStron(page, info.project.name);

    // Trzy moduły; każdy kolejny dopiero po zapisie poprzedniego (przyciski są zablokowane w trakcie)
    await page.goto("/wiecej/moduly");
    for (const nazwa of ["Książki", "Projekty", "Strony WWW"]) {
      await page.getByRole("button", { name: `Dodaj: ${nazwa}` }).click();
      await expect(page.getByRole("switch", { name: nazwa })).toBeVisible();
    }
    const lista = page.getByRole("list", { name: "Włączone moduły" });
    // Nazwy wierszy: Hasła (stałe, pierwsze) i trzy moduły w bieżącej kolejności
    const nazwy = lista.locator("li b");
    await expect(nazwy).toHaveCount(4);
    const [, a, b, c] = await nazwy.allTextContents();

    // Uchwyt pierwszego modułu w dół o dwa wiersze (prawdziwe zdarzenia wskaźnika)
    const uchwyt = lista.getByRole("button", { name: `Zmień kolejność: ${a}` });
    const ramka = (await uchwyt.boundingBox())!;
    const wysokosc = (await lista.getByRole("listitem").nth(1).boundingBox())!.height;
    const x = ramka.x + ramka.width / 2;
    const y = ramka.y + ramka.height / 2;
    const zapis = page.waitForResponse(AKCJA_SERWERA);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + wysokosc, { steps: 5 });
    await page.mouse.move(x, y + 2 * wysokosc, { steps: 5 });
    await page.mouse.up();
    await zapis;
    await expect(nazwy).toHaveText(["Hasła", b, c, a]);

    // Kolejność z bazy po odświeżeniu
    await page.reload();
    await expect(nazwy).toHaveText(["Hasła", b, c, a]);
  });
});
