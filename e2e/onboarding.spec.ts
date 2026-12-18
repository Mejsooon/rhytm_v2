import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/konto";
import { dzisWarszawa } from "./helpers/nawyki";

// Next trzyma poprzednie trasy w DOM (ukryte), więc lokalizatory zawężamy do widocznych
const widoczny = (l: Locator) => l.locator("visible=true");
const guzik = (page: Page, nazwa: string | RegExp) => widoczny(page.getByRole("button", { name: nazwa }));

// Konto Free przed onboardingiem, bez modułów (tak jak po rejestracji)
async function zalozKonto(page: Page, projekt: string) {
  const email = uniqueEmail(projekt);
  const haslo = randomPassword();
  const userId = await createConfirmedUser(email, haslo, false);
  const { error } = await adminClient().from("profiles").update({ plan: "free", modules: [] }).eq("user_id", userId);
  if (error) throw new Error(error.message);
  await logInViaForm(page, email, haslo);
  await expect(page).toHaveURL(/\/onboarding\/1$/);
  // Przeglądarka widzi 10:00, żeby krok 2 układał dziś niezależnie od pory uruchomienia.
  // Dopiero po logowaniu, bo Turnstile z zatrzymanym zegarem nie daje tokenu
  await page.clock.setFixedTime(new Date(`${dzisWarszawa()}T09:00:00Z`));
  await page.reload();
  return userId;
}

test.describe("onboarding", () => {
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");
  test.use({ timezoneId: "Europe/Warsaw" });

  test("3 kroki: cele, bloki, nawyk i Dziś z ułożonym dniem", async ({ page }, info) => {
    const userId = await zalozKonto(page, info.project.name);
    const admin = adminClient();

    // Krok 1: bez celu „Dalej” mówi, czego brakuje; czwarty moduł w planie Free się nie zaznacza
    await widoczny(page.getByLabel("Mów mi")).fill("Mejson");
    // Playwright nie kliknie przycisku z aria-disabled, więc Enter w polu
    await widoczny(page.getByLabel("Mów mi")).press("Enter");
    await expect(page.getByText("Wybierz co najmniej jedną rzecz.")).toBeVisible();
    for (const cel of ["Regularnie trenować", "Uczyć się i więcej czytać", "Kończyć swoje projekty", "Pilnować wydatków"])
      await page.getByRole("checkbox", { name: cel }).click();
    await page.getByRole("checkbox", { name: "Jeść lepiej" }).click();
    await expect(page.getByRole("checkbox", { name: "Jeść lepiej" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Plan Free ma 3 moduły do wyboru.")).toBeVisible();
    await guzik(page, "Siłownia").click();
    await guzik(page, /^Dalej/).click();

    // Krok 2 pojawia się od razu, a zapis kroku 1 idzie w tle
    await expect(page).toHaveURL(/\/onboarding\/2$/);
    await expect
      .poll(async () => (await admin.from("profiles").select("goals, modules, onboarding_step").eq("user_id", userId).single()).data)
      .toEqual({ goals: ["train", "learn", "proj", "money"], modules: ["pieniadze", "nauka", "projekty"], onboarding_step: 2 });

    // Klik wstawia w najbliższe wolne miejsce, własny blok z godziną
    await guzik(page, /^Siłownia/).click();
    await page.getByLabel("Własny blok: godzina i nazwa").fill("12:00 obiad");
    await page.getByLabel("Własny blok: godzina i nazwa").press("Enter");
    await expect(page.getByRole("group", { name: /^Obiad, 12:00–13:00/ })).toBeVisible();
    // Przeciągnięcie z listy na oś
    const os = (await page.getByRole("group", { name: "Oś dnia" }).boundingBox())!;
    const kartka = (await guzik(page, /^Mój projekt/).boundingBox())!;
    await page.mouse.move(kartka.x + 40, kartka.y + 18);
    await page.mouse.down();
    await page.mouse.move(os.x + 150, os.y + 8 * 32 + 24, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByRole("group", { name: /^Mój projekt, 15:/ })).toBeVisible();
    await guzik(page, /^Dalej/).click();

    // Krok 3; odświeżenie pamięta bloki, a powrót i ponowne „Dalej” ich nie dubluje
    await expect(page).toHaveURL(/\/onboarding\/3$/);
    const ileBlokow = async () => (await admin.from("blocks").select("id").eq("user_id", userId)).data?.length;
    await expect.poll(ileBlokow).toBe(3);
    await expect
      .poll(async () => (await admin.from("profiles").select("onboarding_step").eq("user_id", userId).single()).data?.onboarding_step)
      .toBe(3);
    await page.reload();
    await guzik(page, "Wstecz").click();
    await expect(page.getByRole("group", { name: /^Obiad, 12:00–13:00/ })).toBeVisible();
    await guzik(page, /^Dalej/).click();
    await page.getByRole("radio", { name: "Czytanie 20 min" }).click();
    await page.getByRole("radio", { name: "po: Siłownia" }).click();
    await expect(page.getByText("Codziennie zaraz po bloku „Siłownia”: Czytanie 20 min.")).toBeVisible();
    await guzik(page, /^Zacznij dzień/).click();

    // Dziś: plan na miejscu, w pasku tylko wybrane moduły, na liście kroków tylko to, czego jeszcze nie ma
    await expect(page).toHaveURL(/\/dzis$/);
    expect(await ileBlokow()).toBe(3);
    const pasek = page.getByRole("navigation", { name: "Główna nawigacja" });
    await expect(pasek.getByRole("link", { name: /^Nauka/ })).toBeVisible();
    await expect(pasek.getByRole("link", { name: /^Odżywianie/ })).toHaveCount(0);
    const kroki = widoczny(page.getByRole("region", { name: "Pierwsze kroki" }));
    await expect(kroki.getByText("Zapisz pierwszą noc")).toBeVisible();
    await expect(kroki.getByText("Utwórz pierwszy nawyk")).toHaveCount(0);

    const { data: nawyki } = await admin.from("habits").select("name, remind_at").eq("user_id", userId);
    expect(nawyki).toEqual([{ name: "Czytanie 20 min", remind_at: "19:00:00" }]);

    // Po ukończeniu kreator nie jest już dostępny
    await page.goto("/onboarding/2");
    await expect(page).toHaveURL(/\/dzis$/);
  });

  test("moduły: limit 3 w planie Free, usunięcie z konta i dodanie innego", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    const userId = await createConfirmedUser(email, haslo);
    await adminClient().from("profiles").update({ plan: "free", modules: ["pieniadze", "nauka", "projekty"] }).eq("user_id", userId);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    const pasek = page.getByRole("navigation", { name: "Główna nawigacja" });

    await pasek.getByRole("button", { name: "Dodaj moduł" }).click();
    await page.getByRole("menuitem", { name: /Podróże/ }).click();
    await expect(page.getByRole("dialog", { name: "Masz już 3 z 3 modułów" })).toBeVisible();
    await page.getByRole("button", { name: "Nie teraz" }).click();

    await pasek.getByRole("link", { name: /^Projekty/ }).hover();
    await pasek.getByRole("button", { name: "Menu modułu Projekty" }).click();
    await page.getByRole("menuitem", { name: "Usuń z konta…" }).click();
    await page.getByRole("button", { name: "Usuń z konta", exact: true }).click();
    // An open dialog hides the sidebar from getByRole, so the link would count as gone before the removal
    await expect(pasek).toBeVisible();
    await expect(pasek.getByRole("link", { name: /^Projekty/ })).toHaveCount(0);

    await pasek.getByRole("button", { name: "Dodaj moduł" }).click();
    await page.getByRole("menuitem", { name: /Podróże/ }).click();
    await expect(page).toHaveURL(/\/podroze$/);
    await expect(pasek.getByRole("link", { name: /^Podróże/ })).toBeVisible();

    // Adres usuniętego modułu nie pokazuje jego ekranu
    await page.goto("/projekty");
    await expect(page.getByRole("heading", { name: "Modułu „Projekty” nie ma na Twoim koncie" })).toBeVisible();
  });
});
