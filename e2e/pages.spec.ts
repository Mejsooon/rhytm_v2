import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { poZapisie, WTOREK } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import {
  oknoNowejStrony,
  otworzStrone,
  poHydratacji,
  stronaGotowa,
  utworzStrone,
  zalozKontoStron,
  zasiejStrone,
  zasiejWiersze,
  zasiejZSzablonu,
} from "./helpers/strony";

// Strony: tabele użytkownika z szablonu, puste i z CSV. Zmiany widać od razu, a zapis to akcja serwera Next:
// gdy potem jest przeładowanie albo kolejny zapis, czekamy na odpowiedź tej jednej akcji.
async function zapisz(page: Page, czynnosc: () => Promise<unknown>) {
  const zapis = poZapisie(page);
  await czynnosc();
  await zapis;
}
const otworzWiersz = (page: Page, nazwa: string) => page.getByRole("button", { name: `Otwórz: ${nazwa}`, exact: true });
const wiersz = (page: Page, nazwa: string) => page.getByRole("row").filter({ has: otworzWiersz(page, nazwa) });
const wPasku = (page: Page, nazwa: string) =>
  page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: new RegExp(`^${nazwa}( \\d+)?$`) });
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

  test("nowa strona z „+”: z szablonu i pusta, z szybką kolumną", async ({ page }, info) => {
    await zalozKontoStron(page, info.project.name);

    // Bez nazwy strona bierze ją z szablonu
    await utworzStrone(page, { szablon: "Filmy i seriale" });
    await stronaGotowa(page, "Filmy i seriale");
    for (const kolumna of ["Tytuł", "Status", "Odcinek", "Platforma"]) await expect(page.getByRole("button", { name: `Edytuj kolumnę: ${kolumna}`, exact: true })).toBeVisible();
    await expect(wPasku(page, "Filmy i seriale")).toHaveAttribute("aria-current", "page");

    await utworzStrone(page, "Pusta tabela", "Notatnik");
    await stronaGotowa(page, "Notatnik");
    await expect(page.getByText("Wpisz pierwszy wiersz albo zacznij od kolumn").filter({ visible: true })).toBeVisible();
    const widoki = page.getByRole("group", { name: "Widok strony" });
    await expect(widoki.getByRole("button", { name: "Tablica" })).toHaveAttribute("aria-disabled", "true");
    await zapisz(page, () => page.getByRole("main").getByRole("button", { name: "Status", exact: true }).click());
    await expect(widoki.getByRole("button", { name: "Tablica" })).toHaveAttribute("aria-disabled", "false");

    await page.reload();
    await expect(page.getByRole("button", { name: "Edytuj kolumnę: Status", exact: true })).toBeVisible();
    await expect(wPasku(page, "Filmy i seriale")).toBeVisible();
    await expect(wPasku(page, "Notatnik")).toBeVisible();
  });

  test("wiersz, podwiersze i suma; licznik w pasku liczy wiersze główne", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "shop", "Dom");

    const nowy = page.getByRole("textbox", { name: "Nowy wiersz", exact: true });
    await nowy.fill("Remont");
    await zapisz(page, () => nowy.press("Enter"));
    await expect(otworzWiersz(page, "Remont")).toBeVisible();
    // Ta sama nazwa drugi raz jest odrzucona
    await nowy.fill("remont");
    await nowy.press("Enter");
    await expect(page.getByText("Taki wiersz już jest.")).toBeVisible();

    await wiersz(page, "Remont").getByRole("button", { name: "Dodaj podwiersz do: Remont" }).click();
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
    await expect(wiersz(page, "Remont")).toContainText("420 zł");
    await expect(otworzWiersz(page, "Farba")).toHaveCount(0);
    const rozwin = page.getByRole("button", { name: "Rozwiń: Remont, 2 podwiersze" });
    await poHydratacji(rozwin);
    await rozwin.click();
    await expect(otworzWiersz(page, "Farba")).toBeVisible();
    await expect(wPasku(page, "Dom")).toHaveAccessibleName("Dom 1");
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

    const usun = page.getByRole("button", { name: "Usuń wiersz: Context7" });
    await poHydratacji(usun);
    await usun.click();
    await expect(otworzWiersz(page, "Context7")).toHaveCount(0);
    // „Cofnij” pojawia się dopiero po zapisanym usunięciu
    await zapisz(page, () => cofnij(page).click());
    await expect(page.getByRole("button", { name: "Status, Context7: Używam" })).toBeVisible();
    await page.reload();
    await expect(otworzWiersz(page, "Context7")).toBeVisible();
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

  test("filtr zapisany jako widok jest wybrany po odświeżeniu", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "plugins", "Pluginy", PLUGINY);

    await page.getByRole("button", { name: "Filtruj" }).click();
    const filtry = page.getByRole("dialog", { name: "Filtry" });
    // Pierwszy warunek zaczyna od kolumny Status
    await expect(filtry.getByRole("combobox", { name: "Warunek 1, kolumna: Status" })).toBeVisible();
    await filtry.getByRole("checkbox", { name: "Używam" }).click();
    await filtry.getByRole("button", { name: "Pokaż 2 wiersze" }).click();
    await expect(otworzWiersz(page, "Context7")).toHaveCount(0);

    await page.getByRole("button", { name: "Zapisz jako widok" }).click();
    const nazwa = page.getByRole("textbox", { name: "Nazwa widoku" });
    await nazwa.fill("W użyciu");
    await nazwa.press("Enter");
    // Komunikat pokazuje się po zapisie
    await expect(page.getByText("Zapisano widok „W użyciu”")).toBeVisible();

    await page.reload();
    const widoki = page.getByRole("group", { name: "Zapisane widoki" });
    await expect(widoki.getByRole("button", { name: "W użyciu 2" })).toHaveAttribute("aria-pressed", "true");
    await expect(otworzWiersz(page, "Superpowers")).toBeVisible();
    await expect(otworzWiersz(page, "Context7")).toHaveCount(0);

    const wszystkie = widoki.getByRole("button", { name: "Wszystkie 4" });
    await poHydratacji(wszystkie);
    await wszystkie.click();
    await expect(otworzWiersz(page, "Context7")).toBeVisible();
  });

  test("tablica: „→” i przeciągnięcie zmieniają Status, układ zostaje po odświeżeniu", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "plugins", "Pluginy", PLUGINY);

    const tablica = page.getByRole("group", { name: "Widok strony" }).getByRole("button", { name: "Tablica" });
    await zapisz(page, () => tablica.click());
    const karta = (kolumna: string, nazwa: string) => page.getByRole("region", { name: kolumna, exact: true }).getByRole("button", { name: nazwa, exact: true });
    await expect(karta("Do sprawdzenia", "Context7")).toBeVisible();

    await zapisz(page, () => page.getByRole("button", { name: "Przenieś „Context7” do: Używam" }).click());
    await expect(karta("Używam", "Context7")).toBeVisible();
    await expect(karta("Do sprawdzenia", "Context7")).toHaveCount(0);

    await zapisz(page, () =>
      page.getByRole("article").filter({ has: page.getByRole("button", { name: "Task Master", exact: true }) }).dragTo(page.getByRole("region", { name: "Do sprawdzenia", exact: true })),
    );
    await expect(karta("Do sprawdzenia", "Task Master")).toBeVisible();

    await page.reload();
    await expect(tablica).toHaveAttribute("aria-pressed", "true");
    await expect(karta("Używam", "Context7")).toBeVisible();
    await expect(karta("Do sprawdzenia", "Task Master")).toBeVisible();
  });

  // Treść wiersza w bazie: [rodzaj, tekst] po kolei. Zapis idzie 600 ms po ostatnim znaku, więc zamiast liczyć odpowiedzi czekamy na bazę.
  const tresc = async (id: string) => {
    const { data, error } = await adminClient().from("page_rows").select("body").eq("id", id).single();
    if (error) throw error;
    return (data.body as { t: string; v: string; on?: boolean; path?: string }[]);
  };

  test("treść wiersza: tekst i zadanie, usunięty blok wraca po „Cofnij”, całość zostaje po odświeżeniu", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty");
    const [ala] = await zasiejWiersze(userId, id, [{ Osoba: "Ala" }]);
    await page.reload();
    await stronaGotowa(page, "Kontakty");

    await otworzWiersz(page, "Ala").click();
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });
    await panel.getByRole("button", { name: "+ Tekst" }).click();
    await panel.getByRole("textbox", { name: "Tekst 1" }).fill("Poznana na konferencji");
    await panel.getByRole("button", { name: "+ Zadanie" }).click();
    await panel.getByRole("textbox", { name: "Zadanie 2" }).fill("Wysłać prezentację");
    await panel.getByRole("checkbox", { name: "Odhacz: Wysłać prezentację" }).click();
    await expect.poll(async () => (await tresc(ala)).map((b) => [b.t, b.v, b.on ?? false])).toEqual([["text", "Poznana na konferencji", false], ["todo", "Wysłać prezentację", true]]);

    await panel.getByRole("button", { name: "Usuń blok 1" }).click();
    await expect.poll(async () => (await tresc(ala)).length).toBe(1);
    await cofnij(page).click();
    await expect.poll(async () => (await tresc(ala)).map((b) => b.v)).toEqual(["Poznana na konferencji", "Wysłać prezentację"]);

    // Adres z ?wiersz= (⌘K, Kalendarz) otwiera panel od razu
    await page.goto(`/strony/${id}?wiersz=${ala}`);
    await expect(panel.getByRole("textbox", { name: "Tekst 1" })).toHaveValue("Poznana na konferencji");
    await expect(panel.getByRole("checkbox", { name: "Odznacz: Wysłać prezentację" })).toBeChecked();
  });

  test("zdjęcie w treści wgrywa się do Storage i jest widoczne po odświeżeniu", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "people", "Kontakty");
    const [ala] = await zasiejWiersze(userId, id, [{ Osoba: "Ala" }]);
    await page.goto(`/strony/${id}?wiersz=${ala}`);
    const panel = page.getByRole("dialog", { name: "Wiersz: Ala" });

    await panel.getByRole("button", { name: "+ Zdjęcie" }).click();
    await panel.getByLabel("Zdjęcie 1", { exact: true }).setInputFiles({
      name: "kropka.png",
      mimeType: "image/png",
      // 1 × 1 px
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
    });
    await panel.getByRole("textbox", { name: "Podpis zdjęcia 1" }).fill("Kropka");
    const zdjecie = panel.getByRole("img", { name: "Kropka" });
    const szerokosc = () => zdjecie.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0));
    await expect.poll(szerokosc).toBe(1);
    await expect.poll(async () => (await tresc(ala)).map((b) => [b.v, b.path?.split("/")[0]])).toEqual([["Kropka", userId]]);

    await page.goto(`/strony/${id}?wiersz=${ala}`);
    await expect.poll(szerokosc).toBe(1);
  });

  test("CSV: import z Excela (BOM, „;”, polskie liczby) z ostrzeżeniem o złych wartościach i eksport", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const idStrony = await zasiejZSzablonu(page, userId, "shop", "Lista zakupów");

    const menu = page.getByRole("button", { name: "Menu strony", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: /^Importuj z CSV/ }).click();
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

    await menu.click();
    const pobranie = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /^Eksportuj CSV/ }).click();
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

    for (const nazwa of ["Superpowers", "Context7", "Figma MCP"]) await page.getByRole("checkbox", { name: `Zaznacz: ${nazwa}`, exact: true }).click();
    const pasek = page.getByRole("toolbar", { name: "Zaznaczone wiersze" });
    await expect(pasek).toContainText("Zaznaczone: 3");
    await zapisz(page, () => pasek.getByRole("button", { name: "Usuń" }).click());
    await expect(page.getByRole("button", { name: /^Otwórz: / })).toHaveCount(1);
    await expect(pasek).toHaveCount(0);
    await expect(page.getByText("Usunięto 3 wiersze, znajdziesz w Koszu")).toBeVisible();

    await zapisz(page, () => cofnij(page).click());
    await page.reload();
    await expect(page.getByRole("button", { name: /^Otwórz: / })).toHaveCount(4);
  });

  test("Kosz: wiersz z podwierszami to jeden wpis, a podwiersz usunięty wcześniej czeka na nadrzędny", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    const id = await zasiejZSzablonu(page, userId, "shop", "Dom");
    const [remont] = await zasiejWiersze(userId, id, [{ Rzecz: "Remont" }]);
    await zasiejWiersze(userId, id, [{ Rzecz: "Farba" }, { Rzecz: "Panele" }, { Rzecz: "Listwy" }], remont);
    await page.reload();
    await stronaGotowa(page, "Dom");

    await page.getByRole("button", { name: "Rozwiń: Remont, 3 podwiersze" }).click();
    await zapisz(page, () => page.getByRole("button", { name: "Usuń wiersz: Farba" }).click());
    await zapisz(page, () => page.getByRole("button", { name: "Usuń wiersz: Remont" }).click());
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
    await expect(otworzWiersz(page, "Panele")).toBeVisible();
    await expect(otworzWiersz(page, "Farba")).toHaveCount(0);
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

  test("plan Free: trzecia strona powstaje, czwarta otwiera okno limitu; dawna strona z katalogu się nie liczy", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejStrone(userId, "websites", "Strony WWW");
    for (const nazwa of ["s1", "s2"]) await zasiejStrone(userId, null, nazwa);
    // Konta testowe są na Pro
    const { error } = await adminClient().from("profiles").update({ plan: "free" }).eq("user_id", userId);
    expect(error).toBeNull();

    await page.reload();
    await utworzStrone(page, "Pusta tabela", "s3");
    const okno = await oknoNowejStrony(page);
    await okno.getByRole("button", { name: "Utwórz stronę" }).click();
    await expect(page.getByRole("dialog", { name: "Masz już 3 z 3 stron" })).toBeVisible();
    await expect(okno).toHaveCount(0);
  });

  test("ikona strony: menu strony w pasku → „Zmień ikonę” → „rakieta” → ikona w pasku", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    await zasiejZSzablonu(page, userId, "people", "Kontakty");

    const menu = page.getByRole("button", { name: "Menu strony Kontakty", exact: true });
    await menu.click();
    await page.getByRole("menuitem", { name: "Zmień ikonę" }).click();
    await page.getByRole("textbox", { name: "Szukaj ikony" }).fill("rakieta");
    await zapisz(page, () => page.getByRole("button", { name: "rocket", exact: true }).click());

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
