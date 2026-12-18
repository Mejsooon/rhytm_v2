import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { waitForSave, TUESDAY } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import {
  createPage,
  openPage,
  waitForHydration,
  waitForPage,
  pageContent,
  trashRow,
  createPagesAccount,
  expectSaved,
  seedPage,
  seedTables,
  seedRows,
  seedFromTemplate,
} from "./helpers/pages";

// Changes show at once, and a save is a Next server action: before a reload or the next save, wait for the response of
// that one action
async function save(page: Page, action: () => Promise<unknown>) {
  const saved = waitForSave(page);
  await action();
  await saved;
}
const rowName = (page: Page, name: string) => page.getByRole("button", { name: `Zmień nazwę: ${name}`, exact: true });
const row = (page: Page, name: string) => page.getByRole("row").filter({ has: rowName(page, name) });
// The handle with the menu and "Otwórz" appear when the row is hovered
async function useRowMenu(page: Page, name: string, item: string) {
  await row(page, name).hover();
  await page.getByRole("button", { name: `Menu wiersza: ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}
const inSidebar = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name, exact: true });
const undo = (page: Page) => page.getByRole("button", { name: "Cofnij", exact: true });
async function fillCell(page: Page, column: string, name: string, text: string) {
  await row(page, name).getByRole("button", { name: new RegExp(`^${column}, ${name}: `) }).click();
  const field = page.getByRole("textbox", { name: `${column}, ${name}`, exact: true });
  await field.fill(text);
  await save(page, () => field.press("Enter"));
}

const PLUGINS = [
  { Nazwa: "Superpowers", Repozytorium: "github.com/obra/superpowers", Status: "Używam", "Do czego": "Workflow" },
  { Nazwa: "Context7", Repozytorium: "context7.com", Status: "Do sprawdzenia", "Do czego": "Dane" },
  { Nazwa: "Figma MCP", Repozytorium: "figma.com", Status: "Używam", "Do czego": "Design" },
  { Nazwa: "Task Master", Status: "Porzucone", "Do czego": "Workflow" },
];

test.describe("pages", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("new page from \"+\": text with shortcuts, a database from a template through \"/\", everything stays after a reload", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    await createPage(page, "Mieszkanie");
    await expect(inSidebar(page, "Mieszkanie")).toHaveAttribute("aria-current", "page");

    // Enter in the title moves to the content
    await page.getByRole("textbox", { name: "Tytuł strony" }).press("Enter");
    await page.keyboard.type("## Plan remontu");
    await page.keyboard.press("Enter");
    await page.keyboard.type("[] Zmierzyć okno");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/baza");
    await page.getByRole("option", { name: "Baza danych" }).first().click();

    const start = page.getByRole("group", { name: "Od czego zacząć" });
    await start.getByRole("button", { name: "Filmy i seriale" }).click();
    await expect(start).toHaveCount(0);
    for (const column of ["Tytuł", "Status", "Odcinek"]) await expect(page.getByRole("button", { name: `Edytuj kolumnę: ${column}`, exact: true })).toBeVisible();
    await expect(page.getByText("Dodano kolumny z szablonu „Filmy i seriale”")).toBeVisible();
    await pageContent(page).getByRole("checkbox").first().click();
    await expectSaved(page);

    await page.reload();
    await waitForPage(page, "Mieszkanie");
    const content = pageContent(page);
    await expect(content.getByRole("heading", { name: "Plan remontu", level: 2 })).toBeVisible();
    await expect(content.getByRole("checkbox").first()).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Nazwa bazy danych" })).toHaveValue("Filmy i seriale");
    await expect(page.getByRole("button", { name: "Edytuj kolumnę: Odcinek", exact: true })).toBeVisible();
  });

  test("a save does not wait for the vault read on entering a page", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    // The vault does not respond at all, and saves must arrive anyway
    await page.route("**/api/sejf", () => {});
    await page.reload();
    const id = await createPage(page, "Bez czekania");
    const { data } = await adminClient().from("pages").select("title").eq("id", id).single();
    expect(data?.title).toBe("Bez czekania");
  });

  test("subpage: \"Zacznij od\", the way back, its name in the block; the trash takes it with the page and gives it back with it", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    const id = await createPage(page, "Dom");
    await page.getByRole("button", { name: "Podstrona", exact: true }).click();
    await expect(page).toHaveURL((url) => /\/strony\/[0-9a-f-]{36}$/.test(url.href) && !url.href.endsWith(id));
    const title = page.getByRole("textbox", { name: "Tytuł strony" });
    await expect(title).toBeFocused();
    await title.fill("Kuchnia");
    await expectSaved(page);
    // The sidebar has only the main page, highlighted on its subpage too
    await expect(inSidebar(page, "Kuchnia")).toHaveCount(0);

    await page.getByRole("navigation", { name: "Okruszki" }).getByRole("link", { name: "Dom" }).click();
    await expect(page).toHaveURL(new RegExp(`/strony/${id}$`));
    await expect(pageContent(page).getByRole("button", { name: "Kuchnia" })).toBeVisible();

    const menu = page.getByRole("button", { name: "Menu strony", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: "Przenieś do Kosza" }).click();
    await expect(page.getByText("„Dom” jest w Koszu")).toBeVisible();
    await expect(inSidebar(page, "Dom")).toHaveCount(0);
    await page.goto("/ustawienia/kosz");
    const entry = trashRow(page, "Dom");
    await expect(entry).toContainText("Strona · 1 podstrona");
    await expect(trashRow(page, "Kuchnia")).toHaveCount(0);
    const restoreButton = entry.getByRole("button", { name: /^Przywróć/ });
    await waitForHydration(restoreButton);
    await save(page, () => restoreButton.click());
    await page.goto(`/strony/${id}`);
    await pageContent(page).getByRole("button", { name: "Kuchnia" }).click();
    await expect(page.getByRole("heading", { name: "Kuchnia", level: 1, exact: true })).toBeVisible();
  });

  test("former page without a document: the description and the table are in the content; a deleted database comes back from the trash at the end", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "people", "Kontakty", [{ Osoba: "Ala" }]);
    const { error } = await adminClient().from("pages").update({ description: "Ludzie z konferencji" }).eq("id", id);
    expect(error).toBeNull();
    await page.reload();
    await waitForPage(page, "Kontakty");
    const content = pageContent(page);
    await expect(content.getByText("Ludzie z konferencji")).toBeVisible();
    await expect(rowName(page, "Ala")).toBeVisible();

    await page.getByRole("textbox", { name: "Nazwa bazy danych" }).hover();
    await page.getByRole("button", { name: "Menu bloku: Baza danych" }).click();
    await page.getByRole("menuitem", { name: "Usuń" }).click();
    await expect(page.getByText("Usunięto bazę danych, jest w Koszu")).toBeVisible();
    await expect(rowName(page, "Ala")).toHaveCount(0);
    await expectSaved(page);

    await page.goto("/ustawienia/kosz");
    const entry = page.getByRole("main").getByRole("row").filter({ hasText: "Baza danych · Strona · Kontakty · 1 wiersz" });
    const restoreButton = entry.getByRole("button", { name: /^Przywróć/ });
    await waitForHydration(restoreButton);
    await save(page, () => restoreButton.click());
    await openPage(page, id, "Kontakty");
    await expect(rowName(page, "Ala")).toBeVisible();
    await expect(content.getByText("Ludzie z konferencji")).toBeVisible();
  });

  test("a duplicate of a page has its own copy of the database", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "people", "Kontakty", [{ Osoba: "Ala" }]);
    await page.getByRole("button", { name: "Menu strony", exact: true }).click();
    await page.getByRole("menuitem", { name: "Duplikuj" }).click();
    await waitForPage(page, "Kontakty (kopia)");
    await save(page, () => useRowMenu(page, "Ala", "Usuń"));
    await expect(rowName(page, "Ala")).toHaveCount(0);
    await openPage(page, id, "Kontakty");
    await expect(rowName(page, "Ala")).toBeVisible();
  });

  test("row, subrows and the sum; the same name can repeat", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "shop", "Dom");

    const newRow = page.getByRole("textbox", { name: "Nowy wiersz", exact: true });
    for (const name of ["Remont", "Lampa", "Lampa"]) {
      await newRow.fill(name);
      await save(page, () => newRow.press("Enter"));
    }
    await expect(rowName(page, "Lampa")).toHaveCount(2);

    await useRowMenu(page, "Remont", "Dodaj podwiersz");
    const subRow = page.getByRole("textbox", { name: "Nowy podwiersz w: Remont" });
    for (const name of ["Farba", "Panele"]) {
      await subRow.fill(name);
      await save(page, () => subRow.press("Enter"));
    }
    await fillCell(page, "Kwota", "Farba", "120");
    await fillCell(page, "Kwota", "Panele", "300");
    await expect(row(page, "Remont")).toContainText("420 zł");
    await expect(page.locator("tr[data-sum]")).toContainText("420 zł");

    await page.reload();
    await waitForPage(page, "Dom");
    await expect(row(page, "Remont")).toContainText("420 zł");
    await expect(rowName(page, "Farba")).toHaveCount(0);
    await page.getByRole("button", { name: "Rozwiń: Remont, 2 podwiersze" }).click();
    await expect(rowName(page, "Farba")).toBeVisible();
  });

  test("cells: status, rating and date stay after a reload; a deleted row comes back after \"Cofnij\"", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "plugins", "Pluginy", PLUGINS);

    await page.getByRole("button", { name: "Status, Context7: Do sprawdzenia" }).click();
    await save(page, () => page.getByRole("dialog", { name: "Opcje: Status" }).getByRole("option", { name: /^Używam/ }).click());
    const rating = page.getByRole("radiogroup", { name: "Ocena: Context7" }).getByRole("radio", { name: "4 na 5" });
    await save(page, () => rating.click());
    await fillCell(page, "Dodano", "Context7", "02.11.2026");

    await page.reload();
    await expect(page.getByRole("button", { name: "Status, Context7: Używam" })).toBeVisible();
    await expect(rating).toHaveAttribute("aria-checked", "true");
    await expect(row(page, "Context7")).toContainText("02.11.2026");

    await waitForPage(page, "Pluginy");
    // Wait for the deletion, otherwise the next wait catches its response and the reload cuts off the undo
    await save(page, () => useRowMenu(page, "Context7", "Usuń"));
    await expect(rowName(page, "Context7")).toHaveCount(0);
    await save(page, () => undo(page).click());
    await expect(page.getByRole("button", { name: "Status, Context7: Używam" })).toBeVisible();
    await page.reload();
    await expect(rowName(page, "Context7")).toBeVisible();
  });

  test("column: \"Tekst\" → \"Liczba\" says what will be lost, \"Cofnij\" gives the values back; the width stays", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "people", "Kontakty", [{ Osoba: "Ala", Firma: "5" }, { Osoba: "Ola", Firma: "Acme" }]);

    await page.getByRole("button", { name: "Edytuj kolumnę: Firma", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Kolumna „Firma”" });
    await dialog.getByRole("button", { name: "Typ: Tekst" }).click();
    await dialog.getByRole("radio", { name: "Liczba", exact: true }).click();
    await expect(dialog.getByText("Nie pasuje do nowego typu: 1 z 2. Te pola będą puste.")).toBeVisible();
    await save(page, () => dialog.getByRole("button", { name: "Zapisz", exact: true }).click());
    await expect(page.getByRole("button", { name: "Firma, Ala: 5. Edytuj" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Firma, Ola: —. Edytuj" })).toBeVisible();

    await save(page, () => undo(page).click());
    await page.reload();
    await expect(page.getByRole("button", { name: "Firma, Ola: Acme. Edytuj" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Firma, Ala: 5. Edytuj" })).toBeVisible();

    const resizeHandle = page.getByRole("separator", { name: "Szerokość kolumny: Firma" });
    await waitForHydration(resizeHandle);
    const width = Number(await resizeHandle.getAttribute("aria-valuenow"));
    await resizeHandle.focus();
    await save(page, () => resizeHandle.press("ArrowRight"));
    await page.reload();
    await expect(resizeHandle).toHaveAttribute("aria-valuenow", String(width + 16));
  });

  test("a view remembers its filter, and a new board is a second view of the same rows", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "plugins", "Pluginy", PLUGINS);

    await page.getByRole("button", { name: "Filtr", exact: true }).click();
    const filters = page.getByRole("dialog", { name: "Filtry" });
    // The first condition starts from the Status column
    await expect(filters.getByRole("combobox", { name: "Warunek 1, kolumna: Status" })).toBeVisible();
    await filters.getByRole("checkbox", { name: "Używam" }).click();
    await save(page, () => filters.getByRole("button", { name: "Pokaż 2 wiersze" }).click());
    await expect(rowName(page, "Context7")).toHaveCount(0);

    await page.getByRole("button", { name: "Dodaj widok" }).click();
    await save(page, () => page.getByRole("menuitem", { name: "Tablica" }).click());
    const card = (name: string, column: string) => page.getByRole("button", { name: new RegExp(`^${name}, ${column}\\.`) });
    await expect(card("Context7", "Do sprawdzenia")).toBeVisible();

    // With the keyboard and with the mouse
    await save(page, () => card("Context7", "Do sprawdzenia").press("ArrowLeft"));
    await expect(card("Context7", "Używam")).toBeVisible();
    const from = (await card("Task Master", "Porzucone").boundingBox())!;
    const to = (await page.getByRole("region", { name: "Do sprawdzenia", exact: true }).boundingBox())!;
    await save(page, async () => {
      await page.mouse.move(from.x + 20, from.y + 15);
      await page.mouse.down();
      await page.mouse.move(to.x + 60, to.y + 40, { steps: 12 });
      await page.mouse.up();
    });
    await expect(card("Task Master", "Do sprawdzenia")).toBeVisible();

    await page.reload();
    await waitForPage(page, "Pluginy");
    await expect(card("Task Master", "Do sprawdzenia")).toBeVisible();
    await page.getByRole("group", { name: "Widoki" }).getByRole("button", { name: "Tabela", exact: true }).click();
    // The filter of the first view stayed: Context7 now has "Używam", and Task Master does not
    for (const name of ["Superpowers", "Figma MCP", "Context7"]) await expect(rowName(page, name)).toBeVisible();
    await expect(rowName(page, "Task Master")).toHaveCount(0);
  });

  // Row content in the database: block types and text in order. The save goes 600 ms after the last character, so poll
  // the database instead of counting responses.
  type Block = { type: string; props?: Record<string, unknown>; content?: { text?: string }[] };
  const content = async (id: string) => {
    const { data, error } = await adminClient().from("page_rows").select("body").eq("id", id).single();
    if (error) throw error;
    return (data.body as Block[]).map((b) => [b.type, (b.content ?? []).map((c) => c.text ?? "").join("")] as const).filter(([type, text]) => type !== "paragraph" || text);
  };

  test("row content: an old record opens, new text and a database inside stay; its row goes back to the previous one", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "people", "Kontakty");
    const [rowId] = await seedRows(userId, id, [{ Osoba: "Ala" }]);
    const { error } = await adminClient().from("page_rows").update({ body: [{ id: "a", t: "todo", v: "Wysłać prezentację", on: true }] }).eq("id", rowId);
    expect(error).toBeNull();

    // An address with `?wiersz=` (⌘K, calendar) opens the panel at once
    await page.goto(`/strony/${id}?wiersz=${rowId}`);
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });
    const editor = panel.getByRole("textbox", { name: "Treść wiersza" });
    await expect(editor.getByRole("checkbox").first()).toBeChecked();
    await editor.getByText("Wysłać prezentację").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/baza");
    await page.getByRole("option", { name: "Baza danych" }).first().click();
    const newRow = panel.getByRole("textbox", { name: "Nowy wiersz", exact: true });
    await newRow.fill("Spotkanie");
    await newRow.press("Enter");
    await expect.poll(async () => (await content(rowId)).map(([type]) => type)).toEqual(["checkListItem", "database"]);

    await panel.getByRole("row").filter({ hasText: "Spotkanie" }).hover();
    await panel.getByRole("button", { name: "Otwórz: Spotkanie" }).click();
    const innerRow = page.getByRole("dialog", { name: "Wiersz: Spotkanie" });
    await innerRow.getByRole("button", { name: "Ala", exact: true }).click();
    await expect(panel).toBeVisible();

    await page.goto(`/strony/${id}?wiersz=${rowId}`);
    await expect(panel.getByRole("button", { name: "Zmień nazwę: Spotkanie" })).toBeVisible();
    // A row of a database inside the content has its own address too
    const { data } = await adminClient().from("page_blocks").select("page_rows(id)").eq("row_id", rowId).single();
    await page.goto(`/strony/${id}?wiersz=${data!.page_rows[0].id}`);
    await expect(innerRow.getByRole("button", { name: "Ala", exact: true })).toBeVisible();
  });

  test("an image in the content uploads to Storage and is visible after a reload; a custom icon too", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "people", "Kontakty");
    const [rowId] = await seedRows(userId, id, [{ Osoba: "Ala" }]);
    await page.goto(`/strony/${id}?wiersz=${rowId}`);
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });
    const image = {
      name: "kropka.png",
      mimeType: "image/png",
      // 1 × 1 px
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
    };

    await panel.getByRole("textbox", { name: "Treść wiersza" }).click();
    await page.keyboard.type("/zdj");
    await page.getByRole("option", { name: "Zdjęcie" }).click();
    await panel.getByLabel("Plik zdjęcia").setInputFiles(image);
    await panel.getByRole("textbox", { name: "Podpis zdjęcia" }).fill("Kropka");
    const picture = panel.getByRole("img", { name: "Kropka" });
    const width = () => picture.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0));
    await expect.poll(width).toBe(1);
    await expect.poll(async () => (await content(rowId)).map(([type]) => type)).toEqual(["image"]);

    // A double click opens the large preview; the downloaded file has the name it was uploaded with
    await picture.dblclick();
    const preview = page.getByRole("toolbar", { name: "Podgląd zdjęcia" });
    const [file] = await Promise.all([page.waitForEvent("download"), preview.getByRole("button", { name: "Pobierz zdjęcie" }).click()]);
    expect(file.suggestedFilename()).toBe("kropka.png");
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await expect(panel).toBeVisible();

    await panel.getByRole("button", { name: "Dodaj ikonę" }).click();
    await page.getByRole("tab", { name: "Własna" }).click();
    await page.locator('input[type="file"]').last().setInputFiles(image);
    const savedIcon = async () => (await adminClient().from("page_rows").select("icon").eq("id", rowId).single()).data?.icon as string;
    await expect.poll(savedIcon).toMatch(new RegExp(`^own:${userId}/`));

    await page.goto(`/strony/${id}?wiersz=${rowId}`);
    await expect.poll(width).toBe(1);
    await expect(panel.getByRole("button", { name: "Zmień ikonę" }).locator("img")).toBeVisible();
  });

  test("CSV: import from Excel (BOM, \";\", Polish numbers) with a warning about invalid values, and export", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const pageId = await seedFromTemplate(page, userId, "shop", "Lista zakupów");

    const viewSettings = page.getByRole("button", { name: "Ustawienia widoku" });
    await viewSettings.click();
    await page.getByRole("button", { name: /^Importuj z CSV/ }).click();
    const dialog = page.getByRole("dialog", { name: "Importuj z CSV" });
    await dialog.getByLabel("Plik CSV").setInputFiles({
      name: "zakupy.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("\uFEFFRzecz;Kwota;Kupione;Uwagi\r\nLampa;43,50;tak;do biurka\r\nDywan;1 234,99;nie;\r\nKosz;dużo;;\r\n;;;\r\n\r\n", "utf8"),
    });
    await expect(dialog.getByText("zakupy.csv")).toBeVisible();
    await expect(dialog.getByText("Nie pasuje do typu kolumny: 1 z 3. To pole będzie puste.")).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Kolumna dla „Uwagi”" })).toContainText("Nowa kolumna „Uwagi”");
    await save(page, () => dialog.getByRole("button", { name: "Dodaj 3 wiersze" }).click());
    await expect(page.getByText("Dodano 3 wiersze z pliku")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edytuj kolumnę: Uwagi", exact: true })).toBeVisible();

    // Numbers are converted in the database, and the empty row from the end of the file is not there
    const { data: block, error } = await adminClient().from("page_blocks").select("page_fields(id, name), page_rows(values)").eq("page_id", pageId).single();
    expect(error).toBeNull();
    const field = (name: string) => block!.page_fields.find((f) => f.name === name)!.id;
    const amounts = block!.page_rows.map(({ values }) => [values[field("Rzecz")], values[field("Kwota")] ?? null, values[field("Kupione")] ?? null]);
    expect(amounts.sort()).toEqual([["Dywan", 1234.99, false], ["Kosz", null, null], ["Lampa", 43.5, true]]);

    await viewSettings.click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Eksportuj CSV/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("lista-zakupow.csv");
    const [header, ...rest] = readFileSync(await file.path(), "utf8").replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);
    expect(header).toBe("Rzecz,Sklep,Kwota,Kupione,Uwagi");
    expect(rest).toHaveLength(3);
    expect(rest[0]).toContain("Lampa");
  });

  test("selection: three rows → \"Usuń\" → \"Cofnij\" restores all of them", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "plugins", "Pluginy", PLUGINS);

    for (const name of ["Superpowers", "Context7", "Figma MCP"]) {
      await row(page, name).hover();
      await page.getByRole("checkbox", { name: `Zaznacz: ${name}`, exact: true }).click();
    }
    const selectionBar = page.getByRole("toolbar", { name: "Zaznaczone wiersze" });
    await expect(selectionBar).toContainText("Zaznaczone: 3");
    await save(page, () => selectionBar.getByRole("button", { name: "Usuń" }).click());
    await expect(page.getByRole("button", { name: /^Zmień nazwę: / })).toHaveCount(1);
    await expect(selectionBar).toHaveCount(0);
    await expect(page.getByText("Usunięto 3 wiersze, znajdziesz w Koszu")).toBeVisible();

    await save(page, () => undo(page).click());
    await page.reload();
    await expect(page.getByRole("button", { name: /^Zmień nazwę: / })).toHaveCount(4);
  });

  test("moving rows: the handle, into another row and a rectangle selection; a move and \"Cofnij\" stay after a reload", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "plugins", "Pluginy", PLUGINS);
    const names = page.getByRole("button", { name: /^Zmień nazwę: / });
    const order = (...expected: string[]) => expect(names).toHaveText(expected);
    await order("Superpowers", "Context7", "Figma MCP", "Task Master");
    // `share`: the place in the height of the target row
    const dragRow = async (name: string, target: string, share: number) => {
      await row(page, name).hover();
      await page.getByRole("button", { name: `Menu wiersza: ${name}`, exact: true }).hover();
      await page.mouse.down();
      const box = (await row(page, target).boundingBox())!;
      await page.mouse.move(box.x + 200, box.y + box.height * share, { steps: 8 });
      await save(page, () => page.mouse.up());
    };

    await dragRow("Task Master", "Superpowers", 0.1);
    await order("Task Master", "Superpowers", "Context7", "Figma MCP");
    await page.reload();
    await waitForPage(page, "Pluginy");
    await order("Task Master", "Superpowers", "Context7", "Figma MCP");

    // Into another row, then back
    await dragRow("Figma MCP", "Superpowers", 0.5);
    await expect(page.getByRole("button", { name: "Zwiń: Superpowers, 1 podwiersz" })).toBeVisible();
    await save(page, () => undo(page).click());
    await order("Task Master", "Superpowers", "Context7", "Figma MCP");
    await page.reload();
    await waitForPage(page, "Pluginy");
    await order("Task Master", "Superpowers", "Context7", "Figma MCP");

    // A rectangle over the cells selects without opening a cell, and the handle takes the selection
    const first = (await row(page, "Superpowers").boundingBox())!;
    const second = (await row(page, "Context7").boundingBox())!;
    await page.mouse.move(first.x + 400, first.y + 10);
    await page.mouse.down();
    await page.mouse.move(second.x + 500, second.y + 20, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole("toolbar", { name: "Zaznaczone wiersze" })).toContainText("Zaznaczone: 2");
    await expect(page.locator("[data-row] input")).toHaveCount(0);
    await dragRow("Context7", "Figma MCP", 0.9);
    await order("Task Master", "Figma MCP", "Superpowers", "Context7");
    await expect(page.getByText("Przeniesiono 2 wiersze")).toBeVisible();
    await page.reload();
    await waitForPage(page, "Pluginy");
    await order("Task Master", "Figma MCP", "Superpowers", "Context7");
  });

  test("several blocks: dragging from the text selects them, \"Delete\" takes a database to the trash and \"Cofnij\" gives it back", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedPage(userId, null, "Notatki");
    await seedTables(userId, id, "plugins");
    await seedRows(userId, id, PLUGINS);
    const { data: table } = await adminClient().from("page_blocks").select("id").eq("page_id", id).single();
    const paragraph = (blockId: string, text: string) => ({ id: blockId, type: "paragraph", props: {}, content: [{ type: "text", text, styles: {} }], children: [] });
    const body = [paragraph("p1", "Pierwszy akapit"), { id: "baza", type: "database", props: { ref: table!.id, from: "" }, children: [] }, paragraph("p2", "Drugi akapit"), paragraph("p3", "Trzeci akapit")];
    const { error } = await adminClient().from("pages").update({ body }).eq("id", id);
    expect(error).toBeNull();
    await openPage(page, id, "Notatki");
    const content = pageContent(page);
    const database = page.getByRole("region", { name: /^Baza danych: / });
    await expect(rowName(page, "Context7")).toBeVisible();

    const first = (await content.getByText("Pierwszy akapit").boundingBox())!;
    const second = (await content.getByText("Drugi akapit").boundingBox())!;
    await page.mouse.move(first.x + 40, first.y + 10);
    await page.mouse.down();
    await page.mouse.move(second.x + 60, second.y + 10, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.press("Delete");
    await expect(page.getByText("Usunięto 3 bloki, baza danych jest w Koszu")).toBeVisible();
    await expect(database).toHaveCount(0);
    await expect(content.getByText("Trzeci akapit")).toBeVisible();
    await expectSaved(page);
    const trashed = async () => (await adminClient().from("page_blocks").select("deleted_at").eq("id", table!.id).single()).data!.deleted_at !== null;
    await expect.poll(trashed).toBe(true);

    await undo(page).click();
    await expect(rowName(page, "Context7")).toBeVisible();
    await expectSaved(page);
    await expect.poll(trashed).toBe(false);
    await page.reload();
    await waitForPage(page, "Notatki");
    await expect(rowName(page, "Context7")).toBeVisible();
    const tops = await Promise.all([content.getByText("Pierwszy akapit"), rowName(page, "Context7"), content.getByText("Drugi akapit"), content.getByText("Trzeci akapit")].map(async (l) => (await l.boundingBox())!.y));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  test("trash: a row with subrows is one entry, and a subrow deleted earlier waits for its parent", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "shop", "Dom");
    const [renovationId] = await seedRows(userId, id, [{ Rzecz: "Remont" }]);
    await seedRows(userId, id, [{ Rzecz: "Farba" }, { Rzecz: "Panele" }, { Rzecz: "Listwy" }], renovationId);
    await page.reload();
    await waitForPage(page, "Dom");

    await page.getByRole("button", { name: "Rozwiń: Remont, 3 podwiersze" }).click();
    await save(page, () => useRowMenu(page, "Farba", "Usuń"));
    await save(page, () => useRowMenu(page, "Remont", "Usuń"));
    await expect(page.getByText("Usunięto „Remont” i 2 podwiersze, jest w Koszu")).toBeVisible();

    await page.goto("/ustawienia/kosz");
    const entry = (name: string) => trashRow(page, name);
    await expect(entry("Remont")).toContainText("Wiersz · Strona · Dom");
    await expect(entry("Panele")).toHaveCount(0);
    const restoreButton = entry("Farba").getByRole("button", { name: "Przywróć" });
    await waitForHydration(restoreButton);
    await save(page, () => restoreButton.click());
    await expect(page.getByText("Najpierw przywróć wiersz „Remont”.")).toBeVisible();
    await save(page, () => entry("Remont").getByRole("button", { name: "Przywróć" }).click());
    await expect(entry("Remont")).toHaveCount(0);

    await openPage(page, id, "Dom");
    await page.getByRole("button", { name: "Rozwiń: Remont, 2 podwiersze" }).click();
    await expect(rowName(page, "Panele")).toBeVisible();
    await expect(rowName(page, "Farba")).toHaveCount(0);
  });

  test("a date with the switch on is in the calendar and leads to the row", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const id = await seedFromTemplate(page, userId, "people", "Kontakty", [{ Osoba: "Ala", "Ostatni kontakt": TUESDAY }]);
    const entry = page.getByTestId(`agenda-${TUESDAY}`).getByRole("button", { name: /Ala/ });

    await page.goto(`/kalendarz?widok=agenda&data=${TUESDAY}`);
    await expect(page.getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: /Ala/ })).toHaveCount(0);

    await openPage(page, id, "Kontakty");
    await page.getByRole("button", { name: "Edytuj kolumnę: Ostatni kontakt", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Kolumna „Ostatni kontakt”" });
    await dialog.getByRole("switch", { name: /Pokaż w Kalendarzu/ }).click();
    await save(page, () => dialog.getByRole("button", { name: "Zapisz", exact: true }).click());

    await page.goto(`/kalendarz?widok=agenda&data=${TUESDAY}`);
    await waitForHydration(entry);
    await entry.click();
    await page.getByRole("link", { name: "Otwórz w Stronach" }).click();
    await expect(page.getByRole("dialog", { name: "Wiersz: Ala" })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/strony/${id}$`));
  });

  test("Free plan: the third database is created, the fourth opens the limit dialog; a former catalog page does not count", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    for (const [templateKey, title] of [["websites", "Strony WWW"], [null, "s1"], [null, "s2"]] as const) await seedTables(userId, await seedPage(userId, templateKey, title), "people");
    // Test accounts are on Pro
    const { error } = await adminClient().from("profiles").update({ plan: "free" }).eq("user_id", userId);
    expect(error).toBeNull();

    await page.reload();
    await createPage(page, "s3");
    await page.getByRole("button", { name: "Baza danych", exact: true }).click();
    await expect(page.getByRole("group", { name: "Od czego zacząć" })).toBeVisible();
    await expectSaved(page);
    await createPage(page, "s4");
    await page.getByRole("button", { name: "Baza danych", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Masz już 3 z 3 baz danych" })).toBeVisible();
  });

  test("page icon: page menu in the sidebar → \"Zmień ikonę\" → \"rakieta\" → icon in the sidebar", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "people", "Kontakty");

    const menu = page.getByRole("button", { name: "Menu strony Kontakty", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: "Zmień ikonę" }).click();
    await page.getByRole("textbox", { name: "Szukaj ikony" }).fill("rakieta");
    await save(page, () => page.getByRole("button", { name: "start", exact: true }).click());

    // The icon loads dynamically
    await expect(inSidebar(page, "Kontakty").locator("svg.lucide-rocket")).toBeVisible();
    await page.reload();
    await expect(inSidebar(page, "Kontakty").locator("svg.lucide-rocket")).toBeVisible();
  });

  test("trash: a deleted page disappears from the sidebar and comes back after \"Przywróć\"", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedFromTemplate(page, userId, "people", "Kontakty");

    await page.getByRole("button", { name: "Menu strony Kontakty", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń stronę" }).click();
    const confirmation = page.getByRole("alertdialog", { name: /Usunąć stronę/ });
    await confirmation.getByRole("button", { name: "Usuń", exact: true }).click();
    // The dialog closes only after the save. While open it hides the sidebar from getByRole, so a missing link alone
    // says nothing.
    await expect(confirmation).toHaveCount(0);
    await expect(inSidebar(page, "Kontakty")).toHaveCount(0);

    await page.goto("/ustawienia/kosz");
    const item = trashRow(page, "Kontakty");
    await expect(item).toContainText("za 30 dni");
    const restoreButton = item.getByRole("button", { name: "Przywróć" });
    await waitForHydration(restoreButton);
    await restoreButton.click();
    await expect(page.getByText("Nic tu nie leży")).toBeVisible();
    await expect(inSidebar(page, "Kontakty")).toBeVisible();
  });
});
