import { mkdirSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  zalozKontoKalendarza,
  zasiejBlok,
  zasiejOdnowienie,
  zasiejZadanie,
  WTOREK,
} from "./helpers/kalendarz";
import {
  dzisWarszawa,
  przesunDate,
  zalozKontoNawykow,
  zasiejNawyk,
  zasiejSen,
} from "./helpers/nawyki";
import { kontoWPoludnie, zasiejProjekt } from "./helpers/projekty";
import {
  dzienTygodnia,
  zasiejBieg,
  zasiejSzablon,
  zasiejTrening,
} from "./helpers/sport";
import {
  utworzTabele,
  utworzWebsites,
  idSubskrypcji,
  utworzSubscriptions,
  zalozKontoStron,
  zasiejStroneSubskrypcji,
  zasiejWiersze,
} from "./helpers/strony";
import {
  adminClient,
  createConfirmedUser,
  createUserAtOnboardingEnd,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./helpers/konto";

// Zrzuty ekranów do ręcznego porównania z makietami. Test pada tylko, gdy strona się nie renderuje.
// Zrzuty: test-results/visual/<ekran>-web.png; zrzuty makiet: `pnpm mockups:shots` → test-results/mockups/<Makieta>.png.
const KATALOG = "test-results/visual";
// Zrzuty bez animacji JS (wejście kart motion, NumberTicker): stabilny obraz, jak reguła reduced-motion w globals.css
test.use({ reducedMotion: "reduce" });

async function zrzut(page: Page, ekran: string, projekt: string) {
  mkdirSync(KATALOG, { recursive: true });
  // Czcionki z pakietu `geist` muszą się załadować, zanim zrobimy zrzut
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${KATALOG}/${ekran}-${projekt}.png`,
    fullPage: true,
  });
}

// Ekrany bez sesji: ścieżka, nagłówek strony (dowód renderu) i makiety (web / telefon)
const EKRANY_PUBLICZNE = [
  {
    ekran: "logowanie",
    sciezka: "/logowanie",
    tekst: /Zaloguj się do rhytm|Witaj z powrotem/,
    makieta: "CLogin / CMLogin",
  },
  {
    ekran: "rejestracja",
    sciezka: "/rejestracja",
    tekst: "Załóż konto",
    makieta: "CRegister / CMRegister",
  },
  {
    ekran: "reset-hasla",
    sciezka: "/reset-hasla",
    tekst: /Nie pamiętasz hasła\?|Reset hasła/,
    makieta: "CForgot / CMForgot",
  },
  {
    ekran: "link-wygasl",
    sciezka: "/link-wygasl",
    tekst: "Link wygasł",
    makieta: "CEmailConfirmed / CMEmailLink (stan „Link wygasł”)",
  },
];

for (const { ekran, sciezka, tekst, makieta } of EKRANY_PUBLICZNE) {
  test(`zrzut ${sciezka} (makieta ${makieta})`, async ({ page }, info) => {
    await page.goto(sciezka);
    await expect(
      page.getByRole("heading", { level: 1, name: tekst }),
    ).toBeVisible();
    await zrzut(page, ekran, info.project.name);
  });
}

test("zrzut 404 dla gościa (makieta CNotFound)", async ({ page }, info) => {
  // /dev/* przechodzi przez proxy bez logowania, więc zwykła 404 pokazuje się gościowi bez przekierowania
  const odpowiedz = await page.goto("/dev/nie-ma-takiej-strony");
  expect(odpowiedz?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Tej strony nie ma" }),
  ).toBeVisible();
  await zrzut(page, "404", info.project.name);
});

test("zrzut /potwierdzono (makiety CEmailConfirmed, CMEmailLink)", async ({
  page,
}, info) => {
  await page.goto("/potwierdzono");
  await expect(
    page.getByRole("heading", { name: "E-mail potwierdzony" }),
  ).toBeVisible();
  await zrzut(page, "potwierdzono", info.project.name);
});

test("zrzut /dev/kontrolki (bez makiety)", async ({ page }, info) => {
  // Strona istnieje tylko poza produkcją; na `pnpm start` zwraca 404
  const odpowiedz = await page.goto("/dev/kontrolki");
  test.skip(
    odpowiedz?.status() === 404,
    "/dev/kontrolki działa tylko w trybie dev",
  );
  await zrzut(page, "kontrolki", info.project.name);
});

test.describe("ekrany z sesją", () => {
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("zrzut /dzis, pusty (makieta S2EmptyToday)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    await expect(
      page.getByTestId("web-dzis").getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    await zrzut(page, "dzis", info.project.name);
  });

  test("zrzuty /dzis, pełne (makieta S2Today)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const { userId, kategorie } = await zalozKontoKalendarza(page, projekt);
    const dzis = dzisWarszawa();
    // Bloki dnia (jeden z zadaniami), nawyki, bieg i siłownia, sen z kilku nocy
    const matematyka = await zasiejBlok(userId, {
      title: "Matematyka",
      date: dzis,
      startMin: 600,
      durationMin: 90,
      categoryId: kategorie["Nauka"],
    });
    await zasiejZadanie(userId, matematyka, dzis, "Zadania z analizy", true);
    await zasiejZadanie(userId, matematyka, dzis, "Powtórka wzorów");
    await zasiejZadanie(userId, matematyka, dzis, "Lista 4");
    await zasiejBlok(userId, {
      title: "Projekt",
      date: dzis,
      startMin: 780,
      durationMin: 120,
      categoryId: kategorie["Praca"],
    });
    await zasiejBlok(userId, {
      title: "Angielski",
      date: dzis,
      startMin: 1200,
      durationMin: 60,
      categoryId: kategorie["Nauka"],
    });
    await zasiejBieg(userId, { dniTemu: 0, km: 8, sekundy: 2880 });
    await zasiejBieg(userId, {
      dniTemu: 2,
      km: 6,
      sekundy: 1860,
      kind: "tempo",
    });
    await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(dzis)],
      startTime: "18:00",
      cwiczenia: [{ name: "Wyciskanie leżąc", sets: 3, reps: "8" }],
    });
    const woda = await zasiejNawyk(userId, { name: "Woda 2 l" });
    await zasiejNawyk(userId, { name: "Czytanie" });
    await zasiejNawyk(userId, { name: "Rozciąganie" });
    const { error } = await adminClient()
      .from("habit_checks")
      .insert(
        [0, 1, 2].map((i) => ({
          habit_id: woda,
          user_id: userId,
          date: przesunDate(dzis, -i),
        })),
      );
    if (error)
      throw new Error(`Nie udało się zasiać odhaczeń: ${error.message}`);
    for (let i = 0; i < 4; i++)
      await zasiejSen(userId, i, i % 2 === 0 ? "23:15" : "00:05", "07:00");
    await page.goto("/dzis");
    const web = page.getByTestId("web-dzis");
    await expect(
      web.getByRole("region", { name: "Odczyt dnia" }),
    ).toBeVisible();
    await zrzut(page, "dzis-pelne", projekt);

    // Okno „Podsumuj dzień” (CMDaySummary)
    // Przycisk z nagłówka (pierwszy w DOM)
    await web.getByRole("button", { name: /^Podsumuj dzień/ }).first().click();
    await expect(page.getByRole("dialog", { name: "Podsumuj dzień" })).toBeVisible();
    await zrzut(page, "dzis-podsumuj-dzien", projekt);
  });

  test("zrzuty /onboarding/1–5 (makiety NWOnboardingFlow / MNOnboardingFlow)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createUserAtOnboardingEnd(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/onboarding\/5$/);
    for (const krok of [1, 2, 3, 4, 5]) {
      await page.goto(`/onboarding/${krok}`);
      await expect(
        page.getByRole("button", { name: /^(Dalej|Dalej bez kalendarza|Zacznij korzystać)$/ }).locator("visible=true"),
      ).toBeVisible();
      await zrzut(page, `onboarding-${krok}`, info.project.name);
    }
  });

  test("zrzuty /ustawienia/ogolne (makiety Settings, CMSettingsGeneral)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/ustawienia/ogolne");
    await expect(
      page.getByRole("heading", { name: "Profil", exact: true }),
    ).toBeVisible();
    await zrzut(page, "ustawienia-ogolne", info.project.name);
  });

  test("zrzuty /ustawienia/konto i /ustawienia/powiadomienia (makiety S2SettingsAccount, S2SettingsNotifications, CMSettingsAccount, CMSettingsNotifications)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoNawykow(page, projekt);
    // Trzy nawyki jak w makiecie; dwa z przypomnieniem
    const woda = await zasiejNawyk(userId, { name: "Woda 2 l" });
    await zasiejNawyk(userId, {
      name: "Rozciąganie",
      type: "weekdays",
      weekdays: [1, 3, 5, 7],
    });
    await zasiejNawyk(userId, {
      name: "Angielski",
      type: "times_per_week",
      timesPerWeek: 4,
    });
    const admin = adminClient();
    await admin.from("habits").update({ remind_at: "12:00" }).eq("id", woda);
    await admin
      .from("notification_settings")
      .upsert(
        { user_id: userId, habits_enabled: true, quiet_enabled: true },
        { onConflict: "user_id" },
      );

    await page.goto("/ustawienia/konto");
    await expect(
      page.getByRole("heading", { name: "Sesje", exact: true }),
    ).toBeVisible();
    await zrzut(page, "ustawienia-konto", projekt);

    await page.goto("/ustawienia/powiadomienia");
    await expect(
      page.getByRole("heading", { name: "Przypomnienia nawyków" }),
    ).toBeVisible();
    // Stan push wykryty po stronie przeglądarki (w CI bez VAPID: „nieskonfigurowany”)
    await expect(
      page
        .getByTestId("karta-powiadomienia")
        .getByRole("switch", { name: "Push na tym urządzeniu" }),
    ).toHaveAttribute("aria-disabled", "true");
    await zrzut(page, "ustawienia-powiadomienia", projekt);
  });

  test("zrzut 404 po zalogowaniu (makieta CNotFound)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/xyz");
    await expect(
      page.getByRole("heading", { name: "Tej strony nie ma" }),
    ).toBeVisible();
    await zrzut(page, "404-zalogowany", info.project.name);
  });

  test("zrzuty /kalendarz i /ustawienia/kalendarz (makiety Calendar…, BlockDialog, ScopeDialog, CategoryDialog, Settings)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const { userId, kategorie } = await zalozKontoKalendarza(page, projekt);
    // Stały tydzień z kilkoma blokami: seria z zadaniami, blok jednorazowy i dwa nakładające się
    const matematyka = await zasiejBlok(userId, {
      title: "Matematyka",
      date: WTOREK,
      startMin: 600,
      categoryId: kategorie["Nauka"],
      recurrence: { freq: "weekly" },
    });
    await zasiejZadanie(userId, matematyka, WTOREK, "Zadania z analizy", true);
    await zasiejZadanie(userId, matematyka, WTOREK, "Powtórka wzorów");
    await zasiejBlok(userId, {
      title: "Bieg",
      date: "2027-01-13",
      startMin: 420,
      categoryId: kategorie["Sport"],
    });
    await zasiejBlok(userId, {
      title: "Projekt",
      date: WTOREK,
      startMin: 840,
      durationMin: 120,
      categoryId: kategorie["Praca"],
    });
    await zasiejBlok(userId, {
      title: "Siłownia",
      date: "2027-01-14",
      startMin: 1080,
      categoryId: kategorie["Sport"],
    });

    const tydzien = `/kalendarz?widok=tydzien&data=${WTOREK}`;
    const blok = page.getByRole("button", { name: /Matematyka/ });

    await page.goto(tydzien);
    await expect(blok).toBeVisible();
    await zrzut(page, "kalendarz-tydzien", projekt);

    // Dymek bloku i okno zakresu (edycja bloku z serii)
    await blok.click();
    await expect(
      page.getByRole("dialog", { name: "Szczegóły bloku" }),
    ).toContainText("Powtórka wzorów");
    await zrzut(page, "kalendarz-dymek-bloku", projekt);
    await page.getByRole("button", { name: "Edytuj" }).click();
    await expect(
      page.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(
      page.getByRole("dialog", {
        name: "Zapisać zmianę w bloku cyklicznym?",
      }),
    ).toBeVisible();
    await zrzut(page, "kalendarz-okno-zakresu", projekt);
    await page.getByRole("button", { name: "Anuluj" }).click();
    // Anuluj w oknie zakresu wraca do formularza bloku
    await expect(
      page.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByRole("button", { name: "Dodaj blok", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeVisible();
    await zrzut(page, "kalendarz-okno-nowy-blok", projekt);

    // Web nie ma panelu kategorii: okno kategorii z „+ Nowa” w oknie bloku
    await page.getByRole("button", { name: "+ Nowa" }).click();
    await expect(
      page.getByRole("dialog", { name: "Nowa kategoria" }),
    ).toBeVisible();
    await zrzut(page, "kalendarz-okno-kategorii", projekt);
    // Anuluj w oknie kategorii wraca do okna bloku
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog", { name: "Nowy blok" })).toBeVisible();
    await page.getByRole("button", { name: "Anuluj" }).click();

    await page.goto(`/kalendarz?widok=dzien&data=${WTOREK}`);
    await expect(page.getByTestId("przewijanie")).toBeVisible();
    await zrzut(page, "kalendarz-dzien", projekt);

    await page.goto(`/kalendarz?widok=miesiac&data=${WTOREK}`);
    await expect(page.getByTestId(`komorka-${WTOREK}`)).toBeVisible();
    await zrzut(page, "kalendarz-miesiac", projekt);

    await page.goto("/ustawienia/kalendarz");
    await expect(
      page
        .getByTestId("karta-kategorie")
        .getByRole("heading", { name: "Kategorie" }),
    ).toBeVisible();
    await zrzut(page, "ustawienia-kategorie", projekt);
  });

  test("zrzuty odnowień w kalendarzu (makiety S2Calendar, S2CalendarRenewal, S2CalendarMonth)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const { userId, kategorie } = await zalozKontoKalendarza(page, projekt);
    await zasiejBlok(userId, {
      title: "Matematyka",
      date: WTOREK,
      startMin: 600,
      categoryId: kategorie["Nauka"],
    });
    // Netflix w sobotę stałego tygodnia (16.01.2027), co miesiąc 43 zł
    await zasiejOdnowienie(page, userId, {
      title: "Netflix",
      amount: 43,
      date: "2027-01-16",
    });

    await page.goto(`/kalendarz?widok=tydzien&data=${WTOREK}`);
    const wpis = page.getByRole("button", { name: "Netflix · 43,00 zł" });
    await expect(wpis).toBeVisible();
    await wpis.click();
    // Web: dymek z makiety CMCalendarRenewal (odnowienie tylko do podglądu w kalendarzu)
    await expect(
      page.getByRole("dialog", { name: "Odnowienie Netflix" }),
    ).toContainText("w kalendarzu tylko je widać");
    await zrzut(page, "kalendarz-dymek-odnowienia", projekt);

    await page.goto(`/kalendarz?widok=miesiac&data=${WTOREK}`);
    await expect(
      page
        .getByTestId("komorka-2027-01-16")
        .getByRole("button", { name: "Netflix · 43,00 zł" }),
    ).toBeVisible();
    await zrzut(page, "kalendarz-miesiac-odnowienie", projekt);
  });

  test("zrzuty /nawyki i /nawyki/[id] (makiety Habits, HabitDetail, HabitDialog, SleepDialog)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoNawykow(page, projekt);
    // Dwa nawyki z historią odhaczeń z ostatnich dni i 10 nocy snu; daty względem dziś, bo ekran zawsze pokazuje „dziś”
    const dzis = dzisWarszawa();
    const woda = await zasiejNawyk(userId, { name: "Woda 2 l", odDni: 40 });
    const czytanie = await zasiejNawyk(userId, {
      name: "Czytanie",
      odDni: 40,
      type: "weekdays",
      weekdays: [1, 2, 3, 4, 5],
    });
    const odhaczenia = [];
    for (let i = 1; i <= 20; i++) {
      if (i % 4 !== 0)
        odhaczenia.push({
          habit_id: woda,
          user_id: userId,
          date: przesunDate(dzis, -i),
        });
      if (i % 3 !== 0)
        odhaczenia.push({
          habit_id: czytanie,
          user_id: userId,
          date: przesunDate(dzis, -i),
        });
    }
    const { error } = await adminClient()
      .from("habit_checks")
      .insert(odhaczenia);
    if (error)
      throw new Error(`Nie udało się zasiać odhaczeń: ${error.message}`);
    for (let i = 0; i < 10; i++)
      await zasiejSen(
        userId,
        i,
        i % 3 === 0 ? "00:10" : "23:15",
        i % 2 === 0 ? "07:05" : "06:40",
      );

    await page.goto("/nawyki");
    const web = page.getByTestId("web-nawyki");
    await expect(web.getByRole("link", { name: "Woda 2 l" })).toBeVisible();
    await zrzut(page, "nawyki", projekt);

    await web
      .getByRole("button", { name: "Dodaj nawyk", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Nowy nawyk" }),
    ).toBeVisible();
    await zrzut(page, "nawyki-okno-nawyku", projekt);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    // Trzy ostatnie noce mają wpisy, więc okno otwiera edycję ostatniej
    await web.getByRole("button", { name: "Wpis snu", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Edytuj wpis snu" }),
    ).toBeVisible();
    await zrzut(page, "nawyki-okno-snu", projekt);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.goto(`/nawyki/${woda}`);
    await expect(
      page
        .getByTestId("web-nawyk")
        .getByRole("heading", { name: "Woda 2 l", level: 1 }),
    ).toBeVisible();
    await zrzut(page, "nawyk-szczegoly", projekt);
  });

  test("zrzuty /sport i podstron (makiety CMSport, CMRunDialog, CMRunStats, CMGymSummary, CMGymLog, CMWorkoutTemplates, CMExerciseDetail)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoNawykow(page, projekt);
    // Szablon na pojutrze (plan w kalendarzu), biegi z ostatnich tygodni i dwa treningi siłowe z seriami
    const dzis = dzisWarszawa();
    const { id: szablonId, cwiczenia } = await zasiejSzablon(userId, {
      name: "Push",
      weekdays: [dzienTygodnia(przesunDate(dzis, 2))],
      startTime: "18:30",
      cwiczenia: [
        { name: "Wyciskanie leżąc", sets: 3, reps: "8–10" },
        { name: "Wyciskanie nad głowę", sets: 3, reps: "10" },
      ],
    });
    for (const [dniTemu, km, sekundy, kind] of [
      [1, 8, 2880, "easy"],
      [4, 6, 1860, "tempo"],
      [8, 12, 4500, "long"],
      [12, 8, 2850, "easy"],
      [19, 10, 3420, "easy"],
      [26, 5, 1500, "intervals"],
    ] as const) {
      await zasiejBieg(userId, { dniTemu, km, sekundy, kind });
    }
    const lezac = cwiczenia["Wyciskanie leżąc"];
    const nadGlowe = cwiczenia["Wyciskanie nad głowę"];
    await zasiejTrening(userId, {
      dniTemu: 7,
      title: "Push",
      serie: [
        [60, 60, 57.5].map((kg) => ({ exerciseId: lezac, kg, reps: 8 })),
        [35, 35, 35].map((kg) => ({ exerciseId: nadGlowe, kg, reps: 10 })),
      ],
    });
    const trening = await zasiejTrening(userId, {
      dniTemu: 2,
      title: "Push",
      serie: [
        [62.5, 62.5, 60].map((kg) => ({ exerciseId: lezac, kg, reps: 8 })),
        [35, 37.5, 37.5].map((kg) => ({ exerciseId: nadGlowe, kg, reps: 9 })),
      ],
    });

    await page.goto("/sport");
    const web = page.getByTestId("web-sport");
    await expect(
      web.getByRole("heading", { name: "Sport", level: 1 }),
    ).toBeVisible();
    await zrzut(page, "sport", projekt);

    await web.getByRole("button", { name: "Dodaj trening" }).click();
    await page.getByRole("menuitem", { name: /^Bieg/ }).click();
    await expect(
      page.getByRole("dialog", { name: "Nowy bieg" }),
    ).toBeVisible();
    await zrzut(page, "sport-okno-biegu", projekt);
    await page.getByRole("button", { name: "Anuluj" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await web.getByRole("radio", { name: "Kalendarz" }).click();
    await expect(web.getByTestId("kalendarz-sportu")).toBeVisible();
    await zrzut(page, "sport-kalendarz", projekt);

    // Statystyki biegu
    await page.goto("/sport/bieg");
    await expect(
      page.getByRole("heading", { name: "Bieg / statystyki", level: 2 }),
    ).toBeVisible();
    await zrzut(page, "sport-bieg", projekt);

    // Zrobiony trening siłowy: podsumowanie, a po „Edytuj” wpis
    await page.goto(`/sport/trening/${trening}`);
    await expect(page.getByTestId("gym-summary")).toBeVisible();
    await zrzut(page, "sport-podsumowanie", projekt);
    await page.getByRole("button", { name: "Edytuj", exact: true }).click();
    await expect(page.getByRole("button", { name: "Gotowe" })).toBeVisible();
    await zrzut(page, "sport-trening", projekt);

    // Szablony: lista i edytor; szczegóły ćwiczenia
    await page.goto("/sport/szablony");
    await expect(
      page.getByRole("heading", { name: "Szablony", level: 1 }),
    ).toBeVisible();
    await zrzut(page, "sport-szablony", projekt);

    await page.goto(`/sport/szablony/${szablonId}`);
    await expect(
      page.getByRole("heading", { name: /^Edytuj: /, level: 1 }),
    ).toBeVisible();
    await zrzut(page, "sport-szablon-edytor", projekt);

    await page.goto(`/sport/cwiczenia/${lezac}`);
    await expect(
      page.getByRole("heading", { name: "Wyciskanie leżąc", level: 1 }),
    ).toBeVisible();
    await zrzut(page, "sport-cwiczenie", projekt);

    // Kalendarz główny z podglądem treningów (tydzień z treningiem sprzed 2 dni)
    await page.goto(`/kalendarz?widok=tydzien&data=${przesunDate(dzis, -2)}`);
    await expect(
      page.getByRole("link", { name: /Push/ }).first(),
    ).toBeVisible();
    await zrzut(page, "kalendarz-sport", projekt);
  });

  test("zrzuty /hasla (makiety CMVaultSetup, CMPasswordAdd, CMPasswords, CMPasswordCategories, CMVaultLocked, CMVaultReset)", async ({
    page,
  }, info) => {
    // PBKDF2 przy ustawieniu sejfu
    test.setTimeout(90_000);
    const projekt = info.project.name;
    await zalozKontoStron(page, projekt);

    // Tworzenie sejfu (CMVaultSetup)
    await page.goto("/hasla");
    const ustawianie = page.getByRole("dialog", {
      name: "Ustaw hasło główne sejfu",
    });
    await expect(ustawianie).toBeVisible();
    await zrzut(page, "hasla-ustawianie", projekt);
    const glowne = `Glowne-${Date.now()}-Kl3ucz!Dluuugie`;
    await ustawianie.getByLabel("Hasło główne", { exact: true }).fill(glowne);
    await ustawianie.getByLabel("Powtórz hasło", { exact: true }).fill(glowne);
    await ustawianie
      .getByRole("checkbox", {
        name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać.",
      })
      .click();
    await ustawianie.getByRole("button", { name: "Utwórz sejf" }).click();
    const pasek = page.getByRole("region", { name: "Stan sejfu" });
    await expect(pasek).toBeVisible({ timeout: 20_000 });

    // Okno hasła z generatorem (CMPasswordAdd)
    await page.locator("header").getByRole("button", { name: "Dodaj hasło", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Dodaj hasło" });
    await okno.getByLabel("Serwis", { exact: true }).fill("GitHub");
    await okno.getByLabel("Adres", { exact: true }).fill("github.com");
    await okno.getByLabel("Login", { exact: true }).fill("mejson");
    await okno.getByLabel("Hasło", { exact: true }).fill("Przykladowe-Haslo-1!");
    await zrzut(page, "hasla-dodawanie", projekt);
    await okno.getByRole("button", { name: "Dodaj do sejfu", exact: true }).click();

    // Otwarty sejf z policzonym raportem i szczegółami wpisu (CMPasswords)
    await expect(
      page.getByRole("region", { name: "GitHub" }).getByText(/^siła: mocne/),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await zrzut(page, "hasla-odblokowane", projekt);

    // Kategorie (CMPasswordCategories)
    await page.getByRole("button", { name: "Edytuj kategorie", exact: true }).click();
    const kategorie = page.getByRole("dialog", { name: "Kategorie" });
    await expect(kategorie).toBeVisible();
    await zrzut(page, "hasla-kategorie", projekt);
    await kategorie.getByRole("button", { name: "Gotowe", exact: true }).click();

    // Zablokowany sejf (CMVaultLocked): karta nad rozmytym szkieletem bez nazw wpisów
    await pasek.getByRole("button", { name: "Zablokuj teraz" }).click();
    const karta = page.getByRole("dialog", { name: "Sejf jest zablokowany" });
    await expect(karta).toBeVisible();
    await zrzut(page, "hasla-zablokowane", projekt);

    // Reset sejfu (CMVaultReset) z karty blokady
    await karta.getByRole("button", { name: "Nie pamiętasz hasła głównego?" }).click();
    const reset = page.getByRole("alertdialog", { name: "Zresetować sejf?" });
    await expect(reset.getByText("1 hasło i 0 notatek", { exact: true })).toBeVisible();
    await zrzut(page, "hasla-reset", projekt);
  });

  test("zrzuty modułów (makiety NWSidebar, S2Table, S2ColumnMenu, S2FilterPopover, S2TableMenu, S2PageMenu, S2SidebarCollapsed)", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoStron(page, projekt);

    // Katalog modułów: „+” przy „Moduły” (NWSidebar)
    await page
      .getByRole("navigation", { name: "Główna nawigacja", exact: true })
      .getByRole("button", { name: "Dodaj moduł" })
      .click();
    await expect(page.getByRole("menu", { name: "Dostępne moduły" })).toBeVisible();
    await zrzut(page, "moduly-dodaj", projekt);
    await page.keyboard.press("Escape");

    // Tabela (S2Table, ColumnMenu, FilterPopover)
    await utworzTabele(page, userId);
    await zrzut(page, "strony-tabela", projekt);
    await page
      .getByRole("columnheader")
      .getByRole("button", { name: "Status", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Kolumna Status" }),
    ).toBeVisible();
    await zrzut(page, "strony-menu-kolumny", projekt);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Filtruj", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Filtr" })).toBeVisible();
    await zrzut(page, "strony-filtr", projekt);
    await page.keyboard.press("Escape");
    // Menu „⋯” tabeli (S2TableMenu)
    await page.getByRole("button", { name: "Menu tabeli" }).click();
    await expect(
      page.getByRole("dialog", { name: "Ustawienia tabeli" }),
    ).toBeVisible();
    await zrzut(page, "strony-menu-tabeli", projekt);
    await page.keyboard.press("Escape");
    // Menu strony „⋯” w pasku bocznym (S2PageMenu)
    await page
      .getByRole("button", { name: "Menu strony Książki", exact: true })
      .click();
    await expect(
      page.getByRole("menu", { name: "Strona Książki" }),
    ).toBeVisible();
    await zrzut(page, "strony-menu-strony", projekt);
    await page.keyboard.press("Escape");
    // Schowany pasek boczny (S2SidebarCollapsed); potem z powrotem, żeby dalsze zrzuty miały pasek
    await page.keyboard.press("Control+\\");
    await expect(
      page.getByRole("navigation", { name: "Główna nawigacja (zwinięta)" }),
    ).toBeVisible();
    await zrzut(page, "strony-schowany-pasek", projekt);
    await page.keyboard.press("Control+\\");
    await expect(
      page.getByRole("navigation", { name: "Główna nawigacja", exact: true }),
    ).toBeVisible();

    // Okienko opcji komórki Status (S2Table, tsel) w nowym wierszu
    // „Nowy wiersz” zakłada wiersz na serwerze: wiersz pojawia się dopiero po odpowiedzi
    await page.getByRole("button", { name: "Nowy wiersz", exact: true }).last().click();
    await expect(page.locator("tbody tr:has(input)")).toHaveCount(1);
    await page
      .locator("tbody tr")
      .getByRole("button", { name: /^Status: / })
      .click();
    await expect(
      page.getByRole("textbox", { name: "Szukaj lub dodaj opcję" }),
    ).toBeVisible();
    await zrzut(page, "strony-okienko-opcji", projekt);
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("textbox", { name: "Szukaj lub dodaj opcję" }),
    ).toHaveCount(0);

    // Strona Kosza (S2Trash)
    await page.goto("/ustawienia/kosz");
    // Dwa nagłówki „Kosz” (pasek górny i tytuł strony)
    await expect(page.getByRole("heading", { name: "Kosz" }).filter({ visible: true }).first()).toBeVisible();
    await zrzut(page, "ustawienia-kosz", projekt);
  });

  // Projekty: portfel (tabela i tablica) i strona projektu (tablica i lista zadań)
  test("zrzuty /projekty i strony projektu (makiety CMProjects, CMProjectsBoard, CMProject, CMProjectList)", async ({ page }, info) => {
    const projekt = info.project.name;
    const { userId, dzis } = await kontoWPoludnie(page, projekt);
    const dzien = (n: number) => przesunDate(dzis, n);
    const { id } = await zasiejProjekt(userId, {
      title: "rhytm v3",
      start: dzien(-30),
      due: dzien(25),
      resumed: dzien(-30),
      repo: "mejson/rhytm",
      description: "Przebudowa aplikacji na nowy układ i własny system projektów.",
      milestones: [
        { name: "Fundament", from: dzien(-30), to: dzien(-12) },
        { name: "Moduły", from: dzien(-11), to: dzien(8) },
        { name: "Wydanie", from: dzien(9), to: dzien(25) },
      ],
      tasks: [
        { title: "Model danych", doneOn: dzien(-20), milestone: 0 },
        { title: "Logowanie", doneOn: dzien(-13), milestone: 0 },
        { title: "Kalendarz", doneOn: dzien(-6), milestone: 1 },
        { title: "Przegląd tygodnia", doneOn: dzien(-1), milestone: 1 },
        { title: "Ustawienia i kosz", status: "doing", due: dzien(2), priority: "hi", milestone: 1 },
        { title: "Eksport danych", due: dzien(6), milestone: 1 },
        { title: "Testy z użytkownikami", due: dzien(15), priority: "lo", milestone: 2 },
      ],
    });
    await zasiejProjekt(userId, { title: "Projekt z baz danych", area: "Studia", start: dzien(-20), due: dzien(5), resumed: dzien(-20), tasks: [{ title: "Schemat", doneOn: dzien(-9) }, { title: "Zapytania" }, { title: "Raport" }] });
    await zasiejProjekt(userId, { title: "Portfolio", status: "plan", area: "Klient", start: dzien(12), due: dzien(60) });
    await zasiejProjekt(userId, { title: "Strona Fanaberii", status: "done", area: "Klient", start: dzien(-60), due: dzien(-10), finished: dzien(-12), tasks: [{ title: "Wdrożenie", doneOn: dzien(-12) }] });

    await page.goto("/projekty");
    await expect(page.getByRole("tabpanel").getByRole("row").filter({ hasText: "rhytm v3" })).toHaveCount(1);
    await zrzut(page, "projekty", projekt);
    await page.getByRole("radio", { name: "Tablica" }).click();
    await expect(page.getByRole("article", { name: "Portfolio", exact: true })).toBeVisible();
    await zrzut(page, "projekty-tablica", projekt);

    await page.goto(`/projekty/${id}`);
    await expect(page.getByRole("article", { name: "Ustawienia i kosz", exact: true })).toBeVisible();
    await zrzut(page, "projekt", projekt);
    await page.getByRole("radio", { name: "Lista" }).click();
    await expect(page.getByText("Testy z użytkownikami")).toBeVisible();
    await zrzut(page, "projekt-lista", projekt);
  });

  // Strona z szablonu z danymi: Strony WWW
  test("zrzuty /strony Strony WWW z wierszami", async ({
    page,
  }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoStron(page, projekt);

    await utworzWebsites(page);
    const idStron = page.url().split("/").at(-1)!;
    await zasiejWiersze(userId, idStron, [
      { Nazwa: "rhytm", URL: "https://rhytm.app", Klient: "ja", Status: "Na żywo", Hosting: "Vercel" },
      { Nazwa: "Fanaberia", URL: "https://fanaberia.pl", Klient: "Fanaberia", Status: "W budowie", Hosting: "Framer" },
    ]);
    await page.reload();
    await expect(page.locator("tbody tr:has(input)")).toHaveCount(2);
    await zrzut(page, "strony-websites", projekt);
  });

  // Pieniądze: miesiąc i subskrypcje (tabela, karty), a okno „Nowe pole” na zwykłej stronie z szablonu
  test("zrzuty /pieniadze i /pieniadze/subskrypcje", async ({ page }, info) => {
    const projekt = info.project.name;
    const userId = await zalozKontoStron(page, projekt);
    await utworzSubscriptions(page);
    const dzis = dzisWarszawa();
    const kwota = (amount: number, cycle: "month" | "year") => ({ amount, cycle });
    await zasiejWiersze(userId, await idSubskrypcji(userId), [
      { Nazwa: "Spotify", "Kwota cykliczna": kwota(23.99, "month"), "Data odnowienia": dzis, Kategoria: "Rozrywka", Aktywna: true },
      { Nazwa: "Netflix", "Kwota cykliczna": kwota(43, "month"), "Data odnowienia": przesunDate(dzis, 6), Kategoria: "Rozrywka", Aktywna: true },
      { Nazwa: "Strava", "Kwota cykliczna": kwota(249.99, "year"), "Data odnowienia": przesunDate(dzis, 40), Kategoria: "Sport", Aktywna: true },
      { Nazwa: "Disney+", "Kwota cykliczna": kwota(37.99, "month"), "Data odnowienia": przesunDate(dzis, 9), Kategoria: "Rozrywka", Aktywna: false },
    ]);

    await page.goto("/pieniadze");
    await expect(page.getByRole("row").filter({ hasText: "Spotify" })).toHaveCount(1);
    await zrzut(page, "pieniadze", projekt);

    await page.goto("/pieniadze/subskrypcje");
    // Tabela „Subskrypcje”, nie podział na rodzaje nad nią
    await expect(page.getByRole("row").filter({ hasText: /Spotify|Netflix|Strava|Disney/ })).toHaveCount(4);
    await zrzut(page, "pieniadze-subskrypcje", projekt);
    await page.getByRole("radio", { name: "Karty" }).click();
    await expect(page.getByRole("article")).toHaveCount(4);
    await zrzut(page, "pieniadze-subskrypcje-karty", projekt);

    await page.goto(`/strony/${await zasiejStroneSubskrypcji(userId)}`);
    await page.getByRole("button", { name: "Dodaj kolumnę" }).click();
    const okno = page.getByRole("dialog", { name: "Nowe pole" });
    await okno.getByRole("button", { name: /Kwota cykliczna/ }).click();
    await expect(okno.getByText("inteligentne", { exact: true })).toBeVisible();
    await zrzut(page, "strony-nowe-pole-kwota", projekt);
  });
});
