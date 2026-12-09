import { expect, test } from "@playwright/test";

import { adminClient } from "./helpers/konto";
import { kliknijSlot, poZapisie, WTOREK } from "./helpers/kalendarz";
import { dzisWarszawa, przesunDate, zalozKontoNawykow } from "./helpers/nawyki";
import { dzienTygodnia, etykietaDnia, zasiejBieg, zasiejSzablon } from "./helpers/sport";

// Sport pracuje na „dziś” w strefie profilu (Europe/Warsaw): wystąpienia szablonów liczą się od dziś,
// a nowy bieg z przycisku ma dzisiejszą datę. Dane zasiewamy więc względem prawdziwego dziś.
// Konta testowe nie mają kategorii, więc podgląd w kalendarzu głównym jest widoczny (brak kategorii „Sport”).

test.describe("sport (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
  });

  test("planowanie siłowni: okno z menu zapisuje trening na jutro, bez otwierania dziennika", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /Zaplanuj trening/ }).click();
    const okno = page.getByRole("dialog", { name: "Zaplanuj trening na siłowni" });
    await okno.getByRole("radio", { name: "Jutro" }).click();
    await okno.getByRole("button", { name: "90 min" }).click();
    await okno.getByRole("button", { name: "Zaplanuj" }).click();
    await expect(okno).toBeHidden();
    await expect(page).toHaveURL(/\/sport/);

    const { data } = await adminClient()
      .from("sport_sessions")
      .select("start_local, end_local, completed")
      .eq("user_id", userId)
      .eq("type", "gym");
    expect(data).toHaveLength(1);
    expect(data![0].start_local.slice(0, 10)).toBe(przesunDate(dzisWarszawa(), 1));
    // Start to bieżąca godzina, a okno przycina koniec do 23:59, więc późnym wieczorem trening jest krótszy
    const start = data![0].start_local;
    const doPolnocy = 1439 - (Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16)));
    expect(Date.parse(data![0].end_local!) - Date.parse(start)).toBe(Math.min(90, doPolnocy) * 60_000);
    expect(data![0].completed).toBe(false);
  });

  test("„Nowy bieg” 10 km w 58:00 → tempo 5:48 → bieg w kalendarzu Sportu i głównym, karta biegu na Dziś", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    await page.goto("/sport");
    const web = page.getByTestId("web-sport");

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Bieg/ }).click();
    const okno = page.getByRole("dialog", { name: "Nowy bieg" });
    await okno.getByLabel("Dystans (km)").fill("10");
    await okno.getByLabel("Czas", { exact: true }).fill("58:00");
    await expect(okno.getByTestId("tempo")).toHaveText("5:48 /km");
    await okno.getByRole("button", { name: "Zapisz bieg" }).click();
    await expect(okno).toBeHidden();

    // Kalendarz Sportu: wykonany bieg w dzisiejszej komórce
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(
      web.getByRole("button", {
        name: `Spokojny, ${etykietaDnia(dzis)}`,
        exact: true,
      }),
    ).toBeVisible();

    // Kalendarz główny: podgląd prowadzi do dymku biegu na /sport
    await page.goto(`/kalendarz?widok=tydzien&data=${dzis}`);
    const podglad = page.getByRole("link", { name: /Spokojny/ });
    await expect(podglad).toBeVisible();
    await expect(podglad).toHaveAttribute(
      "href",
      new RegExp(`^/sport\\?miesiac=${dzis.slice(0, 7)}&wybrany=s:`),
    );
    await podglad.click();
    await expect(page).toHaveURL(/\/sport\?miesiac=.*&wybrany=s:/);
    await expect(page.getByRole("dialog", { name: "Spokojny" })).toBeVisible();

    // Dziś: karta „Bieg w tygodniu” liczy dzisiejszy bieg
    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-dzis").getByRole("region", { name: "Bieg w tygodniu" }),
    ).toContainText("+10 km po dzisiejszym biegu");
  });

  test("szablon „Push” → plan w kalendarzu → Rozpocznij → puste serie → ✓ → Zakończ → drugi start z wynikami w „Poprzednio”", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const dzis = dzisWarszawa();
    // Drugi start musi być innym wystąpieniem (jedna sesja na szablon i dzień), więc szablon ma też jutro
    const jutro = przesunDate(dzis, 1);
    await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(dzis), dzienTygodnia(jutro)],
      startTime: "18:00",
      cwiczenia: [
        { name: "Wyciskanie", sets: 2, reps: "8–10" },
        { name: "Pompki", sets: 1, reps: "12" },
      ],
    });

    // Plan z szablonu w kalendarzu głównym (przerywana ramka)
    await page.goto(`/kalendarz?widok=tydzien&data=${dzis}`);
    await expect(
      page.getByRole("link", { name: /Push/ }).first(),
    ).toHaveAttribute("data-planned", "true");

    await page.goto("/sport");
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await web
      .getByRole("button", { name: `Push, ${etykietaDnia(dzis)}`, exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Push" })
      // Plan: „Zacznij trening”; w trakcie bloku (zegar) dymek ma „Zapisz wynik”, które też otwiera trening
      .getByRole("button", { name: /^(Zacznij trening|Zapisz wynik)$/ })
      .click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    const sesjaId = page.url().split("/").pop() ?? "";

    const trening = page.getByTestId("gym");
    // Serie z szablonu są puste (bez historii podpowiedź powtórzeń z „8–10”)
    const kg1 = trening.getByLabel("Wyciskanie, seria 1, ciężar");
    const kg2 = trening.getByLabel("Wyciskanie, seria 2, ciężar");
    const powt1 = trening.getByLabel("Wyciskanie, seria 1, powtórzenia");
    const powt2 = trening.getByLabel("Wyciskanie, seria 2, powtórzenia");
    await expect(kg1).toHaveValue("");
    await expect(powt1).toHaveValue("");
    await expect(powt1).toHaveAttribute("placeholder", "8");

    await kg1.fill("60");
    await kg1.press("Enter");
    await powt1.fill("8");
    await powt1.press("Enter");
    await trening.getByRole("button", { name: "Wyciskanie, seria 1 zrobiona" }).click();
    await kg2.fill("62,5");
    await kg2.press("Enter");
    await powt2.fill("8");
    await powt2.press("Enter");
    await trening.getByRole("button", { name: "Wyciskanie, seria 2 zrobiona" }).click();
    await expect(trening.getByTestId("serie")).toHaveText("2 / 3");
    await expect(trening.getByTestId("objetosc")).toHaveText("980 kg");

    // Zapisy serii idą w tle — czekamy, aż są w bazie, zanim zakończymy trening
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("gym_sets")
          .select("weight_kg, done")
          .eq("session_id", sesjaId)
          .eq("done", true);
        return (data ?? []).map((s) => Number(s.weight_kg)).sort();
      })
      .toEqual([60, 62.5]);

    await trening.getByRole("button", { name: "Zakończ trening" }).click();
    const okno = page.getByRole("dialog", { name: "Zakończyć trening?" });
    await expect(okno).toContainText("1 nieodhaczona seria zostanie pominięta.");
    await okno.getByRole("button", { name: "Zapisz trening" }).click();
    await expect(page).toHaveURL(/\/sport\?miesiac=\d{4}-\d{2}$/);

    // Drugi start: jutrzejsze wystąpienie z kalendarza Sportu
    await page.getByTestId("web-sport").getByRole("radio", { name: "Kalendarz" }).click();
    await page
      .getByTestId("web-sport")
      .getByRole("button", {
        name: `Push, ${etykietaDnia(jutro)}`,
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog", { name: "Push" })
      // Plan: „Zacznij trening”; w trakcie bloku (zegar) dymek ma „Zapisz wynik”, które też otwiera trening
      .getByRole("button", { name: /^(Zacznij trening|Zapisz wynik)$/ })
      .click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    expect(page.url().split("/").pop()).not.toBe(sesjaId);
    // Next trzyma poprzednią trasę treningu ukrytą w DOM — bierzemy tylko widoczny ekran
    const drugi = page.getByTestId("gym").filter({ visible: true });
    // Puste serie, a „Poprzednio” z pierwszego treningu; odhaczenie wpisuje wynik
    await expect(drugi.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("");
    await drugi.getByRole("button", { name: "Wyciskanie, seria 1 zrobiona" }).click();
    await expect(drugi.getByLabel("Wyciskanie, seria 1, ciężar")).toHaveValue("60");
    await expect(drugi.getByRole("button", { name: /Wpisz poprzedni wynik 62,5 × 8/ })).toBeVisible();
  });

  test("„Pomiń” wystąpienie szablonu → znika, także po odświeżeniu", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    // Jutro: dzisiejszy plan w trakcie bloku (zegar) nie ma „Pomiń”
    const jutro = przesunDate(dzisWarszawa(), 1);
    const { id: szablonId } = await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(jutro)],
      cwiczenia: [{ name: "Wyciskanie", sets: 3, reps: "8" }],
    });

    await page.goto(`/sport?miesiac=${jutro.slice(0, 7)}`);
    const web = page.getByTestId("web-sport");
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    const plan = web.getByRole("button", {
      name: `Push, ${etykietaDnia(jutro)}`,
      exact: true,
    });
    await plan.click();
    await page
      .getByRole("dialog", { name: "Push" })
      .getByRole("button", { name: "Pomiń" })
      .click();
    await expect(plan).toBeHidden();

    // Pominięcie jest zapisane, więc po odświeżeniu wystąpienie nie wraca
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("template_skips")
          .select("date")
          .eq("template_id", szablonId);
        return (data ?? []).map((s) => s.date);
      })
      .toEqual([jutro]);
    await page.reload();
    await expect(
      web.getByRole("heading", { name: "Sport", level: 1 }),
    ).toBeVisible();
    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(plan).toBeHidden();
  });

  test("„Usuń” w tabeli: bez okna, wiersz znika, „Cofnij” przywraca; bez cofnięcia po 5 s biegu nie ma w bazie", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await zasiejBieg(userId, { dniTemu: 1, km: 8, sekundy: 2880 });
    await page.goto("/sport");
    const tabela = page.getByTestId("web-sport").getByRole("table");

    await tabela.getByRole("button", { name: "Usuń: Spokojny" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(tabela.getByText("Spokojny")).toBeHidden();
    await expect(page.getByText("Usunięto „Spokojny”")).toBeVisible();
    await page.getByRole("button", { name: "Cofnij" }).click();
    await expect(tabela.getByText("Spokojny")).toBeVisible();

    await tabela.getByRole("button", { name: "Usuń: Spokojny" }).click();
    await expect(tabela.getByText("Spokojny")).toBeHidden();
    await expect
      .poll(
        async () => {
          const { data } = await adminClient()
            .from("sport_sessions")
            .select("id")
            .eq("user_id", userId);
          return data?.length;
        },
        { timeout: 15_000 },
      )
      .toBe(0);
  });

  test("„Nowy wpis” w kalendarzu → Bieg otwiera okno biegu, Siłownia pusty trening", async ({
    page,
  }, info) => {
    await zalozKontoNawykow(page, info.project.name);
    const tydzien = `/kalendarz?widok=tydzien&data=${WTOREK}`;
    await page.goto(tydzien);

    // Slot 10:00 we wtorek
    await kliknijSlot(page, WTOREK, 600);
    await page
      .getByRole("dialog", { name: "Nowy wpis" })
      .getByRole("link", { name: /Bieg/ })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/sport\\?nowy=bieg&data=${WTOREK}&godzina=10:00`),
    );
    const okno = page.getByRole("dialog", { name: "Nowy bieg" });
    await expect(
      okno.getByRole("button", { name: "Start", exact: true }),
    ).toContainText("10:00");
    await okno.getByRole("button", { name: "Anuluj" }).click();

    await page.goto(tydzien);
    await kliknijSlot(page, WTOREK, 600);
    await page
      .getByRole("dialog", { name: "Nowy wpis" })
      .getByRole("link", { name: /Siłownia/ })
      .click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    await expect(
      page
        .getByTestId("gym")
        .getByRole("heading", { name: "Trening siłowy", level: 1 }),
    ).toBeVisible();
  });
});

test.describe("sport (telefon)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
  });

  test("„Dodaj trening” → bieg → lista miesiąca; szablon dziś → trening startuje → licznik serii", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [],
      cwiczenia: [{ name: "Wyciskanie", sets: 2, reps: "8" }],
    });

    await page.goto("/sport");
    const m = page.getByTestId("m-sport");
    const dodaj = page.getByRole("dialog", { name: "Dodaj trening" });
    await m.getByRole("button", { name: "Dodaj trening" }).click();
    await dodaj.getByRole("button", { name: /^Bieg/ }).click();
    // Pełny ekran MNRunNew: kafle Dystans i Czas
    const arkusz = page.getByRole("dialog", { name: "Nowy bieg" });
    await arkusz.getByLabel("Dystans (km)").fill("10,5");
    await arkusz.getByLabel("Czas", { exact: true }).fill("53:00");
    const zapis = poZapisie(page);
    await arkusz.getByRole("button", { name: "Zapisz", exact: true }).click();
    await zapis;
    await expect(arkusz).toBeHidden();
    await expect(m.getByRole("button", { name: /^Spokojny/ })).toBeVisible();

    // Szablon z okna „Dodaj trening” dziś startuje trening od razu (MNSportAdd → MNGym)
    await m.getByRole("button", { name: "Dodaj trening" }).click();
    await dodaj.getByRole("button", { name: "Push", exact: true }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
    const trening = page.getByTestId("gym");
    const pasek = trening.getByTestId("gym-telefon");
    await expect(pasek).toContainText("0/2");
    await trening.getByRole("button", { name: "Wyciskanie, seria 1 zrobiona" }).click();
    await expect(pasek).toContainText("1/2");
  });
});
