import { expect, test } from "./helpers/test";

import { adminClient } from "./helpers/account";
import { warsawToday, shiftDate, createAccount } from "./helpers/habits";

test.describe("Exercises", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("custom exercise: added, hidden and restored, and once in a template it cannot be deleted", async ({ page }, info) => {
    test.slow();
    const userId = await createAccount(page, info.project.name);
    const isHidden = async () => (await adminClient().from("exercises").select("hidden").eq("user_id", userId).eq("name", "Spacer farmera").single()).data?.hidden;

    await page.goto("/sport/cwiczenia");
    await page.getByRole("button", { name: "Nowe ćwiczenie" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa").fill("Spacer farmera");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await expect(dialog.getByText("Wybierz partię mięśni.")).toBeVisible();
    await dialog.getByRole("radio", { name: "Plecy" }).click();
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Dodaj ćwiczenie" }).click();
    await expect(dialog).toBeHidden();

    const row = page.getByRole("row", { name: "Spacer farmera" });
    await expect(row).toBeVisible();

    // An exercise from a template can only be hidden
    const { data: exercise } = await adminClient().from("exercises").select("id").eq("user_id", userId).eq("name", "Spacer farmera").single();
    const { data: template } = await adminClient().from("workout_templates").insert({ user_id: userId, name: "Chwyt" }).select("id").single();
    const { error } = await adminClient().from("workout_template_items").insert({ user_id: userId, template_id: template!.id, exercise_id: exercise!.id, position: 0, sets_count: 3 });
    expect(error).toBeNull();
    await page.reload();
    await row.getByRole("button", { name: "Opcje: Spacer farmera" }).click();
    await expect(page.getByRole("menuitem", { name: "Usuń" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: /^Ukryj z wyboru/ }).click();
    await expect.poll(isHidden).toBe(true);
    await expect(row).toBeHidden();

    await page.getByRole("tab", { name: /^Ukryte/ }).click();
    await page.getByRole("button", { name: "Przywróć: Spacer farmera" }).click();
    await expect.poll(isHidden).toBe(false);
  });

  test("\"Utwórz szablon\" in the plan dialog returns to the same day and time", async ({ page }, info) => {
    test.slow();
    const userId = await createAccount(page, info.project.name);
    await page.goto("/sport");
    await page.getByTestId("web-sport").getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Zaplanuj trening/ }).click();
    const plan = page.getByRole("dialog");
    await plan.getByRole("radio", { name: /^Siłownia/ }).click();
    await plan.getByRole("radio", { name: /^Bez szablonu/ }).click();
    await plan.getByRole("textbox", { name: "Od", exact: true }).fill("06:15");
    await plan.getByRole("button", { name: "← Wstecz" }).click();
    await plan.getByRole("link", { name: /^Utwórz szablon/ }).click();

    await expect(page).toHaveURL(/\/sport\/szablony\/nowy/);
    await page.getByRole("textbox", { name: /^Nazwa/ }).first().fill("Poranny");
    await page.getByRole("button", { name: /Podciąganie/ }).first().click();
    await page.getByRole("button", { name: "Zapisz szablon" }).click();

    await expect(page).toHaveURL(/\/sport(\?|$)/);
    await expect(plan).toBeVisible();
    await expect(plan.getByRole("button", { name: "Zmień: Poranny" })).toBeVisible();
    await expect(plan.getByRole("textbox", { name: "Od", exact: true })).toHaveValue("06:15");
    await plan.getByRole("textbox", { name: "Do", exact: true }).fill("07:00");
    await plan.getByRole("button", { name: /^Zaplanuj na/ }).click();
    await expect(plan).toBeHidden();
    const { data } = await adminClient().from("sport_sessions").select("title, start_local, end_local").eq("user_id", userId);
    const tomorrow = shiftDate(warsawToday(), 1);
    expect(data).toEqual([{ title: "Poranny", start_local: `${tomorrow}T06:15:00`, end_local: `${tomorrow}T07:00:00` }]);
  });
});
