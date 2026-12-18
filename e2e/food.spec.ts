import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { poZapisie } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import { przesunDate } from "./helpers/nawyki";
import { kontoWPoludnie } from "./helpers/projekty";

const toast = (page: Page, tekst: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: tekst });
const odczyt = (page: Page, nazwa: string) => page.getByRole("group", { name: nazwa, exact: true });

// Przepis z jednym produktem przez API administratora: 350 kcal na porcję
async function zasiejPrzepis(userId: string, name: string, meal: "br" | "lu" | "sn" | "di"): Promise<{ przepis: string; produkt: string }> {
  const admin = adminClient();
  const { data: p, error } = await admin.from("food_products").insert({ user_id: userId, name: `${name} — składnik`, kcal: 350, protein: 20, fat: 10, carbs: 45 }).select("id").single();
  if (error) throw error;
  const { data: r, error: blad } = await admin.from("food_recipes").insert({ user_id: userId, name, meal, time_min: 15 }).select("id").single();
  if (blad) throw blad;
  const { error: bladSkladnika } = await admin.from("food_recipe_items").insert({ user_id: userId, recipe_id: r.id, product_id: p.id, qty: 100, position: 1 });
  if (bladSkladnika) throw bladSkladnika;
  return { przepis: r.id, produkt: p.id };
}

test.describe("Odżywianie", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("przepis z biblioteki: dodany do dziś, kupiony, zjedzony i cofnięty", async ({ page }, info) => {
    test.slow();
    const { userId } = await kontoWPoludnie(page, info.project.name);

    await page.goto("/odzywianie/przepisy?nowy=1");
    const okno = page.getByRole("dialog", { name: "Nowy przepis" });
    await okno.getByLabel("Nazwa przepisu").fill("Ryż z bananem");
    await okno.getByLabel("Czas w minutach").fill("20");
    for (const produkt of ["Ryż jaśminowy", "Banan"]) {
      await okno.getByRole("combobox").fill(produkt);
      await okno.getByRole("option", { name: new RegExp(`^${produkt}`) }).first().click();
      await expect(okno.getByRole("textbox", { name: `Ilość: ${produkt}`, exact: true })).toBeFocused();
    }
    await okno.getByRole("button", { name: "Zapisz przepis" }).click();
    await expect(toast(page, "Ryż z bananem")).toBeVisible();
    await expect(okno).toBeHidden();

    // Talerz: wstawienie na obiad i odhaczenie
    await page.goto("/odzywianie");
    await page.getByRole("button", { name: "Dodaj przepis: Obiad" }).click();
    const dodaj = page.getByRole("dialog", { name: "Dodaj posiłek" });
    await dodaj.getByRole("radio", { name: "Ryż z bananem" }).click();
    const zapis = poZapisie(page);
    await dodaj.getByRole("button", { name: "Dodaj na obiad" }).click();
    await zapis;
    const zakupy = page.getByRole("region", { name: /Zakupy na dziś/ });
    await zakupy.getByRole("checkbox", { name: "Ryż jaśminowy" }).click();
    await expect(zakupy.getByRole("checkbox", { name: "Ryż jaśminowy" })).toBeChecked();

    const zjedz = page.getByRole("checkbox", { name: "Zjedz: Ryż z bananem" });
    await zjedz.click();
    await expect(page.getByRole("checkbox", { name: "Cofnij „zjedzone”: Ryż z bananem" })).toBeChecked();
    await expect(odczyt(page, "Zjedzone")).not.toContainText(/^Zjedzone0/);
    await toast(page, "zjedzone").getByRole("button", { name: "Cofnij" }).click();
    await expect(zjedz).not.toBeChecked();

    // Po odświeżeniu pozycja jest w planie, a zakup zapamiętany
    await page.reload();
    await expect(zjedz).not.toBeChecked();
    await expect(zakupy.getByRole("checkbox", { name: "Ryż jaśminowy" })).toBeChecked();
    const { data } = await adminClient().from("food_entries").select("status, snap_kcal").eq("user_id", userId);
    expect(data).toEqual([{ status: "plan", snap_kcal: null }]);
  });

  test("wczorajszy posiłek czeka na potwierdzenie i po „Zjedzone” ma migawkę", async ({ page }, info) => {
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { przepis } = await zasiejPrzepis(userId, "Zupa testowa", "di");
    const { error } = await adminClient().from("food_entries").insert({ user_id: userId, date: przesunDate(dzis, -1), meal: "di", recipe_id: przepis, qty: 2 });
    expect(error).toBeNull();

    await page.goto("/odzywianie");
    await expect(page.getByText("Wczoraj 1 posiłek czeka na potwierdzenie")).toBeVisible();
    await page.getByRole("button", { name: "Zjedzone: Zupa testowa" }).click();
    await expect(page.getByText("Wczoraj 1 posiłek czeka na potwierdzenie")).toBeHidden();
    await expect
      .poll(async () => (await adminClient().from("food_entries").select("status, snap_name, snap_kcal").eq("user_id", userId)).data)
      .toEqual([{ status: "eaten", snap_name: "Zupa testowa", snap_kcal: 700 }]);
  });

  test("plan: skopiowany tydzień, lista zakupów i usunięcie przepisu z „Cofnij”", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { przepis } = await zasiejPrzepis(userId, "Gulasz", "lu");
    const { error } = await adminClient().from("food_entries").insert({ user_id: userId, date: dzis, meal: "lu", recipe_id: przepis, qty: 1.5 });
    expect(error).toBeNull();

    await page.goto("/odzywianie/plan?tydzien=1");
    await page.getByRole("button", { name: "Skopiuj poprzedni tydzień" }).click();
    await expect(toast(page, /Skopiowano z .*: 1 posiłek/)).toBeVisible();
    await expect(page.locator("#shopping-list").getByRole("checkbox", { name: "Kupione: Gulasz — składnik" })).toBeVisible();
    await expect(page.locator("#shopping-list").getByText("150 g")).toBeVisible();
    const ile = async () => (await adminClient().from("food_entries").select("id", { count: "exact", head: true }).eq("user_id", userId)).count;
    await expect.poll(ile).toBe(2);

    await page.goto(`/odzywianie/przepisy?przepis=${przepis}`);
    await page.getByRole("button", { name: "Więcej akcji przepisu" }).click();
    await page.getByRole("menuitem", { name: "Usuń" }).click();
    const usuniety = toast(page, /Gulasz/);
    await expect(usuniety).toBeVisible();
    await expect.poll(ile).toBe(0);
    await usuniety.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(ile).toBe(2);
  });
});
