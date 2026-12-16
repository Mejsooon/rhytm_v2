import { expect, type Locator, type Page } from "@playwright/test";

import { buildTemplateBlocks, type TemplateKey } from "../../src/features/pages/templates";
import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./konto";

// Konto po onboardingu, zalogowane, z pustą listą stron do utworzenia (pending_pages = []),
// więc sidebar jest deterministyczny — loadPages nie zakłada stron z onboardingu.
export async function zalozKontoStron(
  page: Page,
  projekt: string,
): Promise<string> {
  const email = uniqueEmail(projekt);
  const haslo = randomPassword();
  const userId = await createConfirmedUser(email, haslo);
  const { error } = await adminClient()
    .from("profiles")
    .update({ pending_pages: [] })
    .eq("user_id", userId);
  if (error)
    throw new Error(`Nie udało się wyczyścić pending_pages: ${error.message}`);
  await logInViaForm(page, email, haslo);
  await expect(page).toHaveURL(/\/dzis$/);
  return userId;
}

// Kliknięcie przed hydratacją przepada: czekamy, aż React przejmie element
export async function poHydratacji(element: Locator): Promise<void> {
  await expect.poll(() => element.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps")))).toBe(true);
}

// Strona z bazą danych otwarta i gotowa do klikania
export async function otworzStrone(page: Page, id: string, tytul: string): Promise<void> {
  await page.goto(`/strony/${id}`);
  await stronaGotowa(page, tytul);
}
export async function stronaGotowa(page: Page, tytul: string): Promise<void> {
  await expect(page.getByRole("heading", { name: tytul, level: 1, exact: true })).toBeVisible();
  // Edytor zakłada się w przeglądarce, a baza razem z nim
  await poHydratacji(page.getByRole("button", { name: "Filtr", exact: true }).first());
}

// Tekst i tytuł strony są już w bazie. Napis zmienia się w chwili pisania, więc wystarczy poczekać, aż wróci.
export async function zapisano(page: Page): Promise<void> {
  await expect(page.getByRole("status").filter({ hasText: /^Zapisano$/ })).toBeVisible({ timeout: 15_000 });
}
export const trescStrony = (page: Page): Locator => page.getByRole("textbox", { name: "Treść strony", exact: true });

// „+” przy grupie „Strony” od razu zakłada pustą kartkę z kursorem w tytule
export async function nowaStrona(page: Page, tytul: string): Promise<string> {
  const plus = page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("button", { name: "Nowa strona" });
  await poHydratacji(plus);
  const przed = page.url();
  await plus.click();
  await expect(page).toHaveURL((url) => /\/strony\/[0-9a-f-]{36}$/.test(url.href) && url.href !== przed);
  const pole = page.getByRole("textbox", { name: "Tytuł strony" });
  await expect(pole).toBeFocused();
  await expect(trescStrony(page)).toBeVisible();
  await pole.fill(tytul);
  await zapisano(page);
  return page.url().split("/").at(-1)!;
}

// Strona z szablonu zasiana przez API administratora, z wierszami, otwarta pod swoim adresem; zwraca jej id
export async function zasiejZSzablonu(page: Page, userId: string, szablon: "plugins" | "shop" | "people", tytul: string, wiersze: Record<string, unknown>[] = []): Promise<string> {
  const id = await zasiejStrone(userId, szablon, tytul);
  await zasiejTabele(userId, id, szablon);
  if (wiersze.length > 0) await zasiejWiersze(userId, id, wiersze);
  await otworzStrone(page, id, tytul);
  return id;
}

// Strona „Książki” z polami dawnych Książek, otwarta pod swoim adresem. Rodzaj to „websites” (dawny katalog),
// bo strony „books” aplikacja już nie pokazuje (książki są w Nauce)
export async function utworzTabele(page: Page, userId: string): Promise<void> {
  const id = await zasiejStrone(userId, "websites", "Książki", "lucide:book-open");
  await zasiejTabele(userId, id, "books");
  await otworzStrone(page, id, "Książki");
}

// Subskrypcje Pieniędzy: pierwsze wejście na /pieniadze/subskrypcje zakłada stronę systemową z szablonu
export async function utworzSubscriptions(page: Page): Promise<void> {
  await page.goto("/pieniadze/subskrypcje");
  // Web ma tytuł także w pasku nagłówka, więc bierzemy pierwszy
  await expect(page.getByRole("heading", { name: "Subskrypcje", level: 1 }).filter({ visible: true }).first()).toBeVisible();
}

// Id strony systemowej z subskrypcjami (do zasiewania wierszy przez API administratora)
export async function idSubskrypcji(userId: string): Promise<string> {
  const { data, error } = await adminClient()
    .from("pages")
    .select("id")
    .eq("user_id", userId)
    .eq("template_key", "subscriptions")
    .eq("is_system", true)
    .single();
  if (error || !data) throw new Error(`Brak strony systemowej Subskrypcji: ${error?.message}`);
  return data.id;
}

// Strona bez bloków przez API administratora (np. do limitu planu). Dawne rodzaje books, projects i websites
// mogą mieć tylko po jednej żywej stronie na konto i nie liczą się do limitu.
export async function zasiejStrone(
  userId: string,
  rodzaj: TemplateKey | null,
  tytul = "",
  ikona = "",
): Promise<string> {
  const { data, error } = await adminClient()
    .from("pages")
    .insert({ user_id: userId, title: tytul, icon: ikona, template_key: rodzaj })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Nie udało się zasiać strony: ${error?.message}`);
  return data.id as string;
}

// Tabela szablonu jak z create_page
export async function zasiejTabele(userId: string, idStrony: string, szablon: TemplateKey): Promise<void> {
  const admin = adminClient();
  for (const blok of buildTemplateBlocks(szablon, () => crypto.randomUUID())) {
    const { error: bladBloku } = await admin
      .from("page_blocks")
      .insert({ id: blok.id, page_id: idStrony, user_id: userId, type: blok.type, content: blok.content });
    if (bladBloku) throw new Error(`Nie udało się zasiać tabeli: ${bladBloku.message}`);
    const { error: bladPol } = await admin
      .from("page_fields")
      .insert(blok.fields.map((f, i) => ({ ...f, block_id: blok.id, user_id: userId, position: i })));
    if (bladPol) throw new Error(`Nie udało się zasiać pól: ${bladPol.message}`);
  }
}

// Pola i opcje bloku tabeli strony (po nazwie) i zasiew wierszy przez API administratora:
// wartości podaje się po nazwie pola, a dla Wyboru / Statusu po etykiecie opcji. Zwraca id wierszy; nadrzedny robi z nich podwiersze
export async function zasiejWiersze(
  userId: string,
  idStrony: string,
  wiersze: Record<string, unknown>[],
  nadrzedny: string | null = null,
): Promise<string[]> {
  const admin = adminClient();
  const { data: blok, error: bladBloku } = await admin
    .from("page_blocks")
    .select("id")
    .eq("page_id", idStrony)
    .eq("type", "table")
    .single();
  if (bladBloku || !blok)
    throw new Error(`Brak bloku tabeli: ${bladBloku?.message}`);
  const { data: pola, error: bladPol } = await admin
    .from("page_fields")
    .select("id, name, type, config")
    .eq("block_id", blok.id);
  if (bladPol || !pola) throw new Error(`Brak pól: ${bladPol?.message}`);
  const ids = wiersze.map(() => crypto.randomUUID());
  const { error } = await admin.from("page_rows").insert(
    wiersze.map((w, i) => {
      const values: Record<string, unknown> = {};
      for (const [nazwa, wartosc] of Object.entries(w)) {
        const pole = pola.find((f) => f.name === nazwa);
        if (!pole) throw new Error(`Brak pola ${nazwa}`);
        const opcje = (pole.config?.options ?? []) as { id: string; label: string }[];
        values[pole.id] =
          (pole.type === "select" || pole.type === "status") && typeof wartosc === "string"
            ? opcje.find((o) => o.label === wartosc)?.id ?? null
            : wartosc;
      }
      // API administratora nie ma auth.uid(), więc user_id podajemy wprost (kolumna NOT NULL)
      return { id: ids[i], user_id: userId, block_id: blok.id, parent_id: nadrzedny, position: i, values };
    }),
  );
  if (error) throw new Error(`Nie udało się zasiać wierszy: ${error.message}`);
  return ids;
}

// Wiersz tabeli Kosza z tym elementem
export const wKoszu = (page: Page, nazwa: string) =>
  page.getByRole("main").getByRole("row").filter({ has: page.getByRole("button", { name: `Przywróć: ${nazwa}`, exact: true }) });
