import { adminClient } from "./helpers/account";
import { expect, test } from "./helpers/test";

import { waitForGrid, waitForSave, seedBlock } from "./helpers/calendar";
import {
  warsawToday,
  countHabits,
  shiftDate,
  loadSleepEntries,
  createAccount,
  seedHabit,
  seedHabitBlock,
} from "./helpers/habits";

// Habits use today in the profile's time zone (Europe/Warsaw), so the data is seeded relative to the real today
// (helpers/habits.ts)

test.describe("habits and sleep (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("new daily habit → checked today → \"1 z 1\" and the state after a reload", async ({
    page,
  }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");

    // On a new account the button is in the header and in the empty state
    await web.getByRole("button", { name: "Dodaj nawyk", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa").fill("Woda 2 l");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await expect(
      dialog.getByRole("radio", { name: "Codziennie" }),
    ).toHaveAttribute("aria-checked", "true");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(dialog).toBeHidden();
    await expect(web.getByRole("link", { name: "Woda 2 l" })).toBeVisible();

    // The field in the table row; another one with a similar name is on the day axis
    const table = web.getByRole("region", { name: /· Nawyki · / });
    const todayTile = web.getByRole("group", { name: "Nawyki na dziś" });
    const field = table.getByRole("row", { name: /Woda 2 l/ }).getByRole("checkbox");
    await expect(field).not.toBeChecked();
    await expect(todayTile).toContainText("0 z 1");
    const saved = waitForSave(page);
    await field.click();
    await expect(field).toBeChecked();
    await expect(todayTile).toContainText("1 z 1");
    await saved;

    await page.reload();
    await expect(field).toBeChecked();
    await expect(todayTile).toContainText("1 z 1");
  });

  test("a change to \"Wybrane dni\" adds a second item to the schedule history", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const id = await seedHabit(userId, { name: "Czytanie" });
    await page.goto(`/nawyki/${id}`);
    const web = page.getByTestId("web-habit");

    // The schedule history starts from the newest version
    const schedule = web.getByRole("button", { name: "Harmonogram", exact: true });
    const versions = page.getByRole("dialog", { name: "Harmonogram" }).getByRole("listitem");
    await schedule.click();
    await expect(versions).toHaveCount(1);
    await expect(versions).toContainText("codziennie");

    await page.keyboard.press("Escape");
    await web.getByRole("button", { name: "Edytuj" }).click();
    const dialog = page.getByRole("dialog", { name: "Edytuj nawyk" });
    await dialog.getByRole("radio", { name: "Wybrane dni" }).click();
    // Working days are selected at the start; without Tuesday and Thursday, Mon, Wed and Fri remain
    for (const day of ["wtorek", "czwartek"]) {
      await dialog.getByRole("button", { name: day, exact: true }).click();
    }
    await dialog.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
    await expect(dialog).toBeHidden();

    await schedule.click();
    // A new version from today, the old one with a closed range ("2–11 grudnia")
    await expect(versions).toHaveCount(2);
    await expect(versions.first()).toContainText("pn · śr · pt");
    await expect(versions.first()).toContainText(/od \d/);
    await expect(versions.last()).toContainText("codziennie");
    await expect(versions.last()).toContainText("–");
    await expect(versions.last()).toContainText("poprzedni harmonogram");
  });

  test("habit details: yesterday's done day → \"Pominięte\" → \"Zrobione\"", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const id = await seedHabit(userId, { name: "Czytanie" });
    const today = warsawToday();
    const yesterday = shiftDate(today, -1);
    const { error } = await adminClient()
      .from("habit_checks")
      .insert({ habit_id: id, user_id: userId, date: yesterday });
    expect(error).toBeNull();

    // The calendar starts on the current month; when yesterday is in the previous month, go back by one
    const open = async () => {
      await page.goto(`/nawyki/${id}`);
      const web = page.getByTestId("web-habit");
      if (yesterday.slice(0, 7) !== today.slice(0, 7)) {
        await web.getByRole("button", { name: "Poprzedni miesiąc" }).click();
      }
      return web.locator(`button[data-day="${yesterday}"]`);
    };

    // A click on a day only selects it, the status changes in the panel next to it
    const status = (name: string) =>
      page.getByRole("radiogroup", { name: "Status dnia" }).getByRole("radio", { name, exact: true });

    let cell = await open();
    await expect(cell).toHaveAccessibleName(/, zrobione/);
    await cell.click();
    await expect(cell).toHaveAttribute("aria-pressed", "true");
    await expect(status("Zrobione")).toBeChecked();
    const saved = waitForSave(page);
    await status("Pominięte").click();
    await expect(status("Pominięte")).toBeChecked();
    await expect(cell).toHaveAccessibleName(/, pominięte/);
    await saved;

    cell = await open();
    await expect(cell).toHaveAccessibleName(/, pominięte/);
    await cell.click();

    const savedAgain = waitForSave(page);
    await status("Zrobione").click();
    await expect(cell).toHaveAccessibleName(/, zrobione/);
    await savedAgain;
  });

  test("\"Pora\" chart: after a 23:30 → 07:00 entry, a bar for the last night and the average time of falling asleep", async ({
    page,
  }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Zaśnięcie", { exact: true }).fill("23:30");
    await dialog.getByLabel("Pobudka", { exact: true }).fill("07:00");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Zapisz sen", exact: true }).click();
    await expect(dialog).toBeHidden();
    const sleep = web.getByRole("region", { name: /:: 04 · Sen/ });
    await sleep.getByRole("radio", { name: "Pora", exact: true }).click();
    await expect(sleep.getByText("plan: zasypiam 23:00")).toBeVisible();
    await expect(sleep.getByRole("button", { name: /^Noc na / }).last()).toHaveAccessibleName(/7:30 h snu, 23:30 – 07:00$/);
    await expect(sleep.getByText("Zasypianie").locator("xpath=..")).toContainText("23:30");
  });

  test("\"Wpis snu\" 23:30 → 07:00 gives \"Ostatnia noc\" 7:30; \"Edytuj wpis\" changes the same entry", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");
    const night = web.getByRole("group", { name: "Ostatnia noc" });

    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Zaśnięcie", { exact: true }).fill("23:30");
    await dialog.getByLabel("Pobudka", { exact: true }).fill("07:00");
    await expect(dialog.getByRole("group", { name: "Czas snu" })).toContainText("7:30");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Zapisz sen", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(night).toContainText("7:30h");

    // The second "Wpis snu" opens the newest night without an entry, so it does not overwrite today's
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const days = dialog.getByRole("radiogroup", { name: "Dzień pobudki" }).getByRole("radio");
    await expect(days.nth(0)).not.toBeChecked();
    await expect(days.nth(1)).toBeChecked();
    await dialog.getByRole("button", { name: "Anuluj", exact: true }).click();
    await expect(dialog).toBeHidden();

    await night.getByRole("button", { name: "Edytuj wpis" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edytuj wpis snu" });
    await expect(editDialog.getByLabel("Zaśnięcie", { exact: true })).toHaveValue("23:30");
    await editDialog.getByLabel("Zaśnięcie", { exact: true }).fill("23:00");
    await editDialog.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
    // A save error would leave the dialog open with a message, so closing means there was no error
    await expect(editDialog).toBeHidden();
    await expect(night).toContainText("8:00h");

    const entries = await loadSleepEntries(userId);
    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe(warsawToday());
    expect(entries[0].slept_at.slice(0, 5)).toBe("23:00");
  });

  test("deleting a habit in its details: back to the list, and the habit is gone also after a reload", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const id = await seedHabit(userId, { name: "Do usunięcia" });
    await page.goto("/nawyki");
    await expect(
      page
        .getByTestId("web-habits")
        .getByRole("link", { name: "Do usunięcia" }),
    ).toBeVisible();

    await page.goto(`/nawyki/${id}`);
    await page
      .getByTestId("web-habit")
      .getByRole("button", { name: "Więcej akcji" })
      .click();
    await page.getByRole("menuitem", { name: "Usuń nawyk…" }).click();
    const dialog = page.getByRole("alertdialog", {
      name: "Usunąć „Do usunięcia”?",
    });
    await dialog.getByRole("button", { name: "Usuń nawyk", exact: true }).click();

    await expect(page).toHaveURL(/\/nawyki$/);
    const web = page.getByTestId("web-habits");
    await expect(web.getByText("Dodaj pierwszy nawyk albo wpis snu")).toBeVisible();
    await expect(web.getByRole("link", { name: "Do usunięcia" })).toHaveCount(
      0,
    );

    await page.reload();
    await expect(web.getByText("Dodaj pierwszy nawyk albo wpis snu")).toBeVisible();
    await expect(web.getByRole("link", { name: "Do usunięcia" })).toHaveCount(
      0,
    );
    expect(await countHabits(userId, "Do usunięcia")).toBe(0);
  });
});

test.describe("habits: archive and amount (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("archiving from the menu → archive → restoring", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    await seedHabit(userId, { name: "Medytacja" });
    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");

    await web.getByRole("button", { name: "Akcje: Medytacja" }).click();
    // The row and the counter change at once, but the archive reads the database: the save first
    const archived = waitForSave(page);
    await page.getByRole("menuitem", { name: "Archiwizuj" }).click();
    await expect(web.getByRole("link", { name: /^Archiwum\s*1$/ })).toBeVisible();
    await expect(web.getByRole("link", { name: "Medytacja" })).toHaveCount(0);
    await archived;

    await web.getByRole("link", { name: /^Archiwum\s*1$/ }).click();
    await expect(page).toHaveURL(/\/nawyki\/archiwum$/);
    // The row disappears at once, so the save needs its own wait
    const saved = waitForSave(page);
    await page.getByRole("button", { name: "Przywróć „Medytacja”" }).click();
    await expect(page.getByText("Nie masz zarchiwizowanych nawyków")).toBeVisible();
    await saved;
    await page.goto("/nawyki");
    await expect(web.getByRole("link", { name: "Medytacja" })).toBeVisible();
  });

  test("\"Ilość\" habit: half of the target does not check it, \"Cały cel\" does", async ({
    page,
  }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");
    await web.getByRole("button", { name: "Dodaj nawyk", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa").fill("Woda");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("radio", { name: "Ilość" }).click();
    await dialog.getByLabel("Ilość", { exact: true }).fill("2");
    await dialog.getByLabel("Jednostka").fill("l");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(dialog).toBeHidden();

    // The field in the table row; another one with a similar name is on the day axis
    const table = web.getByRole("region", { name: /· Nawyki · / });
    const todayTile = web.getByRole("group", { name: "Nawyki na dziś" });
    const field = table.getByRole("row", { name: /Woda/ }).getByRole("checkbox");
    await expect(field).toHaveAccessibleName("Woda: 0 z 2 l");
    await field.click();
    const popover = page.getByRole("dialog", { name: "Ilość: Woda" });
    await popover.getByLabel("Zrobiona ilość").fill("1");
    await popover.getByRole("button", { name: "Zapisz" }).click();
    await expect(field).toHaveAccessibleName("Woda: 1 z 2 l");
    await expect(field).not.toBeChecked();
    await expect(todayTile).toContainText("0 z 1");

    await field.click();
    await popover.getByRole("button", { name: "Cały cel" }).click();
    await expect(field).toHaveAccessibleName("Woda: 2 z 2 l");
    await expect(field).toBeChecked();
    await expect(todayTile).toContainText("1 z 1");
  });
});

test.describe("habit in a block (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("a habit checked in its block in the calendar is also checked on the habits page", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    const today = warsawToday();
    const blockId = await seedBlock(userId, {
      title: "Poranna rutyna",
      date: today,
      startMin: 600,
      recurrence: { freq: "daily" },
    });
    const habitId = await seedHabit(userId, { name: "Czytanie" });
    await seedHabitBlock(userId, habitId, blockId);

    await page.goto(`/kalendarz?widok=dzien&data=${today}`);
    await waitForGrid(page);
    await page.locator("#tresc").getByTestId(`column-${today}`).getByRole("button", { name: /Poranna rutyna/ }).click();
    const habitInBlock = page
      .getByRole("dialog", { name: "Szczegóły bloku" })
      .getByRole("checkbox", { name: "Czytanie", exact: true });
    await expect(habitInBlock).not.toBeChecked();
    const saved = waitForSave(page);
    await habitInBlock.click();
    await expect(habitInBlock).toBeChecked();
    await saved;

    await page.goto("/nawyki");
    const web = page.getByTestId("web-habits");
    const table = web.getByRole("region", { name: /· Nawyki · / });
    const todayTile = web.getByRole("group", { name: "Nawyki na dziś" });
    await expect(table.getByRole("row", { name: /Czytanie/ }).getByRole("checkbox")).toBeChecked();
    await expect(todayTile).toContainText("1 z 1");
  });
});

test.describe("Today: habits for today (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("new account: \"Dodaj nawyk\" from \"Pierwsze kroki\" → dialog → save → habit field → a click checks it", async ({
    page,
  }, info) => {
    await createAccount(page, info.project.name);
    await page.goto("/dzis");
    const habits = page
      .getByTestId("web-today")
      .getByRole("region", { name: /· Nawyki · / });

    await page
      .getByTestId("web-today")
      .getByRole("button", { name: "Dodaj nawyk", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa").fill("Woda");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(dialog).toBeHidden();

    const water = habits.getByRole("button", { name: /^(Odhacz|Odznacz): Woda$/ });
    await expect(water).toHaveAttribute("aria-pressed", "false");
    await expect(habits).toHaveAccessibleName(/dziś 0\/1/);

    const saved = waitForSave(page);
    await water.click();
    await expect(water).toHaveAttribute("aria-pressed", "true");
    await expect(habits).toHaveAccessibleName(/dziś 1\/1/);
    await saved;
  });
});
