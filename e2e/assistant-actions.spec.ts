import type { Page } from "@playwright/test";

import { askAssistant, openAssistantAccount } from "./helpers/assistant";
import { shiftDate } from "./helpers/habits";
import { weekdayOf } from "./helpers/sport";
import { expect, test } from "./helpers/test";

// What the agent does in every module, on the real database: the model is replaced, the rest is the real code. After
// "Cofnij" every row of the account has to be as it was: here the triggers, cascades and unique indexes have their say.
type Action = [name: string, input: object];

test.describe("assistant: actions of the app", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");
  // A dozen actions, each carried out and undone: 60-90 s on a runner of GitHub
  test.describe.configure({ timeout: 180_000 });

  async function openAccount(page: Page, info: { project: { name: string } }) {
    const { admin, userId, snapshot, ...days } = await openAssistantAccount(page, info.project.name);
    // Carries the actions out, undoes them, and with `keep` brings them back for the next step
    const act = async (actions: Action[], { keep = false } = {}) => {
      const what = actions.map(([name]) => name).join(", ");
      await test.step(what, async () => {
        const before = await snapshot();
        const conversation = await admin.from("assistant_conversations").insert({ user_id: userId, title: what, sources: [] }).select("id").single();
        expect(conversation.error).toBeNull();
        await page.goto(`/rozmowy/${conversation.data!.id}`);
        await askAssistant(page, `[actions] ${JSON.stringify(actions.map(([action, input]) => ({ action, input })))}`);
        const [undo, apply] = [page.getByRole("button", { name: "Cofnij", exact: true }), page.getByRole("button", { name: /^(Zastosuj|Przenieś do Kosza)$/ })];
        await expect(undo.or(apply), what).toBeVisible({ timeout: 20_000 });
        if (await apply.isVisible()) await apply.click();
        await expect(undo, what).toBeVisible({ timeout: 20_000 });
        expect(await snapshot(), what).not.toEqual(before);
        await undo.click();
        await expect(page.getByText("cofnięte", { exact: true }), what).toBeVisible({ timeout: 20_000 });
        expect(await snapshot(), `${what}: after undoing`).toEqual(before);
        if (!keep) return;
        await page.getByRole("button", { name: "Przywróć zmianę" }).click();
        await expect(undo, what).toBeVisible({ timeout: 20_000 });
      });
    };
    const ref = async (table: string, column: string, value: string) => {
      const { data, error } = await admin.from(table).select("id").eq("user_id", userId).eq(column, value).limit(1).single();
      if (error) throw new Error(`${table} ${value}: ${error.message}`);
      return `#${data.id.slice(0, 8)}`;
    };
    return { act, ref, ...days };
  }

  test("sport and habits", async ({ page }, info) => {
    const { act, ref, today, tomorrow } = await openAccount(page, info);
    await act([["save_template", { name: "Klatka", weekdays: [weekdayOf(today), weekdayOf(tomorrow)], start: "00:05", exercises: [{ name: "Wyciskanie", sets: 3 }] }]], { keep: true });
    const template = await ref("workout_templates", "name", "Klatka");
    await act([["log_workout", { id: template, date: today, exercises: [{ name: "Dipy", sets: 4, reps: 8 }, { name: "Leg curl", sets: 4, reps: 8, kg: 50 }] }]], { keep: true });
    const workout = await ref("sport_sessions", "title", "Klatka");
    await act([["log_workout", { id: workout, date: today, exercises: [{ name: "Dipy", each: [{ reps: 10 }, { reps: 6 }] }] }]]);
    await act([["miss_workout", { id: template, date: tomorrow, reason: "tired" }]]);
    await act([["delete_workout", { id: template, date: tomorrow }]]);
    await act([["delete_workout", { id: workout, date: today }]]);
    await act([["save_template", { id: template, weekdays: [weekdayOf(today)], exercises: [{ name: "Przysiad", sets: 5 }, { name: "Wyciskanie", sets: 2 }] }]]);
    await act([["delete_template", { id: template }]]);

    await act([["save_habit", { name: "Rozciąganie", timesPerWeek: 3, goal: { amount: 10, unit: "min" } }]], { keep: true });
    const habit = await ref("habits", "name", "Rozciąganie");
    await act([["set_habit_day", { id: habit, amount: 5 }], ["save_night", { slept: "23:40", woke: "07:10", feeling: 4 }]], { keep: true });
    await act([["save_habit", { id: habit, name: "Joga", days: [1, 3], goal: "none" }]]);
    await act([["archive_habit", { id: habit }]]);
    await act([["delete_habit", { id: habit }]]);
  });

  test("the calendar", async ({ page }, info) => {
    const { act, ref, today, tomorrow, nextWeek } = await openAccount(page, info);
    await act([["new_block", { title: "Angielski", date: tomorrow, start: "19:00", minutes: 60, repeat: "daily", tasks: ["Słówka"] }]], { keep: true });
    const block = await ref("blocks", "title", "Angielski");
    await act([["add_block_tasks", { id: block, date: nextWeek, titles: ["Esej", "Czasowniki"] }]], { keep: true });
    await act([["edit_block_tasks", { tasks: [{ id: await ref("tasks", "title", "Esej"), title: "List", done: true }] }]]);
    await act([["edit_block", { id: block, date: shiftDate(tomorrow, 2), scope: "this", title: "Egzamin próbny" }]], { keep: true });
    await act([["edit_block", { id: block, date: shiftDate(tomorrow, 3), scope: "following", title: "Konwersacje", note: "online" }]]);
    await act([["edit_block", { id: block, date: tomorrow, scope: "all", start: "20:00" }]]);
    await act([["edit_block", { id: block, until: shiftDate(tomorrow, 4) }]]);
    await act([["delete_series", { id: block }]]);
    await act([["save_block_category", { name: "Języki" }]]);
    await act([["new_block", { title: "Poranek", date: today, start: "00:00", minutes: 15 }]], { keep: true });
    await act([["set_block_status", { id: await ref("blocks", "title", "Poranek"), date: today, status: "done" }]]);
  });

  test("projects", async ({ page }, info) => {
    const { act, ref, tomorrow, nextWeek } = await openAccount(page, info);
    await page.goto("/projekty");
    await act([["save_project", { name: "Remont", status: "wip", due: shiftDate(nextWeek, 30), series: { days: [1, 3, 5], start: "10:00" }, milestones: [{ name: "Płytki", to: nextWeek }], tasks: [{ title: "Pomiary", due: nextWeek }, { title: "Wycena" }] }]], { keep: true });
    const project = await ref("projects", "title", "Remont");
    await act([["add_tasks", { project, tasks: [{ title: "Lista" }, { title: "Farba" }] }]], { keep: true });
    const task = await ref("project_tasks", "title", "Pomiary");
    await act([["edit_task", { id: task, block: { date: tomorrow, start: "14:00", minutes: 60 } }]], { keep: true });
    await act([["edit_task", { id: task, status: "done" }]]);
    await act([["save_project", { id: project, series: { days: [2, 4], start: "12:00" }, loseTasks: true }]]);
    await act([["save_project", { id: project, status: "hold", loseTasks: true }]]);
    await act([["save_project", { id: project, status: "done", closeOpen: true, loseTasks: true }]]);
    await act([["delete_task", { id: task }]]);
    await act([["delete_project", { id: project, loseTasks: true }]]);
  });

  test("money and learning", async ({ page }, info) => {
    const { act, ref, today, nextWeek } = await openAccount(page, info);
    await page.goto("/pieniadze");
    // The bar and the page heading both have a level 1 heading
    await expect(page.getByRole("heading", { level: 1, name: /^Pieniądze/ })).toBeVisible();
    await act([["save_category", { name: "Zwierzaki", limit: 200 }]], { keep: true });
    await act([["save_transaction", { amount: 84.5, name: "Karma", category: "Zwierzaki", date: today }], ["save_transaction", { amount: 32, name: "Smycz", category: "Zwierzaki", date: today }]], { keep: true });
    await act([["save_transaction", { id: await ref("money_transactions", "description", "Karma"), amount: 90 }]]);
    await act([["delete_transaction", { ids: [await ref("money_transactions", "description", "Karma")] }]]);
    await act([["delete_category", { id: await ref("money_categories", "name", "Zwierzaki"), to: "Inne" }]]);
    await act([["save_subscription", { name: "Spotify", price: 23.99, next: nextWeek }]]);

    await act([["save_course", { title: "Statystyka", status: "active", lessons: ["Średnia", "Rozkłady", "Testy"], terms: [{ name: "Egzamin", date: nextWeek, start: "10:00" }] }]], { keep: true });
    const course = await ref("learn_courses", "title", "Statystyka");
    await act([["save_course", { id: course, done_lessons: 2 }]], { keep: true });
    await act([["delete_lesson", { course, number: 1 }]]);
    await act([["save_course", { id: course, blocks: { days: [2, 4], start: "18:00", minutes: 45 } }]]);
    await act([["delete_course", { id: course }]]);
    await act([["save_book", { title: "Lalka", pages: 680, page: 120 }]], { keep: true });
    await act([["save_book", { id: await ref("learn_books", "title", "Lalka"), status: "read", rating: 5 }]]);
  });

  test("travel and food", async ({ page }, info) => {
    const { act, ref, today, tomorrow } = await openAccount(page, info);
    await page.goto("/pieniadze");
    // The bar and the page heading both have a level 1 heading
    await expect(page.getByRole("heading", { level: 1, name: /^Pieniądze/ })).toBeVisible();
    // A series that the trip takes out of the plan, also on a day that has passed
    await act([["new_block", { title: "Trening języka", date: shiftDate(today, -3), start: "19:00", minutes: 60, repeat: "daily" }]], { keep: true });
    await act([["save_trip", { title: "Praga", country: "Czechy", start: today, end: shiftDate(today, 3), budget: 2000, template: "city", points: [{ title: "Zamek", date: tomorrow, start: "10:00", cost: 50 }], packing: [] }]], { keep: true });
    const trip = await ref("trips", "title", "Praga");
    await act([["save_booking", { trip, kind: "stay", title: "Hostel", date: today, price: 300, payment: "paid" }]], { keep: true });
    await act([["save_trip", { id: trip, start: tomorrow, end: shiftDate(today, 4) }]]);
    await act([["delete_booking", { id: await ref("trip_bookings", "title", "Hostel"), payments: "remove" }]]);
    await act([["delete_trip", { id: trip, payments: "remove" }]]);

    await page.goto("/odzywianie");
    await expect(page.getByRole("heading", { level: 1, name: /^Odżywianie/ })).toBeVisible();
    await act([["save_recipe", { name: "Omlet", meal: "br", ingredients: [{ food: "Jajko", grams: 180 }, { food: "Masło", grams: 10 }] }]], { keep: true });
    const recipe = await ref("food_recipes", "name", "Omlet");
    await act([["log_food", { meal: "br", foods: [{ food: "Omlet", portions: 1 }, { food: "Batonik", grams: 50, per100: { kcal: 480, protein: 8, fat: 24, carbs: 58 } }] }]], { keep: true });
    await act([["save_recipe", { id: recipe, ingredients: [{ food: "Jajko", grams: 120 }] }]]);
    await act([["delete_recipe", { id: recipe }]]);
  });
});
