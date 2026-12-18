import { adminClient } from "./helpers/konto";
import { expect, test } from "@playwright/test";

import { czekajNaSiatke, poZapisie, zasiejBlok } from "./helpers/kalendarz";
import {
  dzisWarszawa,
  policzNawyki,
  przesunDate,
  wpisySnu,
  zalozKontoNawykow,
  zasiejNawyk,
  zasiejNawykWBloku,
} from "./helpers/nawyki";

// Nawyki działają na „dziś” w strefie profilu (Europe/Warsaw), więc dane zasiewamy względem prawdziwego dziś (helpers/nawyki.ts).

test.describe("nawyki i sen (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nowy nawyk codziennie → odhaczenie dziś → „dziś 1 z 1” i stan po odświeżeniu", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");

    // Na nowym koncie przycisk jest w nagłówku i w pustym stanie
    await web.getByRole("button", { name: "Dodaj nawyk", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Nowy nawyk" });
    await okno.getByLabel("Nazwa").fill("Woda 2 l");
    // Domyślny harmonogram to „Codziennie”
    await expect(
      okno.getByRole("radio", { name: "Codziennie" }),
    ).toHaveAttribute("aria-checked", "true");
    await okno.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(okno).toBeHidden();
    await expect(web.getByRole("link", { name: "Woda 2 l" })).toBeVisible();

    // Pole w wierszu tabeli; drugie, o podobnej nazwie, jest na osi dnia
    const tabela = web.getByRole("region", { name: /· Nawyki · / });
    const pole = tabela.getByRole("row", { name: /Woda 2 l/ }).getByRole("checkbox");
    await expect(pole).not.toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 0 z 1/);
    const zapis = poZapisie(page);
    await pole.click();
    await expect(pole).toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 1 z 1/);
    await zapis;

    await page.reload();
    await expect(pole).toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 1 z 1/);
  });

  test("zmiana na „Wybrane dni” dodaje drugą pozycję w historii harmonogramu", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const id = await zasiejNawyk(userId, { name: "Czytanie" });
    await page.goto(`/nawyki/${id}`);
    const web = page.getByTestId("web-nawyk");

    // Oś harmonogramu: od najnowszej wersji
    const wersje = web.getByRole("region", { name: /· Harmonogram/ }).getByRole("listitem");
    await expect(wersje).toHaveCount(1);
    await expect(wersje).toContainText("codziennie");

    await web.getByRole("button", { name: "Edytuj" }).click();
    const okno = page.getByRole("dialog", { name: "Edytuj nawyk" });
    await okno.getByRole("radio", { name: "Wybrane dni" }).click();
    // Na start zaznaczone są dni robocze; po odjęciu wtorku i czwartku zostają pn, śr, pt
    for (const dzien of ["wtorek", "czwartek"]) {
      await okno.getByRole("button", { name: dzien, exact: true }).click();
    }
    await okno.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
    await expect(okno).toBeHidden();

    // Nowa wersja od dziś, stara ze skończonym zakresem („2–11 grudnia”)
    await expect(wersje).toHaveCount(2);
    await expect(wersje.first()).toContainText("pn · śr · pt");
    await expect(wersje.first()).toContainText(/od \d/);
    await expect(wersje.last()).toContainText("codziennie");
    await expect(wersje.last()).toContainText("–");
    await expect(wersje.last()).toContainText("poprzedni harmonogram");
  });

  test("szczegóły nawyku: wczorajszy zrobiony dzień → „Pominięte” → „Zrobione”", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const id = await zasiejNawyk(userId, { name: "Czytanie" });
    const dzis = dzisWarszawa();
    const wczoraj = przesunDate(dzis, -1);
    const { error } = await adminClient()
      .from("habit_checks")
      .insert({ habit_id: id, user_id: userId, date: wczoraj });
    expect(error).toBeNull();

    // Kalendarz startuje na bieżącym miesiącu; gdy wczoraj to poprzedni miesiąc, cofamy się o jeden
    const otworz = async () => {
      await page.goto(`/nawyki/${id}`);
      const web = page.getByTestId("web-nawyk");
      if (wczoraj.slice(0, 7) !== dzis.slice(0, 7)) {
        await web.getByRole("button", { name: "Poprzedni miesiąc" }).click();
      }
      // The streamed page is briefly in the DOM twice, once hidden
      return web.locator(`button[data-day="${wczoraj}"]:visible`);
    };

    // Klik w dzień tylko go wybiera, status zmienia się w panelu obok
    const status = (nazwa: string) =>
      page.getByRole("radiogroup", { name: "Status dnia" }).getByRole("radio", { name: nazwa, exact: true });

    let komorka = await otworz();
    await expect(komorka).toHaveAccessibleName(/, zrobione/);
    await komorka.click();
    await expect(komorka).toHaveAttribute("aria-pressed", "true");
    await expect(status("Zrobione")).toBeChecked();
    const zapis = poZapisie(page);
    await status("Pominięte").click();
    await expect(status("Pominięte")).toBeChecked();
    await expect(komorka).toHaveAccessibleName(/, pominięte/);
    await zapis;

    // Po odświeżeniu nadal pominięty
    komorka = await otworz();
    await expect(komorka).toHaveAccessibleName(/, pominięte/);
    await komorka.click();

    const zapis2 = poZapisie(page);
    await status("Zrobione").click();
    await expect(komorka).toHaveAccessibleName(/, zrobione/);
    await zapis2;
  });

  test("wykres „Pora”: po wpisie 23:30 → 07:00 słupek ostatniej nocy i średnie zasypianie", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Wpis snu" });
    await okno.getByLabel("Zaśnięcie", { exact: true }).fill("23:30");
    await okno.getByLabel("Pobudka", { exact: true }).fill("07:00");
    await okno.getByRole("button", { name: "Zapisz sen", exact: true }).click();
    await expect(okno).toBeHidden();
    const sen = web.getByRole("region", { name: /:: 07 · Sen/ });
    await sen.getByRole("radio", { name: "Pora", exact: true }).click();
    await expect(sen.getByText("plan: zasypiam 23:00")).toBeVisible();
    await expect(sen.getByRole("button", { name: /^Noc na / }).last()).toHaveAccessibleName(/7:30 h snu, 23:30 – 07:00$/);
    await expect(sen.getByText("Zasypianie").locator("xpath=..")).toContainText("23:30");
  });

  test("„Wpis snu” 23:30 → 07:00 daje „Ostatnia noc” 7:30; „Edytuj wpis” zmienia ten sam wpis", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");
    // Odczyt u góry też ma „Ostatnia noc”, ale jako grupę
    const noc = web.getByRole("region", { name: /· Ostatnia noc/ });

    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Wpis snu" });
    await okno.getByLabel("Zaśnięcie", { exact: true }).fill("23:30");
    await okno.getByLabel("Pobudka", { exact: true }).fill("07:00");
    await expect(okno.getByRole("group", { name: "Czas snu" })).toContainText("7:30");
    await okno.getByRole("button", { name: "Zapisz sen", exact: true }).click();
    await expect(okno).toBeHidden();
    await expect(noc).toHaveAccessibleName(/7:30 h$/);

    // Drugi „Wpis snu” otwiera najnowszą noc bez wpisu, więc nie nadpisze dzisiejszej
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    const dni = okno.getByRole("radiogroup", { name: "Dzień pobudki" }).getByRole("radio");
    await expect(dni.nth(0)).not.toBeChecked();
    await expect(dni.nth(1)).toBeChecked();
    await okno.getByRole("button", { name: "Anuluj", exact: true }).click();
    await expect(okno).toBeHidden();

    // Edycja startuje z zapisanymi godzinami i zapisuje zmianę w tym samym wpisie
    await noc.getByRole("button", { name: "Edytuj wpis" }).click();
    const edycja = page.getByRole("dialog", { name: "Edytuj wpis snu" });
    await expect(edycja.getByLabel("Zaśnięcie", { exact: true })).toHaveValue("23:30");
    await edycja.getByLabel("Zaśnięcie", { exact: true }).fill("23:00");
    await edycja.getByRole("button", { name: "Zapisz zmiany", exact: true }).click();
    // Błąd zapisu zostawiłby okno otwarte z komunikatem, więc zamknięcie oznacza brak błędu
    await expect(edycja).toBeHidden();
    await expect(noc).toHaveAccessibleName(/8:00 h$/);

    // Nadal jeden wpis (jeden na dzień), z nową godziną
    const wpisy = await wpisySnu(userId);
    expect(wpisy).toHaveLength(1);
    expect(wpisy[0].date).toBe(dzisWarszawa());
    expect(wpisy[0].slept_at.slice(0, 5)).toBe("23:00");
  });

  test("usunięcie nawyku w szczegółach: wraca na listę, nawyk znika także po odświeżeniu", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const id = await zasiejNawyk(userId, { name: "Do usunięcia" });
    await page.goto("/nawyki");
    await expect(
      page
        .getByTestId("web-nawyki")
        .getByRole("link", { name: "Do usunięcia" }),
    ).toBeVisible();

    await page.goto(`/nawyki/${id}`);
    await page
      .getByTestId("web-nawyk")
      .getByRole("button", { name: "Więcej akcji" })
      .click();
    await page.getByRole("menuitem", { name: "Usuń nawyk…" }).click();
    const okno = page.getByRole("alertdialog", {
      name: "Usunąć „Do usunięcia”?",
    });
    await okno.getByRole("button", { name: "Usuń nawyk", exact: true }).click();

    await expect(page).toHaveURL(/\/nawyki$/);
    const web = page.getByTestId("web-nawyki");
    await expect(web.getByText("Dodaj pierwszy nawyk albo wpis snu")).toBeVisible();
    await expect(web.getByRole("link", { name: "Do usunięcia" })).toHaveCount(
      0,
    );

    await page.reload();
    await expect(web.getByText("Dodaj pierwszy nawyk albo wpis snu")).toBeVisible();
    await expect(web.getByRole("link", { name: "Do usunięcia" })).toHaveCount(
      0,
    );
    expect(await policzNawyki(userId, "Do usunięcia")).toBe(0);
  });
});

test.describe("nawyki: archiwum i ilość (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("archiwizacja z menu → archiwum → przywrócenie", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await zasiejNawyk(userId, { name: "Medytacja" });
    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");

    await web.getByRole("button", { name: "Akcje: Medytacja" }).click();
    // Wiersz i licznik zmieniają się od razu, a archiwum czyta bazę: najpierw zapis
    const archiwizacja = poZapisie(page);
    await page.getByRole("menuitem", { name: "Archiwizuj" }).click();
    await expect(web.getByRole("link", { name: /^Archiwum\s*1$/ })).toBeVisible();
    await expect(web.getByRole("link", { name: "Medytacja" })).toHaveCount(0);
    await archiwizacja;

    await web.getByRole("link", { name: /^Archiwum\s*1$/ }).click();
    await expect(page).toHaveURL(/\/nawyki\/archiwum$/);
    // Wiersz znika od razu, więc na zapis trzeba poczekać osobno
    const zapis = poZapisie(page);
    await page.getByRole("button", { name: "Przywróć „Medytacja”" }).click();
    await expect(page.getByText("Nie masz zarchiwizowanych nawyków")).toBeVisible();
    await zapis;
    await page.goto("/nawyki");
    await expect(web.getByRole("link", { name: "Medytacja" })).toBeVisible();
  });

  test("nawyk „Ilość”: połowa celu nie odhacza, „Cały cel” odhacza", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");
    await web.getByRole("button", { name: "Dodaj nawyk", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Nowy nawyk" });
    await okno.getByLabel("Nazwa").fill("Woda");
    await okno.getByRole("radio", { name: "Ilość" }).click();
    await okno.getByLabel("Ilość", { exact: true }).fill("2");
    await okno.getByLabel("Jednostka").fill("l");
    await okno.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(okno).toBeHidden();

    // Pole w wierszu tabeli; drugie, o podobnej nazwie, jest na osi dnia
    const tabela = web.getByRole("region", { name: /· Nawyki · / });
    const pole = tabela.getByRole("row", { name: /Woda/ }).getByRole("checkbox");
    await expect(pole).toHaveAccessibleName("Woda: 0 z 2 l");
    await pole.click();
    const dymek = page.getByRole("dialog", { name: "Ilość: Woda" });
    await dymek.getByLabel("Zrobiona ilość").fill("1");
    await dymek.getByRole("button", { name: "Zapisz" }).click();
    await expect(pole).toHaveAccessibleName("Woda: 1 z 2 l");
    await expect(pole).not.toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 0 z 1/);

    await pole.click();
    await dymek.getByRole("button", { name: "Cały cel" }).click();
    await expect(pole).toHaveAccessibleName("Woda: 2 z 2 l");
    await expect(pole).toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 1 z 1/);
  });
});

test.describe("nawyk w bloku (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nawyk w bloku odhaczony w Kalendarzu jest odhaczony w Nawykach", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    const blokId = await zasiejBlok(userId, {
      title: "Poranna rutyna",
      date: dzis,
      startMin: 600,
      recurrence: { freq: "daily" },
    });
    const nawykId = await zasiejNawyk(userId, { name: "Czytanie" });
    await zasiejNawykWBloku(userId, nawykId, blokId);

    await page.goto(`/kalendarz?widok=dzien&data=${dzis}`);
    await czekajNaSiatke(page);
    await page.locator("#tresc").getByTestId(`kolumna-${dzis}`).getByRole("button", { name: /Poranna rutyna/ }).click();
    const wBloku = page
      .getByRole("dialog", { name: "Szczegóły bloku" })
      .getByRole("checkbox", { name: "Czytanie", exact: true });
    await expect(wBloku).not.toBeChecked();
    const zapis = poZapisie(page);
    await wBloku.click();
    await expect(wBloku).toBeChecked();
    await zapis;

    await page.goto("/nawyki");
    const tabela = page.getByTestId("web-nawyki").getByRole("region", { name: /· Nawyki · / });
    await expect(tabela.getByRole("row", { name: /Czytanie/ }).getByRole("checkbox")).toBeChecked();
    await expect(tabela).toHaveAccessibleName(/dziś 1 z 1/);
  });
});

test.describe("Dziś: nawyki na dziś (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nowe konto: „Dodaj nawyk” z Pierwszych kroków → okno → zapis → pole nawyku → klik odhacza", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    await page.goto("/dzis");
    const nawyki = page
      .getByTestId("web-dzis")
      .getByRole("region", { name: /· Nawyki · / });

    await page
      .getByTestId("web-dzis")
      .getByRole("button", { name: "Dodaj nawyk", exact: true })
      .first()
      .click();
    const okno = page.getByRole("dialog", { name: "Nowy nawyk" });
    await okno.getByLabel("Nazwa").fill("Woda");
    await okno.getByRole("button", { name: "Dodaj nawyk" }).click();
    await expect(okno).toBeHidden();

    const woda = nawyki.getByRole("button", { name: /^(Odhacz|Odznacz): Woda$/ });
    await expect(woda).toHaveAttribute("aria-pressed", "false");
    await expect(nawyki).toHaveAccessibleName(/dziś 0\/1/);

    const zapis = poZapisie(page);
    await woda.click();
    await expect(woda).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki).toHaveAccessibleName(/dziś 1\/1/);
    await zapis;
  });
});
