import { createCipheriv, pbkdf2Sync, randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { adminClient } from "./helpers/konto";
import { dzisWarszawa, przesunDate } from "./helpers/nawyki";
import { zalozKontoStron, zasiejWiersze } from "./helpers/strony";

// Sejf zero-knowledge w module Hasła (/hasla): przepływ od ustawienia do resetu, z kontrolą,
// że hasła nie opuszczają przeglądarki.

// Podsłuch całego testu: żadne żądanie ani trwały magazyn przeglądarki nie niesie żadnego z sekretów
function pilnujSekretow(page: Page, sekrety: string[]) {
  const zakazane: string[] = [];
  // Wygenerowane hasło poznajemy dopiero w trakcie; kontrola i tak obejmuje żądania od początku testu
  function zakaz(...nowe: string[]) {
    for (const h of nowe)
      zakazane.push(
        h,
        encodeURIComponent(h),
        encodeURI(h),
        JSON.stringify(h).slice(1, -1),
        h.replace(/[^\x00-\x7f]/g, (z) => `\\u${z.charCodeAt(0).toString(16).padStart(4, "0")}`),
      );
  }
  zakaz(...sekrety);

  // Wszystkie żądania z całego testu: adres, nagłówki i treść (także binarna)
  const zadania: { url: string; metoda: string; naglowki: string; tresc: string }[] = [];
  page.on("request", (zadanie) => {
    const bufor = zadanie.postDataBuffer();
    zadania.push({
      url: zadanie.url(),
      metoda: zadanie.method(),
      naglowki: JSON.stringify(zadanie.headers()),
      tresc: bufor ? bufor.toString("utf8") + bufor.toString("latin1") : "",
    });
  });
  // One assertion for the whole log: an expect() per request and secret form made ~72 000 steps, up to 4 minutes in CI
  function sprawdzZadania() {
    const leaks: string[] = [];
    for (const z of zadania) {
      for (const h of zakazane) {
        if (z.url.includes(h)) leaks.push(`adres ${z.url} zawiera hasło`);
        if (z.naglowki.includes(h)) leaks.push(`nagłówki ${z.metoda} ${z.url} zawierają hasło`);
        if (z.tresc.includes(h)) leaks.push(`treść ${z.metoda} ${z.url} zawiera hasło`);
      }
    }
    expect(leaks, "hasło wyszło w żądaniu").toEqual([]);
  }
  // Trwałe magazyny przeglądarki (localStorage z historią dostępu i licznikiem prób, sessionStorage, cookie)
  async function sprawdzMagazyny() {
    const magazyny = await page.evaluate(() =>
      JSON.stringify({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) }),
    );
    const ciasteczka = JSON.stringify(await page.context().cookies());
    for (const h of zakazane) {
      expect(magazyny, "localStorage/sessionStorage zawiera hasło").not.toContain(h);
      expect(ciasteczka, "cookie zawiera hasło").not.toContain(h);
    }
  }
  return { zadania, zakaz, sprawdzZadania, sprawdzMagazyny };
}

const pasekSejfu = (page: Page) => page.getByRole("region", { name: "Stan sejfu" });
const ustawianieSejfu = (page: Page) => page.getByRole("dialog", { name: "Ustaw hasło główne sejfu" });
const kartaBlokady = (page: Page) => page.getByRole("dialog", { name: "Sejf jest zablokowany" });
// Wiersz wpisu w tabeli (historia dostępu jest osobną tabelą, poza listą)
const wierszWpisu = (page: Page, serwis: string) => page.getByRole("tabpanel").getByRole("row").filter({ hasText: serwis });
// Szczegóły wybranego wpisu mają w nazwie serwis
const szczegolyWpisu = (page: Page, serwis: string) => page.getByRole("region", { name: serwis });

test.describe("sejf", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("Hasła: ustawienie, dodanie, podgląd, edycja z „Cofnij”, kopiowanie, blokada i odblokowanie — bez haseł w żądaniach", async ({
    page,
  }, info) => {
    // PBKDF2 600 000 iteracji ×3 (ustawienie, złe i dobre hasło) + zapisy
    test.setTimeout(120_000);

    // Unikalne hasła; hasło sekretu ma polskie znaki i znaki zmieniane przez kodowanie URL,
    // więc sprawdzamy też formy zakodowane (URL, JSON, \uXXXX)
    const sufiks = randomBytes(6).toString("hex");
    const haslo = `żółw-Tajne!${sufiks}&zbyt Dlugie-7`;
    const glowne = `Glowne-${sufiks}-Kl3ucz!Dluuugie`;
    const zlyGlowne = `Zle-${sufiks}-Haslo!Dluuugie9`;
    const serwis = `Serwis-${sufiks}`;
    const login = `login-${sufiks}`;
    const notatka = `notatka-Tajna!${sufiks}`;

    // Schowek (Chromium) do sprawdzenia „Kopiuj hasło”
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const { zadania, zakaz, sprawdzZadania, sprawdzMagazyny } = pilnujSekretow(page, [haslo, notatka, glowne, zlyGlowne]);

    await zalozKontoStron(page, info.project.name);

    // Bez sejfu jest tylko karta ustawiania: ani tabeli, ani „Dodaj hasło”
    await page.goto("/hasla");
    await expect(page.locator("header h1:visible", { hasText: "Hasła" })).toBeVisible();
    const ustawianie = ustawianieSejfu(page);
    await expect(ustawianie).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Dodaj hasło" })).toHaveCount(0);

    // Ustawienie sejfu: miernik siły, zgoda, „Utwórz sejf” (nieaktywny przez aria-disabled)
    const utworz = ustawianie.getByRole("button", { name: "Utwórz sejf" });
    await expect(utworz).toHaveAttribute("aria-disabled", "true");
    await ustawianie.getByLabel("Hasło główne", { exact: true }).fill(glowne);
    await expect(ustawianie.getByText("siła: mocne", { exact: true })).toBeVisible();
    await ustawianie.getByLabel("Powtórz hasło", { exact: true }).fill(`${glowne}x`);
    await expect(ustawianie.getByText("Hasła się różnią.")).toBeVisible();
    await ustawianie.getByLabel("Powtórz hasło", { exact: true }).fill(glowne);
    await expect(ustawianie.getByText("Hasła się różnią.")).toHaveCount(0);
    await expect(utworz).toHaveAttribute("aria-disabled", "true");
    await ustawianie
      .getByRole("checkbox", { name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać." })
      .click();
    await expect(utworz).toHaveAttribute("aria-disabled", "false");
    await utworz.click();
    const pasek = pasekSejfu(page);
    await expect(pasek).toBeVisible({ timeout: 20_000 });
    // Domyślna blokada po 5 min: odliczanie zaczyna się od 5:00
    await expect(pasek.getByText(/^[45]:\d\d$/)).toBeVisible();
    await expect(ustawianie).toHaveCount(0);
    await expect(page.getByText("0 z 0 · hasła i notatki nie są przeszukiwane", { exact: true })).toBeVisible();
    sprawdzZadania();

    // „Dodaj hasło”: okno otwiera się z wygenerowanym hasłem; wpisujemy własne
    await page.locator("header").getByRole("button", { name: "Dodaj hasło", exact: true }).click();
    const dodawanie = page.getByRole("dialog", { name: "Dodaj hasło" });
    const poleHasla = dodawanie.getByLabel("Hasło", { exact: true });
    const naStart = await poleHasla.inputValue();
    expect([...naStart]).toHaveLength(18);
    zakaz(naStart);
    await dodawanie.getByLabel("Serwis", { exact: true }).fill(serwis);
    await dodawanie.getByLabel("Login", { exact: true }).fill(login);
    await poleHasla.fill(haslo);
    await dodawanie.getByLabel("Notatka · szyfrowana, opcjonalnie", { exact: true }).fill(notatka);

    // Kategoria dodana w oknie jest od razu wybrana
    await dodawanie.getByRole("button", { name: "+ Nowa", exact: true }).click();
    await dodawanie.getByLabel("Nowa kategoria", { exact: true }).fill("Bank");
    await dodawanie.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(dodawanie.getByRole("radio", { name: "Bank", exact: true })).toBeChecked();

    await dodawanie.getByRole("button", { name: "Dodaj do sejfu", exact: true }).click();
    await expect(dodawanie).toHaveCount(0);
    const wiersz = wierszWpisu(page, serwis);
    await expect(wiersz).toHaveCount(1);
    await expect(wiersz.getByRole("cell", { name: login, exact: true })).toBeVisible();
    await expect(wiersz.getByRole("cell", { name: "Bank", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Bank/ })).toBeVisible();
    await expect(page.getByText("1 z 1 · hasła i notatki nie są przeszukiwane", { exact: true })).toBeVisible();
    sprawdzZadania();
    // Dowód, że zapis szyfrogramu przeszedł przez nasłuch: któreś żądanie niesie {"iv": …, "ct": …}
    expect(
      zadania.some((z) => z.tresc.includes('"iv"') && z.tresc.includes('"ct"')),
      "żadne żądanie nie niosło szyfrogramu",
    ).toBe(true);

    // Nowy wpis jest wybrany; raport odszyfrował hasło w przeglądarce i policzył jego siłę, a tekst jest ukryty
    const szczegoly = szczegolyWpisu(page, serwis);
    const jawneHaslo = szczegoly.getByText(haslo, { exact: true });
    const jawnaNotatka = szczegoly.getByText(notatka, { exact: true });
    await expect(szczegoly.getByText(`siła: mocne · ${[...haslo].length} zn.`, { exact: true })).toBeVisible();
    await expect(page.getByText(haslo)).toHaveCount(0);
    await expect(page.getByText(notatka)).toHaveCount(0);

    // Oczko odsłania hasło i notatkę, ponowny klik ukrywa
    await szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(jawneHaslo).toBeVisible();
    await szczegoly.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(jawnaNotatka).toBeVisible();
    await szczegoly.getByRole("button", { name: "Ukryj hasło", exact: true }).click();
    await expect(jawneHaslo).toHaveCount(0);

    // „Kopiuj hasło”: jawny tekst trafia do schowka, komunikat mówi o czyszczeniu
    await szczegoly.getByRole("button", { name: "Kopiuj hasło", exact: true }).click();
    await expect(page.getByText(`Skopiowano hasło do ${serwis} · schowek wyczyścimy za 30 s`)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(haslo);

    // Edycja: „Zmień na nowe hasło” otwiera okno z wygenerowanym hasłem; po zapisie widać je w szczegółach
    await szczegoly.getByRole("button", { name: "Akcje", exact: true }).click();
    await page.getByRole("menuitem", { name: "Zmień na nowe hasło", exact: true }).click();
    const edycja = page.getByRole("dialog", { name: "Edytuj hasło" });
    const wygenerowane = await edycja.getByLabel("Hasło", { exact: true }).inputValue();
    expect([...wygenerowane]).toHaveLength(18);
    expect(wygenerowane).not.toBe(naStart);
    zakaz(wygenerowane);
    await edycja.getByRole("button", { name: "Zapisz", exact: true }).click();
    await expect(edycja).toHaveCount(0);
    const noweJawne = szczegoly.getByText(wygenerowane, { exact: true });
    await szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(noweJawne).toBeVisible();

    // „Cofnij” przywraca poprzedni szyfrogram
    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: `Zapisano „${serwis}”` })
      .getByRole("button", { name: "Cofnij" })
      .click();
    await expect(noweJawne).toHaveCount(0);
    await szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(jawneHaslo).toBeVisible();

    // Historia dostępu zapisała podgląd, kopiowanie i zmianę na tym urządzeniu: bez haseł i bez nazw
    const historia = page.getByRole("region", { name: "Historia dostępu" });
    for (const zdarzenie of ["Odszyfrowano tutaj", "Skopiowano hasło", "Zmieniono hasło"])
      await expect(historia.getByRole("cell", { name: zdarzenie }).first()).toBeVisible();
    const zapisHistorii = await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([klucz]) => klucz.startsWith("rhytm-vault-log:"))
        .map(([, wartosc]) => String(wartosc))
        .join(),
    );
    for (const rodzaj of ["revealed", "copied", "changed"]) expect(zapisHistorii).toContain(rodzaj);
    for (const nazwa of [serwis, login]) expect(zapisHistorii, "historia dostępu zna nazwę wpisu").not.toContain(nazwa);
    sprawdzZadania();
    await sprawdzMagazyny();

    // Szukanie działa po serwisie i loginie; fraza równa treści sekretu nie znajduje wpisu
    const szukaj = page.getByRole("textbox", { name: "Szukaj serwisu lub loginu" });
    for (const fraza of [haslo, notatka, "nie-ma-takiego-serwisu"]) {
      await szukaj.fill(fraza);
      await expect(wiersz).toHaveCount(0);
    }
    await szukaj.fill(login.toUpperCase());
    await expect(wiersz).toHaveCount(1);
    await szukaj.fill("");

    // „Zablokuj teraz” przy odsłoniętym haśle i notatce: sekrety, tabela i nazwy wpisów znikają z DOM,
    // a pod kartą zostaje sama liczba wpisów
    await expect(jawneHaslo).toBeVisible();
    await szczegoly.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(jawnaNotatka).toBeVisible();
    await pasek.getByRole("button", { name: "Zablokuj teraz" }).click();
    const karta = kartaBlokady(page);
    await expect(karta).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sejf jest zablokowany" })).toBeVisible();
    await expect(karta.getByText("1 wpis", { exact: true })).toBeVisible();
    await expect(karta.getByText("blokada po 5 min", { exact: true })).toBeVisible();
    for (const tekst of [haslo, notatka, wygenerowane, serwis, login]) await expect(page.getByText(tekst)).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Dodaj hasło" })).toHaveCount(0);

    // Odblokowanie: najpierw puste pole, potem złe hasło (zabiera próbę), potem dobre
    const odblokuj = karta.getByRole("button", { name: "Odblokuj sejf", exact: true });
    await odblokuj.click();
    await expect(karta.getByRole("alert")).toHaveText("Wpisz hasło główne.");
    await karta.getByLabel("Hasło główne", { exact: true }).fill(zlyGlowne);
    await odblokuj.click();
    await expect(karta.getByRole("alert")).toHaveText("Nieprawidłowe hasło główne. Zostały 4 próby.", { timeout: 20_000 });
    await expect(karta.getByText("4 próby do blokady", { exact: true })).toBeVisible();
    await expect(page.getByText(serwis)).toHaveCount(0);
    await sprawdzMagazyny();
    await karta.getByLabel("Hasło główne", { exact: true }).fill(glowne);
    await odblokuj.click();
    await expect(pasek).toBeVisible({ timeout: 20_000 });
    await expect(karta).toHaveCount(0);

    // Po odblokowaniu wpis wraca, sekrety są znowu ukryte, a szukanie zawęża po nazwie
    await expect(wiersz).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Raport bezpieczeństwa" }).getByText("1 z notatką", { exact: true })).toBeVisible();
    await expect(page.getByText(haslo)).toHaveCount(0);
    await expect(page.getByText(notatka)).toHaveCount(0);
    await szukaj.fill("nie-ma-takiego-serwisu");
    await expect(wiersz).toHaveCount(0);
    await szukaj.fill(serwis.toLowerCase());
    await expect(wiersz).toHaveCount(1);

    // Oczko po ponownym odblokowaniu
    await szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(jawneHaslo).toBeVisible();

    // Na końcu: żadne żądanie z całego testu nie niosło żadnego z haseł; sprawdzamy też, że coś w ogóle złapaliśmy
    expect(zadania.filter((z) => z.metoda === "POST").length).toBeGreaterThan(0);
    sprawdzZadania();
    await sprawdzMagazyny();
  });

  test("Hasła: wpis sprzed przebudowy odblokowuje się i odczytuje, a reset czyści sekrety i zostawia wpis", async ({ page }, info) => {
    // PBKDF2 w przeglądarce ×2 (odblokowanie, ponowne ustawienie)
    test.setTimeout(120_000);

    const sufiks = randomBytes(6).toString("hex");
    const haslo = `Stare-Hasło ${sufiks}!Ąę7`;
    const notatka = `stara notatka: żółć ${sufiks}`;
    const glowne = `Dawne-${sufiks}-Główne!Hasło1`;
    const noweGlowne = `Nowe-${sufiks}-Gl0wne!Dluuugie`;
    const serwis = `Dawny-${sufiks}`;
    const login = `dawny-login-${sufiks}`;
    const { zadania, sprawdzZadania, sprawdzMagazyny } = pilnujSekretow(page, [haslo, notatka, glowne, noweGlowne]);

    const userId = await zalozKontoStron(page, info.project.name);
    // Pierwsze wejście zakłada stronę systemową
    await page.goto("/hasla");
    await expect(ustawianieSejfu(page)).toBeVisible();

    // Sejf i szyfrogramy w formacie v1, policzone niezależnie od crypto.ts: zmiana formatu w kodzie zepsuje ten test
    const aesGcm = (klucz: Buffer, iv: Buffer, dane: Buffer, aad?: string) => {
      const szyfr = createCipheriv("aes-256-gcm", klucz, iv);
      if (aad) szyfr.setAAD(Buffer.from(aad));
      return Buffer.concat([szyfr.update(dane), szyfr.final(), szyfr.getAuthTag()]).toString("base64");
    };
    const sol = randomBytes(16);
    const ivKlucza = randomBytes(12);
    const kluczDanych = randomBytes(32);
    const kluczZHasla = pbkdf2Sync(glowne.normalize("NFC"), sol, 600_000, 32, "sha256");
    const sekret = (tekst: string) => {
      const iv = randomBytes(12);
      return { v: 1, g: 1, iv: iv.toString("base64"), ct: aesGcm(kluczDanych, iv, Buffer.from(tekst), "rhytm-secret:v1:g1") };
    };

    const admin = adminClient();
    const { error: bladSejfu } = await admin.from("vaults").insert({
      user_id: userId,
      status: "active",
      generation: 1,
      kdf: { alg: "PBKDF2-SHA-256", iterations: 600_000, salt: sol.toString("base64") },
      wrapped_key: aesGcm(kluczZHasla, ivKlucza, kluczDanych),
      wrap_iv: ivKlucza.toString("base64"),
    });
    if (bladSejfu) throw new Error(`Nie udało się zasiać sejfu: ${bladSejfu.message}`);
    const { data: strona, error: bladStrony } = await admin
      .from("pages")
      .select("id")
      .eq("user_id", userId)
      .eq("template_key", "passwords")
      .eq("is_system", true)
      .single();
    if (bladStrony || !strona) throw new Error(`Brak strony systemowej Haseł: ${bladStrony?.message}`);
    // Wpis bez „Zmienione” i „2FA”, dodany ponad rok temu
    await zasiejWiersze(userId, strona.id, [
      { Serwis: serwis, Login: login, URL: "example.com", Kategoria: "Praca", Hasło: sekret(haslo), Notatka: sekret(notatka) },
    ]);
    const dodano = przesunDate(dzisWarszawa(), -400);
    const { error: bladDaty } = await admin.from("page_rows").update({ created_at: `${dodano}T12:00:00Z` }).eq("user_id", userId);
    if (bladDaty) throw new Error(`Nie udało się cofnąć daty wpisu: ${bladDaty.message}`);

    await page.goto("/hasla");
    const karta = kartaBlokady(page);
    await expect(karta.getByText("1 wpis", { exact: true })).toBeVisible();
    await expect(page.getByText(serwis)).toHaveCount(0);
    await karta.getByLabel("Hasło główne", { exact: true }).fill(glowne);
    await karta.getByRole("button", { name: "Odblokuj sejf", exact: true }).click();
    await expect(pasekSejfu(page)).toBeVisible({ timeout: 20_000 });

    // Jedyny wpis jest wybrany; brak daty zmiany = dzień dodania, brak oznaczenia = 2FA wyłączone
    const wiersz = wierszWpisu(page, serwis);
    const szczegoly = szczegolyWpisu(page, serwis);
    await expect(wiersz).toHaveCount(1);
    await expect(wiersz.getByText("stare", { exact: true })).toBeVisible();
    await expect(szczegoly.getByText(dodano.split("-").reverse().join("."), { exact: true })).toBeVisible();
    await expect(szczegoly.getByText("Praca", { exact: true })).toBeVisible();
    await expect(szczegoly.getByText("wyłączone", { exact: true })).toBeVisible();
    await expect(szczegoly.getByText(`siła: mocne · ${[...haslo].length} zn.`, { exact: true })).toBeVisible();
    await szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(szczegoly.getByText(haslo, { exact: true })).toBeVisible();
    await szczegoly.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(szczegoly.getByText(notatka, { exact: true })).toBeVisible();
    sprawdzZadania();
    await sprawdzMagazyny();

    // Reset w Ustawienia → Sejf (po przeładowaniu sejf jest zablokowany; reset działa też zablokowany)
    await page.goto("/ustawienia/sejf");
    // „Sejf” jest nagłówkiem w topbarze, zakładce i karcie — czekamy na stan karty
    await expect(page.getByText("Sejf zablokowany", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Zresetuj sejf…", exact: true }).click();
    const reset = page.getByRole("alertdialog", { name: "Zresetować sejf?" });
    await expect(reset).toBeVisible();
    await expect(reset.getByText("Tej operacji nie da się cofnąć.")).toBeVisible();
    await expect(reset.getByText("zostanie usunięte")).toBeVisible();
    // Dwa niepuste sekrety: hasło i notatka
    await expect(reset.getByText("1 hasło i 1 notatka", { exact: true })).toBeVisible();
    await expect(reset.getByText("serwisy, loginy, adresy i kategorie")).toBeVisible();
    // Bez wpisanego słowa przycisk resetu jest nieaktywny
    const zresetuj = reset.getByRole("button", { name: "Zresetuj sejf", exact: true });
    await expect(zresetuj).toHaveAttribute("aria-disabled", "true");
    await reset.getByRole("textbox", { name: "Wpisz RESETUJ, żeby potwierdzić" }).fill("RESETUJ");
    await expect(zresetuj).toHaveAttribute("aria-disabled", "false");
    await zresetuj.click();
    await expect(reset).toHaveCount(0);
    await expect(page.getByText("Sejf nie jest ustawiony")).toBeVisible({ timeout: 20_000 });
    // W bazie nie ma już żadnego szyfrogramu, a jawne kolumny zostały
    const { data: poResecie, error: bladOdczytu } = await admin.from("page_rows").select("values").eq("user_id", userId).single();
    if (bladOdczytu) throw bladOdczytu;
    expect(JSON.stringify(poResecie.values)).not.toContain('"ct"');
    expect(JSON.stringify(poResecie.values)).toContain(serwis);

    // Moduł Hasła po resecie: wpis zostaje, sekrety są puste, a sejf trzeba ustawić od nowa
    await page.goto("/hasla");
    const nowe = ustawianieSejfu(page);
    await expect(nowe).toBeVisible();
    await nowe.getByLabel("Hasło główne", { exact: true }).fill(noweGlowne);
    await nowe.getByLabel("Powtórz hasło", { exact: true }).fill(noweGlowne);
    await nowe.getByRole("checkbox", { name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać." }).click();
    await nowe.getByRole("button", { name: "Utwórz sejf" }).click();
    await expect(pasekSejfu(page)).toBeVisible({ timeout: 20_000 });
    await expect(wiersz).toHaveCount(1);
    await expect(wiersz.getByRole("cell", { name: login, exact: true })).toBeVisible();
    await expect(wiersz.getByRole("cell", { name: "Praca", exact: true })).toBeVisible();
    await expect(wiersz.getByText("brak hasła", { exact: true })).toBeVisible();
    await expect(szczegoly.getByText("Ten wpis nie ma hasła. Ustaw nowe.")).toBeVisible();
    await expect(szczegoly.getByRole("button", { name: "Pokaż hasło", exact: true })).toBeDisabled();
    await expect(szczegoly.getByRole("button", { name: "Pokaż notatkę", exact: true })).toHaveCount(0);
    await expect(page.getByText(haslo)).toHaveCount(0);
    await expect(page.getByText(notatka)).toHaveCount(0);

    // Na końcu: żadne żądanie z całego testu nie niosło żadnego z haseł; sprawdzamy też, że coś w ogóle złapaliśmy
    expect(zadania.filter((z) => z.metoda === "POST").length).toBeGreaterThan(0);
    sprawdzZadania();
    await sprawdzMagazyny();
  });
});
