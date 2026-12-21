import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { waitForSave } from "./helpers/calendar";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { warsawToday, shiftDate, createAccount } from "./helpers/habits";
import { trashRow, seedPage, seedTables, seedRows } from "./helpers/pages";

// Learn counts from the real today in the profile's time zone (Europe/Warsaw). createAccount waits for the new day just
// before midnight. Everything happens today or tomorrow, so the end of a month or a year changes nothing.
const WEEKDAYS = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
const MONTHS_GENITIVE = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

const readout = (page: Page, name: string | RegExp) => page.getByRole("group", { name, exact: true });
const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });

// A course in progress with two lessons, added in the dialog (without blocks)
async function addCourse(page: Page, name: string) {
  await page.goto("/nauka/kursy");
  await page.getByRole("button", { name: "Dodaj kurs", exact: true }).first().click();
  const dialog = page.getByRole("dialog"); // The title changes with each step
  await dialog.getByLabel("Nazwa kursu").fill(name);
  await dialog.getByRole("button", { name: "Dalej" }).click();
  await dialog.getByLabel("Liczba lekcji").fill("2");
  await dialog.getByRole("button", { name: "Dalej" }).click();
  await dialog.getByRole("radio", { name: "Zaczynam teraz" }).click();
  const saved = waitForSave(page);
  await dialog.getByRole("button", { name: "Dodaj kurs", exact: true }).click();
  await saved;
  await expect(dialog).toBeHidden();
}

test.describe("Learn", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("former Books table: each book is in Learn once, in the trash only as a book, and a row of another page stays", async ({ page }, info) => {
    const admin = adminClient();
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);

    // Before the first visit: a deleted row of "Strony WWW" and a Books page with three rows, the third one in the trash
    const websitesPageId = await seedPage(userId, "websites", "Strony WWW");
    await seedTables(userId, websitesPageId, "websites");
    await seedRows(userId, websitesPageId, [{ Nazwa: "Stary blog" }]);
    const deletedAt = new Date().toISOString();
    const { error: pageError } = await admin.from("page_rows").update({ deleted_at: deletedAt }).eq("user_id", userId);
    expect(pageError).toBeNull();
    const formerPageId = await seedPage(userId, "books", "Książki");
    await seedTables(userId, formerPageId, "books");
    await seedRows(userId, formerPageId, [
      { Tytuł: "Atomic Habits", Autor: "James Clear", Status: "Czytam", Postęp: 40 },
      { Tytuł: "Diuna", Autor: "Frank Herbert", Status: "Przeczytane", Ocena: 5, Przeczytana: "2025-06-15" },
      { Tytuł: "Clean Code", Autor: "Robert C. Martin", Status: "Chcę przeczytać" },
    ]);
    const { error: bookError } = await admin.from("page_rows").update({ deleted_at: deletedAt }).eq("user_id", userId).eq("position", 2);
    expect(bookError).toBeNull();

    const inDatabase = async () => {
      const { data, error } = await admin.from("learn_books").select("title, deleted_at").eq("user_id", userId);
      if (error) throw error;
      return data.map((b) => `${b.title}${b.deleted_at ? " (Kosz)" : ""}`).sort();
    };

    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/nauka");
    const currentBook = page.getByRole("region", { name: /Czytam teraz/ }).getByRole("article", { name: "Atomic Habits", exact: true });
    await expect(currentBook).toContainText("40%");
    await expect(page.getByRole("button", { name: "Akcje: Diuna" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Akcje: Clean Code" })).toHaveCount(0);
    expect(await inDatabase()).toEqual(["Atomic Habits", "Clean Code (Kosz)", "Diuna"]);

    // Later visits do not copy again, and the former address leads to Learn
    await page.reload();
    await expect(currentBook).toHaveCount(1);
    await page.goto(`/strony/${formerPageId}`);
    await expect(page).toHaveURL(/\/nauka$/);
    expect(await inDatabase()).toEqual(["Atomic Habits", "Clean Code (Kosz)", "Diuna"]);

    // The same book is also a row of the former page in the trash, but the list shows it once
    await page.goto("/ustawienia/kosz");
    const book = trashRow(page, "Clean Code");
    await expect(book).toHaveCount(1);
    await expect(book).toContainText("Książka · Robert C. Martin");
    await expect(trashRow(page, "Stary blog")).toContainText("Wiersz · Strona · Strony WWW");
    await expect(page.getByRole("main").getByText("Wiersz · Strona · Książki")).toHaveCount(0);

    const saved = waitForSave(page);
    await book.getByRole("button", { name: /^Przywróć/ }).click();
    await saved;
    await page.goto("/nauka");
    await expect(page.getByRole("button", { name: "Akcje: Clean Code" })).toBeVisible();
    expect(await inDatabase()).toEqual(["Atomic Habits", "Clean Code", "Diuna"]);
  });

  test("book \"Czytam\": +10, \"Skończyłem\" raises the challenge, \"Cofnij\" takes it back", async ({ page }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/nauka");
    const challenge = (count: number) => page.getByRole("region", { name: new RegExp(`Wyzwanie \\d{4} · ${count} z 12 książek`) });
    await expect(challenge(0)).toBeVisible();

    await page.getByRole("button", { name: "Dodaj książkę", exact: true }).first().click();
    const dialog = page.getByRole("dialog"); // The title changes with each step
    await dialog.getByLabel("Tytuł").fill("Deep Work");
    await dialog.getByLabel("Autor").fill("Cal Newport");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("radio", { name: "Czytam", exact: true }).click();
    await dialog.getByLabel("Liczba stron").fill("300");
    await dialog.getByLabel("Jestem na stronie").fill("100");
    const added = waitForSave(page);
    await dialog.getByRole("button", { name: "Dodaj", exact: true }).click();
    await added;
    await expect(dialog).toBeHidden();

    const card = page.getByRole("region", { name: /Czytam teraz/ }).getByRole("article", { name: "Deep Work", exact: true });
    const currentPage = card.getByRole("textbox", { name: "Aktualna strona: Deep Work" });
    await expect(currentPage).toHaveValue("100");
    const stepSaved = waitForSave(page);
    await card.getByRole("button", { name: "Dodaj 10 stron" }).click();
    await stepSaved;
    await page.reload();
    await expect(currentPage).toHaveValue("110");

    await card.getByRole("button", { name: "Skończyłem" }).click();
    const finishDialog = page.getByRole("dialog", { name: "Skończone!" });
    const finishSaved = waitForSave(page);
    await finishDialog.getByRole("button", { name: "Zapisz jako przeczytaną" }).click();
    await finishSaved;
    await expect(card).toHaveCount(0);
    await expect(challenge(1)).toBeVisible();

    const undone = waitForSave(page);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    await expect(challenge(0)).toBeVisible();
    await page.reload();
    await expect(challenge(0)).toBeVisible();
    await expect(currentPage).toHaveValue("110");
  });

  test("course with a list and blocks: a block in the calendar, a lesson in the week on both screens, completion removes the future block, \"Cofnij\" brings it back", async ({
    page,
  }, info) => {
    test.slow();
    await createAccount(page, info.project.name);
    const tomorrow = shiftDate(warsawToday(), 1);
    const tomorrowName = WEEKDAYS[new Date(tomorrow).getUTCDay()];
    const week = readout(page, "Nauka w ostatnich 7 dniach");

    await page.goto("/nauka/kursy");
    await page.getByRole("button", { name: "Dodaj kurs", exact: true }).first().click();
    const dialog = page.getByRole("dialog"); // The title changes with each step
    await dialog.getByLabel("Nazwa kursu").fill("Kryptografia");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Wklej listę lekcji" }).click();
    await dialog.getByRole("textbox", { name: "Lista lekcji" }).fill("1. Wprowadzenie 12:30\n\n2. Szyfry klasyczne (8:15)\n3. Szyfry blokowe");
    await expect(dialog.getByText("3 lekcje", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("radio", { name: "Zaczynam teraz" }).click();
    await dialog.getByRole("switch", { name: "Zaplanuj bloki nauki w Kalendarzu" }).click();
    // The calendar hint comes from the server; only after it pick our own time: tomorrow at 10:00
    await expect(dialog.getByText("Ten termin jest wolny w najbliższych 2 tygodniach.")).toBeVisible();
    const days = dialog.getByRole("toolbar", { name: "Dni tygodnia" });
    for (const name of WEEKDAYS) {
      const day = days.getByRole("button", { name, exact: true });
      if (((await day.getAttribute("aria-pressed")) === "true") !== (name === tomorrowName)) await day.click();
    }
    await dialog.getByLabel("Godzina").fill("10:00");
    const added = waitForSave(page);
    await dialog.getByRole("button", { name: "Dodaj kurs", exact: true }).click();
    await added;
    await expect(dialog).toBeHidden();

    // The calendar in a second tab: the toast with "Cofnij" stays in the first one
    const calendarPage = await page.context().newPage();
    const block = calendarPage.getByRole("button", { name: new RegExp(`^Kryptografia, ${tomorrowName} 10:00.*cykliczny$`, "i") });
    const emptyDay = calendarPage.locator("#tresc").getByTestId(`column-${tomorrow}`);
    await calendarPage.goto(`/kalendarz?widok=dzien&data=${tomorrow}`);
    await expect(block).toBeVisible();

    // One lesson is 30 min, on both screens and in the database
    await expect(week).toContainText("0:00");
    const lesson = page.getByRole("button", { name: "Ukończ lekcję", exact: true });
    for (const time of ["0:30", "1:00"]) {
      const saved = waitForSave(page);
      await lesson.click();
      await saved;
      await expect(week).toContainText(time);
    }
    await page.goto("/nauka");
    await expect(week).toContainText("1:00");
    await page.goto("/nauka/kursy");
    await expect(week).toContainText("1:00");
    await expect(page.getByRole("region", { name: /Kontynuuj naukę/ }).getByText("Lekcja 3: Szyfry blokowe", { exact: true })).toBeVisible();

    // The last lesson ends the course and takes the future block away
    const completionSaved = waitForSave(page);
    await lesson.click();
    await completionSaved;
    const completedToast = toast(page, "Ukończono kurs „Kryptografia”");
    await expect(completedToast).toContainText("przyszłe bloki usunięte");
    await expect(week).toContainText("1:30");
    // The mouse over the toast stops its clock, so "Cofnij" waits for the calendar
    await completedToast.hover();
    await calendarPage.reload();
    await expect(emptyDay).toBeVisible();
    await expect(block).toHaveCount(0);

    const undone = waitForSave(page);
    await completedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    await expect(week).toContainText("1:00");
    await expect(lesson).toBeVisible();
    await calendarPage.reload();
    await expect(block).toBeVisible();
    // The whole series comes back, not just one day
    await calendarPage.goto(`/kalendarz?widok=dzien&data=${shiftDate(tomorrow, 7)}`);
    await expect(block).toBeVisible();
  });

  test("course term: added in the panel, visible at the top of the day in the calendar, the popover opens the course", async ({ page }, info) => {
    await createAccount(page, info.project.name);
    const today = warsawToday();
    await addCourse(page, "SQL od podstaw");

    await page.getByRole("button", { name: "Otwórz kurs: SQL od podstaw", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "SQL od podstaw" });
    await panel.getByRole("button", { name: "Dodaj termin" }).click();
    await panel.getByLabel("Nazwa", { exact: true }).fill("Test modułu 1");
    await panel.getByRole("button", { name: "Data: Wybierz" }).click();
    // The day's name ends with the full date; "1 grudnia" must not match "21 grudnia"
    const day = new RegExp(`(^|\\D)${Number(today.slice(8))} ${MONTHS_GENITIVE[Number(today.slice(5, 7)) - 1]}`);
    await page.getByRole("dialog", { name: "Wybierz datę" }).getByRole("button", { name: day }).click();
    await panel.getByLabel("Godzina", { exact: true }).fill("18:00");
    const saved = waitForSave(page);
    await panel.getByRole("button", { name: "Dodaj termin" }).click();
    await saved;
    await expect(panel.getByRole("button", { name: "Edytuj termin: Test modułu 1" })).toBeVisible();

    await page.goto(`/kalendarz?widok=dzien&data=${today}`);
    await page.getByTestId(`all-day-${today}`).getByRole("button", { name: "Test modułu 1" }).click();
    const popover = page.getByRole("dialog", { name: "Termin kursu Test modułu 1" });
    await expect(popover).toContainText("SQL od podstaw");
    await expect(popover).toContainText("18:00");
    await popover.getByRole("link", { name: "Otwórz kurs" }).click();
    await expect(page).toHaveURL(/\/nauka\/kursy\?kurs=[0-9a-f-]{36}$/);
    await expect(panel).toBeVisible();
  });

  test("habit \"Czytanie 20 min\" from Learn, checked on Today, gives 0:20 of reading in Learn", async ({ page }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/nauka/kursy");
    await page.getByRole("link", { name: "Dodaj nawyk" }).click();
    // The reading preset starts at the second step
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Zmień: Czytanie 20 min" })).toBeVisible();
    await expect(dialog.getByRole("switch", { name: "Licz jako czytanie" })).toBeChecked();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    const added = waitForSave(page);
    await dialog.getByRole("button", { name: "Dodaj nawyk" }).click();
    await added;
    await expect(dialog).toBeHidden();

    await page.goto("/dzis");
    const habits = page.getByTestId("web-today").getByRole("region", { name: /Nawyki/ });
    await habits.getByRole("button", { name: "Odhacz: Czytanie 20 min" }).click();
    const checked = waitForSave(page);
    await page.getByRole("dialog", { name: "Ilość: Czytanie 20 min" }).getByRole("button", { name: "Cały cel" }).click();
    await checked;
    await expect(habits.getByRole("button", { name: "Odznacz: Czytanie 20 min" })).toBeVisible();

    await page.goto("/nauka");
    await expect(readout(page, "Nauka w ostatnich 7 dniach")).toContainText("0:20");
    await page.goto("/nauka/kursy");
    await expect(page.getByRole("img", { name: /^Nauka w 7 dniach do dziś: 0:20 z 5 h, kursy 0:00, czytanie 0:20$/ })).toBeVisible();
  });
});
