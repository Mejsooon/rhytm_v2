import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { clickSlot, waitForSave, seedBlock, seedTask } from "./helpers/calendar";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/account";
import { shiftDate } from "./helpers/habits";
import { createNoonAccount, projectsSnapshot, pickDate, seedProjectBlock, seedProject } from "./helpers/projects";
import { trashRow, seedPage, seedTables, seedRows } from "./helpers/pages";

// Accounts have a time zone in the profile where it is 12:00–12:59 now (createNoonAccount), so 9:00 has always passed,
// 15:00 is always ahead, and midnight never falls during a test
const WEEKDAYS = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
// 1 = Monday … 7 = Sunday, as in the database
const weekdayNumber = (date: string) => new Date(date).getUTCDay() || 7;
const weekdayName = (date: string) => WEEKDAYS[new Date(date).getUTCDay()];

const readout = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
// The log is a block under its button beside the title; it opens when it has entries
async function projectLog(page: Page) {
  const button = page.getByRole("button", { name: /^Dziennik/ });
  await expect(button).toBeEnabled();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  return page.getByRole("dialog", { name: "Dziennik" }).getByRole("listitem");
}
const row = (page: Page, name: string) => page.getByRole("tabpanel").getByRole("row").filter({ hasText: name });

// Block title → how it was pinned to the project (null = no project)
async function loadPins(userId: string) {
  const { data, error } = await adminClient().from("blocks").select("title, project_blocks(origin)").eq("user_id", userId);
  if (error) throw error;
  // The link's key is the block id, so PostgREST returns a single object or null
  return Object.fromEntries(data.map((b) => [b.title, (b.project_blocks as unknown as { origin: string } | null)?.origin ?? null]));
}

type Block = {
  id: string;
  title: string;
  start_local: string;
  duration_min: number;
  recurrence: { byWeekday?: number[]; until?: string } | null;
  project_blocks: { project_id: string; origin: string } | null;
  tasks: { title: string; occurrence_date: string; project_task_id: string | null }[];
};
// Earliest first
async function loadBlocks(userId: string): Promise<Block[]> {
  const { data, error } = await adminClient()
    .from("blocks")
    .select("id, title, start_local, duration_min, recurrence, project_blocks(project_id, origin), tasks(title, occurrence_date, project_task_id)")
    .eq("user_id", userId)
    .order("start_local");
  if (error) throw error;
  return data as unknown as Block[];
}
const summary = (b: Block) => `${b.title} ${b.start_local} ${b.project_blocks?.origin ?? "bez projektu"}`;

// A project in progress with all kinds of blocks: fixed, for a task, added in the calendar and yesterday's one, which
// must stay
async function seedProjectWithBlocks(userId: string, title: string, today: string) {
  const tomorrow = shiftDate(today, 1);
  const due = shiftDate(today, 30);
  const project = await seedProject(userId, {
    title,
    start: shiftDate(today, -10),
    due,
    resumed: shiftDate(today, -10),
    series: { days: [weekdayNumber(tomorrow)], startMin: 600 },
    tasks: [{ title: "Rozdział pierwszy" }, { title: "Rozdział drugi" }],
  });
  await seedProjectBlock(userId, project.id, "project", { title, date: shiftDate(today, -1), startMin: 600 });
  await seedProjectBlock(userId, project.id, "series", { title, date: tomorrow, startMin: 600, durationMin: 180, recurrence: { freq: "custom", byWeekday: [weekdayNumber(tomorrow)], until: due } });
  await seedProjectBlock(userId, project.id, "project", { title, date: tomorrow, startMin: 900 }, { id: project.tasks["Rozdział pierwszy"], title: "Rozdział pierwszy" });
  await seedProjectBlock(userId, project.id, "calendar", { title: "Promotor", date: shiftDate(today, 2), startMin: 720 });
  // The past one and the one from the calendar stay after leaving "W toku"
  const remaining = [`${title} ${shiftDate(today, -1)}T10:00:00 project`, `Promotor ${shiftDate(today, 2)}T12:00:00 calendar`];
  return { ...project, tomorrow, due, remaining };
}

test.describe("Projects", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("new project with milestones and a fixed block: a series in the calendar, and changing the due date and time does not lose a task written into a block", async ({ page }, info) => {
    test.slow();
    const { today } = await createNoonAccount(page, info.project.name);
    const tomorrow = shiftDate(today, 1);
    const weekLater = shiftDate(tomorrow, 7);

    await page.goto("/projekty");
    await page.getByRole("button", { name: "Dodaj projekt", exact: true }).first().click();
    // Added in three steps; the title of the dialog changes with them
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa projektu").fill("Sieci");
    await dialog.getByRole("radio", { name: "W toku" }).click();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await pickDate(page, dialog.getByRole("button", { name: /^Termin projektu: / }), shiftDate(today, 20), today);
    await dialog.getByLabel("Kamień 1 — nazwa").fill("Topologia");
    await pickDate(page, dialog.getByRole("button", { name: /^Kamień 1 — data: / }), shiftDate(today, 7), today);
    await dialog.getByRole("button", { name: "Dodaj kamień" }).click();
    await dialog.getByLabel("Kamień 2 — nazwa").fill("Raport");
    await pickDate(page, dialog.getByRole("button", { name: /^Kamień 2 — data: / }), shiftDate(today, 14), today);
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("switch", { name: "Zaplanuj bloki w Kalendarzu" }).click();
    // The hint comes from the server; only after it pick our own time: tomorrow at 10:00, a 3 h plan is one block
    await expect(dialog.getByText(/termin wolny/)).toBeVisible();
    const days = dialog.getByRole("toolbar", { name: "Dni tygodnia" });
    for (const name of WEEKDAYS) {
      const day = days.getByRole("button", { name, exact: true });
      if (((await day.getAttribute("aria-pressed")) === "true") !== (name === weekdayName(tomorrow))) await day.click();
    }
    await dialog.getByLabel("Godzina bloków").fill("10:00");
    await dialog.getByRole("button", { name: "Dodaj projekt", exact: true }).click();
    await expect(toast(page, "Dodano „Sieci” · 2 kamienie · bloki: ")).toBeVisible();
    await expect(dialog).toBeHidden();

    await row(page, "Sieci").getByRole("link", { name: /^Sieci/ }).click();
    await expect(page).toHaveURL(/\/projekty\/[0-9a-f-]{36}$/);
    const address = page.url();
    for (const name of ["Topologia", "Raport"]) await expect(page.getByRole("button", { name: `Filtruj zadania: ${name}`, exact: true })).toBeVisible();

    // A custom task goes into the block a week later
    const block = (times: string) => page.getByRole("button", { name: new RegExp(`^Sieci, ${weekdayName(tomorrow)} ${times}.*cykliczny$`, "i") });
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    const task = popover.getByRole("checkbox", { name: "Kupić kabel" });
    await page.goto(`/kalendarz?widok=dzien&data=${tomorrow}`);
    await expect(block("10:00–13:00")).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${weekLater}`);
    await block("10:00–13:00").click();
    await expect(popover.getByRole("link", { name: "Projekt: Sieci" })).toHaveAttribute("href", new URL(address).pathname);
    const taskAdded = waitForSave(page);
    await popover.getByLabel("Nowe zadanie").fill("Kupić kabel");
    await popover.getByLabel("Nowe zadanie").press("Enter");
    await taskAdded;
    await expect(task).toBeEnabled();

    // Due date a week later: the series gets longer, the task stays
    const editDialog = page.getByRole("dialog", { name: "Edytuj projekt" });
    const openEditDialog = async () => {
      await page.goto(address);
      await page.getByRole("button", { name: "Edytuj", exact: true }).click();
      await expect(editDialog.getByText(/termin wolny/)).toBeVisible();
    };
    await openEditDialog();
    await pickDate(page, editDialog.getByRole("button", { name: /^Termin projektu: / }), shiftDate(today, 27), today);
    await editDialog.getByRole("button", { name: "Zapisz projekt" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(editDialog).toBeHidden();
    await page.goto(`/kalendarz?widok=dzien&data=${weekLater}`);
    await block("10:00–13:00").click();
    await expect(task).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${shiftDate(tomorrow, 21)}`);
    await expect(block("10:00–13:00")).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${shiftDate(tomorrow, 28)}`);
    await expect(page.locator("#tresc").getByTestId(`column-${shiftDate(tomorrow, 28)}`)).toBeVisible();
    await expect(block("10:00–13:00")).toHaveCount(0);

    // Another time creates a new series, which takes the task over
    await openEditDialog();
    await editDialog.getByLabel("Godzina bloków").fill("15:00");
    await editDialog.getByRole("button", { name: "Zapisz projekt" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(editDialog).toBeHidden();
    await page.goto(`/kalendarz?widok=dzien&data=${weekLater}`);
    await block("15:00–18:00").click();
    await expect(task).toBeVisible();
    await expect(block("10:00–13:00")).toHaveCount(0);
  });

  test("\"Dodaj z projektu\" in the block popover: a task moves from another block, \"Cofnij\" gives it back, and checking it shows in the project and on Today", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const tomorrow = shiftDate(today, 1);
    const { id, tasks } = await seedProject(userId, { title: "Sieci", start: today, due: shiftDate(today, 20), resumed: today, tasks: [{ title: "Topologia" }, { title: "Raport" }] });
    await seedProjectBlock(userId, id, "calendar", { title: "Laboratorium", date: today, startMin: 900 });
    await seedProjectBlock(userId, id, "calendar", { title: "Konsultacje", date: tomorrow, startMin: 900 }, { id: tasks["Topologia"], title: "Topologia" });
    const taskLocations = async () => (await loadBlocks(userId)).flatMap((b) => b.tasks.map((t) => `${b.title}: ${t.title}`)).sort();

    await page.goto(`/kalendarz?widok=dzien&data=${today}`);
    await page.getByRole("button", { name: /^Laboratorium/ }).click();
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await popover.getByRole("button", { name: "Dodaj z projektu" }).click();
    await expect(popover.getByRole("checkbox", { name: /^Topologia/ })).toContainText("teraz");
    await popover.getByRole("checkbox", { name: /^Topologia/ }).click();
    await popover.getByRole("checkbox", { name: /^Raport/ }).click();
    await popover.getByRole("button", { name: "Dodaj 2 zadania" }).click();
    const pinnedToast = toast(page, "Przypięto 2 zadania do „Laboratorium” · z innego bloku: 1");
    await expect(pinnedToast).toBeVisible();
    expect(await taskLocations()).toEqual(["Laboratorium: Raport", "Laboratorium: Topologia"]);
    await expect(popover.getByText("z projektu", { exact: true })).toHaveCount(2);

    await pinnedToast.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(taskLocations).toEqual(["Konsultacje: Topologia"]);

    // Once more, this time with one task checked in the popover
    await page.goto(`/kalendarz?widok=dzien&data=${today}`);
    await page.getByRole("button", { name: /^Laboratorium/ }).click();
    await popover.getByRole("button", { name: "Dodaj z projektu" }).click();
    await popover.getByRole("checkbox", { name: /^Raport/ }).click();
    await popover.getByRole("button", { name: "Dodaj 1 zadanie" }).click();
    await expect(toast(page, "Przypięto 1 zadanie do „Laboratorium”")).toBeVisible();
    const task = popover.getByRole("checkbox", { name: /^Raport/ });
    await expect(task).toBeEnabled();
    await task.click();
    await expect
      .poll(async () => (await adminClient().from("project_tasks").select("status").eq("id", tasks["Raport"]).single()).data?.status)
      .toBe("done");

    await page.goto("/dzis");
    const plan = page.getByTestId("web-today").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await plan.getByRole("button", { name: /^Laboratorium/ }).click();
    await expect(plan.getByRole("button", { name: "Odznacz: Raport", exact: true })).toBeVisible();
    await expect(plan.getByRole("link", { name: "Sieci", exact: true })).toHaveAttribute("href", `/projekty/${id}`);
  });

  test("a task with a block today, checked on Today, is done in the project, and \"Cofnij\" in the project unchecks it on Today", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { id } = await seedProject(userId, { title: "Bazy danych", start: today, due: shiftDate(today, 20), resumed: today });

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Dodaj zadanie", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa zadania").fill("Schemat bazy");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" }).click();
    await pickDate(page, dialog.getByRole("button", { name: /^Dzień bloku: / }), today, today);
    await dialog.getByLabel("Początek bloku").fill("15:00");
    await dialog.getByLabel("Koniec bloku").fill("16:00");
    await dialog.getByRole("button", { name: "Dodaj zadanie", exact: true }).click();
    await expect(toast(page, "Dodano „Schemat bazy” · 1 zadanie · blok dziś 15:00–16:00")).toBeVisible();

    // Today in a second tab: the toast with "Cofnij" stays in the first one
    const todayPage = await page.context().newPage();
    const plan = todayPage.getByTestId("web-today").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    const toggleOnToday = async (state: "Odhacz" | "Odznacz") => {
      await todayPage.goto("/dzis");
      await plan.getByRole("button", { name: /^Bazy danych/ }).click();
      await expect(plan.getByRole("button", { name: `${state}: Schemat bazy`, exact: true })).toBeVisible();
    };
    await toggleOnToday("Odhacz");
    const checked = waitForSave(todayPage);
    await plan.getByRole("button", { name: "Odhacz: Schemat bazy", exact: true }).click();
    await checked;

    const column = (name: string) => page.getByRole("region", { name, exact: true }).getByRole("article", { name: "Schemat bazy", exact: true });
    const checkbox = page.getByRole("checkbox", { name: "Zrobione: Schemat bazy", exact: true });
    await page.reload();
    await expect(column("Zrobione")).toBeVisible();
    await expect((await projectLog(page)).filter({ hasText: "zrobione: Schemat bazy" })).toHaveCount(1);

    await checkbox.click();
    await expect(toast(page, "„Schemat bazy” → Do zrobienia")).toBeVisible();
    await expect(column("Do zrobienia")).toBeVisible();
    await toggleOnToday("Odhacz");
    await checkbox.click();
    const doneToast = toast(page, "Wszystkie zadania zrobione · 1/1");
    await expect(doneToast).toBeVisible();
    // The mouse over the toast stops its clock, so "Cofnij" waits for Today
    await doneToast.hover();
    await toggleOnToday("Odznacz");
    const undone = waitForSave(page);
    await doneToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    await expect(column("Do zrobienia")).toBeVisible();
    await toggleOnToday("Odhacz");
    // "Cofnij" takes its own entry away too: the check from Today and the uncheck in the project remain
    await expect((await projectLog(page)).filter({ hasText: "zrobione: Schemat bazy" })).toHaveCount(1);
    await expect((await projectLog(page)).filter({ hasText: "do zrobienia: Schemat bazy" })).toHaveCount(1);
  });

  test("a block added in the calendar with a project and marked \"Zrobione\" raises \"Czas w tygodniu\"", async ({ page }, info) => {
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { id } = await seedProject(userId, { title: "Strona koła", resumed: today });
    await page.goto("/projekty");
    await expect(row(page, "Strona koła")).toContainText("0:00 /");

    await page.goto(`/kalendarz?widok=dzien&data=${today}`);
    await clickSlot(page, today, 540);
    await page.getByRole("dialog", { name: "Nowy wpis" }).getByRole("button", { name: /^Blok/ }).click();
    const dialog = page.getByRole("dialog", { name: "Nowy blok" });
    await dialog.getByLabel("Tytuł").fill("Makieta strony");
    await dialog.getByRole("combobox", { name: "Projekt: Bez projektu" }).click();
    await page.getByRole("option", { name: /^Strona koła/ }).click();
    await expect(dialog.getByRole("combobox", { name: "Projekt: Strona koła" })).toBeVisible();
    const added = waitForSave(page);
    await dialog.getByRole("button", { name: "Dodaj blok" }).click();
    await added;
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: /^Makieta strony, .* 09:00–10:00/ }).click();
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(popover.getByRole("link", { name: "Projekt: Strona koła" })).toBeVisible();
    const doneSaved = waitForSave(page);
    await popover.getByRole("button", { name: "Zrobione", exact: true }).click();
    await doneSaved;

    await page.goto("/projekty");
    await expect(row(page, "Strona koła")).toContainText("1:00 /");
    await page.goto(`/projekty/${id}`);
    await expect(readout(page, "Czas w tym tygodniu")).toContainText("1:00");
    await page.getByRole("button", { name: /^Czas i bloki/ }).click();
    await expect(page.getByRole("dialog", { name: "Czas i bloki" })).toContainText("Makieta strony");
  });

  test("\"Zakończ projekt\" with an open task and a pinned block: a question, \"Oddany · 1/2\", and \"Cofnij\" gives back the project and the block", async ({ page }, info) => {
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const tomorrow = shiftDate(today, 1);
    const { id } = await seedProject(userId, {
      title: "Portfolio",
      start: shiftDate(today, -10),
      due: shiftDate(today, 20),
      resumed: today,
      tasks: [{ title: "Układ strony", doneOn: today }, { title: "Teksty" }],
    });
    const consultationId = await seedBlock(userId, { title: "Konsultacje", date: tomorrow, startMin: 600 });
    const { error } = await adminClient().from("project_blocks").insert({ block_id: consultationId, user_id: userId, project_id: id, origin: "calendar" });
    expect(error).toBeNull();

    await page.goto("/projekty");
    await page.getByRole("button", { name: "Akcje: Portfolio", exact: true }).click();
    await page.getByRole("menuitem", { name: "Zakończ projekt" }).click();
    const dialog = page.getByRole("dialog", { name: "Zakończyć „Portfolio”?" });
    await expect(dialog).toContainText("Zostało 1 otwarte zadanie z 2.");
    await expect(dialog.getByRole("radiogroup", { name: "Otwarte zadania" }).getByRole("radio").first()).toBeChecked();
    await dialog.getByRole("radiogroup", { name: "1 blok dodany w Kalendarzu" }).getByRole("radio").last().click();
    await dialog.getByRole("button", { name: "Zakończ projekt" }).click();
    const finishedToast = toast(page, "Zakończono „Portfolio” · 1/2 · pominięto 1 · usunięto 1 blok");
    await expect(finishedToast).toBeVisible();
    // The toast's clock stands still while the mouse is over it, so change the tab with the keyboard
    await finishedToast.hover();
    await page.getByRole("tab", { name: /^Zrobione/ }).press("Enter");
    await expect(row(page, "Portfolio")).toContainText("Oddany · 1/2");
    expect(await loadPins(userId)).toEqual({});

    const undone = waitForSave(page);
    await finishedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    await page.getByRole("tab", { name: /^Aktywne/ }).click();
    await expect(row(page, "Portfolio")).toContainText("1/2");
    await expect(row(page, "Portfolio")).not.toContainText("Oddany");
    expect(await loadPins(userId)).toEqual({ Konsultacje: "calendar" });
    await page.goto(`/kalendarz?widok=dzien&data=${tomorrow}`);
    await page.getByRole("button", { name: /^Konsultacje, / }).click();
    await expect(page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("link", { name: "Projekt: Portfolio" })).toBeVisible();
  });

  test("former Projects table: statuses, a custom area and a row from the trash are in the module once, and the old address leads to it", async ({ page }, info) => {
    const admin = adminClient();
    const email = uniqueEmail(info.project.name);
    const password = randomPassword();
    const userId = await createConfirmedUser(email, password);

    // Before the first visit: a page from the template with a custom area "Hobby" and five rows, the last one in the
    // trash
    const formerPageId = await seedPage(userId, "projects", "Projekty");
    await seedTables(userId, formerPageId, "projects");
    const { data: field, error: fieldError } = await admin.from("page_fields").select("id, config").eq("user_id", userId).eq("name", "Obszar").single();
    if (fieldError) throw fieldError;
    const { error: optionError } = await admin
      .from("page_fields")
      .update({ config: { ...field.config, options: [...field.config.options, { id: crypto.randomUUID(), label: "Hobby", color: "#525252" }] } })
      .eq("id", field.id);
    expect(optionError).toBeNull();
    await seedRows(userId, formerPageId, [
      { Nazwa: "Robot", Status: "W toku", Obszar: "Hobby", Termin: "2030-05-10", Repo: "https://github.com/rhytm/robot" },
      { Nazwa: "Praca zaliczeniowa", Status: "Do zrobienia", Obszar: "Studia" },
      { Nazwa: "Sklep", Status: "Wstrzymane", Obszar: "Klient" },
      { Nazwa: "Wizytówka", Status: "Zrobione", Obszar: "Praca" },
      { Nazwa: "Stary blog", Status: "W toku" },
    ]);
    const { error: trashError } = await admin.from("page_rows").update({ deleted_at: new Date().toISOString() }).eq("user_id", userId).eq("position", 4);
    expect(trashError).toBeNull();
    const inDatabase = async () => {
      const { data, error } = await admin.from("projects").select("title, status, deleted_at, project_areas(name)").eq("user_id", userId);
      if (error) throw error;
      return data.map((p) => `${p.title}: ${p.status}, ${(p.project_areas as unknown as { name: string }).name}${p.deleted_at ? " (Kosz)" : ""}`).sort();
    };
    const migrated = ["Praca zaliczeniowa: plan, Studia", "Robot: wip, Hobby", "Sklep: hold, Klient", "Stary blog: wip, Własne (Kosz)", "Wizytówka: done, Praca"];

    await logInViaForm(page, email, password);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/projekty");
    for (const [tab, name] of [["Aktywne", "Robot"], ["Planowane", "Praca zaliczeniowa"], ["Wstrzymane", "Sklep"], ["Zrobione", "Wizytówka"]]) {
      await page.getByRole("tab", { name: new RegExp(`^${tab}\\s*1$`) }).click();
      await expect(row(page, name)).toHaveCount(1);
    }
    await expect(page.getByRole("radio", { name: /^Hobby\s*1$/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Stary blog")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: /^Projekty\s*4$/ })).toBeVisible();
    expect(await inDatabase()).toEqual(migrated);

    await page.getByRole("tab", { name: /^Aktywne/ }).click();
    await row(page, "Robot").getByRole("link", { name: /^Robot/ }).click();
    await expect(readout(page, "Termin")).toContainText("10.05");
    await expect(page.getByRole("link", { name: "https://github.com/rhytm/robot" })).toHaveAttribute("href", "https://github.com/rhytm/robot");

    // Later visits do not copy again, and the former address leads to the module
    await page.goto(`/strony/${formerPageId}`);
    await expect(page).toHaveURL(/\/projekty$/);
    expect(await inDatabase()).toEqual(migrated);

    // The same project is also a row of the former page in the trash, but the list shows it once
    await page.goto("/ustawienia/kosz");
    const trashItem = trashRow(page, "Stary blog");
    await expect(trashItem).toHaveCount(1);
    await expect(trashItem).toContainText("Projekt · Własne");
    const saved = waitForSave(page);
    await trashItem.getByRole("button", { name: /^Przywróć/ }).click();
    await saved;
    await page.goto("/projekty");
    await expect(row(page, "Stary blog")).toHaveCount(1);
  });

  test("a project task moved on Today (\"Zakończ\" → \"Przenieś na jutro\") and undone can still be checked in the project", async ({ page }, info) => {
    const { userId, today, categoryId } = await createNoonAccount(page, info.project.name);
    const tomorrow = shiftDate(today, 1);
    const { id, tasks } = await seedProject(userId, { title: "Aplikacja", resumed: today, tasks: [{ title: "Ekran logowania" }, { title: "Testy" }] });
    // A running block with a project task (the task itself pins it) and tomorrow's block of the same category, without
    // a project
    const runningId = await seedBlock(userId, { title: "Kodowanie", date: today, startMin: 690, durationMin: 180, categoryId });
    await seedBlock(userId, { title: "Sprint", date: tomorrow, startMin: 600, categoryId });
    const { error } = await adminClient()
      .from("tasks")
      .insert({ user_id: userId, title: "Ekran logowania", block_id: runningId, occurrence_date: today, due_date: today, project_task_id: tasks["Ekran logowania"] });
    expect(error).toBeNull();
    const taskLocations = async () => {
      const { data } = await adminClient().from("tasks").select("occurrence_date, project_task_id").eq("user_id", userId);
      return data;
    };

    await page.goto("/dzis");
    const plan = page.getByTestId("web-today").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await plan.getByRole("button", { name: "Zakończ", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Zakończyć „Kodowanie”?" });
    await expect(dialog.getByRole("radio", { name: /^Przenieś na jutro/ })).toBeChecked();
    await dialog.getByRole("button", { name: "Zakończ blok" }).click();
    const finishedToast = toast(page, "Kodowanie · częściowo zrobiony · 1 zadanie → jutro");
    await expect(finishedToast).toBeVisible();
    await finishedToast.hover();
    expect(await taskLocations()).toEqual([{ occurrence_date: tomorrow, project_task_id: tasks["Ekran logowania"] }]);
    expect(await loadPins(userId)).toEqual({ Kodowanie: "calendar", Sprint: "calendar" });

    await finishedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect.poll(taskLocations).toEqual([{ occurrence_date: today, project_task_id: tasks["Ekran logowania"] }]);
    await expect.poll(() => loadPins(userId)).toEqual({ Kodowanie: "calendar", Sprint: null });

    await page.reload();
    const saved = waitForSave(page);
    await plan.getByRole("button", { name: "Odhacz: Ekran logowania", exact: true }).click();
    await saved;
    await page.goto(`/projekty/${id}`);
    await expect(page.getByRole("region", { name: "Zrobione", exact: true }).getByRole("article", { name: "Ekran logowania", exact: true })).toBeVisible();
    await expect(readout(page, "Zrobione zadania")).toContainText("1 z 2");
  });

  test("trash and Ctrl K: a deleted task comes back from the trash, the project and the task are in the search", async ({ page }, info) => {
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { id } = await seedProject(userId, { title: "Inżynierka", resumed: today, tasks: [{ title: "Wstęp teoretyczny", due: shiftDate(today, 3) }, { title: "Bibliografia" }] });

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Akcje: Bibliografia", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń zadanie" }).click();
    await expect(toast(page, "Usunięto zadanie „Bibliografia”")).toBeVisible();
    await page.goto("/ustawienia/kosz");
    const trashItem = trashRow(page, "Bibliografia");
    await expect(trashItem).toContainText("Zadanie · Projekt · Inżynierka");
    const saved = waitForSave(page);
    await trashItem.getByRole("button", { name: /^Przywróć/ }).click();
    await saved;
    await page.reload();
    await expect(page.getByRole("main").getByText("Nic tu nie leży")).toBeVisible();

    // A shortcut pressed before hydration is lost, so repeat it until it works
    const searchDialog = page.getByRole("dialog", { name: "Szukaj" });
    const options = searchDialog.getByRole("listbox", { name: "Wyniki" }).getByRole("option");
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(searchDialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    // Empty field: the project in progress and its tasks
    await expect(options.filter({ hasText: "Własne · W toku" })).toContainText("Inżynierka");
    await expect(options.filter({ hasText: "zadanie · Inżynierka" })).toHaveCount(2);
    await searchDialog.getByRole("combobox").fill("inżyn");
    await expect(options.filter({ hasText: "zadanie · Inżynierka" })).toHaveCount(0);
    await expect(options.filter({ hasText: "Własne · W toku" })).toContainText("Inżynierka");
    await searchDialog.getByRole("combobox").fill("wstęp");
    await options.filter({ hasText: "Wstęp teoretyczny" }).filter({ hasText: "zadanie · Inżynierka" }).click();
    await expect(page).toHaveURL(new RegExp(`/projekty/${id}\\?zadanie=`));
    await expect(page.getByRole("dialog", { name: "Zadanie" }).getByLabel("Nazwa zadania")).toHaveValue("Wstęp teoretyczny");
  });

  test("pausing frees the fixed block and the task block and leaves the calendar block; \"Cofnij\" gives everything back, \"Wznów\" creates one series", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { tomorrow, due, remaining } = await seedProjectWithBlocks(userId, "Magisterka", today);
    const before = await projectsSnapshot(userId);
    await page.goto("/projekty");
    const pausedToast = toast(page, "Wstrzymano „Magisterka” · usunięto 1 blok i stały blok · został 1 blok");
    const pause = async () => {
      await page.getByRole("button", { name: "Akcje: Magisterka", exact: true }).click();
      await page.getByRole("menuitem", { name: "Wstrzymaj" }).click();
      const dialog = page.getByRole("dialog", { name: "Wstrzymać „Magisterka”?" });
      await expect(dialog.getByRole("radiogroup", { name: "1 blok dodany w Kalendarzu" }).getByRole("radio", { name: /^Zostaw/ })).toBeChecked();
      await dialog.getByRole("button", { name: "Wstrzymaj projekt" }).click();
      await expect(pausedToast).toBeVisible();
      expect((await loadBlocks(userId)).map(summary)).toEqual(remaining);
    };

    await pause();
    const undone = waitForSave(page);
    await pausedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    expect(await projectsSnapshot(userId)).toEqual(before);
    await expect(pausedToast).toHaveCount(0);

    await expect(row(page, "Magisterka")).toHaveCount(1);
    await pause();
    await page.getByRole("tab", { name: /^Wstrzymane\s*1$/ }).click();
    await page.getByRole("button", { name: "Akcje: Magisterka", exact: true }).click();
    await page.getByRole("menuitem", { name: "Wznów" }).click();
    await expect(toast(page, "Wznowiono „Magisterka” · bloki: ")).toBeVisible();
    const after = await loadBlocks(userId);
    expect(after.map(summary)).toEqual([remaining[0], `Magisterka ${tomorrow}T10:00:00 series`, remaining[1]]);
    expect(after[1]).toMatchObject({ duration_min: 180, recurrence: { byWeekday: [weekdayNumber(tomorrow)], until: due } });
    await page.goto(`/kalendarz?widok=dzien&data=${tomorrow}`);
    await expect(page.getByRole("button", { name: /^Magisterka, .* 10:00–13:00.*cykliczny$/ })).toHaveCount(1);
  });

  test("deleting a project: \"Cofnij\" gives back blocks with their links, the trash gives back the project without them, and \"Usuń na zawsze\" leaves a block without a project", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const blog = await seedProjectWithBlocks(userId, "Blog", today);
    const shop = await seedProject(userId, { title: "Sklep", tasks: [{ title: "Regulamin" }] });
    await seedProjectBlock(userId, shop.id, "calendar", { title: "Dostawa", date: shiftDate(today, 3), startMin: 600 }, { id: shop.tasks.Regulamin, title: "Regulamin" });
    const delivery = (origin: string) => `Dostawa ${shiftDate(today, 3)}T10:00:00 ${origin}`;
    const before = await projectsSnapshot(userId);

    await page.goto("/projekty");
    const remove = async (name: string) => {
      await page.getByRole("button", { name: `Akcje: ${name}`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Usuń projekt" }).click();
      const dialog = page.getByRole("dialog", { name: `Usunąć „${name}”?` });
      await expect(dialog.getByRole("radio", { name: /^Zostaw/ })).toBeChecked();
      await dialog.getByRole("button", { name: "Usuń projekt" }).click();
      await expect(toast(page, `Usunięto „${name}”`)).toBeVisible();
    };
    await remove("Blog");
    const deletedToast = toast(page, "Usunięto „Blog” · usunięto 1 blok i stały blok · został 1 blok bez projektu");
    await expect(deletedToast).toBeVisible();
    const undone = waitForSave(page);
    await deletedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    expect(await projectsSnapshot(userId)).toEqual(before);
    await expect(deletedToast).toHaveCount(0);
    await expect(row(page, "Blog")).toHaveCount(1);

    await remove("Blog");
    await remove("Sklep");
    await expect(page.getByRole("button", { name: /^Akcje: / })).toHaveCount(0);
    // The block that stayed does not show a project from the trash
    await page.goto(`/kalendarz?widok=dzien&data=${shiftDate(today, 2)}`);
    await page.getByRole("button", { name: /^Promotor, / }).click();
    const popover = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(popover.getByRole("heading", { name: "Promotor" })).toBeVisible();
    await expect(popover.getByRole("link", { name: /^Projekt: / })).toHaveCount(0);

    await page.goto("/ustawienia/kosz");
    await trashRow(page, "Blog").getByRole("button", { name: /^Przywróć/ }).click();
    await expect(toast(page, "Przywrócono „Blog” do modułu Projekty")).toBeVisible();
    await page.getByRole("button", { name: "Usuń na zawsze: Sklep", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Usuń na zawsze" }).click();
    await expect(toast(page, "Usunięto na zawsze: „Sklep”")).toBeVisible();

    const after = await loadBlocks(userId);
    expect(after.map(summary)).toEqual([...blog.remaining, delivery("bez projektu")]);
    expect(after[2].tasks).toEqual([{ title: "Regulamin", occurrence_date: shiftDate(today, 3), project_task_id: null }]);
    const { data: projects } = await adminClient().from("projects").select("title, status, resumed_on, deleted_at, project_tasks(title)").eq("user_id", userId);
    expect(projects).toEqual([{ title: "Blog", status: "wip", resumed_on: today, deleted_at: null, project_tasks: expect.arrayContaining([{ title: "Rozdział pierwszy" }, { title: "Rozdział drugi" }]) }]);
    await page.goto("/projekty");
    await expect(row(page, "Blog")).toContainText("0/2");
  });

  test("\"Wymaga uwagi\": free times from the calendar, \"Dodaj 2 bloki\" and blocks with tasks on their lists", async ({ page }, info) => {
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const tomorrow = shiftDate(today, 1);
    const dayAfterTomorrow = shiftDate(today, 2);
    // One task in 14 days and two open ones for 5 days: at risk
    const { id, tasks } = await seedProject(userId, {
      title: "Raport",
      start: shiftDate(today, -20),
      due: shiftDate(today, 5),
      resumed: shiftDate(today, -20),
      tasks: [{ title: "Plan", doneOn: shiftDate(today, -10) }, { title: "Wnioski", due: shiftDate(today, 4) }, { title: "Analiza", due: shiftDate(today, 2) }],
    });
    // Tomorrow 17:00–19:00 is taken, so the first free time is 10:00
    await seedBlock(userId, { title: "Angielski", date: tomorrow, startMin: 1020, durationMin: 120 });

    await page.goto("/projekty");
    await page.getByRole("button", { name: /^Wymaga uwagi/ }).click();
    const attention = page.getByRole("dialog", { name: "Wymaga uwagi" });
    await expect(attention).toContainText("Brakuje 2 zadań");
    await attention.getByRole("button", { name: "Zaplanuj w Kalendarzu" }).click();
    const suggestions = attention.getByRole("list", { name: "Proponowane wolne terminy" }).getByRole("listitem");
    await expect(suggestions).toHaveCount(2);
    await expect(suggestions.nth(0)).toContainText("10:00–12:00");
    await expect(suggestions.nth(1)).toContainText("17:00–19:00");
    await attention.getByRole("button", { name: "Dodaj 2 bloki" }).click();
    await expect(toast(page, "Dodano 2 bloki „Raport”: ")).toBeVisible();
    await expect(attention).toContainText("2 bloki w Kalendarzu");

    // The task with the closer due date goes first
    const inCalendar = (await loadBlocks(userId)).filter((b) => b.project_blocks);
    expect(inCalendar.map((b) => ({ start: b.start_local, min: b.duration_min, ...b.project_blocks, tasks: b.tasks }))).toEqual([
      { start: `${tomorrow}T10:00:00`, min: 120, project_id: id, origin: "project", tasks: [{ title: "Analiza", occurrence_date: tomorrow, project_task_id: tasks.Analiza }] },
      { start: `${dayAfterTomorrow}T17:00:00`, min: 120, project_id: id, origin: "project", tasks: [{ title: "Wnioski", occurrence_date: dayAfterTomorrow, project_task_id: tasks.Wnioski }] },
    ]);
    await page.goto(`/kalendarz?widok=dzien&data=${tomorrow}`);
    await page.getByRole("button", { name: /^Raport, .* 10:00–12:00/ }).click();
    await expect(page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("checkbox", { name: "Analiza" })).toBeVisible();
  });

  test("task dialog: a block added, moved without creating a second one, untouched when only the note changes, and removed", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { id, tasks } = await seedProject(userId, { title: "Kurs SQL", tasks: [{ title: "Lekcja o indeksach" }] });
    const day = shiftDate(today, 3);
    const dialog = page.getByRole("dialog", { name: "Zadanie", exact: true });
    const toggle = dialog.getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" });
    const openTask = async () => {
      await page.goto(`/projekty/${id}`);
      await page.getByRole("article").getByRole("button", { name: "Lekcja o indeksach", exact: true }).click();
      await expect(dialog).toBeVisible();
    };
    const save = async (message: string | RegExp) => {
      await dialog.getByRole("button", { name: "Zapisz", exact: true }).click();
      await expect(toast(page, message)).toBeVisible();
      await expect(dialog).toBeHidden();
    };

    await openTask();
    await toggle.click();
    await dialog.getByLabel("Początek bloku").fill("08:00");
    await dialog.getByLabel("Koniec bloku").fill("09:00");
    await save(/Zapisano „Lekcja o indeksach” · blok /);
    const [addedBlock, ...others] = await loadBlocks(userId);
    expect(others).toEqual([]);
    const expectedBlock = (date: string, start: string, duration_min: number) => ({
      ...addedBlock,
      start_local: `${date}T${start}`,
      duration_min,
      project_blocks: { project_id: id, origin: "project" },
      tasks: [{ title: "Lekcja o indeksach", occurrence_date: date, project_task_id: tasks["Lekcja o indeksach"] }],
    });
    expect(addedBlock).toEqual(expectedBlock(shiftDate(today, 2), "08:00:00", 60));

    // Another day and time: the same block
    await openTask();
    await expect(toggle).toBeChecked();
    await pickDate(page, dialog.getByRole("button", { name: /^Dzień bloku: / }), day, today);
    await dialog.getByLabel("Początek bloku").fill("10:00");
    await dialog.getByLabel("Koniec bloku").fill("11:30");
    await save(/Zapisano „Lekcja o indeksach” · blok /);
    expect(await loadBlocks(userId)).toEqual([expectedBlock(day, "10:00:00", 90)]);

    // The block moves in the calendar while the dialog is open: saving only the note does not touch it
    await openTask();
    const calendarPage = await page.context().newPage();
    await calendarPage.goto(`/kalendarz?widok=dzien&data=${day}`);
    await calendarPage.getByRole("button", { name: /^Kurs SQL, .* 10:00–11:30/ }).click();
    await calendarPage.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("button", { name: "Edytuj" }).click();
    const blockDialog = calendarPage.getByRole("dialog", { name: "Edytuj blok" });
    await blockDialog.getByRole("button", { name: "Od", exact: true }).click();
    const timePicker = calendarPage.getByRole("dialog").filter({ hasText: "Minuty" });
    await timePicker.getByRole("button", { name: "14", exact: true }).click();
    await timePicker.getByRole("button", { name: ":00", exact: true }).click();
    await blockDialog.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(blockDialog).toBeHidden();
    const movedBlock = [expectedBlock(day, "14:00:00", 90)];
    await expect.poll(() => loadBlocks(userId)).toEqual(movedBlock);
    await dialog.getByLabel("Notatka").fill("B-drzewa i EXPLAIN");
    await save(/Zapisano „Lekcja o indeksach”/);
    expect(await loadBlocks(userId)).toEqual(movedBlock);
    const task = async () => (await adminClient().from("project_tasks").select("note, status, deleted_at").eq("user_id", userId)).data;
    expect(await task()).toEqual([{ note: "B-drzewa i EXPLAIN", status: "todo", deleted_at: null }]);

    await openTask();
    await expect(dialog.getByLabel("Początek bloku")).toHaveValue("14:00");
    await toggle.click();
    await save("Zapisano „Lekcja o indeksach” · blok zdjęty z Kalendarza");
    expect(await loadBlocks(userId)).toEqual([]);
    expect((await projectsSnapshot(userId)).tasks).toEqual([]);
    expect(await task()).toEqual([{ note: "B-drzewa i EXPLAIN", status: "todo", deleted_at: null }]);
  });

  test("an area added in the project dialog and deleted while moving its project, and \"Cofnij\" gives back the area and the project", async ({ page }, info) => {
    const { userId } = await createNoonAccount(page, info.project.name);
    await page.goto("/projekty");
    await page.getByRole("button", { name: "Dodaj projekt", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa projektu").fill("Zbiórka");
    await dialog.getByRole("button", { name: "+ Nowy" }).click();
    await dialog.getByRole("textbox", { name: "Nowy obszar" }).fill("Wolontariat");
    await dialog.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(dialog.getByRole("radio", { name: "Wolontariat" })).toBeChecked();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dodaj projekt", exact: true }).click();
    await expect(toast(page, "Dodano „Zbiórka”")).toBeVisible();
    await expect(row(page, "Zbiórka")).toContainText("Wolontariat");
    const before = await projectsSnapshot(userId);

    await page.getByRole("button", { name: "Edytuj obszary" }).click();
    await page.getByRole("dialog", { name: "Obszary" }).getByRole("button", { name: "Usuń obszar: Wolontariat" }).click();
    const question = page.getByRole("dialog", { name: "Usunąć „Wolontariat”?" });
    await expect(question).toContainText("Ma 1 projekt.");
    await question.getByRole("radio", { name: "Studia" }).click();
    await question.getByRole("button", { name: "Przenieś i usuń" }).click();
    const deletedToast = toast(page, "Usunięto obszar „Wolontariat” · 1 projekt w „Studia”");
    await expect(deletedToast).toBeVisible();
    await page.getByRole("dialog", { name: "Obszary" }).getByRole("button", { name: "Gotowe" }).click();
    await deletedToast.hover();
    await expect(row(page, "Zbiórka")).toContainText("Studia");
    const admin = adminClient();
    const { data: projects } = await admin.from("projects").select("title, project_areas(name)").eq("user_id", userId);
    expect(projects).toEqual([{ title: "Zbiórka", project_areas: { name: "Studia" } }]);
    const { data: areas } = await admin.from("project_areas").select("name").eq("user_id", userId).order("position");
    expect(areas?.map((a) => a.name)).toEqual(["Studia", "Własne", "Klient", "Praca"]);

    const undone = waitForSave(page);
    await deletedToast.getByRole("button", { name: "Cofnij", exact: true }).click();
    await undone;
    expect(await projectsSnapshot(userId)).toEqual(before);
    await expect(row(page, "Zbiórka")).toContainText("Wolontariat");
  });

  test("changing the days of a fixed block: a task from a day that stays moves over, and one from a dropped day asks; \"Zaplanuj blok\" opens the calendar with the project", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const [staying, dropped, addedDay] = [1, 3, 5].map((n) => shiftDate(today, n));
    const weekLater = shiftDate(staying, 7);
    const due = shiftDate(today, 30);
    const days = [weekdayNumber(staying), weekdayNumber(dropped)];
    const { id } = await seedProject(userId, { title: "Warsztat", start: today, due, resumed: today, hours: 4, series: { days: [...days].sort(), startMin: 600 } });
    const oldBlock = await seedProjectBlock(userId, id, "series", { title: "Warsztat", date: staying, startMin: 600, durationMin: 120, recurrence: { freq: "custom", byWeekday: [...days].sort(), until: due } });
    await seedTask(userId, oldBlock, weekLater, "Kupić klej");
    await seedTask(userId, oldBlock, dropped, "Oddać wiertarkę");
    const before = await projectsSnapshot(userId);

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Edytuj", exact: true }).click();
    const editDialog = page.getByRole("dialog", { name: "Edytuj projekt" });
    await expect(editDialog.getByText(/termin wolny/)).toBeVisible();
    const weekdays = editDialog.getByRole("toolbar", { name: "Dni tygodnia" });
    await weekdays.getByRole("button", { name: weekdayName(dropped), exact: true }).click();
    await weekdays.getByRole("button", { name: weekdayName(addedDay), exact: true }).click();
    await editDialog.getByRole("button", { name: "Zapisz projekt" }).click();
    const question = page.getByRole("alertdialog", { name: "Zmienić stały blok?" });
    await expect(question).toContainText("1 zadanie wpisane do tych bloków zniknie z Kalendarza.");
    await question.getByRole("button", { name: "Wróć" }).click();
    expect(await projectsSnapshot(userId)).toEqual(before);
    await editDialog.getByRole("button", { name: "Zapisz projekt" }).click();
    await question.getByRole("button", { name: "Zmień mimo to" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(editDialog).toBeHidden();
    const afterChange = await loadBlocks(userId);
    expect(afterChange).toHaveLength(1);
    expect(afterChange[0]).toMatchObject({
      start_local: `${staying}T10:00:00`,
      duration_min: 120,
      recurrence: { byWeekday: [weekdayNumber(staying), weekdayNumber(addedDay)].sort(), until: due },
      project_blocks: { project_id: id, origin: "series" },
      tasks: [{ title: "Kupić klej", occurrence_date: weekLater }],
    });

    await page.getByRole("button", { name: /^Czas i bloki/ }).click();
    await page.getByRole("dialog", { name: "Czas i bloki" }).getByRole("link", { name: "Zaplanuj blok →" }).click();
    const dialog = page.getByRole("dialog", { name: "Nowy blok" });
    await expect(dialog.getByLabel("Tytuł")).toHaveValue("Warsztat");
    await expect(dialog.getByRole("combobox", { name: "Projekt: Warsztat" })).toBeVisible();
    await dialog.getByRole("button", { name: "Dodaj blok" }).click();
    await expect(dialog).toBeHidden();
    // The block starts at the nearest full hour, so it varies at 12:59
    await expect.poll(async () => (await loadBlocks(userId)).map((b) => `${b.start_local.slice(0, 10)} ${b.project_blocks?.origin}`)).toEqual([`${staying} series`, `${staying} project`]);
  });
});
