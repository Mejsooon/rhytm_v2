import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { waitForSave, seedBlock, seedTask } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import {
  warsawToday,
  shiftDate,
  createAccount,
  seedHabit,
  seedSleep,
} from "./helpers/habits";
import { seedRun } from "./helpers/sport";

// Today works on the real today in the profile's time zone (Europe/Warsaw), so the data is seeded relative to it

// Account with data: block "Matematyka" yesterday 10:00–11:30 with two tasks (waits for confirmation: the status
// history starts a week ago), habit "Czytanie" (daily), a run today at 07:00 and a sleep entry from last night. Today
// is loaded again after seeding.
async function createFullToday(page: Page, projectName: string) {
  const userId = await createAccount(page, projectName);
  const today = warsawToday();
  const yesterday = shiftDate(today, -1);
  const blockId = await seedBlock(userId, {
    title: "Matematyka",
    date: yesterday,
    startMin: 600,
    durationMin: 90,
  });
  await seedTask(userId, blockId, yesterday, "Zadania z analizy");
  await seedTask(userId, blockId, yesterday, "Powtórka wzorów");
  const { error } = await adminClient()
    .from("profiles")
    .update({ block_status_since: shiftDate(today, -7) })
    .eq("user_id", userId);
  if (error) throw new Error(`Could not set the start of the status history: ${error.message}`);
  await seedHabit(userId, { name: "Czytanie" });
  await seedRun(userId, { daysAgo: 0, km: 8, seconds: 2880 });
  await seedSleep(userId, 0, "23:00", "07:00");
  await page.goto("/dzis");
  return { userId, blockId, yesterday };
}

// null when there is no row
async function blockStatus(blockId: string, date: string) {
  const { data: row } = await adminClient()
    .from("block_statuses")
    .select("status, reason")
    .eq("block_id", blockId)
    .eq("occurrence_date", date)
    .maybeSingle();
  return row;
}

function warsawMinutes() {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(":")
    .map(Number);
  return h * 60 + m;
}

test.describe("Today (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("✓ on yesterday's block in \"Przebieg dnia\" → the row disappears, toast, done in the database, also after a reload", async ({
    page,
  }, info) => {
    const { blockId, yesterday } = await createFullToday(page, info.project.name);
    const web = page.getByTestId("web-today");

    // The counter is exactly 1 (not, for example, 10)
    await expect(web.getByRole("button", { name: /^Podsumuj dzień\s*1$/ })).toBeVisible();
    const doneButton = web.getByRole("button", { name: "Zrobione: Matematyka", exact: true });
    const saved = waitForSave(page);
    await doneButton.click();
    await expect(doneButton).toBeHidden();
    await expect(page.getByText("Matematyka (wczoraj) · zrobione", { exact: true })).toBeVisible();
    await saved;
    await expect.poll(() => blockStatus(blockId, yesterday)).toEqual({ status: "done", reason: null });

    await page.reload();
    await expect(web.getByRole("region", { name: "Odczyt dnia" })).toBeVisible();
    await expect(doneButton).toBeHidden();
  });

  test("✗ → \"Zostaw jako niezrobiony\" with a reason → missed in the database", async ({ page }, info) => {
    const { blockId, yesterday } = await createFullToday(page, info.project.name);
    const web = page.getByTestId("web-today");

    await web.getByRole("button", { name: "Niezrobione: Matematyka", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Matematyka — niezrobione?" });
    await dialog.getByRole("radio", { name: /^Zostaw jako niezrobiony/ }).click();
    await dialog.getByRole("radio", { name: "Brak czasu" }).click();
    await dialog.getByRole("button", { name: "Zostaw jako niezrobiony" }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => blockStatus(blockId, yesterday)).toEqual({ status: "missed", reason: "no_time" });
  });

  test("✗ → \"Przenieś na …\" (first suggestion) → the row disappears, moves = 1 and the new date in the database", async ({
    page,
  }, info) => {
    const { blockId, yesterday } = await createFullToday(page, info.project.name);
    const web = page.getByTestId("web-today");

    const rejectButton = web.getByRole("button", { name: "Niezrobione: Matematyka", exact: true });
    await rejectButton.click();
    const dialog = page.getByRole("dialog", { name: "Matematyka — niezrobione?" });
    await dialog.getByRole("radiogroup", { name: "Propozycje terminu" }).getByRole("radio").first().click();
    await dialog.getByRole("button", { name: /^Przenieś na / }).click();
    await expect(dialog).toBeHidden();
    await expect(rejectButton).toBeHidden();

    // One-off block: the status row moves to the new date, so look it up by the block alone
    await expect
      .poll(async () => {
        const { data } = await adminClient().from("block_statuses").select("moves").eq("block_id", blockId);
        return data ?? [];
      })
      .toEqual([{ moves: 1 }]);
    const { data: block } = await adminClient().from("blocks").select("start_local").eq("id", blockId).single();
    expect(block?.start_local).not.toBe(`${yesterday}T10:00:00`);
    expect(block!.start_local.slice(0, 10) >= warsawToday()).toBe(true);
  });

  test("two blocks yesterday → \"Podsumuj dzień\" → \"Resztę oznacz jako zrobione\" → \"Zapisz (2)\" → 2 done in the database", async ({
    page,
  }, info) => {
    const { userId, blockId, yesterday } = await createFullToday(page, info.project.name);
    const physicsId = await seedBlock(userId, { title: "Fizyka", date: yesterday, startMin: 480, durationMin: 60 });
    await page.reload();
    const web = page.getByTestId("web-today");

    await web.getByRole("button", { name: /^Podsumuj dzień\s*2$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Podsumuj dzień" });
    await dialog.getByRole("button", { name: "Resztę oznacz jako zrobione" }).click();
    await dialog.getByRole("button", { name: "Zapisz (2)" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Zapisano podsumowanie: 2 zrobione", { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("block_statuses")
          .select("status")
          .in("block_id", [blockId, physicsId])
          .eq("occurrence_date", yesterday);
        return data ?? [];
      })
      .toEqual([{ status: "done" }, { status: "done" }]);
  });

  test("block running now → expanded row with 2 tasks, the checked one is crossed out, also after a reload", async ({
    page,
  }, info) => {
    const { userId } = await createFullToday(page, info.project.name);
    const today = warsawToday();
    // Starts 15 min ago, but not before midnight; ends at midnight at the latest (createAccount waits out the last 3
    // minutes of the day, so the block still runs for at least a few minutes)
    const startMin = Math.max(0, warsawMinutes() - 15);
    const blockId = await seedBlock(userId, {
      title: "Fizyka",
      date: today,
      startMin,
      durationMin: Math.min(60, 1440 - startMin),
    });
    await seedTask(userId, blockId, today, "Zadania z fizyki");
    await seedTask(userId, blockId, today, "Notatki z wykładu");
    await page.reload();

    // A running block is expanded at the start in "Przebieg dnia"
    const list = page.getByTestId("web-today").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await expect(list.getByRole("button", { name: /^Fizyka/ })).toHaveAttribute("aria-expanded", "true");
    await expect(list.getByRole("button", { name: /^(Odhacz|Odznacz): (Zadania z fizyki|Notatki z wykładu)$/ })).toHaveCount(2);

    const saved = waitForSave(page);
    await list.getByRole("button", { name: "Odhacz: Zadania z fizyki", exact: true }).click();
    const checkedTask = list.getByRole("button", { name: "Odznacz: Zadania z fizyki", exact: true });
    const title = list.locator("li li", { hasText: "Zadania z fizyki" });
    await expect(checkedTask).toHaveAttribute("aria-pressed", "true");
    await expect(title).toHaveCSS("text-decoration-line", "line-through");
    await saved;

    await page.reload();
    await expect(checkedTask).toHaveAttribute("aria-pressed", "true");
    await expect(title).toHaveCSS("text-decoration-line", "line-through");
    await expect(list.getByRole("button", { name: "Odhacz: Notatki z wykładu", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("habit field \"Czytanie\" in \"04 · Nawyki\" → checked, counter \"1/1\", also after a reload", async ({
    page,
  }, info) => {
    await createFullToday(page, info.project.name);
    const web = page.getByTestId("web-today");
    const habits = web.getByRole("region", { name: /· Nawyki · / });
    const reading = habits.getByRole("button", { name: /^(Odhacz|Odznacz): Czytanie$/ });
    await expect(reading).toHaveAttribute("aria-pressed", "false");
    await expect(habits).toHaveAccessibleName(/dziś 0\/1/);

    const saved = waitForSave(page);
    await reading.click();
    await expect(reading).toHaveAttribute("aria-pressed", "true");
    await expect(habits).toHaveAccessibleName(/dziś 1\/1/);
    await saved;

    await page.reload();
    await expect(reading).toHaveAttribute("aria-pressed", "true");
    await expect(habits).toHaveAccessibleName(/dziś 1\/1/);
  });

  test("\"Dodaj blok\" → dialog → save → block in \"Przebieg dnia\" and in the database", async ({
    page,
  }, info) => {
    const { userId } = await createFullToday(page, info.project.name);
    const web = page.getByTestId("web-today");

    // The first one is the top bar button; a day without blocks also has "Dodaj blok" in the "Wolny dzień" bar
    await web.getByRole("button", { name: "Dodaj blok", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Nowy blok" });
    await dialog.getByLabel("Tytuł").fill("Algebra");
    await dialog.getByRole("button", { name: "Dodaj blok" }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("blocks")
          .select("duration_min")
          .eq("user_id", userId)
          .eq("title", "Algebra");
        return data ?? [];
      })
      .toEqual([{ duration_min: 60 }]);
    // Every block of today (planned or running) has a row in "Przebieg dnia"
    await expect(
      web.getByRole("list", { name: "Plan dnia w kolejności godzin" }).getByText("Algebra", { exact: true }),
    ).toBeVisible();
  });
});

test.describe("Today: menu and first steps (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("a step checked by hand stays after a reload, a hidden list disappears", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    await page.goto("/dzis");
    const web = page.getByTestId("web-today");
    // Check the save in the database: the page sends other POSTs too, so waiting for a response could catch the wrong
    // one and the reload cut the save off
    const loadProfile = async () => {
      const { data } = await adminClient()
        .from("profiles")
        .select("first_steps, first_steps_hidden")
        .eq("user_id", userId)
        .single();
      return data;
    };
    const steps = web.getByRole("region", { name: "Pierwsze kroki" });

    await steps.getByRole("checkbox", { name: "Oznacz jako zrobione: Włącz przypomnienia" }).click();
    await expect.poll(async () => (await loadProfile())?.first_steps).toEqual({ push: true });
    await page.reload();
    await expect(
      steps.getByRole("checkbox", { name: "Odznacz: Włącz przypomnienia", exact: true }),
    ).toBeVisible();

    await steps.getByRole("button", { name: "Ukryj", exact: true }).click();
    await expect(web.getByRole("status")).toContainText("jest ukryta");
    await expect.poll(async () => (await loadProfile())?.first_steps_hidden).toBe(true);
    await page.reload();
    await expect(web.getByRole("region", { name: "Odczyt dnia" })).toBeVisible();
    await expect(steps).toBeHidden();
  });

  test("Ctrl+Shift+K → \"bieg 10 km jutro 18:00\" → Enter → run in the database", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-today").getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    const dialog = page.getByRole("dialog", { name: "Szybkie dodawanie" });
    // The shortcut works only after hydration, and the header is visible already from the server HTML
    await expect(async () => {
      await page.keyboard.press("Control+Shift+K");
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.getByLabel("Co chcesz dodać?").fill("bieg 10 km jutro 18:00");
    await expect(dialog.getByTestId("recognized")).toContainText("10 km");
    await dialog.getByLabel("Co chcesz dodać?").press("Enter");
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("sport_sessions")
          .select("type, start_local")
          .eq("user_id", userId);
        return data ?? [];
      })
      .toEqual([
        { type: "run", start_local: `${shiftDate(warsawToday(), 1)}T18:00:00` },
      ]);
  });
});
