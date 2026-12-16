import { expect, test, type Page } from "@playwright/test";

import { poZapisie } from "./helpers/kalendarz";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/konto";
import { dzisWarszawa, przesunDate, zalozKontoNawykow } from "./helpers/nawyki";
import { zasiejStrone, zasiejTabele, zasiejWiersze } from "./helpers/strony";

// Nauka liczy od prawdziwego „dziś” w strefie profilu (Europe/Warsaw). Konta zakłada zalozKontoNawykow, bo tuż przed
// północą czeka na nowy dzień. Wszystko dzieje się dziś albo jutro, więc koniec miesiąca i roku nic nie zmienia.
const DNI = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
const MIESIACE = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

const odczyt = (page: Page, nazwa: string | RegExp) => page.getByRole("group", { name: nazwa, exact: true });
const toast = (page: Page, tekst: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: tekst });

// Kurs „W trakcie” z dwiema lekcjami, dodany w oknie (bez bloków)
async function dodajKurs(page: Page, nazwa: string) {
  await page.goto("/nauka/kursy");
  await page.getByRole("button", { name: "Dodaj kurs", exact: true }).first().click();
  const okno = page.getByRole("dialog", { name: "Dodaj kurs" });
  await okno.getByLabel("Nazwa kursu").fill(nazwa);
  await okno.getByLabel("Liczba lekcji").fill("2");
  await okno.getByRole("radio", { name: "Zaczynam teraz" }).click();
  const zapis = poZapisie(page);
  await okno.getByRole("button", { name: "Dodaj kurs", exact: true }).click();
  await zapis;
  await expect(okno).toBeHidden();
}

test.describe("Nauka", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("dawna tabela Książek: książki są w Nauce raz, w Koszu tylko jako książka, a wiersz innej strony zostaje", async ({ page }, info) => {
    const admin = adminClient();
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    const userId = await createConfirmedUser(email, haslo);

    // Przed pierwszym wejściem: usunięty wiersz Stron WWW oraz strona Książek z trzema wierszami, trzeci w Koszu
    const strony = await zasiejStrone(userId, "websites", "Strony WWW");
    await zasiejTabele(userId, strony, "websites");
    await zasiejWiersze(userId, strony, [{ Nazwa: "Stary blog" }]);
    const usunieto = new Date().toISOString();
    const { error: bladStrony } = await admin.from("page_rows").update({ deleted_at: usunieto }).eq("user_id", userId);
    expect(bladStrony).toBeNull();
    const dawne = await zasiejStrone(userId, "books", "Książki");
    await zasiejTabele(userId, dawne, "books");
    await zasiejWiersze(userId, dawne, [
      { Tytuł: "Atomic Habits", Autor: "James Clear", Status: "Czytam", Postęp: 40 },
      { Tytuł: "Diuna", Autor: "Frank Herbert", Status: "Przeczytane", Ocena: 5, Przeczytana: "2025-06-15" },
      { Tytuł: "Clean Code", Autor: "Robert C. Martin", Status: "Chcę przeczytać" },
    ]);
    const { error: bladKsiazki } = await admin.from("page_rows").update({ deleted_at: usunieto }).eq("user_id", userId).eq("position", 2);
    expect(bladKsiazki).toBeNull();

    const wBazie = async () => {
      const { data, error } = await admin.from("learn_books").select("title, deleted_at").eq("user_id", userId);
      if (error) throw error;
      return data.map((b) => `${b.title}${b.deleted_at ? " (Kosz)" : ""}`).sort();
    };

    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/nauka");
    const czytana = page.getByRole("region", { name: /Czytam teraz/ }).getByRole("article", { name: "Atomic Habits", exact: true });
    await expect(czytana).toContainText("40%");
    await expect(page.getByRole("button", { name: "Akcje: Diuna" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Akcje: Clean Code" })).toHaveCount(0);
    expect(await wBazie()).toEqual(["Atomic Habits", "Clean Code (Kosz)", "Diuna"]);

    // Kolejne wejścia nie kopiują drugi raz, a dawny adres prowadzi do Nauki
    await page.reload();
    await expect(czytana).toHaveCount(1);
    await page.goto(`/strony/${dawne}`);
    await expect(page).toHaveURL(/\/nauka$/);
    expect(await wBazie()).toEqual(["Atomic Habits", "Clean Code (Kosz)", "Diuna"]);

    // Kosz: ta sama książka leży też jako wiersz dawnej strony, ale na liście jest raz
    await page.goto("/ustawienia/kosz");
    const wKoszu = page.getByRole("main").getByRole("listitem").filter({ visible: true });
    const ksiazka = wKoszu.filter({ hasText: "Clean Code" });
    await expect(ksiazka).toHaveCount(1);
    await expect(ksiazka).toContainText("Książka · Robert C. Martin");
    await expect(wKoszu.filter({ hasText: "Stary blog" })).toContainText("wiersz w Strony WWW");
    await expect(wKoszu.filter({ hasText: "wiersz w Książki" })).toHaveCount(0);

    const zapis = poZapisie(page);
    await ksiazka.getByRole("button", { name: "Przywróć" }).click();
    await zapis;
    await page.goto("/nauka");
    await expect(page.getByRole("button", { name: "Akcje: Clean Code" })).toBeVisible();
    expect(await wBazie()).toEqual(["Atomic Habits", "Clean Code", "Diuna"]);
  });

  test("książka „Czytam”: +10, „Skończyłem” podnosi wyzwanie, „Cofnij” je oddaje", async ({ page }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nauka");
    const wyzwanie = (ile: number) => page.getByRole("region", { name: new RegExp(`Wyzwanie \\d{4} · ${ile} z 12 książek`) });
    await expect(wyzwanie(0)).toBeVisible();

    await page.getByRole("button", { name: "Dodaj książkę", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Dodaj książkę" });
    await okno.getByLabel("Tytuł").fill("Deep Work");
    await okno.getByLabel("Autor").fill("Cal Newport");
    await okno.getByRole("radio", { name: "Czytam", exact: true }).click();
    await okno.getByLabel("Liczba stron").fill("300");
    await okno.getByLabel("Jestem na stronie").fill("100");
    const dodanie = poZapisie(page);
    await okno.getByRole("button", { name: "Dodaj", exact: true }).click();
    await dodanie;
    await expect(okno).toBeHidden();

    const karta = page.getByRole("region", { name: /Czytam teraz/ }).getByRole("article", { name: "Deep Work", exact: true });
    const strona = karta.getByRole("textbox", { name: "Aktualna strona: Deep Work" });
    await expect(strona).toHaveValue("100");
    const krok = poZapisie(page);
    await karta.getByRole("button", { name: "Dodaj 10 stron" }).click();
    await krok;
    await page.reload();
    await expect(strona).toHaveValue("110");

    await karta.getByRole("button", { name: "Skończyłem" }).click();
    const koniec = page.getByRole("dialog", { name: "Skończone!" });
    const skonczenie = poZapisie(page);
    await koniec.getByRole("button", { name: "Zapisz jako przeczytaną" }).click();
    await skonczenie;
    await expect(karta).toHaveCount(0);
    await expect(wyzwanie(1)).toBeVisible();

    const cofniecie = poZapisie(page);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    await expect(wyzwanie(0)).toBeVisible();
    await page.reload();
    await expect(wyzwanie(0)).toBeVisible();
    // Wraca na stronę, na której stanęła
    await expect(strona).toHaveValue("110");
  });

  test("kurs z listą i blokami: blok w Kalendarzu, lekcja w tygodniu na obu ekranach, ukończenie usuwa przyszły blok, „Cofnij” go oddaje", async ({
    page,
  }, info) => {
    test.slow();
    await zalozKontoNawykow(page, info.project.name);
    const jutro = przesunDate(dzisWarszawa(), 1);
    const dzienJutra = DNI[new Date(jutro).getUTCDay()];
    const tydzien = odczyt(page, "Nauka · tydzień");

    await page.goto("/nauka/kursy");
    await page.getByRole("button", { name: "Dodaj kurs", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Dodaj kurs" });
    await okno.getByLabel("Nazwa kursu").fill("Kryptografia");
    await okno.getByRole("button", { name: "Wklej listę lekcji" }).click();
    await okno.getByRole("textbox", { name: "Lista lekcji" }).fill("1. Wprowadzenie 12:30\n\n2. Szyfry klasyczne (8:15)\n3. Szyfry blokowe");
    await expect(okno.getByText("3 lekcje", { exact: true })).toBeVisible();
    await okno.getByRole("radio", { name: "Zaczynam teraz" }).click();
    await okno.getByRole("switch", { name: "Zaplanuj bloki nauki w Kalendarzu" }).click();
    // Podpowiedź z Kalendarza przychodzi z serwera; dopiero po niej wybieramy własny termin: jutro o 10:00
    await expect(okno.getByText("Ten termin jest wolny w najbliższych 2 tygodniach.")).toBeVisible();
    const dni = okno.getByRole("toolbar", { name: "Dni tygodnia" });
    for (const nazwa of DNI) {
      const dzien = dni.getByRole("button", { name: nazwa, exact: true });
      if (((await dzien.getAttribute("aria-pressed")) === "true") !== (nazwa === dzienJutra)) await dzien.click();
    }
    await okno.getByLabel("Godzina").fill("10:00");
    const dodanie = poZapisie(page);
    await okno.getByRole("button", { name: "Dodaj kurs", exact: true }).click();
    await dodanie;
    await expect(okno).toBeHidden();

    // Kalendarz w drugiej karcie: w pierwszej zostaje toast z „Cofnij”
    const kalendarz = await page.context().newPage();
    const blok = kalendarz.getByRole("button", { name: new RegExp(`^Kryptografia, ${dzienJutra} 10:00.*cykliczny$`, "i") });
    const pustyDzien = kalendarz.locator("#tresc").getByTestId(`kolumna-${jutro}`);
    await kalendarz.goto(`/kalendarz?widok=dzien&data=${jutro}`);
    await expect(blok).toBeVisible();

    // Jedna lekcja to 30 min, na obu ekranach i w bazie
    await expect(tydzien).toContainText("0:00");
    const lekcja = page.getByRole("button", { name: "Ukończ lekcję", exact: true });
    for (const czas of ["0:30", "1:00"]) {
      const zapis = poZapisie(page);
      await lekcja.click();
      await zapis;
      await expect(tydzien).toContainText(czas);
    }
    await page.goto("/nauka");
    await expect(tydzien).toContainText("1:00");
    await page.goto("/nauka/kursy");
    await expect(tydzien).toContainText("1:00");
    await expect(page.getByRole("region", { name: /Kontynuuj naukę/ }).getByText("Lekcja 3: Szyfry blokowe", { exact: true })).toBeVisible();

    // Ostatnia lekcja kończy kurs i zabiera przyszły blok
    const ukonczenie = poZapisie(page);
    await lekcja.click();
    await ukonczenie;
    const ukonczono = toast(page, "Ukończono kurs „Kryptografia”");
    await expect(ukonczono).toContainText("przyszłe bloki usunięte");
    await expect(tydzien).toContainText("1:30");
    // Mysz nad toastem zatrzymuje jego zegar, więc „Cofnij” poczeka na Kalendarz
    await ukonczono.hover();
    await kalendarz.reload();
    await expect(pustyDzien).toBeVisible();
    await expect(blok).toHaveCount(0);

    const cofniecie = poZapisie(page);
    await ukonczono.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    await expect(tydzien).toContainText("1:00");
    await expect(lekcja).toBeVisible();
    await kalendarz.reload();
    await expect(blok).toBeVisible();
    // Seria wraca cała, nie tylko jeden dzień
    await kalendarz.goto(`/kalendarz?widok=dzien&data=${przesunDate(jutro, 7)}`);
    await expect(blok).toBeVisible();
  });

  test("termin kursu: dodany w panelu, widoczny na górze dnia w Kalendarzu, dymek otwiera kurs", async ({ page }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    await dodajKurs(page, "SQL od podstaw");

    await page.getByRole("button", { name: "Otwórz kurs: SQL od podstaw", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "SQL od podstaw" });
    await panel.getByRole("button", { name: "Dodaj termin" }).click();
    await panel.getByLabel("Nazwa", { exact: true }).fill("Test modułu 1");
    await panel.getByRole("button", { name: "Data: Wybierz" }).click();
    // Nazwa dnia kończy się pełną datą; „1 grudnia” nie może trafić w „21 grudnia”
    const dzien = new RegExp(`(^|\\D)${Number(dzis.slice(8))} ${MIESIACE[Number(dzis.slice(5, 7)) - 1]}`);
    await page.getByRole("dialog", { name: "Wybierz datę" }).getByRole("button", { name: dzien }).click();
    await panel.getByLabel("Godzina", { exact: true }).fill("18:00");
    const zapis = poZapisie(page);
    await panel.getByRole("button", { name: "Dodaj termin" }).click();
    await zapis;
    await expect(panel.getByRole("button", { name: "Edytuj termin: Test modułu 1" })).toBeVisible();

    await page.goto(`/kalendarz?widok=dzien&data=${dzis}`);
    await page.getByTestId(`caly-dzien-${dzis}`).getByRole("button", { name: "Test modułu 1" }).click();
    const dymek = page.getByRole("dialog", { name: "Termin kursu Test modułu 1" });
    await expect(dymek).toContainText("SQL od podstaw");
    await expect(dymek).toContainText("18:00");
    await dymek.getByRole("link", { name: "Otwórz kurs" }).click();
    await expect(page).toHaveURL(/\/nauka\/kursy\?kurs=[0-9a-f-]{36}$/);
    await expect(panel).toBeVisible();
  });

  test("nawyk „Czytanie 20 min” z Nauki, odhaczony na Dziś, daje 0:20 czytania w Nauce", async ({ page }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nauka/kursy");
    await page.getByRole("link", { name: "Dodaj nawyk" }).click();
    const okno = page.getByRole("dialog", { name: "Nowy nawyk" });
    await expect(okno.getByLabel("Nazwa")).toHaveValue("Czytanie 20 min");
    await expect(okno.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
    const dodanie = poZapisie(page);
    await okno.getByRole("button", { name: "Dodaj nawyk" }).click();
    await dodanie;
    await expect(okno).toBeHidden();

    await page.goto("/dzis");
    const nawyki = page.getByTestId("web-dzis").getByRole("region", { name: /Nawyki/ });
    await nawyki.getByRole("button", { name: "Odhacz: Czytanie 20 min" }).click();
    const odhaczenie = poZapisie(page);
    await page.getByRole("dialog", { name: "Ilość: Czytanie 20 min" }).getByRole("button", { name: "Cały cel" }).click();
    await odhaczenie;
    await expect(nawyki.getByRole("button", { name: "Odznacz: Czytanie 20 min" })).toBeVisible();

    await page.goto("/nauka");
    await expect(odczyt(page, "Nauka · tydzień")).toContainText("0:20");
    await expect(odczyt(page, "Nauka · tydzień")).toContainText("czytanie 0:20");
    await page.goto("/nauka/kursy");
    await expect(page.getByRole("img", { name: /^Nauka w 7 dniach do dziś: 0:20 z 5 h, kursy 0:00, czytanie 0:20$/ })).toBeVisible();
  });
});
