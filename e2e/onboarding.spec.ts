import { expect, test, type Locator, type Page } from "@playwright/test";

import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/konto";

// Next trzyma poprzednie kroki w DOM (ukryte), więc lokalizatory po label/tekście zawężamy do widocznych
const widoczny = (l: Locator) => l.locator("visible=true");
const dalej = (page: Page) => page.getByRole("button", { name: "Dalej", exact: true });
const guzik = (page: Page, nazwa: string) => widoczny(page.getByRole("button", { name: nazwa, exact: true }));

async function zalozKonto(page: Page, projekt: string) {
  const email = uniqueEmail(projekt);
  const haslo = randomPassword();
  const userId = await createConfirmedUser(email, haslo, false);
  await logInViaForm(page, email, haslo);
  await expect(page).toHaveURL(/\/onboarding\/1$/);
  return userId;
}

test.describe("onboarding", () => {
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("5 kroków: moduły, kalendarz, wznawianie, bloki na dziś, strony i przejście na Dziś", async ({ page }, info) => {
    const userId = await zalozKonto(page, info.project.name);
    const admin = adminClient();

    // Krok 1: „Dalej” nieaktywne bez imienia; ustawienia wykryte pod „Zmień”
    const imie = widoczny(page.getByLabel("Imię lub pseudonim"));
    await imie.fill("");
    await expect(dalej(page)).toBeDisabled();
    await imie.fill("Mejson");
    await guzik(page, "Zmień").click();
    await page.getByRole("radio", { name: "Niedziela" }).click();
    await dalej(page).click();

    // Krok 2 (Moduły): tydzień, sport z celem i kafelek modułu
    await expect(page).toHaveURL(/\/onboarding\/2$/);
    for (const nazwa of ["Studia", "Bieganie", "Nauka"]) await guzik(page, nazwa).click();
    await expect(guzik(page, "Nauka")).toHaveAttribute("aria-pressed", "true");
    await widoczny(page.getByLabel("Cel tygodniowy: Bieganie")).fill("30");
    await dalej(page).click();

    // Strony do założenia: Subskrypcje zawsze; Nauka jest w aplikacji zawsze, więc nie zakłada strony
    // Krok 3 pojawia się od razu, a zapis kroku 2 idzie w tle: czekamy na bazę
    await expect(page).toHaveURL(/\/onboarding\/3$/);
    await expect
      .poll(async () => {
        const { data } = await admin.from("profiles").select("pending_pages, onboarding_step").eq("user_id", userId).single();
        return data;
      })
      .toEqual({ pending_pages: ["Subscriptions"], onboarding_step: 3 });

    // Wznawianie i brak przeskakiwania kroków
    await page.goto("/onboarding/4");
    await expect(page).toHaveURL(/\/onboarding\/3$/);
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/onboarding\/3$/);

    // Krok 3 (Kalendarz): Google „wkrótce”, dalej bez połączenia
    await expect(widoczny(page.getByRole("heading", { name: "Masz już kalendarz?" }))).toBeVisible();
    await expect(guzik(page, "Połącz")).toBeDisabled();
    await guzik(page, "Dalej bez kalendarza").click();

    // Krok 4: podpowiedź i własny blok
    await expect(page).toHaveURL(/\/onboarding\/4$/);
    await widoczny(page.getByRole("button", { name: /^Zajęcia · / })).click();
    await widoczny(page.getByLabel("Własny blok")).fill("Angielski");
    await guzik(page, "Dodaj").click();
    await dalej(page).click();

    // Krok 5; powrót do 4 pokazuje bloki jako zapisane
    await expect(page).toHaveURL(/\/onboarding\/5$/);
    await expect
      .poll(async () => (await admin.from("blocks").select("id").eq("user_id", userId)).data?.length)
      .toBe(2);
    await page.goto("/onboarding/4");
    await expect(widoczny(page.getByText("w kalendarzu"))).toHaveCount(2);
    await dalej(page).click();
    await expect(page).toHaveURL(/\/onboarding\/5$/);
    await guzik(page, "Uczelnia").click();
    await guzik(page, "Zacznij korzystać").click();

    await expect(page).toHaveURL(/\/dzis$/);
    await expect(widoczny(page.getByText("Angielski")).first()).toBeVisible();

    // W bazie: dokładnie dwa bloki, kategorie z wyborów i cel w km
    const { data: bloki } = await admin.from("blocks").select("title").eq("user_id", userId);
    expect(bloki?.map((b) => b.title).sort()).toEqual(["Angielski", "Zajęcia"]);
    const { data: kategorie } = await admin.from("categories").select("name").eq("user_id", userId);
    expect(kategorie?.map((k) => k.name).sort()).toEqual(["Sport", "Studia"]);
    const { data: profil } = await admin
      .from("profiles")
      .select("km_goal_on, workouts_goal_on, weekly_km_goal, week_start, roles")
      .eq("user_id", userId)
      .single();
    expect(profil).toMatchObject({ km_goal_on: true, workouts_goal_on: false, weekly_km_goal: 30, week_start: "sun" });
    expect([...(profil?.roles ?? [])].sort()).toEqual(["books", "run", "studia"]);

    // Po ukończeniu kreator nie jest już dostępny
    await page.goto("/onboarding/2");
    await expect(page).toHaveURL(/\/dzis$/);
  });
});
