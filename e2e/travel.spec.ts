import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { waitForSave, seedBlock } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import { shiftDate } from "./helpers/habits";
import { createNoonAccount, pickDate } from "./helpers/projects";
import { trashRow } from "./helpers/pages";

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const dayMonth = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}`;

test.describe("Travel", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  // The map and place search do not leave the tests: the browser is blocked here, and the server through GEO_DISABLED
  // (playwright.config.ts)
  test.beforeEach(({ page }) => page.route(/^https:\/\/(photon\.komoot\.io|nominatim\.openstreetmap\.org|tiles\.openfreemap\.org)\//, (route) => route.abort()));

  test("trip with a plan and a booking: Money, the calendar, a skipped fixed block, the trash and back", async ({ page }, info) => {
    test.slow();
    const { userId, today, categoryId } = await createNoonAccount(page, info.project.name);
    const admin = adminClient();
    // Trip in 3 days, for 2 nights; the plan and the booking are on the middle day
    const [start, middle, end] = [3, 4, 5].map((n) => shiftDate(today, n));
    const englishId = await seedBlock(userId, { title: "Angielski", date: today, startMin: 18 * 60, categoryId, recurrence: { freq: "daily" } });
    const loadSkipped = async () => {
      const { data, error } = await admin.from("block_exceptions").select("occurrence_date").eq("block_id", englishId).order("occurrence_date");
      if (error) throw error;
      return data.map((row) => row.occurrence_date);
    };

    // A day in the calendar: the trip's bar and blocks are there or not, the fixed block the other way round
    const tripBar = page.getByRole("button", { name: /^Wyjazd Lizbona,/ });
    const point = page.getByRole("button", { name: /^Spacer po Alfamie, .* 10:00–11:30, Wyjazd$/ });
    const museum = page.getByRole("button", { name: /^Muzeum Azulejo, .* 14:00–15:30, Wyjazd$/ });
    const fixedBlock = page.getByRole("button", { name: /^Angielski, / });
    const checkCalendar = async (hasTrip: boolean) => {
      await page.goto(`/kalendarz?widok=dzien&data=${middle}`);
      for (const entry of hasTrip ? [tripBar, point, museum] : [fixedBlock]) await expect(entry).toBeVisible();
      for (const entry of hasTrip ? [fixedBlock] : [tripBar, point, museum]) await expect(entry).toHaveCount(0);
    };

    await page.goto("/podroze?nowy=1");
    const newTrip = page.getByRole("dialog", { name: /^(Dokąd i kiedy|Ile osób i za ile|Co zmienić w planie)\?$/ });
    await expect(newTrip).toBeVisible();
    await expect(page).toHaveURL(/\/podroze$/);
    await newTrip.getByRole("textbox", { name: "Dokąd" }).fill("Lizbona");
    await pickDate(page, newTrip.getByRole("button", { name: /^Data wyjazdu/ }), start, today);
    // An empty "Powrót" opens on the month of the trip
    await pickDate(page, newTrip.getByRole("button", { name: /^Data powrotu/ }), end, start);
    await newTrip.getByRole("button", { name: "Dalej" }).click();
    await newTrip.getByRole("textbox", { name: "Budżet" }).fill("3000");
    await newTrip.getByRole("button", { name: "Dalej" }).click();
    await newTrip.getByRole("button", { name: "Utwórz wyjazd" }).click();
    await expect(page).toHaveURL(/\/podroze\/[0-9a-f-]{36}$/);
    const address = new URL(page.url()).pathname;
    expect(await loadSkipped()).toEqual([start, middle, end]);

    const day2 = page.getByRole("group", { name: /^Dzień 2,/ });
    await day2.getByRole("button", { name: "Dodaj plan dnia: Dzień 2" }).click();
    await day2.getByRole("textbox", { name: "Dzień 2: godzina", exact: true }).fill("10:00");
    await day2.getByRole("textbox", { name: "Dzień 2: do godziny" }).fill("11:30");
    await day2.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }).fill("Spacer po Alfamie");
    await day2.getByRole("button", { name: "Dodaj", exact: true }).click();
    // Adding to the calendar is in the dialog of the point
    await day2.getByRole("button", { name: "Edytuj: Spacer po Alfamie" }).click();
    const pointDialog = page.getByRole("dialog", { name: "Edytuj punkt planu" });
    await pointDialog.getByRole("switch", { name: /^W Kalendarzu/ }).click();
    await pointDialog.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(pointDialog).toBeHidden();
    await expect
      .poll(async () => (await admin.from("trip_points").select("title, day, start_min, end_min, in_calendar").eq("user_id", userId)).data)
      .toEqual([{ title: "Spacer po Alfamie", day: 2, start_min: 600, end_min: 690, in_calendar: true }]);

    // The header and the first steps card both have this button
    await page.getByRole("button", { name: "Dodaj rezerwację" }).first().click();
    const bookingDialog = page.getByRole("dialog", { name: /^(Co rezerwujesz|Kiedy|Ile to kosztuje)\?$/ });
    await bookingDialog.getByRole("textbox", { name: "Nazwa" }).fill("Muzeum Azulejo");
    await bookingDialog.getByRole("button", { name: "Dalej" }).click();
    await bookingDialog.getByRole("textbox", { name: "Data", exact: true }).fill(dayMonth(middle));
    await bookingDialog.getByRole("textbox", { name: "Od", exact: true }).fill("14:00");
    await bookingDialog.getByRole("textbox", { name: "Do", exact: true }).fill("15:30");
    await bookingDialog.getByRole("textbox", { name: "Kod" }).fill("QX7R2M");
    await bookingDialog.getByRole("button", { name: "Dalej" }).click();
    await bookingDialog.getByRole("textbox", { name: "Cena" }).fill("80");
    await bookingDialog.getByRole("radio", { name: "za grupę" }).click();
    await expect(bookingDialog.getByRole("radio", { name: "Opłacona" })).toBeChecked();
    await bookingDialog.getByRole("button", { name: "Dodaj rezerwację" }).click();
    await expect(bookingDialog).toBeHidden();

    // In Money: the travel category and the trip badge
    const payment = page.getByRole("row").filter({ hasText: "Muzeum Azulejo" });
    await page.goto("/pieniadze");
    await expect(payment).toContainText("−80,00 zł");
    await expect(payment).toContainText("Podróże");
    await expect(payment.getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", address);

    await checkCalendar(true);

    // The sidebar counts upcoming trips, and Ctrl K finds the booking by its code
    await expect(page.getByRole("navigation", { name: "Główna nawigacja" }).getByRole("link", { name: "Podróże 1" })).toBeVisible();
    const searchDialog = page.getByRole("dialog", { name: "Szukaj" });
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(searchDialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await searchDialog.getByRole("combobox", { name: "Szukaj" }).fill("qx7r");
    await searchDialog.getByRole("option", { name: /Muzeum Azulejo/ }).click();
    await expect(page).toHaveURL(new RegExp(`${address}$`));

    // Deleted while keeping the payments: the fixed block comes back, the expense stays
    await page.goto("/podroze");
    await page.getByRole("button", { name: "Więcej: Lizbona" }).click();
    await page.getByRole("menuitem", { name: "Usuń wyjazd" }).click();
    await page
      .getByRole("dialog", { name: "Usunąć wyjazd „Lizbona”?" })
      .getByRole("button", { name: /^Usuń wyjazd, zostaw zapłaty/ })
      .click();
    await expect(toast(page, "Wyjazd „Lizbona” w Koszu")).toBeVisible();
    expect(await loadSkipped()).toEqual([]);
    await checkCalendar(false);
    await page.goto("/pieniadze");
    await expect(payment).toContainText("−80,00 zł");

    // Restored from the trash it has the plan, the booking and the skipped blocks again
    await page.goto("/ustawienia/kosz");
    const trashItem = trashRow(page, "Lizbona");
    await expect(trashItem).toContainText("Wyjazd · ");
    const saved = waitForSave(page);
    await trashItem.getByRole("button", { name: /^Przywróć/ }).click();
    await saved;
    expect(await loadSkipped()).toEqual([start, middle, end]);
    await checkCalendar(true);
    await page.goto("/pieniadze");
    await expect(payment.getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", address);
  });
});
