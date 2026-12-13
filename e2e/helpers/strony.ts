import { expect, type Page } from "@playwright/test";

import type { PageField } from "../../src/features/pages/fields";
import { buildTemplateBlocks, templateDefaults } from "../../src/features/pages/templates";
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

// Moduł Strony WWW dodany z katalogu jak przez użytkownika i otwarty: „+” przy „Moduły” w pasku bocznym
export async function utworzWebsites(page: Page): Promise<void> {
  const nazwa = "Strony WWW";
  await page.goto("/dzis");
  const pasek = page.getByRole("navigation", { name: "Główna nawigacja", exact: true });
  await pasek.getByRole("button", { name: "Dodaj moduł" }).click();
  // Pozycja menu: nazwa i opis rodzaju
  await page.getByRole("menuitem", { name: new RegExp(`^${nazwa}`) }).click();
  // Nowy wiersz w pasku przychodzi z serwera po zapisie
  await pasek.getByRole("link", { name: nazwa, exact: true }).click();
  await expect(page).toHaveURL(/\/strony\/[0-9a-f-]{36}$/);
  // Tytuł to pole „Nazwa strony”
  await expect(page.getByRole("textbox", { name: "Nazwa strony" })).toHaveValue(nazwa);
}

// Strona „Książki” z tabelą, polami i widokami szablonu Książek, otwarta pod swoim adresem. Rodzaj to „websites”,
// bo strony „books” aplikacja już nie pokazuje (książki są w Nauce)
export async function utworzTabele(page: Page, userId: string): Promise<void> {
  const id = await zasiejStrone(userId, "websites", "Książki", "lucide:book-open");
  await zasiejTabele(userId, id, "books");
  await page.goto(`/strony/${id}`);
  await expect(page.getByRole("textbox", { name: "Nazwa strony" })).toHaveValue("Książki");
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

// Strona bez bloków przez API administratora (np. do limitu planu). Rodzaj jest wymagany (katalog modułów),
// a books, projects i websites mogą mieć tylko po jednym żywym module na konto.
export async function zasiejStrone(
  userId: string,
  rodzaj: "books" | "projects" | "websites" | "subscriptions",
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

// Tabela szablonu jak z create_page, z zapisanymi widokami i grupowaniem (przy innym rodzaju strony aplikacja by ich nie dopisała)
export async function zasiejTabele(userId: string, idStrony: string, szablon: "books" | "projects" | "websites" | "subscriptions"): Promise<void> {
  const admin = adminClient();
  for (const blok of buildTemplateBlocks(szablon, () => crypto.randomUUID())) {
    const pola: PageField[] = blok.fields.map(({ is_title, ...f }, i) => ({ ...f, position: i, isTitle: is_title }));
    const content = { ...blok.content, settings: { ...(blok.content.settings as object), ...templateDefaults(szablon, pola) } };
    const { error: bladBloku } = await admin
      .from("page_blocks")
      .insert({ id: blok.id, page_id: idStrony, user_id: userId, type: blok.type, content });
    if (bladBloku) throw new Error(`Nie udało się zasiać tabeli: ${bladBloku.message}`);
    const { error: bladPol } = await admin
      .from("page_fields")
      .insert(blok.fields.map((f, i) => ({ ...f, block_id: blok.id, user_id: userId, position: i })));
    if (bladPol) throw new Error(`Nie udało się zasiać pól: ${bladPol.message}`);
  }
}

// Zwykła (niesystemowa) strona z szablonu Subskrypcji, z pustą tabelą jak z create_page. Katalog jej nie oferuje,
// ale starsze konta takie mają. Nie wchodź potem na /pieniadze bez strony systemowej: zostałaby przejęta jako moduł.
export async function zasiejStroneSubskrypcji(userId: string): Promise<string> {
  const idStrony = await zasiejStrone(userId, "subscriptions", "Subskrypcje");
  await zasiejTabele(userId, idStrony, "subscriptions");
  return idStrony;
}

// Strona „Zlecenia” z tabelą, polami i widokami szablonu Projektów (Status dla Tablicy), otwarta pod swoim adresem.
// Rodzaj to „websites”, bo strony „projects” aplikacja już nie pokazuje (projekty mają własny moduł)
export async function utworzZlecenia(page: Page, userId: string): Promise<void> {
  const id = await zasiejStrone(userId, "websites", "Zlecenia", "lucide:rocket");
  await zasiejTabele(userId, id, "projects");
  await page.goto(`/strony/${id}`);
  await expect(page.getByRole("textbox", { name: "Nazwa strony" })).toHaveValue("Zlecenia");
}

// Pola i opcje bloku tabeli strony (po nazwie) i zasiew wierszy przez API administratora:
// wartości podaje się po nazwie pola, a dla Wyboru / Statusu po etykiecie opcji
export async function zasiejWiersze(
  userId: string,
  idStrony: string,
  wiersze: Record<string, unknown>[],
): Promise<void> {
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
      return { user_id: userId, block_id: blok.id, position: i, values };
    }),
  );
  if (error) throw new Error(`Nie udało się zasiać wierszy: ${error.message}`);
}
