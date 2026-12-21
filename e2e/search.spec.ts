import { expect, test } from "./helpers/test";

import { seedBlock } from "./helpers/calendar";
import { adminClient } from "./helpers/account";
import { warsawToday, shiftDate, seedHabit } from "./helpers/habits";
import { openBooksPage, createPagesAccount } from "./helpers/pages";

test.describe("search", () => {
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("web: ⌘K, results in groups, a table row, no password rows and the empty state", async ({
    page,
  }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const tomorrow = shiftDate(warsawToday(), 1);
    await seedBlock(userId, { title: "Matematyka", date: tomorrow, startMin: 10 * 60 });
    await seedHabit(userId, { name: "Czytanie" });
    await openBooksPage(page, userId);

    const admin = adminClient();

    const { data: booksPage, error: pageError } = await admin
      .from("pages")
      .select("id, page_blocks(id, page_fields(id, is_title))")
      .eq("user_id", userId)
      .eq("title", "Książki")
      .single();
    if (pageError || !booksPage) throw new Error(`No Książki page: ${pageError?.message}`);
    // A page from a template can also have blocks without a table; take the block with the title field
    const tableBlock = booksPage.page_blocks.find((b) => b.page_fields.some((p) => p.is_title));
    if (!tableBlock) throw new Error("The Książki page has no block with a title field");
    const titleField = tableBlock.page_fields.find((p) => p.is_title);
    const { error: duneError } = await admin.from("page_rows").insert({
      user_id: userId,
      block_id: tableBlock.id,
      position: 0,
      values: { [titleField!.id]: "Dune" },
    });
    if (duneError) throw new Error(`Could not seed the row: ${duneError.message}`);

    // The visit creates the system page, then the "GitHub" row is seeded
    await page.goto("/hasla");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("pages")
          .select("id")
          .eq("user_id", userId)
          .eq("is_system", true);
        return data?.length ?? 0;
      })
      .toBe(1);
    const { data: passwordsPage, error: passwordsError } = await admin
      .from("pages")
      .select("id, page_blocks(id, page_fields(id, name))")
      .eq("user_id", userId)
      .eq("is_system", true)
      .single();
    if (passwordsError || !passwordsPage) throw new Error(`No Hasła page: ${passwordsError?.message}`);
    const passwordsBlock = passwordsPage.page_blocks.find((b) => b.page_fields.some((p) => p.name === "Serwis"));
    if (!passwordsBlock) throw new Error("The Hasła page has no block with the Serwis field");
    const field = (name: string) => passwordsBlock.page_fields.find((p) => p.name === name)!.id;
    const { error: githubError } = await admin.from("page_rows").insert({
      user_id: userId,
      block_id: passwordsBlock.id,
      position: 0,
      values: { [field("Serwis")]: "GitHub", [field("Login")]: "git-konto" },
    });
    if (githubError) throw new Error(`Could not seed the passwords row: ${githubError.message}`);

    await page.goto("/dzis");
    const dialog = page.getByRole("dialog", { name: "Szukaj" });
    const searchInput = dialog.getByRole("combobox", { name: "Szukaj" });
    const results = dialog.getByRole("listbox", { name: "Wyniki" });
    // A shortcut pressed before hydration is lost, so repeat it until it works
    const open = async () => {
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(dialog).toBeVisible({ timeout: 1000 });
      }).toPass();
    };

    await open();
    await searchInput.fill("mat");
    const block = results.getByRole("option", { name: /Matematyka/ });
    await expect(block).toContainText("10:00");
    await block.click();
    await expect(page).toHaveURL(new RegExp(`/kalendarz\\?widok=dzien&data=${tomorrow}`));

    // The row opens on its page (the address loses `?wiersz=` once open)
    await open();
    await searchInput.fill("dune");
    const row = results.getByRole("option", { name: /Dune/ });
    await expect(row).toContainText("w Książki");
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/strony/${booksPage.id}$`));
    await expect(page.getByRole("dialog", { name: "Wiersz: Dune" })).toBeVisible();

    await open();
    await searchInput.fill("czyt");
    await expect(results.getByRole("option", { name: /Czytanie/ })).toContainText("seria");

    // The "GitHub" row and the login "git-konto" from the passwords do not reach the results
    await searchInput.fill("git");
    await expect(dialog.getByText("Brak wyników")).toBeVisible();
    await expect(results.getByText("GitHub")).toHaveCount(0);
    await expect(results.getByText("git-konto")).toHaveCount(0);

    await searchInput.fill("xyz");
    await expect(dialog.getByText("Brak wyników")).toBeVisible();
  });

  test("web: ⌘K, the actions \"Zapisz sen\" and \"Dodaj blok\" open dialogs in their modules", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    const dialog = page.getByRole("dialog", { name: "Szukaj" });
    const searchInput = dialog.getByRole("combobox", { name: "Szukaj" });
    const results = dialog.getByRole("listbox", { name: "Wyniki" });
    // A shortcut pressed before hydration is lost, so repeat it until it works
    const open = async () => {
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(dialog).toBeVisible({ timeout: 1000 });
      }).toPass();
    };

    await page.goto("/dzis");
    await open();
    await searchInput.fill("zapisz sen");
    await results.getByRole("option", { name: /Zapisz sen/ }).click();
    await expect(page).toHaveURL(/\/nawyki/);
    await expect(page.getByRole("dialog", { name: "Od której do której?" })).toBeVisible();

    await page.goto("/dzis");
    await open();
    await searchInput.fill("dodaj blok");
    await results.getByRole("option", { name: /Dodaj blok/ }).first().click();
    await expect(page).toHaveURL(/\/dzis/);
    await expect(
      page.getByRole("dialog", { name: /^(Nowy blok|Szybko dodaj)$/ }),
    ).toBeVisible();
  });

  test("opening from the app: the sidebar field and Ctrl+K", async ({
    page,
  }, info) => {
    await createPagesAccount(page, info.project.name);
    const dialog = page.getByRole("dialog", { name: "Szukaj" });
    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      // The "Szukaj" item has the key "Ctrl K" in its name
      .getByRole("button", { name: /^Szukaj/ })
      .click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await dialog.getByRole("combobox", { name: "Szukaj" }).fill("zapisz sen");
    await expect(dialog.getByRole("option", { name: /Zapisz sen/ }).first()).toBeVisible();
    // The actions show at once, but Enter works only after the server responds
    await expect(dialog.getByRole("listbox", { name: "Wyniki" })).toHaveAttribute("aria-busy", "false");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/nawyki/);
    await expect(dialog).toHaveCount(0);
  });

  test("web: ⌘K, the Sport scope narrows the list, \"Wszystko\" restores it", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    await seedHabit(userId, { name: "Czytanie" });
    await page.reload();
    const dialog = page.getByRole("dialog", { name: "Szukaj" });
    await page
      .getByRole("navigation", { name: "Główna nawigacja" })
      .getByRole("button", { name: /^Szukaj/ })
      .click();
    await expect(dialog).toBeVisible();
    const scopes = dialog.getByRole("group", { name: "Zakres", exact: true });
    const options = dialog.getByRole("listbox", { name: "Wyniki" }).getByRole("option");

    // Empty query and "Wszystko": quick actions and today's context (a habit with a streak)
    await expect(scopes.getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
    await expect(options.filter({ hasText: "Dodaj blok" })).toHaveCount(1);
    await expect(options.filter({ hasText: "Czytanie" })).toHaveCount(1);

    await scopes.getByRole("button", { name: /^Sport/ }).click();
    await expect(scopes.getByRole("button", { name: /^Sport/ })).toHaveAttribute("aria-pressed", "true");
    await expect(options.filter({ hasText: "Czytanie" })).toHaveCount(0);
    await expect(options.filter({ hasText: "Dodaj blok" })).toHaveCount(1);

    await scopes.getByRole("button", { name: /^Wszystko/ }).click();
    await expect(options.filter({ hasText: "Czytanie" })).toHaveCount(1);
  });

  test("web: \"Szukaj w kalendarzu\" opens ⌘K with the \"Kalendarz\" scope", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    await page.goto("/kalendarz");
    await page.getByRole("button", { name: /^Szukaj w kalendarzu/ }).click();
    const dialog = page.getByRole("dialog", { name: "Szukaj" });
    const scopes = dialog.getByRole("group", { name: "Zakres", exact: true });
    await expect(scopes.getByRole("button", { name: /^Kalendarz/ })).toHaveAttribute("aria-pressed", "true");
    // The global Ctrl+K still starts from "Wszystko"
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await expect(scopes.getByRole("button", { name: /^Wszystko/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("web: \"Pomoc i opinie\" saves feedback in the database", async ({ page }, info) => {
    await createPagesAccount(page, info.project.name);
    await page.getByRole("button", { name: "Pomoc i opinie" }).click();
    await page.getByRole("menuitem", { name: "Wyślij opinię" }).click();
    await page.getByRole("textbox", { name: "Co by Ci pomogło?" }).fill("Widok tablicy");
    await page.getByRole("button", { name: "Wyślij" }).click();
    await expect(page.getByRole("dialog", { name: "Dzięki, dostaliśmy to" })).toBeVisible();
  });

  test("web: the bell shows an entry from the database and marks it as read", async ({ page }, info) => {
    const userId = await createPagesAccount(page, info.project.name);
    const { error } = await adminClient().from("notifications").insert({
      user_id: userId,
      kind: "habit",
      ref: userId,
      for_date: warsawToday(),
      title: "Pora na: Czytanie",
      body: "Przypomnienie nawyku",
      url: "/nawyki",
    });
    if (error) throw new Error(`Could not seed the notification: ${error.message}`);

    await page.goto("/dzis");
    await page.getByRole("button", { name: "Powiadomienia, 1 nieprzeczytane" }).click();
    await page.getByRole("button", { name: /Pora na: Czytanie/ }).click();
    await expect(page).toHaveURL(/\/nawyki$/);
    await page.reload();
    await expect(page.getByRole("button", { name: "Powiadomienia", exact: true })).toBeVisible();
  });
});
