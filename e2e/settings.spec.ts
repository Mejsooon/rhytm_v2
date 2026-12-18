import { readFile } from "node:fs/promises";

import type { Browser } from "@playwright/test";
import { expect, settleNavigations, test } from "./helpers/test";

import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./helpers/konto";
import { akcjaZapisu, poZapisie } from "./helpers/kalendarz";
import { latestLinkFor } from "./helpers/mailpit";
import { utworzSubscriptions, wKoszu, zalozKontoStron, zasiejStrone, zasiejTabele } from "./helpers/strony";
import { dzisWarszawa, zalozKontoNawykow, zasiejNawyk } from "./helpers/nawyki";

test.describe("ustawienia ogólne", () => {
  // Krótszy limit akcji: przy błędzie widać, która linia utknęła (a nie ogólny timeout testu)
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("zmiana nazwy, walidacja wagi i cel snu", async ({ page }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    const userId = await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/ogolne");
    // Regresja: pasek zakładek nie może poszerzać strony
    await expect(
      page.getByRole("heading", { name: "Profil", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    // Każda zmiana zapisuje się sama po chwili: czekamy na odpowiedź akcji serwera
    const karta = (nazwa: string) => page.getByTestId(nazwa).filter({ visible: true });
    const zapis = () => poZapisie(page);

    // Karta Profil: zdjęcia nie ma (samo wgrywanie wymaga Storage, którego CI nie ma)
    await expect(karta("profile-card").getByText(/Bez zdjęcia pokażemy inicjał/)).toBeVisible();
    await expect(karta("profile-card").getByRole("button", { name: "Wgraj zdjęcie" })).toBeVisible();
    await expect(karta("profile-card").getByRole("button", { name: "Usuń" })).toHaveCount(0);
    await Promise.all([zapis(), karta("profile-card").getByLabel("Wyświetlana nazwa").fill("Nowa Nazwa")]);
    await expect(page.getByText("Zapisano · przed chwilą")).toBeVisible();

    // Cel snu 8 h → „+” → 8 h 15 min, treningi 3 → 4
    const licznik = (nazwa: string) => page.getByRole("group", { name: nazwa, exact: true }).filter({ visible: true });
    await expect(licznik("Cel snu")).toContainText("8 h");
    await Promise.all([zapis(), page.getByRole("button", { name: "Cel snu: więcej" }).click()]);
    await expect(licznik("Cel snu")).toContainText("8 h 15 min");
    await expect(licznik("Treningi w tygodniu")).toContainText("3 treningi");
    await Promise.all([zapis(), page.getByRole("button", { name: "Treningi w tygodniu: więcej" }).click()]);

    // Sport: wyłączone bieganie nie ma celu kilometrów; ostatniego sportu nie da się wyłączyć
    await expect(licznik("Kilometry biegu w tygodniu")).toContainText("25 km");
    const bieganie = karta("sport-card").getByRole("switch", { name: "Bieganie" });
    await Promise.all([zapis(), bieganie.click()]);
    await expect(licznik("Kilometry biegu w tygodniu")).toHaveCount(0);

    // Po odświeżeniu wszystko z bazy, nazwa także w pasku bocznym
    await page.reload();
    await expect(karta("profile-card").getByLabel("Wyświetlana nazwa")).toHaveValue("Nowa Nazwa");
    await expect(page.getByRole("navigation", { name: "Główna nawigacja" }).getByText("Nowa Nazwa")).toBeVisible();
    await expect(licznik("Cel snu")).toContainText("8 h 15 min");
    await expect(licznik("Treningi w tygodniu")).toContainText("4 treningi");
    await expect(bieganie).toHaveAttribute("aria-checked", "false");

    // Waga poza zakresem: komunikat przy polu i brak zapisu
    await karta("profile-card").getByLabel("Waga").fill("20");
    await expect(karta("profile-card").getByText("Podaj liczbę 30–250.")).toBeVisible();
    await page.waitForTimeout(1500);
    const { data } = await adminClient().from("profiles").select("weight_kg, sleep_goal_min").eq("user_id", userId).single();
    expect(data).toEqual({ weight_kg: null, sleep_goal_min: 495 });
  });
  test("Wygląd i region: format 12 h zapisuje się i zostaje po odświeżeniu (web)", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    const userId = await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/ogolne");
    const karta = page.getByTestId("appearance-card");
    const g24 = karta.getByRole("radio", { name: "24 h", exact: true });
    const g12 = karta.getByRole("radio", { name: "12 h", exact: true });
    await expect(g24).toHaveAttribute("aria-checked", "true");

    // Wybór zapisuje się sam
    await Promise.all([poZapisie(page), g12.click()]);
    await expect(g12).toHaveAttribute("aria-checked", "true");

    await page.reload();
    await expect(
      page.getByTestId("appearance-card").getByRole("radio", { name: "12 h", exact: true }),
    ).toHaveAttribute("aria-checked", "true");
    const { data } = await adminClient().from("profiles").select("clock").eq("user_id", userId).single();
    expect(data?.clock).toBe("12");
  });

  test("karta E-mail: zmiana adresu przez linki na oba adresy", async ({
    page,
  }, info) => {
    const stary = uniqueEmail(info.project.name);
    const nowy = uniqueEmail(`${info.project.name}-nowy`);
    const haslo = randomPassword();
    await createConfirmedUser(stary, haslo);
    await logInViaForm(page, stary, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const karta = page.getByTestId("email-card").filter({ visible: true });
    await expect(karta.getByText(stary.toLowerCase())).toBeVisible();
    await karta.getByRole("button", { name: "Zmień e-mail" }).click();
    await karta.getByLabel("Nowy e-mail").fill(nowy);
    await karta.getByRole("button", { name: "Wyślij link potwierdzający" }).click();
    await expect(karta.getByText(/^Kliknij link w obu wiadomościach/)).toBeVisible();
    await expect(karta.getByText("czeka na potwierdzenie")).toBeVisible();

    // double_confirm_changes: po jednym mailu na każdy adres; zmiana wchodzi po obu kliknięciach
    const linkStary = await latestLinkFor(stary);
    const linkNowy = await latestLinkFor(nowy);
    await page.goto(linkStary);
    // The card removes ?email=potwierdzono from the address right after loading
    await expect(page).toHaveURL(/\/ustawienia\/konto(\?email=potwierdzono)?$/);
    await expect(
      page
        .getByTestId("email-card").filter({ visible: true })
        .getByText(
          "Link potwierdzony. Kliknij jeszcze link na drugim adresie.",
        ),
    ).toBeVisible();
    await page.goto(linkNowy);
    await expect(page).toHaveURL(/\/ustawienia\/konto(\?email=potwierdzono)?$/);
    await expect(
      page.getByTestId("email-card").filter({ visible: true }).getByText(nowy.toLowerCase()),
    ).toBeVisible();
  });

  test("Usuń konto: wpisanie USUŃ → wylogowanie z komunikatem, logowanie → /konto-usuniete → „Przywróć konto”", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const karta = page.getByTestId("delete-account-card").filter({ visible: true });
    await expect(
      karta.getByText(/Masz 30 dni na zmianę decyzji|usunięte na stałe po 30 dniach/).filter({ visible: true }),
    ).toBeVisible();
    await karta.getByRole("button", { name: "Usuń konto…" }).click();
    const okno = page.getByRole("dialog", { name: "Usunąć konto?" });
    const potwierdz = okno.getByRole("button", { name: "Usuń konto", exact: true });
    await expect(potwierdz).toBeDisabled();
    await okno.getByLabel("Wpisz USUŃ, żeby potwierdzić").fill("USUŃ");
    await expect(potwierdz).toBeEnabled();
    await potwierdz.click();

    // Wylogowany, komunikat o 30 dniach nad formularzem
    await expect(page).toHaveURL(/\/logowanie\?konto=usuniete$/);
    await expect(
      page.getByText(
        "Konto oznaczone do usunięcia. Przez 30 dni możesz je przywrócić — wystarczy się zalogować.",
      ),
    ).toBeVisible();

    // Logowanie prowadzi na ekran przywracania; aplikacja jest zamknięta
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/konto-usuniete$/);
    await expect(
      page.getByRole("heading", {
        name: /Konto (zaplanowane do usunięcia|czeka na usunięcie)/,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(email.toLowerCase()).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Eksportuj dane/ }),
    ).toHaveAttribute("href", "/api/eksport");
    await page.goto("/ustawienia/ogolne");
    await expect(page).toHaveURL(/\/konto-usuniete$/);

    // Przywrócenie → aplikacja, dane konta bez zmian
    await page.getByRole("button", { name: "Przywróć konto" }).click();
    await page.getByRole("link", { name: "Przejdź do aplikacji" }).click();
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/ustawienia/ogolne");
    await expect(page.getByLabel("Wyświetlana nazwa")).toHaveValue(
      "Mejson E2E",
    );
    await page.goto("/ustawienia/konto");
    await expect(
      page.getByTestId("email-card").filter({ visible: true }).getByText(email.toLowerCase()),
    ).toBeVisible();
    await page.goto("/konto-usuniete");
    await expect(page).toHaveURL(/\/dzis$/);
  });
});

// Osobny kontekst przeglądarki = osobna sesja (inny user-agent → inny opis na liście sesji)
async function drugaPrzegladarka(
  browser: Browser,
  baseURL: string | undefined,
  userAgent?: string,
) {
  const kontekst = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    userAgent,
  });
  settleNavigations(kontekst);
  const strona = await kontekst.newPage();
  return { kontekst, strona };
}

test.describe("ustawienia: konto i bezpieczeństwo", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  // Karty ustawień strumieniują się w Suspense: w chwili odsłonięcia w DOM bywa przez moment ukryta kopia z HTML
  // serwera (id z `_R_`) obok kopii klienta (`_r_`), więc testy zawężamy do widocznej karty.
  test("zmiana hasła: złe obecne → komunikat, dobre → sukces, logowanie nowym hasłem", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const karta = page.getByTestId("password-card").filter({ visible: true });
    await karta.getByRole("button", { name: "Zmień hasło…" }).click();
    const okno = page.getByRole("dialog", { name: "Zmień hasło do konta" });
    const nowe = randomPassword();
    await okno.getByLabel("Obecne hasło").fill("Zle-Haslo-12345");
    await okno.getByLabel("Nowe hasło", { exact: true }).fill(nowe);
    await okno.getByLabel("Powtórz nowe").fill(nowe);
    await okno.getByRole("button", { name: "Zmień hasło" }).click();
    await expect(okno.getByText("Obecne hasło jest nieprawidłowe.")).toBeVisible();

    await okno.getByLabel("Obecne hasło").fill(haslo);
    await okno.getByRole("button", { name: "Zmień hasło" }).click();
    await expect(okno).toHaveCount(0);
    await expect(karta.getByText("Hasło zmienione. Wylogowaliśmy inne urządzenia.")).toBeVisible();

    // Logowanie nowym hasłem w czystym kontekście
    const swiezy = await drugaPrzegladarka(browser, baseURL);
    await logInViaForm(swiezy.strona, email, nowe);
    await expect(swiezy.strona).toHaveURL(/\/dzis$/);
    await swiezy.kontekst.close();

    // Stare hasło już nie działa (czysty kontekst)
    const { kontekst, strona } = await drugaPrzegladarka(browser, baseURL);
    await logInViaForm(strona, email, haslo);
    await expect(
      strona.getByText("Nieprawidłowy e-mail albo hasło"),
    ).toBeVisible();
    await kontekst.close();
  });

  test("sesje: druga przeglądarka na liście, „Wyloguj” jednej i „Wyloguj wszystkie inne”", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    const iphone = await drugaPrzegladarka(
      browser,
      baseURL,
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    await logInViaForm(iphone.strona, email, haslo);
    await expect(iphone.strona).toHaveURL(/\/dzis$/);
    const windows = await drugaPrzegladarka(
      browser,
      baseURL,
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
    );
    await logInViaForm(windows.strona, email, haslo);
    await expect(windows.strona).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const sesje = page.getByTestId("sessions-card");
    await expect(sesje.getByText("3 aktywne sesje")).toBeVisible();
    await expect(sesje.getByText("Ta sesja", { exact: true })).toBeVisible();
    await expect(sesje.getByText("Safari · iPhone")).toBeVisible();
    await expect(sesje.getByText("Firefox · Windows")).toBeVisible();

    // Jedna sesja
    await sesje
      .getByRole("button", { name: "Wyloguj: Safari · iPhone" })
      .click();
    await expect(
      sesje.getByRole("status").getByText("Wylogowano: Safari · iPhone"),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByTestId("sessions-card").getByText("Safari · iPhone"),
    ).toHaveCount(0);

    // Wszystkie inne
    const sesje2 = page.getByTestId("sessions-card");
    await sesje2
      .getByRole("button", { name: "Wyloguj wszystkie inne" })
      .click();
    await expect(
      sesje2.getByText("Wylogowano wszystkie inne urządzenia"),
    ).toBeVisible();
    await page.reload();
    const sesje3 = page.getByTestId("sessions-card");
    await expect(sesje3.getByText("1 aktywna sesja")).toBeVisible();
    await expect(sesje3.getByText("Firefox · Windows")).toHaveCount(0);
    await expect(
      sesje3.getByRole("button", { name: "Wyloguj wszystkie inne" }),
    ).toBeDisabled();

    // Ta przeglądarka nadal zalogowana
    await expect(page).toHaveURL(/\/ustawienia\/konto$/);
    await iphone.kontekst.close();
    await windows.kontekst.close();
  });

  test("eksport pobiera plik .json z kluczem „tabele”", async ({
    page,
  }, info) => {
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    await createConfirmedUser(email, haslo);
    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);

    await page.goto("/ustawienia/konto");
    const karta = page.getByTestId("export-card");
    await expect(karta.getByText("Ostatni eksport: nigdy")).toBeVisible();
    const [pobranie] = await Promise.all([
      page.waitForEvent("download"),
      karta.getByRole("button", { name: "Pobierz .json" }).click(),
    ]);
    expect(pobranie.suggestedFilename()).toMatch(
      /^rhytm-export-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const json = JSON.parse(await readFile(await pobranie.path(), "utf8"));
    expect(json.format).toBe("rhytm-eksport");
    expect(json.konto.email).toBe(email.toLowerCase());
    expect(Array.isArray(json.tabele.profiles)).toBe(true);
    expect(json.tabele.profiles).toHaveLength(1);
    await expect(karta.getByText(/^Pobrano rhytm-export-/)).toBeVisible();
    await expect(
      karta.getByRole("button", { name: "Pobierz ponownie" }),
    ).toBeVisible();
  });
});

test.describe("ustawienia: powiadomienia", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("bez VAPID: podpis push; odnowienia, cicha noc i przypomnienie nawyku zapisują się", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const id = await zasiejNawyk(userId, { name: "Czytanie" });

    await page.goto("/ustawienia/powiadomienia");
    const karta = page.getByTestId("notification-channels-card");
    // CI nie ma kluczy VAPID → push nieskonfigurowany, przełącznik zablokowany
    await expect(
      karta.getByText("Push nie jest jeszcze skonfigurowany"),
    ).toBeVisible();
    await expect(
      karta.getByRole("switch", { name: "Push na tym urządzeniu" }),
    ).toBeDisabled();
    await expect(
      karta.getByRole("button", { name: "Wyślij testowe" }),
    ).toBeDisabled();

    // Zapis bez „Zapisz”: czekamy na odpowiedź akcji serwera
    const zapis = () => page.waitForResponse(akcjaZapisu);

    const rodzaje = page.getByTestId("notification-kinds-card");
    const odnowienia = rodzaje.getByRole("switch", {
      name: "Odnowienia subskrypcji",
    });
    await expect(odnowienia).toHaveAttribute("aria-checked", "true");
    await Promise.all([zapis(), odnowienia.click()]);
    await expect(odnowienia).toHaveAttribute("aria-checked", "false");

    const cisza = karta.getByRole("switch", { name: "Cicha noc" });
    await Promise.all([zapis(), cisza.click()]);
    await expect(karta.getByText(/^Od 23:00 do 07:00 bez pusha/)).toBeVisible();
    await karta.getByRole("combobox", { name: "Cicha noc od" }).click();
    await Promise.all([zapis(), page.getByRole("option", { name: "22:00" }).click()]);
    await expect(karta.getByText(/^Od 22:00 do 07:00 bez pusha/)).toBeVisible();

    // Przypomnienia nawyków wymagają włączonego rodzaju „Przypomnienia nawyków”
    await Promise.all([
      zapis(),
      rodzaje.getByRole("switch", { name: "Przypomnienia nawyków" }).click(),
    ]);
    const nawyki = page.getByTestId("habit-reminders-card");
    await expect(nawyki.getByText("bez przypomnienia")).toBeVisible();
    await Promise.all([
      zapis(),
      nawyki.getByRole("switch", { name: "Przypomnienie: Czytanie" }).click(),
    ]);
    const godzina = nawyki.getByRole("combobox", { name: "Czytanie: godzina przypomnienia" });
    await expect(godzina).toHaveText("20:30");
    await godzina.click();
    await Promise.all([zapis(), page.getByRole("option", { name: "21:30" }).click()]);
    await expect(godzina).toHaveText("21:30");

    // Po odświeżeniu wszystko z bazy
    await page.reload();
    await expect(odnowienia).toHaveAttribute("aria-checked", "false");
    await expect(cisza).toHaveAttribute("aria-checked", "true");
    await expect(karta.getByText(/^Od 22:00 do 07:00 bez pusha/)).toBeVisible();
    await expect(godzina).toHaveText("21:30");

    // Moduł Nawyki pokazuje godzinę przypomnienia (odznaka „przypomnienie 21:30”)
    await page.goto(`/nawyki/${id}`);
    await expect(
      page
        .getByText(/przypomnienie 21:30|21:30 przypomnienie/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });
});

test.describe("Kosz", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nawyk z historią trafia do Kosza, wraca z niej z wpisami, a „Opróżnij kosz” wymaga wpisania słowa", async ({ page }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    const id = await zasiejNawyk(userId, { name: "Medytacja" });
    const admin = adminClient();
    const { error } = await admin.from("habit_checks").insert({ user_id: userId, habit_id: id, date: dzisWarszawa() });
    expect(error).toBeNull();
    const nawyk = async () => (await admin.from("habits").select("id, habit_checks(date)").eq("user_id", userId)).data;

    const usun = async () => {
      await page.goto(`/nawyki/${id}`);
      await page.getByTestId("web-nawyk").getByRole("button", { name: "Więcej akcji" }).click();
      await page.getByRole("menuitem", { name: "Usuń nawyk…" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Usuń nawyk", exact: true }).click();
      await expect(page).toHaveURL(/\/nawyki$/);
      await page.goto("/ustawienia/kosz");
      await expect(wKoszu(page, "Medytacja")).toContainText("Nawyk · 1 wpis");
    };

    await usun();
    expect(await nawyk()).toEqual([]);
    await wKoszu(page, "Medytacja").getByRole("button", { name: /^Przywróć/ }).click();
    await expect(page.getByText("Przywrócono „Medytacja” do modułu Nawyki")).toBeVisible();
    expect(await nawyk()).toEqual([{ id, habit_checks: [{ date: dzisWarszawa() }] }]);

    await usun();
    await page.getByRole("button", { name: "Opróżnij kosz" }).click();
    const okno = page.getByRole("dialog", { name: "Opróżnić kosz?" });
    const oproznij = okno.getByRole("button", { name: "Opróżnij kosz" });
    await expect(oproznij).toBeDisabled();
    await okno.getByLabel("Wpisz OPRÓŻNIJ, żeby potwierdzić").fill("OPRÓŻNIJ");
    await oproznij.click();
    await expect(page.getByText("Nic tu nie leży")).toBeVisible();
    expect((await admin.from("trash_items").select("id").eq("user_id", userId)).data).toEqual([]);
  });
});

test.describe("plan Free", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("przywrócenie strony z 4. bazą danych z Kosza pokazuje okno limitu, a z niego przechodzi się do planu", async ({ page }, info) => {
    const userId = await zalozKontoStron(page, info.project.name);
    // Trzy bazy danych w limicie; strona systemowa, dawna strona z katalogu i strona bez bazy się nie liczą
    await utworzSubscriptions(page);
    await zasiejTabele(userId, await zasiejStrone(userId, "websites", "Strony WWW"), "websites");
    await zasiejStrone(userId, null, "bez bazy");
    for (let nr = 1; nr <= 3; nr++) await zasiejTabele(userId, await zasiejStrone(userId, null, `s${nr}`), "people");
    // Czwarta leży w Koszu: dzięki temu limit sprawdza przywrócenie, a nie „+”
    const czwarta = await zasiejStrone(userId, null, "s4");
    await zasiejTabele(userId, czwarta, "people");
    const { error: bladKosza } = await adminClient().from("pages").update({ deleted_at: new Date().toISOString() }).eq("id", czwarta);
    expect(bladKosza).toBeNull();
    // Konta testowe są na Pro; tu wracamy na Free
    const { error } = await adminClient().from("profiles").update({ plan: "free" }).eq("user_id", userId);
    expect(error).toBeNull();

    await page.goto("/ustawienia/kosz");
    await wKoszu(page, "s4").getByRole("button", { name: /^Przywróć/ }).click();
    const okno = page.getByRole("dialog", { name: "Masz już 3 z 3 baz danych" });
    await expect(okno).toBeVisible();
    await okno.getByRole("link", { name: /^Porównaj plany/ }).click();
    await expect(page).toHaveURL(/\/ustawienia\/plan$/);
    // W treści ekranu planu (pasek boczny nie ma już karty planu)
    await expect(page.locator("main").getByText("3 / 3", { exact: true })).toBeVisible();
  });
});
