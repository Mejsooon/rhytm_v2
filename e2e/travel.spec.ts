import { expect, test, type Page } from "@playwright/test";

import { poZapisie, zasiejBlok } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import { przesunDate } from "./helpers/nawyki";
import { kontoWPoludnie, wybierzDate } from "./helpers/projekty";

const toast = (page: Page, tekst: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: tekst });
const dzienMies = (data: string) => `${data.slice(8)}.${data.slice(5, 7)}`;

test.describe("Podróże", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  // Mapa i wyszukiwanie miejsc nie wychodzą z testów: przeglądarkę blokujemy tu, a serwer przez GEO_DISABLED (playwright.config.ts)
  test.beforeEach(({ page }) => page.route(/^https:\/\/(photon\.komoot\.io|nominatim\.openstreetmap\.org|tiles\.openfreemap\.org)\//, (trasa) => trasa.abort()));

  test("wyjazd z planem i rezerwacją: Pieniądze, Kalendarz, pominięty stały blok, Kosz i powrót", async ({ page }, info) => {
    test.slow();
    const { userId, dzis, kategoria } = await kontoWPoludnie(page, info.project.name);
    const admin = adminClient();
    // Wyjazd za 3 dni, na 2 noce; plan i rezerwacja w środkowym dniu
    const [start, srodek, koniec] = [3, 4, 5].map((n) => przesunDate(dzis, n));
    const angielski = await zasiejBlok(userId, { title: "Angielski", date: dzis, startMin: 18 * 60, categoryId: kategoria, recurrence: { freq: "daily" } });
    const pominiete = async () => {
      const { data, error } = await admin.from("block_exceptions").select("occurrence_date").eq("block_id", angielski).order("occurrence_date");
      if (error) throw error;
      return data.map((w) => w.occurrence_date);
    };

    // Dzień w Kalendarzu: pasek i bloki wyjazdu są albo ich nie ma, stały blok odwrotnie
    const pasek = page.getByRole("button", { name: /^Wyjazd Lizbona,/ });
    const punkt = page.getByRole("button", { name: /^Spacer po Alfamie, .* 10:00–11:30, Wyjazd$/ });
    const muzeum = page.getByRole("button", { name: /^Muzeum Azulejo, .* 14:00–15:30, Wyjazd$/ });
    const staly = page.getByRole("button", { name: /^Angielski, / });
    const wKalendarzu = async (wyjazd: boolean) => {
      await page.goto(`/kalendarz?widok=dzien&data=${srodek}`);
      for (const wpis of wyjazd ? [pasek, punkt, muzeum] : [staly]) await expect(wpis).toBeVisible();
      for (const wpis of wyjazd ? [staly] : [pasek, punkt, muzeum]) await expect(wpis).toHaveCount(0);
    };

    // Nowy wyjazd
    await page.goto("/podroze");
    await page.goto("/podroze?nowy=1");
    const nowy = page.getByRole("dialog", { name: "Nowy wyjazd" });
    await expect(nowy).toBeVisible();
    await expect(page).toHaveURL(/\/podroze$/);
    await nowy.getByRole("textbox", { name: "Dokąd" }).fill("Lizbona");
    await wybierzDate(page, nowy.getByRole("button", { name: /^Data wyjazdu/ }), start, dzis);
    // Pusty „Powrót” otwiera się na miesiącu wyjazdu
    await wybierzDate(page, nowy.getByRole("button", { name: /^Data powrotu/ }), koniec, start);
    await nowy.getByRole("textbox", { name: "Budżet" }).fill("3000");
    await nowy.getByRole("button", { name: "Utwórz wyjazd" }).click();
    await expect(page).toHaveURL(/\/podroze\/[0-9a-f-]{36}$/);
    const adres = new URL(page.url()).pathname;
    expect(await pominiete()).toEqual([start, srodek, koniec]);

    // Punkt planu z godziną, potem do Kalendarza
    const dzien2 = page.getByRole("group", { name: /^Dzień 2,/ });
    await dzien2.getByRole("button", { name: "Dodaj plan dnia: Dzień 2" }).click();
    await dzien2.getByRole("textbox", { name: "Dzień 2: godzina", exact: true }).fill("10:00");
    await dzien2.getByRole("textbox", { name: "Dzień 2: do godziny" }).fill("11:30");
    await dzien2.getByRole("textbox", { name: "Dzień 2: nowy punkt planu" }).fill("Spacer po Alfamie");
    await dzien2.getByRole("button", { name: "Dodaj", exact: true }).click();
    await dzien2.getByRole("switch", { name: "Dodaj do Kalendarza: Spacer po Alfamie" }).click();
    await expect
      .poll(async () => (await admin.from("trip_points").select("title, day, start_min, end_min, in_calendar").eq("user_id", userId)).data)
      .toEqual([{ title: "Spacer po Alfamie", day: 2, start_min: 600, end_min: 690, in_calendar: true }]);

    // Opłacona rezerwacja z kodem
    await page.getByRole("button", { name: "rezerwacja", exact: true }).click();
    const rezerwacja = page.getByRole("dialog", { name: "Nowa rezerwacja" });
    await rezerwacja.getByRole("textbox", { name: "Nazwa" }).fill("Muzeum Azulejo");
    await rezerwacja.getByRole("textbox", { name: "Data", exact: true }).fill(dzienMies(srodek));
    await rezerwacja.getByRole("textbox", { name: "Od", exact: true }).fill("14:00");
    await rezerwacja.getByRole("textbox", { name: "Do", exact: true }).fill("15:30");
    await rezerwacja.getByRole("textbox", { name: "Kod" }).fill("QX7R2M");
    await rezerwacja.getByRole("textbox", { name: "Cena" }).fill("80");
    await rezerwacja.getByRole("radio", { name: "za grupę" }).click();
    await expect(rezerwacja.getByRole("radio", { name: "Opłacona" })).toBeChecked();
    await rezerwacja.getByRole("button", { name: "Dodaj rezerwację" }).click();
    await expect(rezerwacja).toBeHidden();

    // W Pieniądzach: kategoria Podróże i odznaka wyjazdu
    const zaplata = page.getByRole("row").filter({ hasText: "Muzeum Azulejo" });
    await page.goto("/pieniadze");
    await expect(zaplata).toContainText("−80,00 zł");
    await expect(zaplata).toContainText("Podróże");
    await expect(zaplata.getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", adres);

    await wKalendarzu(true);

    // Pasek liczy nadchodzące, a Ctrl K znajduje rezerwację po kodzie
    await expect(page.getByRole("navigation", { name: "Główna nawigacja" }).getByRole("link", { name: "Podróże 1" })).toBeVisible();
    const szukaj = page.getByRole("dialog", { name: "Szukaj" });
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(szukaj).toBeVisible({ timeout: 1000 });
    }).toPass();
    await szukaj.getByRole("combobox", { name: "Szukaj" }).fill("qx7r");
    await szukaj.getByRole("option", { name: /Muzeum Azulejo/ }).click();
    await expect(page).toHaveURL(new RegExp(`${adres}$`));

    // Usunięcie z zostawieniem zapłat: stały blok wraca, wydatek zostaje
    await page.goto("/podroze");
    await page.getByRole("button", { name: "Więcej: Lizbona" }).click();
    await page.getByRole("menuitem", { name: "Usuń wyjazd" }).click();
    await page
      .getByRole("dialog", { name: "Usunąć wyjazd „Lizbona”?" })
      .getByRole("button", { name: /^Usuń wyjazd, zostaw zapłaty/ })
      .click();
    await expect(toast(page, "Wyjazd „Lizbona” w Koszu")).toBeVisible();
    expect(await pominiete()).toEqual([]);
    await wKalendarzu(false);
    await page.goto("/pieniadze");
    await expect(zaplata).toContainText("−80,00 zł");

    // Przywrócony z Kosza ma z powrotem plan, rezerwację i pominięte bloki
    await page.goto("/ustawienia/kosz");
    const wKoszu = page.getByRole("main").getByRole("listitem", { name: "Lizbona", exact: true });
    await expect(wKoszu).toContainText("Wyjazd · ");
    const zapis = poZapisie(page);
    await wKoszu.getByRole("button", { name: "Przywróć" }).click();
    await zapis;
    expect(await pominiete()).toEqual([start, srodek, koniec]);
    await wKalendarzu(true);
    await page.goto("/pieniadze");
    await expect(zaplata.getByRole("link", { name: "Lizbona" })).toHaveAttribute("href", adres);
  });
});
