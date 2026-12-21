import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { waitForSave } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import { shiftDate } from "./helpers/habits";
import { createNoonAccount } from "./helpers/projects";

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const readout = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

// A recipe with one product through the admin API: 350 kcal per serving
async function seedRecipe(userId: string, name: string, meal: "br" | "lu" | "sn" | "di"): Promise<{ recipeId: string; productId: string }> {
  const admin = adminClient();
  const { data: product, error } = await admin.from("food_products").insert({ user_id: userId, name: `${name} — składnik`, kcal: 350, protein: 20, fat: 10, carbs: 45 }).select("id").single();
  if (error) throw error;
  const { data: recipe, error: recipeError } = await admin.from("food_recipes").insert({ user_id: userId, name, meal, time_min: 15 }).select("id").single();
  if (recipeError) throw recipeError;
  const { error: itemError } = await admin.from("food_recipe_items").insert({ user_id: userId, recipe_id: recipe.id, product_id: product.id, qty: 100, position: 1 });
  if (itemError) throw itemError;
  return { recipeId: recipe.id, productId: product.id };
}

test.describe("Food", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("recipe from the library: added to today, bought, eaten and undone", async ({ page }, info) => {
    test.slow();
    const { userId } = await createNoonAccount(page, info.project.name);

    await page.goto("/odzywianie/przepisy?nowy=1");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nazwa przepisu").fill("Ryż z bananem");
    await dialog.getByLabel("Czas w minutach").fill("20");
    await dialog.getByRole("button", { name: "Dalej" }).click();
    for (const product of ["Ryż jaśminowy", "Banan"]) {
      await dialog.getByRole("combobox").fill(product);
      await dialog.getByRole("option", { name: new RegExp(`^${product}`) }).first().click();
      await expect(dialog.getByRole("textbox", { name: `Ilość: ${product}`, exact: true })).toBeFocused();
    }
    await dialog.getByRole("button", { name: "Dalej" }).click();
    await dialog.getByRole("button", { name: "Zapisz przepis" }).click();
    await expect(toast(page, "Ryż z bananem")).toBeVisible();
    await expect(dialog).toBeHidden();

    await page.goto("/odzywianie");
    await page.getByRole("button", { name: "Dodaj przepis: Obiad" }).click();
    const addDialog = page.getByRole("dialog");
    await addDialog.getByRole("radio", { name: "Ryż z bananem" }).click();
    await addDialog.getByRole("button", { name: "Dalej" }).click();
    const saved = waitForSave(page);
    await addDialog.getByRole("button", { name: "Dodaj na obiad" }).click();
    await saved;
    // Shopping for today is under the "Zakupy" button beside the title
    const openShopping = () => page.getByRole("button", { name: /^Zakupy/ }).click();
    const shopping = page.getByRole("dialog", { name: "Zakupy" });
    await openShopping();
    await shopping.getByRole("checkbox", { name: "Ryż jaśminowy" }).click();
    await expect(shopping.getByRole("checkbox", { name: "Ryż jaśminowy" })).toBeChecked();
    await page.keyboard.press("Escape");

    const eaten = page.getByRole("checkbox", { name: "Zjedz: Ryż z bananem" });
    await eaten.click();
    await expect(page.getByRole("checkbox", { name: "Cofnij „zjedzone”: Ryż z bananem" })).toBeChecked();
    await expect(readout(page, "Białko")).not.toContainText(/^Białko0[\s\u00a0]/);
    await toast(page, "zjedzone").getByRole("button", { name: "Cofnij" }).click();
    await expect(eaten).not.toBeChecked();

    await page.reload();
    await expect(eaten).not.toBeChecked();
    await openShopping();
    await expect(shopping.getByRole("checkbox", { name: "Ryż jaśminowy" })).toBeChecked();
    const { data } = await adminClient().from("food_entries").select("status, snap_kcal").eq("user_id", userId);
    expect(data).toEqual([{ status: "plan", snap_kcal: null }]);
  });

  test("yesterday's meal waits for confirmation and has a snapshot after \"Zjedzone\"", async ({ page }, info) => {
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { recipeId } = await seedRecipe(userId, "Zupa testowa", "di");
    const { error } = await adminClient().from("food_entries").insert({ user_id: userId, date: shiftDate(today, -1), meal: "di", recipe_id: recipeId, qty: 2 });
    expect(error).toBeNull();

    await page.goto("/odzywianie");
    await expect(page.getByText("Wczoraj 1 posiłek czeka na potwierdzenie")).toBeVisible();
    await page.getByRole("button", { name: "Zjedzone: Zupa testowa" }).click();
    await expect(page.getByText("Wczoraj 1 posiłek czeka na potwierdzenie")).toBeHidden();
    await expect
      .poll(async () => (await adminClient().from("food_entries").select("status, snap_name, snap_kcal").eq("user_id", userId)).data)
      .toEqual([{ status: "eaten", snap_name: "Zupa testowa", snap_kcal: 700 }]);
  });

  test("plan: copied week, shopping list and deleting a recipe with \"Cofnij\"", async ({ page }, info) => {
    test.slow();
    const { userId, today } = await createNoonAccount(page, info.project.name);
    const { recipeId } = await seedRecipe(userId, "Gulasz", "lu");
    const { error } = await adminClient().from("food_entries").insert({ user_id: userId, date: today, meal: "lu", recipe_id: recipeId, qty: 1.5 });
    expect(error).toBeNull();

    await page.goto("/odzywianie/plan?tydzien=1");
    await page.getByRole("button", { name: "Skopiuj poprzedni tydzień" }).click();
    await expect(toast(page, /Skopiowano z .*: 1 posiłek/)).toBeVisible();
    await expect(page.locator("#shopping-list").getByRole("checkbox", { name: "Kupione: Gulasz — składnik" })).toBeVisible();
    await expect(page.locator("#shopping-list").getByText("150 g")).toBeVisible();
    const countEntries = async () => (await adminClient().from("food_entries").select("id", { count: "exact", head: true }).eq("user_id", userId)).count;
    await expect.poll(countEntries).toBe(2);

    await page.goto(`/odzywianie/przepisy?przepis=${recipeId}`);
    await page.getByRole("button", { name: "Więcej akcji przepisu" }).click();
    await page.getByRole("menuitem", { name: "Usuń" }).click();
    const deletedToast = toast(page, /Gulasz/);
    await expect(deletedToast).toBeVisible();
    await expect.poll(countEntries).toBe(0);
    await deletedToast.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(countEntries).toBe(2);
  });
});
