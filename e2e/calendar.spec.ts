import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import {
  waitForGrid,
  clickSlot,
  NEXT_TUESDAY,
  waitForSave,
  WEDNESDAY,
  TUESDAY,
  measureHourHeight,
  createCalendarAccount,
  seedBlock,
  seedRenewal,
  seedTask,
} from "./helpers/calendar";
import { adminClient } from "./helpers/account";

// All tests work on a fixed week (Mon 11 Jan 2027, Tue 12 Jan), independent of today
const WEEK_URL = `/kalendarz?widok=tydzien&data=${TUESDAY}`;

const block = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(title) });

const layer = (page: Page, name: "Treningi" | "Odnowienia") =>
  page.getByRole("switch", { name });

test.describe("calendar (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("click in an empty slot → \"Nowy wpis\" → block repeated every week", async ({
    page,
  }, info) => {
    await createCalendarAccount(page, info.project.name);
    await page.goto(WEEK_URL);

    await clickSlot(page, TUESDAY, 600);
    const entry = page.getByRole("dialog", { name: "Nowy wpis" });
    await expect(entry).toContainText("10:00");
    await entry.getByRole("button", { name: /^Blok/ }).click();

    // The dialog has the day and the times of the slot
    const dialog = page.getByRole("dialog", { name: "Nowy blok" });
    await expect(
      dialog.getByRole("button", { name: "Dzień", exact: true }),
    ).toHaveText(/^wt\. 12 sty/);
    await expect(
      dialog.getByRole("button", { name: "Od", exact: true }),
    ).toHaveText("10:00");
    await expect(
      dialog.getByRole("button", { name: "Do", exact: true }),
    ).toHaveText("11:00");

    await dialog.getByLabel("Tytuł").fill("Matematyka");
    await dialog.getByRole("combobox", { name: /^Powtarzanie: / }).click();
    await page.getByRole("option", { name: /^Co tydzień/ }).click();
    await dialog.getByRole("button", { name: "Dodaj blok" }).click();
    await expect(dialog).toBeHidden();

    // The accessible name of a series ends with "cykliczny"
    await expect(block(page, "Matematyka.*cykliczny")).toBeVisible();
    await page.getByRole("link", { name: "Następny tydzień" }).click();
    await expect(page).toHaveURL(new RegExp(`data=${NEXT_TUESDAY}`));
    await expect(block(page, "Matematyka.*cykliczny")).toBeVisible();
  });

  test("tasks in the popover are separate for every occurrence", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
      recurrence: { freq: "weekly" },
    });
    await page.goto(WEEK_URL);

    await block(page, "Matematyka").click();
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(popover).toContainText("Brak zadań. Dodaj pierwsze.");
    // The save of the added task (a separate POST) must end before the task is checked
    const added = waitForSave(page);
    await popover.getByLabel("Nowe zadanie").fill("Zadanie 1");
    await popover.getByLabel("Nowe zadanie").press("Enter");
    await expect(popover.getByRole("checkbox", { name: "Zadanie 1" })).not.toBeChecked();
    await added;

    // The checkbox is disabled until the task gets its real id from the server. The new listener starts only after
    // adding has ended, so it catches the POST of the check.
    const checked = waitForSave(page);
    await popover.getByRole("checkbox", { name: "Zadanie 1" }).check();
    await expect(popover.getByRole("checkbox", { name: "Zadanie 1" })).toBeChecked();
    await checked;

    await page.reload();
    await block(page, "Matematyka").click();
    await expect(
      page
        .getByRole("dialog", { name: "Szczegóły bloku" })
        .getByRole("checkbox", { name: "Zadanie 1" }),
    ).toBeChecked();

    // The same series, but with an empty list
    await page
      .getByRole("dialog", { name: "Szczegóły bloku" })
      .getByRole("button", { name: "Zamknij" })
      .click();
    await page.getByRole("link", { name: "Następny tydzień" }).click();
    await expect(page).toHaveURL(new RegExp(`data=${NEXT_TUESDAY}`));
    await block(page, "Matematyka").click();
    const nextPopover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(nextPopover.getByText("Brak zadań. Dodaj pierwsze.")).toBeVisible();
    await expect(nextPopover.getByRole("checkbox")).toHaveCount(0);
  });

  test("editing an occurrence with \"To i następne\" splits the series", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    const blockId = await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
      recurrence: { freq: "weekly" },
    });
    await seedTask(
      userId,
      blockId,
      TUESDAY,
      "Zadanie z pierwszego tygodnia",
    );
    await page.goto(`/kalendarz?widok=tydzien&data=${NEXT_TUESDAY}`);

    // The occurrence of 19 Jan: start at 11:00 for this and the following ones
    await block(page, "Matematyka").click();
    await page
      .getByRole("dialog", { name: "Szczegóły bloku" })
      .getByRole("button", { name: "Edytuj" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Edytuj blok" });
    await dialog.getByRole("button", { name: "Od", exact: true }).click();
    // The time picker is a popover outside the dialog (portal), recognized by its "Godzina" and "Minuty" headings
    const timePicker = page.getByRole("dialog").filter({ hasText: "Minuty" });
    await timePicker.getByRole("button", { name: "11", exact: true }).click();
    await timePicker.getByRole("button", { name: ":00", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "Od", exact: true }),
    ).toHaveText("11:00");
    await dialog.getByRole("button", { name: "Zapisz zmiany" }).click();

    const scope = page.getByRole("dialog", {
      name: "Zapisać zmianę w bloku cyklicznym?",
    });
    await scope.getByRole("radio", { name: /^To i następne/ }).check();
    await scope.getByRole("button", { name: "Zapisz", exact: true }).click();
    await expect(scope).toBeHidden();
    await expect(block(page, "Matematyka")).toContainText("11:00–12:00");

    // The earlier occurrence stays at 10:00 and keeps its task
    await page.getByRole("link", { name: "Poprzedni tydzień" }).click();
    await expect(page).toHaveURL(new RegExp(`data=${TUESDAY}`));
    await expect(block(page, "Matematyka")).toContainText("10:00–11:00");
    await block(page, "Matematyka").click();
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(
      popover.getByRole("checkbox", { name: "Zadanie z pierwszego tygodnia" }),
    ).not.toBeChecked();
  });

  test("deleting a one-off block: it disappears at once without a dialog, \"Cofnij\" within 5 s brings it back with its tasks, and it stays in the database", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    const haircutId = await seedBlock(userId, { title: "Fryzjer", date: TUESDAY, startMin: 600 });
    await seedTask(userId, haircutId, TUESDAY, "Umówić kolor");
    await page.goto(WEEK_URL);

    await block(page, "Fryzjer").click();
    await page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(block(page, "Fryzjer")).toBeHidden();
    await expect(page.getByText("Usunięto „Fryzjer”")).toBeVisible();
    // The focus moves to "Cofnij", so Enter undoes the deletion
    await expect(page.getByRole("button", { name: "Cofnij" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(block(page, "Fryzjer")).toBeVisible();
    await block(page, "Fryzjer").click();
    await expect(
      page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("checkbox", { name: "Umówić kolor" }),
    ).toBeVisible();
    // Nothing is deleted once the countdown ends
    await page.waitForTimeout(5500);
    const { data } = await adminClient().from("blocks").select("id").eq("user_id", userId).eq("title", "Fryzjer");
    expect(data).toHaveLength(1);
  });

  test("deleting a block without undo: after 5 s it is gone from the database", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    await seedBlock(userId, { title: "Zakupy", date: TUESDAY, startMin: 600 });
    await page.goto(WEEK_URL);

    await block(page, "Zakupy").click();
    await page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(block(page, "Zakupy")).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient().from("blocks").select("id").eq("user_id", userId).eq("title", "Zakupy");
        return data ?? [];
      }, { timeout: 15_000 })
      .toHaveLength(0);
  });

  test("the calendar fills the window: the page does not scroll, only the grid does", async ({
    page,
  }, info) => {
    await createCalendarAccount(page, info.project.name);
    await page.goto(WEEK_URL);
    const grid = page.locator("#tresc").getByTestId("grid-scroll");
    await expect(grid).toBeVisible();
    expect(
      await page.evaluate(
        () => document.scrollingElement!.scrollHeight <= window.innerHeight,
      ),
    ).toBe(true);
    await waitForGrid(page);
    const frame = (await grid.boundingBox())!;
    // Mockup (CMCalendar .page): under the grid card 14 px of space, the hint and a 32 px page margin. So the grid
    // fills the window down to the hint, and the hint ends 32 px above the bottom of the window.
    const hint = (await page.getByText(/^Przeciągnij blok/).boundingBox())!;
    expect(hint.y - (frame.y + frame.height)).toBeGreaterThanOrEqual(0);
    expect(hint.y - (frame.y + frame.height)).toBeLessThanOrEqual(16);
    expect(Math.round(hint.y + hint.height + 32)).toBe(
      page.viewportSize()!.height,
    );
    // The day header stays at the top
    const header = (await page
      .getByTestId(`day-header-${TUESDAY}`)
      .boundingBox())!;
    expect(header.y).toBeGreaterThanOrEqual(frame.y - 1);
    expect(header.y).toBeLessThan(frame.y + 10);
  });

  test("dragging a one-off block by an hour changes its start", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
    });
    await page.goto(WEEK_URL);

    const button = block(page, "Matematyka");
    await expect(button).toContainText("10:00–11:00");
    await waitForGrid(page);
    const frame = await button.boundingBox();
    if (!frame) throw new Error("The block has no frame");
    const x = frame.x + frame.width / 2;
    const y = frame.y + 16;

    // Down by the height of an hour is +60 min
    const hourHeight = await measureHourHeight(page, TUESDAY);
    const saved = waitForSave(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + hourHeight / 2, { steps: 5 });
    await page.mouse.move(x, y + hourHeight, { steps: 5 });
    await page.mouse.up();
    await expect(button).toContainText("11:00–12:00");
    await saved;

    await page.reload();
    await expect(block(page, "Matematyka")).toContainText("11:00–12:00");
  });

  test("the month view shows the block, the day view has no side panel; tabs change the view", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    await seedBlock(userId, {
      title: "Matematyka",
      date: TUESDAY,
      startMin: 600,
    });
    await seedBlock(userId, { title: "Bieg", date: WEDNESDAY, startMin: 420 });

    await page.goto(`/kalendarz?widok=miesiac&data=${TUESDAY}`);
    await expect(
      page
        .getByTestId(`cell-${TUESDAY}`)
        .getByRole("button", { name: /Matematyka/ }),
    ).toBeVisible();
    await expect(
      page
        .getByTestId(`cell-${WEDNESDAY}`)
        .getByRole("button", { name: /Bieg/ }),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Miesiąc" })).toHaveAttribute("aria-current", "page");

    // exact: "Dzień" is also a part of "Tydzień"
    await page.getByRole("tab", { name: "Dzień", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`widok=dzien&data=${TUESDAY}`));
    await expect(
      page.getByRole("heading", { level: 2, name: "Styczeń 2027" }),
    ).toBeVisible();
    await expect(page.locator("#tresc").getByTestId("grid-scroll").getByRole("button", { name: /Matematyka/ })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Plan dnia" })).toHaveCount(0);
    await page.getByRole("link", { name: "Następny dzień" }).click();
    await expect(page).toHaveURL(new RegExp(`data=${WEDNESDAY}`));
  });

  test("agenda: a block in the day section, a click opens the block popover; the arrow moves by a week", async ({
    page,
  }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    await seedBlock(userId, { title: "Matematyka", date: WEDNESDAY, startMin: 600 });

    await page.goto(`/kalendarz?widok=agenda&data=${TUESDAY}`);
    await expect(page.getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    const row = page
      .getByTestId(`agenda-${WEDNESDAY}`)
      .getByRole("button", { name: /^Matematyka/ });
    await expect(row).toContainText("10:00–11:00");
    await row.click();
    await expect(page.getByRole("dialog", { name: "Szczegóły bloku" })).toContainText("Matematyka");
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: "Następny tydzień" }).click();
    await expect(page).toHaveURL(/widok=agenda&data=/);
    await expect(page.getByText("Brak bloków w tym tygodniu.", { exact: false })).toBeVisible();
  });

  test("subscription renewal in the calendar", async ({ page }, info) => {
    const { userId } = await createCalendarAccount(page, info.project.name);
    // The fixed test week (Wednesday 13 Jan 2027, in the future), so the result does not depend on the day or the hour
    await seedRenewal(page, userId, {
      title: "Netflix",
      amount: 43,
      date: WEDNESDAY,
    });
    await page.goto(WEEK_URL);

    // The entry is in the sticky all-day row, so it does not depend on the grid scroll
    const entry = page.getByRole("button", { name: "Netflix · 43,00 zł" });
    await expect(entry).toBeVisible();
    await entry.click();
    const popover = page.getByRole("dialog", { name: "Odnowienie Netflix" });
    await expect(popover).toContainText("Odnowienie");
    await expect(popover).toContainText("13 lutego");
    await popover.getByRole("link", { name: "Otwórz w Subskrypcjach" }).click();
    await expect(page).toHaveURL(/\/pieniadze\/subskrypcje$/);

    // The "Odnowienia" layer hides the entry and is saved on the account
    await page.goto(WEEK_URL);
    await expect(entry).toBeVisible();
    const saved = waitForSave(page);
    await layer(page, "Odnowienia").click();
    await saved;
    await expect(entry).toHaveCount(0);
    await page.reload();
    await expect(layer(page, "Odnowienia")).toHaveAttribute("aria-checked", "false");
    await expect(entry).toHaveCount(0);
  });
});
