import { expect, test } from "./helpers/test";

import { adminClient } from "./helpers/account";
import { waitForGrid, clickSlot, TUESDAY } from "./helpers/calendar";
import { warsawToday, shiftDate, createAccount } from "./helpers/habits";
import { weekdayOf, dayLabel, seedTemplate } from "./helpers/sport";

// Sport uses today in the profile's time zone (Europe/Warsaw): template occurrences count from today, and a new run
// from the button has today's date. So the data is seeded relative to the real today. Workouts for today start at
// 00:00: at any hour they are running or waiting for confirmation, so they have the same buttons. Test accounts have no
// categories, so the preview in the main calendar is visible (no "Sport" category).

test.describe("sport (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("planning a gym workout: the dialog from the menu saves a workout for tomorrow without opening the log", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    // Steps: what → which → when (tomorrow is the default)
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: /^Siłownia/ }).click();
    await dialog.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await dialog.getByRole("textbox", { name: "Od", exact: true }).fill("17:30");
    await dialog.getByRole("textbox", { name: "Do", exact: true }).fill("19:00");
    await dialog.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/sport/);

    const { data } = await adminClient()
      .from("sport_sessions")
      .select("start_local, end_local, completed")
      .eq("user_id", userId)
      .eq("type", "gym");
    expect(data).toHaveLength(1);
    expect(data![0].start_local.slice(0, 10)).toBe(shiftDate(warsawToday(), 1));
    expect(Date.parse(data![0].end_local!) - Date.parse(data![0].start_local)).toBe(90 * 60_000);
    expect(data![0].completed).toBe(false);
  });

  test("gym plan from the menu → missed with a reason → moved to tomorrow → \"Cofnij\"", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const today = warsawToday();
    const loadSession = async () =>
      (
        await adminClient()
          .from("sport_sessions")
          .select("start_local, end_local, skipped_at, skip_reason, completed, draft")
          .eq("user_id", userId)
          .single()
      ).data!;
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Siłownia/ }).click();
    await plan.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await plan.getByRole("radiogroup", { name: "Dzień" }).getByRole("radio").first().click();
    await plan.getByRole("textbox", { name: "Od", exact: true }).fill("00:00");
    await plan.getByRole("textbox", { name: "Do", exact: true }).fill("01:30");
    await plan.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(plan).toBeHidden();

    const tile = web.getByRole("list", { name: "Treningi w tym tygodniu" }).getByRole("button", { name: /^Trening siłowy/ });
    await expect(tile).toHaveCount(1);
    await web.getByRole("region", { name: "Teraz", exact: true }).getByRole("button", { name: "Oznacz jako niezrobiony" }).click();
    const question = page.getByRole("dialog", { name: /niezrobiony\?$/ });
    await question.getByRole("radio", { name: /^Zostaw jako niezrobiony/ }).click();
    await question.getByRole("radio", { name: "Brak czasu" }).click();
    await question.getByRole("button", { name: "Zostaw jako niezrobiony" }).click();
    await expect(question).toBeHidden();
    await expect(tile).toHaveAccessibleName(/niezrobiony$/);
    const missed = await loadSession();
    expect(missed).toMatchObject({ start_local: `${today}T00:00:00`, skip_reason: "no_time", completed: false, draft: false });
    expect(missed.skipped_at).not.toBeNull();

    // "Przenieś na inny dzień" suggests the nearest free day, which is tomorrow
    await tile.click();
    await page.getByRole("dialog", { name: "Trening siłowy", exact: true }).getByRole("button", { name: "Przenieś na inny dzień" }).click();
    const moveDialog = page.getByRole("dialog", { name: /^Przenieś „Trening siłowy”/ });
    await moveDialog.getByRole("button", { name: /^Przenieś na / }).click();
    await expect(moveDialog).toBeHidden();
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "„Trening siłowy” przeniesiony na" });
    await expect(toast).toBeVisible();
    expect(await loadSession()).toMatchObject({
      start_local: `${shiftDate(today, 1)}T00:00:00`,
      end_local: `${shiftDate(today, 1)}T01:30:00`,
      skipped_at: null,
      skip_reason: null,
    });

    // "Cofnij" gives back the day and the reason from before the move
    await toast.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(loadSession).toEqual(missed);
    await expect(tile).toHaveAccessibleName(/niezrobiony$/);
  });

  test("planned run → \"Zapisz wynik\" with the feeling → completed run in the database", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const today = warsawToday();
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Bieg/ }).click();
    await plan.getByRole("textbox", { name: "Dystans" }).fill("10");
    await plan.getByRole("textbox", { name: "Tempo" }).fill("6:00");
    await expect(plan.getByTestId("estimated-time")).toHaveText("1 h");
    await plan.getByRole("button", { name: "Dalej" }).click();
    await plan.getByRole("radiogroup", { name: "Dzień" }).getByRole("radio").first().click();
    await plan.getByRole("textbox", { name: "Od", exact: true }).fill("00:00");
    await plan.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(plan).toBeHidden();

    await web.getByRole("region", { name: "Teraz", exact: true }).getByRole("button", { name: "Zapisz wynik" }).click();
    const resultDialog = page.getByRole("dialog");
    // The values from the plan are filled in at the start
    await expect(resultDialog.getByLabel("Dystans w kilometrach")).toHaveValue("10");
    await resultDialog.getByLabel("Czas biegu").fill("58:00");
    await expect(resultDialog.getByRole("table", { name: "Plan i wynik" })).toContainText("5:48 /km");
    await resultDialog.getByRole("button", { name: "Dalej" }).click();
    await resultDialog.getByRole("radio", { name: "6", exact: true }).click();
    await resultDialog.getByRole("radio", { name: "Dobrze" }).click();
    await resultDialog.getByRole("button", { name: "Zapisz wynik" }).click();
    await expect(resultDialog).toBeHidden();
    await expect(web.getByRole("region", { name: "Dziś zrobione" })).toContainText("5:48 /km");

    const { data } = await adminClient()
      .from("sport_sessions")
      .select("start_local, end_local, completed, runs(distance_km, duration_s, difficulty, feeling)")
      .eq("user_id", userId);
    expect(data).toEqual([
      {
        start_local: `${today}T00:00:00`,
        end_local: `${today}T00:58:00`,
        completed: true,
        runs: { distance_km: 10, duration_s: 3480, difficulty: 6, feeling: "good" },
      },
    ]);
  });

  test("\"Zapisz bieg\" 10 km in 58:00 → pace 5:48 → run in the sport calendar and the main one, run card on Today", async ({
    page,
  }, info) => {
    await createAccount(page, info.project.name);
    const today = warsawToday();
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Bieg/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Dystans" }).fill("10");
    await dialog.getByRole("textbox", { name: "Czas" }).fill("58:00");
    await expect(dialog.getByTestId("tempo")).toHaveText("5:48 /km");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("radio", { name: "5", exact: true }).click();
    await dialog.getByRole("button", { name: "Zapisz bieg" }).click();
    await expect(dialog).toBeHidden();

    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(
      web.getByTestId("sport-calendar").getByRole("button", { name: `Spokojny, ${dayLabel(today)}, zrobiony` }),
    ).toBeVisible();

    // Main calendar: the workout popover leads to the run's popover on /sport
    await page.goto(`/kalendarz?widok=tydzien&data=${today}`);
    await waitForGrid(page);
    const preview = page.getByRole("link", { name: /Spokojny/ });
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute(
      "href",
      new RegExp(`^/sport\\?miesiac=${today.slice(0, 7)}&wybrany=s:`),
    );
    await preview.click();
    await page.getByRole("dialog", { name: "Trening Spokojny" }).getByRole("link", { name: "Przejdź do treningu" }).click();
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    await expect(page.getByRole("dialog", { name: "Spokojny", exact: true })).toBeVisible();

    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-today").getByRole("region", { name: "Odczyt dnia" }),
    ).toContainText("+10 km dziś");
  });

  test("template \"Push\" → plan in the calendar → entry with sets → \"Zapisz trening\" → summary → second entry with \"Poprzednio\" and \"Anuluj\"", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const today = warsawToday();
    // The second entry must be another occurrence (one session per template and day), so the template has tomorrow too
    const tomorrow = shiftDate(today, 1);
    await seedTemplate(userId, {
      name: "Push",
      weekdays: [weekdayOf(today), weekdayOf(tomorrow)],
      startTime: "18:00",
      exercises: [
        { name: "Wyciskanie", sets: 2, reps: "8–10" },
        { name: "Pompki", sets: 1, reps: "12" },
      ],
    });

    // The plan from the template in the main calendar (dashed frame)
    await page.goto(`/kalendarz?widok=tydzien&data=${today}`);
    await expect(
      page.getByRole("link", { name: /Push/ }).first(),
    ).toHaveAttribute("data-planned", "true");

    await page.goto("/sport");
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await web.getByTestId("sport-calendar").getByRole("button", { name: `Push, ${dayLabel(today)}` }).click();
    // After 18:00 today's workout is running or waits for confirmation, and the button has another name
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: /Zacznij trening|Zapisz wynik/ }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    const sessionId = page.url().split("/").pop() ?? "";

    const workout = page.getByTestId("gym");
    // Sets from the template are empty (without history the rep hint comes from "8–10")
    const kg1 = workout.getByLabel("Wyciskanie, seria 1, ciężar");
    const kg2 = workout.getByLabel("Wyciskanie, seria 2, ciężar");
    const reps1 = workout.getByLabel("Wyciskanie, seria 1, powtórzenia");
    const reps2 = workout.getByLabel("Wyciskanie, seria 2, powtórzenia");
    await expect(kg1).toHaveValue("");
    await expect(reps1).toHaveValue("");
    await expect(reps1).toHaveAttribute("placeholder", "8");

    await kg1.fill("60");
    await kg1.press("Enter");
    await reps1.fill("8");
    await reps1.press("Enter");
    await kg2.fill("62,5");
    await kg2.press("Enter");
    await reps2.fill("8");
    await reps2.press("Enter");
    const readout = workout.getByRole("region", { name: "Odczyt treningu" });
    await expect(readout.getByRole("group", { name: "Serie wpisane" })).toContainText("2/3");
    await expect(readout.getByRole("group", { name: "Objętość" })).toContainText("980");

    // Sets save in the background while typing, and the entry is a draft until "Zapisz trening"
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("gym_sets")
          .select("weight_kg, done")
          .eq("session_id", sessionId)
          .eq("done", true);
        return (data ?? []).map((s) => Number(s.weight_kg)).sort();
      })
      .toEqual([60, 62.5]);

    await workout.getByRole("button", { name: "Zapisz trening" }).click();
    const dialog = page.getByRole("dialog", { name: "Zapisać trening?" });
    await expect(dialog).toContainText("Puste serie (1) nie zostaną zapisane.");
    await dialog.getByRole("radio", { name: "7", exact: true }).click();
    await dialog.getByRole("button", { name: "Zapisz trening" }).click();

    // The same address shows the summary, and in the database the workout closes today's plan day
    const summary = page.getByTestId("gym-summary");
    await expect(summary.getByRole("row", { name: /Wyciskanie/ })).toContainText("62,5 × 8");
    await expect(page).toHaveURL(new RegExp(`/sport/trening/${sessionId}$`));
    const { data: stored } = await adminClient()
      .from("sport_sessions")
      .select("start_local, completed, draft, template_date, gym_sets(id)")
      .eq("id", sessionId)
      .single();
    expect(stored).toMatchObject({ start_local: `${today}T18:00:00`, completed: true, draft: false, template_date: today });
    expect(stored!.gym_sets).toHaveLength(2);

    // The second entry: tomorrow's occurrence from the sport calendar (tomorrow can be in the next month)
    await page.goto(`/sport?miesiac=${tomorrow.slice(0, 7)}`);
    await page.getByTestId("web-sport").getByRole("radio", { name: "Kalendarz" }).click();
    await page.getByTestId("sport-calendar").getByRole("button", { name: `Push, ${dayLabel(tomorrow)}` }).click();
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: "Zacznij trening" }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    expect(page.url().split("/").pop()).not.toBe(sessionId);
    // Next keeps the previous workout route hidden in the DOM, so take only the visible screen
    const secondGym = page.getByTestId("gym").filter({ visible: true });
    // Empty sets, and "Poprzednio" from the first workout; a click copies the result
    await expect(secondGym.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("");
    await expect(secondGym.getByRole("button", { name: /Wpisz poprzedni wynik 62,5 × 8/ })).toBeVisible();
    await secondGym.getByRole("button", { name: /Wpisz poprzedni wynik 60 × 8/ }).click();
    await expect(secondGym.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("60");

    // "Anuluj" discards the draft, and the first workout stays
    await secondGym.getByRole("button", { name: "Anuluj" }).click();
    await page.getByRole("alertdialog", { name: "Odrzucić trening?" }).getByRole("button", { name: "Odrzuć trening" }).click();
    await expect(page).toHaveURL(/\/sport\?miesiac=\d{4}-\d{2}$/);
    const { data: sessions } = await adminClient().from("sport_sessions").select("id").eq("user_id", userId);
    expect(sessions).toEqual([{ id: sessionId }]);
  });

  test("\"Dodaj trening\" from a template hits the plan moved to today, without a second workout", async ({ page }, info) => {
    const userId = await createAccount(page, info.project.name);
    const admin = adminClient();
    const today = warsawToday();
    const yesterday = shiftDate(today, -1);
    // A template without days: the only workout is yesterday's plan moved to today
    const { id: templateId, exercises } = await seedTemplate(userId, {
      name: "Push",
      weekdays: [],
      exercises: [{ name: "Wyciskanie", sets: 2, reps: "8" }],
    });
    const { data: plan, error } = await admin
      .from("sport_sessions")
      .insert({
        user_id: userId,
        type: "gym",
        title: "Push",
        start_local: `${today}T00:00:00`,
        end_local: `${today}T01:30:00`,
        template_id: templateId,
        template_date: yesterday,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    const { error: setsError } = await admin.from("gym_sets").insert(
      [1, 2].map((setIndex) => ({ user_id: userId, session_id: plan!.id, exercise_id: exercises["Wyciskanie"], exercise_position: 1, set_no: setIndex })),
    );
    expect(setsError).toBeNull();

    await page.goto("/sport");
    await page.getByTestId("web-sport").getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: "Push", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/sport/trening/${plan!.id}$`));

    const workout = page.getByTestId("gym");
    await workout.getByLabel("Wyciskanie, seria 1, ciężar").fill("60");
    await workout.getByLabel("Wyciskanie, seria 1, powtórzenia").fill("8");
    await workout.getByRole("button", { name: "Zapisz trening" }).click();
    const saveDialog = page.getByRole("dialog", { name: "Zapisać trening?" });
    await saveDialog.getByRole("radio", { name: "7", exact: true }).click();
    await saveDialog.getByRole("button", { name: "Zapisz trening" }).click();
    await expect(page.getByTestId("gym-summary")).toBeVisible();

    const { data: sessions } = await admin
      .from("sport_sessions")
      .select("id, completed, draft, template_date")
      .eq("template_id", templateId);
    expect(sessions).toEqual([{ id: plan!.id, completed: true, draft: false, template_date: yesterday }]);
  });

  test("\"Usuń trening\" from the plan → the template occurrence disappears, also after a reload", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const tomorrow = shiftDate(warsawToday(), 1);
    const { id: templateId } = await seedTemplate(userId, {
      name: "Push",
      weekdays: [weekdayOf(tomorrow)],
      exercises: [{ name: "Wyciskanie", sets: 3, reps: "8" }],
    });

    await page.goto(`/sport?miesiac=${tomorrow.slice(0, 7)}`);
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    const plan = web.getByTestId("sport-calendar").getByRole("button", { name: `Push, ${dayLabel(tomorrow)}` });
    await plan.click();
    await page.getByRole("dialog", { name: "Push" }).getByRole("button", { name: "Edytuj" }).click();
    await page.getByRole("button", { name: "Usuń trening" }).click();
    await expect(plan).toBeHidden();

    // The deletion waits 6 s for "Cofnij", then it is saved and the occurrence does not come back after a reload
    await expect
      .poll(
        async () => {
          const { data } = await adminClient()
            .from("template_skips")
            .select("date")
            .eq("template_id", templateId);
          return (data ?? []).map((s) => s.date);
        },
        { timeout: 15_000 },
      )
      .toEqual([tomorrow]);
    await page.reload();
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(web.getByTestId("sport-calendar")).toBeVisible();
    await expect(plan).toBeHidden();
  });

  test("\"Nowy wpis\" in the calendar → a future run and gym workout open planning, and a past day opens an entry", async ({
    page,
  }, info) => {
    const userId = await createAccount(page, info.project.name);
    const week = `/kalendarz?widok=tydzien&data=${TUESDAY}`;
    await page.goto(week);

    await clickSlot(page, TUESDAY, 600);
    await page
      .getByRole("dialog", { name: "Nowy wpis" })
      .getByRole("link", { name: /Bieg/ })
      .click();
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    // A future time opens "Jaki bieg?" in planning at once, with the time of the slot
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await expect(dialog.getByRole("textbox", { name: "Od", exact: true })).toHaveValue("10:00");
    await dialog.getByRole("button", { name: "Anuluj" }).click();

    // A week forward and back from today: the first slot is always in the future, the second always past
    const gymFromSlot = async (day: string) => {
      await page.goto(`/kalendarz?widok=tydzien&data=${day}`);
      await clickSlot(page, day, 600);
      await page
        .getByRole("dialog", { name: "Nowy wpis" })
        .getByRole("link", { name: /Siłownia/ })
        .click();
    };
    await gymFromSlot(shiftDate(warsawToday(), 7));
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await expect(plan.getByRole("textbox", { name: "Od", exact: true })).toHaveValue("10:00");
    await expect(page).toHaveURL(/\/sport\?miesiac=/);
    const { count } = await adminClient()
      .from("sport_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    expect(count).toBe(0);

    await gymFromSlot(shiftDate(warsawToday(), -7));
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    await expect(
      page
        .getByTestId("gym")
        .getByRole("heading", { name: "Trening siłowy", level: 1 }),
    ).toBeVisible();
  });
});
