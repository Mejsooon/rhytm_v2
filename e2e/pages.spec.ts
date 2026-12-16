import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { poZapisie, WTOREK } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import {
  nowaStrona,
  otworzStrone,
  poHydratacji,
  stronaGotowa,
  trescStrony,
  zalozKontoStron,
  zapisano,
  zasiejStrone,
  zasiejTabele,
  zasiejWiersze,
  zasiejZSzablonu,
} from "./helpers/strony";

// Strony: dokumenty z blokami i bazami danych. Zmiany widać od razu, a zapis to akcja serwera Next:
// gdy potem jest przeładowanie albo kolejny zapis, czekamy na odpowiedź tej jednej akcji.
async function zapisz(page: Page, czynnosc: () => Promise<unknown>) {
  const zapis = poZapisie(page);
  await czynnosc();
  await zapis;
}
const nazwaWiersza = (page: Page, nazwa: string) => page.getByRole("button", { name: `Zmień nazwę: ${nazwa}`, exact: true });
const wiersz = (page: Page, nazwa: string) => page.getByRole("row").filter({ has: nazwaWiersza(page, nazwa) });
// Uchwyt z menu i „Otwórz” pokazują się po najechaniu na wiersz
async function menuWiersza(page: Page, nazwa: string, pozycja: string) {
  await wiersz(page, nazwa).hover();
  await page.getByRole("button", { name: `Menu wiersza: ${nazwa}`, exact: true }).click();
  await page.getByRole("menuitem", { name: pozycja, exact: true }).click();
}
const wPasku = (page: Page, nazwa: string) =>
  page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: nazwa, exact: true });
const cofnij = (page: Page) => page.getByRole("button", { name: "Cofnij", exact: true });
async function wpiszKomorke(page: Page, kolumna: string, nazwa: string, tekst: string) {
  await wiersz(page, nazwa).getByRole("button", { name: new RegExp(`^${kolumna}, ${nazwa}: `) }).click();
  const pole = page.getByRole("textbox", { name: `${kolumna}, ${nazwa}`, exact: true });
  await pole.fill(tekst);
  await zapisz(page, () => pole.press("Enter"));
}

const PLUGINY = [
  { Nazwa: "Superpowers", Repozytorium: "github.com/obra/superpowers", Status: "Używam", "Do czego": "Workflow" },
  { Nazwa: "Context7", Repozytorium: "context7.com", Status: "Do sprawdzenia", "Do czego": "Dane" },
  { Nazwa: "Figma MCP", Repozytorium: "figma.com", Status: "Używam", "Do czego": "Design" },
  { Nazwa: "Task Master", Status: "Porzucone", "Do czego": "Workflow" },
];

test.describe("strony", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nowa kartka z „+”: tekst ze skrótami, baza danych z szablonu przez „/”, wszystko zostaje po odświeżeniu", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    await nowaStrona(page, "Mieszkanie");
    await expect(wPasku(page, "Mieszkanie")).toHaveAttribute("aria-current", "page");

    // Enter w tytule przechodzi do treści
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
    for (const kolumna of ["Tytuł", "Status", "Odcinek"]) await expect(page.getByRole("button", { name: `Edytuj kolumnę: ${kolumna}`, exact: true })).toBeVisible();
    await expect(page.getByText("Dodano kolumny z szablonu „Filmy i seriale”")).toBeVisible();
    await trescStrony(page).getByRole("checkbox").first().click();
    await zapisano(page);

    await page.reload();
    await stronaGotowa(page, "Mieszkanie");
    const tresc = trescStrony(page);
    await expect(tresc.getByRole("heading", { name: "Plan remontu", level: 2 })).toBeVisible();
    await expect(tresc.getByRole("checkbox").first()).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Nazwa bazy danych" })).toHaveValue("Filmy i seriale");
    await expect(page.getByRole("button", { name: "Edytuj kolumnę: Odcinek", exact: true })).toBeVisible();
  });

  test("zapis nie czeka na odczyt sejfu po wejściu na stronę", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    // Sejf nie odpowiada wcale, a zapisy i tak mają dojść
    await page.route("**/api/sejf", () => {});
    await page.reload();
    const id = await nowaStrona(page, "Bez czekania");
    const { data } = await adminClient().from("pages").select("title").eq("id", id).single();
    expect(data?.title).toBe("Bez czekania");
  });

  test("podstrona: „Zacznij od”, droga powrotna, nazwa w bloku; Kosz zabiera ją razem ze stroną i razem oddaje", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);
    const id = await nowaStrona(page, "Dom");
    await page.getByRole("button", { name: "Podstrona", exact: true }).click();
    await expect(page).toHaveURL((url) => /\/strony\/[0-9a-f-]{36}$/.test(url.href) && !url.href.endsWith(id));
    const tytul = page.getByRole("textbox", { name: "Tytuł strony" });
    await expect(tytul).toBeFocused();
    await tytul.fill("Kuchnia");
    await zapisano(page);
    // W pasku jest tylko strona główna, podświetlona także na podstronie
    await expect(wPasku(page, "Kuchnia")).toHaveCount(0);

    await page.getByRole("navigation", { name: "Okruszki" }).getByRole("link", { name: "Dom" }).click();
    await expect(page).toHaveURL(new RegExp(`/strony/${id}$`));
    await expect(trescStrony(page).getByRole("button", { name: "Kuchnia" })).toBeVisible();

    const menu = page.getByRole("button", { name: "Menu strony", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: "Przenieś do Kosza" }).click();
    await expect(page.getByText("„Dom” jest w Koszu")).toBeVisible();
    await expect(wPasku(page, "Dom")).toHaveCount(0);
    await page.goto("/ustawienia/kosz");
    const wpis = page.getByRole("main").getByRole("listitem");
    await expect(wpis).toHaveCount(1);
    await expect(wpis).toContainText("strona · 1 podstrona");
    const przywroc = wpis.getByRole("button", { name: "Przywróć" });
    await poHydratacji(przywroc);
    await zapisz(page, () => przywroc.click());
    await page.goto(`/strony/${id}`);
    await trescStrony(page).getByRole("button", { name: "Kuchnia" }).click();
    await expect(page.getByRole("heading", { name: "Kuchnia", level: 1, exact: true })).toBeVisible();
  });

  test("dawna strona bez dokumentu: opis i tabela są w treści; usunięta baza wraca z Kosza na koniec", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty", [{ Osoba: "Ala" }]);
    const { error } = await adminClient().from("pages").update({ description: "Ludzie z konferencji" }).eq("id", id);
    expect(error).toBeNull();
    await page.reload();
    await stronaGotowa(page, "Kontakty");
    const tresc = trescStrony(page);
    await expect(tresc.getByText("Ludzie z konferencji")).toBeVisible();
    await expect(nazwaWiersza(page, "Ala")).toBeVisible();

    await page.getByRole("textbox", { name: "Nazwa bazy danych" }).hover();
    await page.getByRole("button", { name: "Menu bloku: Baza danych" }).click();
    await page.getByRole("menuitem", { name: "Usuń" }).click();
    await expect(page.getByText("Usunięto bazę danych, jest w Koszu")).toBeVisible();
    await expect(nazwaWiersza(page, "Ala")).toHaveCount(0);
    await zapisano(page);

    await page.goto("/ustawienia/kosz");
    const wpis = page.getByRole("main").getByRole("listitem");
    await expect(wpis).toContainText("baza danych · strona Kontakty · 1 wiersz");
    const przywroc = wpis.getByRole("button", { name: "Przywróć" });
    await poHydratacji(przywroc);
    await zapisz(page, () => przywroc.click());
    await otworzStrone(page, id, "Kontakty");
    await expect(nazwaWiersza(page, "Ala")).toBeVisible();
    await expect(tresc.getByText("Ludzie z konferencji")).toBeVisible();
  });

  test("duplikat strony ma własną kopię bazy", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty", [{ Osoba: "Ala" }]);
    await page.getByRole("button", { name: "Menu strony", exact: true }).click();
    await page.getByRole("menuitem", { name: "Duplikuj" }).click();
    await stronaGotowa(page, "Kontakty (kopia)");
    await zapisz(page, () => menuWiersza(page, "Ala", "Usuń"));
    await expect(nazwaWiersza(page, "Ala")).toHaveCount(0);
    await otworzStrone(page, id, "Kontakty");
    await expect(nazwaWiersza(page, "Ala")).toBeVisible();
  });

  test("wiersz, podwiersze i suma; ta sama nazwa może się powtórzyć", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "shop", "Dom");

    const nowy = page.getByRole("textbox", { name: "Nowy wiersz", exact: true });
    for (const nazwa of ["Remont", "Lampa", "Lampa"]) {
      await nowy.fill(nazwa);
      await zapisz(page, () => nowy.press("Enter"));
    }
    await expect(nazwaWiersza(page, "Lampa")).toHaveCount(2);

    await menuWiersza(page, "Remont", "Dodaj podwiersz");
    const podwiersz = page.getByRole("textbox", { name: "Nowy podwiersz w: Remont" });
    for (const nazwa of ["Farba", "Panele"]) {
      await podwiersz.fill(nazwa);
      await zapisz(page, () => podwiersz.press("Enter"));
    }
    await wpiszKomorke(page, "Kwota", "Farba", "120");
    await wpiszKomorke(page, "Kwota", "Panele", "300");
    await expect(wiersz(page, "Remont")).toContainText("420 zł");
    await expect(page.getByText("Kwota, suma: 420 zł")).toBeVisible();

    await page.reload();
    await stronaGotowa(page, "Dom");
    await expect(wiersz(page, "Remont")).toContainText("420 zł");
    await expect(nazwaWiersza(page, "Farba")).toHaveCount(0);
    await page.getByRole("button", { name: "Rozwiń: Remont, 2 podwiersze" }).click();
    await expect(nazwaWiersza(page, "Farba")).toBeVisible();
  });

  test("komórki: status, ocena i data zostają po odświeżeniu; usunięty wiersz wraca po „Cofnij”", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "plugins", "Pluginy", PLUGINY);

    await page.getByRole("button", { name: "Status, Context7: Do sprawdzenia" }).click();
    await zapisz(page, () => page.getByRole("dialog", { name: "Opcje: Status" }).getByRole("option", { name: /^Używam/ }).click());
    const ocena = page.getByRole("radiogroup", { name: "Ocena: Context7" }).getByRole("radio", { name: "4 na 5" });
    await zapisz(page, () => ocena.click());
    await wpiszKomorke(page, "Dodano", "Context7", "02.11.2026");

    await page.reload();
    await expect(page.getByRole("button", { name: "Status, Context7: Używam" })).toBeVisible();
    await expect(ocena).toHaveAttribute("aria-checked", "true");
    await expect(wiersz(page, "Context7")).toContainText("02.11.2026");

    await stronaGotowa(page, "Pluginy");
    await menuWiersza(page, "Context7", "Usuń");
    await expect(nazwaWiersza(page, "Context7")).toHaveCount(0);
    // „Cofnij” pojawia się dopiero po zapisanym usunięciu
    await zapisz(page, () => cofnij(page).click());
    await expect(page.getByRole("button", { name: "Status, Context7: Używam" })).toBeVisible();
    await page.reload();
    await expect(nazwaWiersza(page, "Context7")).toBeVisible();
  });

  test("kolumna: Tekst → Liczba mówi, co przepadnie, „Cofnij” oddaje wartości; szerokość zostaje", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "people", "Kontakty", [{ Osoba: "Ala", Firma: "5" }, { Osoba: "Ola", Firma: "Acme" }]);

    await page.getByRole("button", { name: "Edytuj kolumnę: Firma", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Kolumna „Firma”" });
    await okno.getByRole("button", { name: "Typ: Tekst" }).click();
    await okno.getByRole("radio", { name: "Liczba", exact: true }).click();
    await expect(okno.getByText("Nie pasuje do nowego typu: 1 z 2. Te pola będą puste.")).toBeVisible();
    await zapisz(page, () => okno.getByRole("button", { name: "Zapisz", exact: true }).click());
    await expect(page.getByRole("button", { name: "Firma, Ala: 5. Edytuj" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Firma, Ola: —. Edytuj" })).toBeVisible();

    await zapisz(page, () => cofnij(page).click());
    await page.reload();
    await expect(page.getByRole("button", { name: "Firma, Ola: Acme. Edytuj" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Firma, Ala: 5. Edytuj" })).toBeVisible();

    const uchwyt = page.getByRole("separator", { name: "Szerokość kolumny: Firma" });
    await poHydratacji(uchwyt);
    const szerokosc = Number(await uchwyt.getAttribute("aria-valuenow"));
    await uchwyt.focus();
    await zapisz(page, () => uchwyt.press("ArrowRight"));
    await page.reload();
    await expect(uchwyt).toHaveAttribute("aria-valuenow", String(szerokosc + 16));
  });

  test("widok pamięta swój filtr, a nowa Tablica jest drugim widokiem tych samych wierszy", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "plugins", "Pluginy", PLUGINY);

    await page.getByRole("button", { name: "Filtr", exact: true }).click();
    const filtry = page.getByRole("dialog", { name: "Filtry" });
    // Pierwszy warunek zaczyna od kolumny Status
    await expect(filtry.getByRole("combobox", { name: "Warunek 1, kolumna: Status" })).toBeVisible();
    await filtry.getByRole("checkbox", { name: "Używam" }).click();
    await zapisz(page, () => filtry.getByRole("button", { name: "Pokaż 2 wiersze" }).click());
    await expect(nazwaWiersza(page, "Context7")).toHaveCount(0);

    await page.getByRole("button", { name: "Dodaj widok" }).click();
    await zapisz(page, () => page.getByRole("menuitem", { name: "Tablica" }).click());
    const karta = (nazwa: string, kolumna: string) => page.getByRole("button", { name: new RegExp(`^${nazwa}, ${kolumna}\\.`) });
    await expect(karta("Context7", "Do sprawdzenia")).toBeVisible();

    // Z klawiatury i myszą
    await zapisz(page, () => karta("Context7", "Do sprawdzenia").press("ArrowLeft"));
    await expect(karta("Context7", "Używam")).toBeVisible();
    const skad = (await karta("Task Master", "Porzucone").boundingBox())!;
    const dokad = (await page.getByRole("region", { name: "Do sprawdzenia", exact: true }).boundingBox())!;
    await zapisz(page, async () => {
      await page.mouse.move(skad.x + 20, skad.y + 15);
      await page.mouse.down();
      await page.mouse.move(dokad.x + 60, dokad.y + 40, { steps: 12 });
      await page.mouse.up();
    });
    await expect(karta("Task Master", "Do sprawdzenia")).toBeVisible();

    await page.reload();
    await stronaGotowa(page, "Pluginy");
    await expect(karta("Task Master", "Do sprawdzenia")).toBeVisible();
    await page.getByRole("group", { name: "Widoki" }).getByRole("button", { name: "Tabela", exact: true }).click();
    // Filtr pierwszego widoku został: Context7 ma teraz Używam, a Task Master nie
    for (const nazwa of ["Superpowers", "Figma MCP", "Context7"]) await expect(nazwaWiersza(page, nazwa)).toBeVisible();
    await expect(nazwaWiersza(page, "Task Master")).toHaveCount(0);
  });

  // Treść wiersza w bazie: typy bloków i tekst po kolei. Zapis idzie 600 ms po ostatnim znaku, więc zamiast liczyć odpowiedzi czekamy na bazę.
  type Blok = { type: string; props?: Record<string, unknown>; content?: { text?: string }[] };
  const tresc = async (id: string) => {
    const { data, error } = await adminClient().from("page_rows").select("body").eq("id", id).single();
    if (error) throw error;
    return (data.body as Blok[]).map((b) => [b.type, (b.content ?? []).map((k) => k.text ?? "").join("")] as const).filter(([typ, tekst]) => typ !== "paragraph" || tekst);
  };

  test("treść wiersza: dawny zapis się otwiera, nowy tekst i baza w środku zostają; jej wiersz wraca do poprzedniego", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty");
    const [ala] = await zasiejWiersze(userId, id, [{ Osoba: "Ala" }]);
    const { error } = await adminClient().from("page_rows").update({ body: [{ id: "a", t: "todo", v: "Wysłać prezentację", on: true }] }).eq("id", ala);
    expect(error).toBeNull();

    // Adres z ?wiersz= (⌘K, Kalendarz) otwiera panel od razu
    await page.goto(`/strony/${id}?wiersz=${ala}`);
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });
    const edytor = panel.getByRole("textbox", { name: "Treść wiersza" });
    await expect(edytor.getByRole("checkbox").first()).toBeChecked();
    await edytor.getByText("Wysłać prezentację").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/baza");
    await page.getByRole("option", { name: "Baza danych" }).first().click();
    const nowy = panel.getByRole("textbox", { name: "Nowy wiersz", exact: true });
    await nowy.fill("Spotkanie");
    await nowy.press("Enter");
    await expect.poll(async () => (await tresc(ala)).map(([typ]) => typ)).toEqual(["checkListItem", "database"]);

    await panel.getByRole("row").filter({ hasText: "Spotkanie" }).hover();
    await panel.getByRole("button", { name: "Otwórz: Spotkanie" }).click();
    const wewnatrz = page.getByRole("dialog", { name: "Wiersz: Spotkanie" });
    await wewnatrz.getByRole("button", { name: "Ala", exact: true }).click();
    await expect(panel).toBeVisible();

    await page.goto(`/strony/${id}?wiersz=${ala}`);
    await expect(panel.getByRole("button", { name: "Zmień nazwę: Spotkanie" })).toBeVisible();
    // Wiersz z bazy w treści też ma swój adres
    const { data } = await adminClient().from("page_blocks").select("page_rows(id)").eq("row_id", ala).single();
    await page.goto(`/strony/${id}?wiersz=${data!.page_rows[0].id}`);
    await expect(wewnatrz.getByRole("button", { name: "Ala", exact: true })).toBeVisible();
  });

  test("zdjęcie w treści wgrywa się do Storage i jest widoczne po odświeżeniu; własna ikona też", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty");
    const [ala] = await zasiejWiersze(userId, id, [{ Osoba: "Ala" }]);
    await page.goto(`/strony/${id}?wiersz=${ala}`);
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });
    const obraz = {
      name: "kropka.png",
      mimeType: "image/png",
      // 1 × 1 px
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
    };

    await panel.getByRole("textbox", { name: "Treść wiersza" }).click();
    await page.keyboard.type("/zdj");
    await page.getByRole("option", { name: "Zdjęcie" }).click();
    await panel.getByLabel("Plik zdjęcia").setInputFiles(obraz);
    await panel.getByRole("textbox", { name: "Podpis zdjęcia" }).fill("Kropka");
    const zdjecie = panel.getByRole("img", { name: "Kropka" });
    const szerokosc = () => zdjecie.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0));
    await expect.poll(szerokosc).toBe(1);
    await expect.poll(async () => (await tresc(ala)).map(([typ]) => typ)).toEqual(["image"]);

    // Dwuklik otwiera duży podgląd; pobrany plik ma nazwę, z którą go wgrano
    await zdjecie.dblclick();
    const podglad = page.getByRole("toolbar", { name: "Podgląd zdjęcia" });
    const [plik] = await Promise.all([page.waitForEvent("download"), podglad.getByRole("button", { name: "Pobierz zdjęcie" }).click()]);
    expect(plik.suggestedFilename()).toBe("kropka.png");
    await page.keyboard.press("Escape");
    await expect(podglad).toHaveCount(0);
    await expect(panel).toBeVisible();

    await panel.getByRole("button", { name: "Dodaj ikonę" }).click();
    await page.getByRole("tab", { name: "Własna" }).click();
    await page.locator('input[type="file"]').last().setInputFiles(obraz);
    const zapisana = async () => (await adminClient().from("page_rows").select("icon").eq("id", ala).single()).data?.icon as string;
    await expect.poll(zapisana).toMatch(new RegExp(`^own:${userId}/`));

    await page.goto(`/strony/${id}?wiersz=${ala}`);
    await expect.poll(szerokosc).toBe(1);
    await expect(panel.getByRole("button", { name: "Zmień ikonę" }).locator("img")).toBeVisible();
  });

  test("CSV: import z Excela (BOM, „;”, polskie liczby) z ostrzeżeniem o złych wartościach i eksport", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const idStrony = await zasiejZSzablonu(page, userId, "shop", "Lista zakupów");

    const ustawienia = page.getByRole("button", { name: "Ustawienia widoku" });
    await ustawienia.click();
    await page.getByRole("button", { name: /^Importuj z CSV/ }).click();
    const okno = page.getByRole("dialog", { name: "Importuj z CSV" });
    await okno.getByLabel("Plik CSV").setInputFiles({
      name: "zakupy.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("\uFEFFRzecz;Kwota;Kupione;Uwagi\r\nLampa;43,50;tak;do biurka\r\nDywan;1 234,99;nie;\r\nKosz;dużo;;\r\n;;;\r\n\r\n", "utf8"),
    });
    await expect(okno.getByText("zakupy.csv")).toBeVisible();
    await expect(okno.getByText("Nie pasuje do typu kolumny: 1 z 3. To pole będzie puste.")).toBeVisible();
    await expect(okno.getByRole("combobox", { name: "Kolumna dla „Uwagi”" })).toContainText("Nowa kolumna „Uwagi”");
    await zapisz(page, () => okno.getByRole("button", { name: "Dodaj 3 wiersze" }).click());
    await expect(page.getByText("Dodano 3 wiersze z pliku")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edytuj kolumnę: Uwagi", exact: true })).toBeVisible();

    // W bazie liczby są przeliczone, a pusty wiersz z końca pliku nie doszedł
    const { data: blok, error } = await adminClient().from("page_blocks").select("page_fields(id, name), page_rows(values)").eq("page_id", idStrony).single();
    expect(error).toBeNull();
    const pole = (nazwa: string) => blok!.page_fields.find((f) => f.name === nazwa)!.id;
    const kwoty = blok!.page_rows.map(({ values }) => [values[pole("Rzecz")], values[pole("Kwota")] ?? null, values[pole("Kupione")] ?? null]);
    expect(kwoty.sort()).toEqual([["Dywan", 1234.99, false], ["Kosz", null, null], ["Lampa", 43.5, true]]);

    await ustawienia.click();
    const pobranie = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Eksportuj CSV/ }).click();
    const plik = await pobranie;
    expect(plik.suggestedFilename()).toBe("lista-zakupow.csv");
    const [naglowek, ...reszta] = readFileSync(await plik.path(), "utf8").replace(/^\uFEFF/, "").split("\r\n").filter(Boolean);
    expect(naglowek).toBe("Rzecz,Sklep,Kwota,Kupione,Uwagi");
    expect(reszta).toHaveLength(3);
    expect(reszta[0]).toContain("Lampa");
  });

  test("zaznaczanie: trzy wiersze → „Usuń” → „Cofnij” przywraca wszystkie", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "plugins", "Pluginy", PLUGINY);

    for (const nazwa of ["Superpowers", "Context7", "Figma MCP"]) {
      await wiersz(page, nazwa).hover();
      await page.getByRole("checkbox", { name: `Zaznacz: ${nazwa}`, exact: true }).click();
    }
    const pasek = page.getByRole("toolbar", { name: "Zaznaczone wiersze" });
    await expect(pasek).toContainText("Zaznaczone: 3");
    await zapisz(page, () => pasek.getByRole("button", { name: "Usuń" }).click());
    await expect(page.getByRole("button", { name: /^Zmień nazwę: / })).toHaveCount(1);
    await expect(pasek).toHaveCount(0);
    await expect(page.getByText("Usunięto 3 wiersze, znajdziesz w Koszu")).toBeVisible();

    await zapisz(page, () => cofnij(page).click());
    await page.reload();
    await expect(page.getByRole("button", { name: /^Zmień nazwę: / })).toHaveCount(4);
  });

  test("Kosz: wiersz z podwierszami to jeden wpis, a podwiersz usunięty wcześniej czeka na nadrzędny", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "shop", "Dom");
    const [remont] = await zasiejWiersze(userId, id, [{ Rzecz: "Remont" }]);
    await zasiejWiersze(userId, id, [{ Rzecz: "Farba" }, { Rzecz: "Panele" }, { Rzecz: "Listwy" }], remont);
    await page.reload();
    await stronaGotowa(page, "Dom");

    await page.getByRole("button", { name: "Rozwiń: Remont, 3 podwiersze" }).click();
    await zapisz(page, () => menuWiersza(page, "Farba", "Usuń"));
    await zapisz(page, () => menuWiersza(page, "Remont", "Usuń"));
    await expect(page.getByText("Usunięto „Remont” i 2 podwiersze, jest w Koszu")).toBeVisible();

    await page.goto("/ustawienia/kosz");
    const wpis = (nazwa: string) => page.getByRole("main").getByRole("listitem", { name: nazwa, exact: true });
    await expect(wpis("Remont")).toContainText("wiersz w Dom");
    await expect(wpis("Panele")).toHaveCount(0);
    const przywroc = wpis("Farba").getByRole("button", { name: "Przywróć" });
    await poHydratacji(przywroc);
    await zapisz(page, () => przywroc.click());
    await expect(page.getByText("Najpierw przywróć wiersz „Remont”.")).toBeVisible();
    await zapisz(page, () => wpis("Remont").getByRole("button", { name: "Przywróć" }).click());
    await expect(wpis("Remont")).toHaveCount(0);

    await otworzStrone(page, id, "Dom");
    await page.getByRole("button", { name: "Rozwiń: Remont, 2 podwiersze" }).click();
    await expect(nazwaWiersza(page, "Panele")).toBeVisible();
    await expect(nazwaWiersza(page, "Farba")).toHaveCount(0);
  });

  test("data z włączonym przełącznikiem jest w Kalendarzu i prowadzi do wiersza", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty", [{ Osoba: "Ala", "Ostatni kontakt": WTOREK }]);
    const wpis = page.getByTestId(`agenda-${WTOREK}`).getByRole("button", { name: /Ala/ });

    await page.goto(`/kalendarz?widok=agenda&data=${WTOREK}`);
    await expect(page.getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: /Ala/ })).toHaveCount(0);

    await otworzStrone(page, id, "Kontakty");
    await page.getByRole("button", { name: "Edytuj kolumnę: Ostatni kontakt", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Kolumna „Ostatni kontakt”" });
    await okno.getByRole("switch", { name: /Pokaż w Kalendarzu/ }).click();
    await zapisz(page, () => okno.getByRole("button", { name: "Zapisz", exact: true }).click());

    await page.goto(`/kalendarz?widok=agenda&data=${WTOREK}`);
    await poHydratacji(wpis);
    await wpis.click();
    await page.getByRole("link", { name: "Otwórz w Stronach" }).click();
    await expect(page.getByRole("dialog", { name: "Wiersz: Ala" })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/strony/${id}$`));
  });

  test("plan Free: trzecia baza danych powstaje, czwarta otwiera okno limitu; dawna strona z katalogu się nie liczy", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    for (const [rodzaj, tytul] of [["websites", "Strony WWW"], [null, "s1"], [null, "s2"]] as const) await zasiejTabele(userId, await zasiejStrone(userId, rodzaj, tytul), "people");
    // Konta testowe są na Pro
    const { error } = await adminClient().from("profiles").update({ plan: "free" }).eq("user_id", userId);
    expect(error).toBeNull();

    await page.reload();
    await nowaStrona(page, "s3");
    await page.getByRole("button", { name: "Baza danych", exact: true }).click();
    await expect(page.getByRole("group", { name: "Od czego zacząć" })).toBeVisible();
    await zapisano(page);
    await nowaStrona(page, "s4");
    await page.getByRole("button", { name: "Baza danych", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Masz już 3 z 3 baz danych" })).toBeVisible();
  });

  test("ikona strony: menu strony w pasku → „Zmień ikonę” → „rakieta” → ikona w pasku", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "people", "Kontakty");

    const menu = page.getByRole("button", { name: "Menu strony Kontakty", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: "Zmień ikonę" }).click();
    await page.getByRole("textbox", { name: "Szukaj ikony" }).fill("rakieta");
    await zapisz(page, () => page.getByRole("button", { name: "start", exact: true }).click());

    // Ikona ładuje się dynamicznie
    await expect(wPasku(page, "Kontakty").locator("svg.lucide-rocket")).toBeVisible();
    await page.reload();
    await expect(wPasku(page, "Kontakty").locator("svg.lucide-rocket")).toBeVisible();
  });

  test("Kosz: usunięta strona znika z paska i wraca po „Przywróć”", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "people", "Kontakty");

    await page.getByRole("button", { name: "Menu strony Kontakty", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń stronę" }).click();
    const potwierdzenie = page.getByRole("alertdialog", { name: /Usunąć stronę/ });
    await potwierdzenie.getByRole("button", { name: "Usuń", exact: true }).click();
    // Okno zamyka się dopiero po zapisie. Dopóki jest otwarte, zasłania pasek przed getByRole, więc sam brak linku nic nie mówi
    await expect(potwierdzenie).toHaveCount(0);
    await expect(wPasku(page, "Kontakty")).toHaveCount(0);

    await page.goto("/ustawienia/kosz");
    const pozycja = page.getByRole("main").getByRole("listitem", { name: "Kontakty" });
    await expect(pozycja).toContainText("zostało 30 dni");
    const przywroc = pozycja.getByRole("button", { name: "Przywróć" });
    await poHydratacji(przywroc);
    await przywroc.click();
    await expect(page.getByText("Kosz jest pusty.")).toBeVisible();
    await expect(wPasku(page, "Kontakty")).toBeVisible();
  });
});
