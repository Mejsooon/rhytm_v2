import { createCipheriv, pbkdf2Sync, randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

import { adminClient } from "./helpers/account";
import { warsawToday, shiftDate } from "./helpers/habits";
import { createPagesAccount, seedRows } from "./helpers/pages";

// Zero-knowledge vault in the passwords module (/hasla): the flow from setup to reset, checking that passwords never
// leave the browser

// Listens during the whole test: no request and no persistent browser storage carries any of the secrets
function watchSecrets(page: Page, secrets: string[]) {
  const forbidden: string[] = [];
  // The generated password is known only midway; the check still covers requests from the start of the test
  function forbid(...added: string[]) {
    for (const secret of added)
      forbidden.push(
        secret,
        encodeURIComponent(secret),
        encodeURI(secret),
        JSON.stringify(secret).slice(1, -1),
        secret.replace(/[^\x00-\x7f]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`),
      );
  }
  forbid(...secrets);

  // All requests of the whole test: address, headers and body (binary too)
  const requests: { url: string; method: string; headers: string; content: string }[] = [];
  page.on("request", (request) => {
    const buffer = request.postDataBuffer();
    requests.push({
      url: request.url(),
      method: request.method(),
      headers: JSON.stringify(request.headers()),
      content: buffer ? buffer.toString("utf8") + buffer.toString("latin1") : "",
    });
  });
  // One assertion for the whole log: an expect() per request and secret form made ~72 000 steps, up to 4 minutes in CI
  function checkRequests() {
    const leaks: string[] = [];
    for (const request of requests) {
      for (const secret of forbidden) {
        if (request.url.includes(secret)) leaks.push(`address ${request.url} contains a password`);
        if (request.headers.includes(secret)) leaks.push(`headers of ${request.method} ${request.url} contain a password`);
        if (request.content.includes(secret)) leaks.push(`body of ${request.method} ${request.url} contains a password`);
      }
    }
    expect(leaks, "a password left in a request").toEqual([]);
  }
  // Persistent browser storage (localStorage with the access history and the attempt counter, sessionStorage, cookies)
  async function checkStorage() {
    const storage = await page.evaluate(() =>
      JSON.stringify({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) }),
    );
    const cookies = JSON.stringify(await page.context().cookies());
    for (const secret of forbidden) {
      expect(storage, "localStorage/sessionStorage contains a password").not.toContain(secret);
      expect(cookies, "a cookie contains a password").not.toContain(secret);
    }
  }
  return { requests, forbid, checkRequests, checkStorage };
}

const vaultBar = (page: Page) => page.getByRole("region", { name: "Stan sejfu" });
const vaultSetup = (page: Page) => page.getByRole("dialog", { name: "Ustaw hasło główne sejfu" });
const lockCard = (page: Page) => page.getByRole("dialog", { name: "Sejf jest zablokowany" });
// The access history is a separate table, outside the list
const entryRow = (page: Page, service: string) => page.getByRole("tabpanel").getByRole("row").filter({ hasText: service });
const entryDetails = (page: Page, service: string) => page.getByRole("region", { name: service });

test.describe("vault", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "needs a local Supabase");

  test("passwords: setup, adding, viewing, editing with \"Cofnij\", copying, locking and unlocking, with no passwords in requests", async ({
    page,
  }, info) => {
    // PBKDF2 with 600,000 iterations ×3 (setup, wrong and right password) + saves
    test.setTimeout(120_000);

    // The secret has Polish letters and characters changed by URL encoding, so the encoded forms are checked too (URL,
    // JSON, \uXXXX)
    const suffix = randomBytes(6).toString("hex");
    const password = `żółw-Tajne!${suffix}&zbyt Dlugie-7`;
    const masterPassword = `Glowne-${suffix}-Kl3ucz!Dluuugie`;
    const wrongMasterPassword = `Zle-${suffix}-Haslo!Dluuugie9`;
    const service = `Serwis-${suffix}`;
    const login = `login-${suffix}`;
    const note = `notatka-Tajna!${suffix}`;

    // Clipboard (Chromium) for checking "Kopiuj hasło"
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const { requests, forbid, checkRequests, checkStorage } = watchSecrets(page, [password, note, masterPassword, wrongMasterPassword]);

    await createPagesAccount(page, info.project.name);

    // Without a vault there is only the setup card: no table and no "Dodaj hasło"
    await page.goto("/hasla");
    await expect(page.locator("header h1:visible", { hasText: "Hasła" })).toBeVisible();
    const setupDialog = vaultSetup(page);
    await expect(setupDialog).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Dodaj hasło" })).toHaveCount(0);

    // "Utwórz sejf" is inactive through aria-disabled
    const createButton = setupDialog.getByRole("button", { name: "Utwórz sejf" });
    await expect(createButton).toHaveAttribute("aria-disabled", "true");
    await setupDialog.getByLabel("Hasło główne", { exact: true }).fill(masterPassword);
    await expect(setupDialog.getByText("siła: mocne", { exact: true })).toBeVisible();
    await setupDialog.getByLabel("Powtórz hasło", { exact: true }).fill(`${masterPassword}x`);
    await expect(setupDialog.getByText("Hasła się różnią.")).toBeVisible();
    await setupDialog.getByLabel("Powtórz hasło", { exact: true }).fill(masterPassword);
    await expect(setupDialog.getByText("Hasła się różnią.")).toHaveCount(0);
    await expect(createButton).toHaveAttribute("aria-disabled", "true");
    await setupDialog
      .getByRole("checkbox", { name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać." })
      .click();
    await expect(createButton).toHaveAttribute("aria-disabled", "false");
    await createButton.click();
    const bar = vaultBar(page);
    await expect(bar).toBeVisible({ timeout: 20_000 });
    // Locks after 5 min by default: the countdown starts from 5:00
    await expect(bar.getByText(/^[45]:\d\d$/)).toBeVisible();
    await expect(setupDialog).toHaveCount(0);
    await expect(page.getByText("0 z 0 · hasła i notatki nie są przeszukiwane", { exact: true })).toBeVisible();
    checkRequests();

    // The dialog adds in three steps and opens with a generated password; type our own
    await page.locator("header").getByRole("button", { name: "Dodaj hasło", exact: true }).click();
    const addDialog = page.getByRole("dialog").filter({ hasText: "nowe hasło · krok" });
    await addDialog.getByLabel("Serwis", { exact: true }).fill(service);
    await addDialog.getByLabel("Login", { exact: true }).fill(login);
    await addDialog.getByRole("button", { name: "Dalej", exact: true }).click();
    const passwordField = addDialog.getByLabel("Hasło", { exact: true });
    const initialPassword = await passwordField.inputValue();
    expect([...initialPassword]).toHaveLength(18);
    forbid(initialPassword);
    await passwordField.fill(password);
    await addDialog.getByRole("button", { name: "Dalej", exact: true }).click();
    await addDialog.getByLabel("Notatka · szyfrowana, opcjonalnie", { exact: true }).fill(note);

    await addDialog.getByRole("button", { name: "+ Nowa", exact: true }).click();
    await addDialog.getByLabel("Nowa kategoria", { exact: true }).fill("Bank");
    await addDialog.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(addDialog.getByRole("radio", { name: "Bank", exact: true })).toBeChecked();

    await addDialog.getByRole("button", { name: "Dodaj do sejfu", exact: true }).click();
    await expect(addDialog).toHaveCount(0);
    const row = entryRow(page, service);
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("cell", { name: login, exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Bank", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^Bank/ })).toBeVisible();
    await expect(page.getByText("1 z 1 · hasła i notatki nie są przeszukiwane", { exact: true })).toBeVisible();
    checkRequests();
    // Proof that the save of the ciphertext went through the listener: some request carries {"iv": …, "ct": …}
    expect(
      requests.some((request) => request.content.includes('"iv"') && request.content.includes('"ct"')),
      "no request carried the ciphertext",
    ).toBe(true);

    // The new entry is selected; the report decrypted the password in the browser and rated its strength, and the text
    // is hidden
    const details = entryDetails(page, service);
    const visiblePassword = details.getByText(password, { exact: true });
    const visibleNote = details.getByText(note, { exact: true });
    await expect(details.getByText(`siła: mocne · ${[...password].length} zn.`, { exact: true })).toBeVisible();
    await expect(page.getByText(password)).toHaveCount(0);
    await expect(page.getByText(note)).toHaveCount(0);

    await details.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(visiblePassword).toBeVisible();
    await details.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(visibleNote).toBeVisible();
    await details.getByRole("button", { name: "Ukryj hasło", exact: true }).click();
    await expect(visiblePassword).toHaveCount(0);

    // The plain text goes to the clipboard, the message mentions clearing it
    await details.getByRole("button", { name: "Kopiuj hasło", exact: true }).click();
    await expect(page.getByText(`Skopiowano hasło do ${service} · schowek wyczyścimy za 30 s`)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);

    await details.getByRole("button", { name: "Akcje", exact: true }).click();
    await page.getByRole("menuitem", { name: "Zmień na nowe hasło", exact: true }).click();
    const editDialog = page.getByRole("dialog", { name: "Edytuj hasło" });
    const generated = await editDialog.getByLabel("Hasło", { exact: true }).inputValue();
    expect([...generated]).toHaveLength(18);
    expect(generated).not.toBe(initialPassword);
    forbid(generated);
    await editDialog.getByRole("button", { name: "Zapisz", exact: true }).click();
    await expect(editDialog).toHaveCount(0);
    const newVisiblePassword = details.getByText(generated, { exact: true });
    await details.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(newVisiblePassword).toBeVisible();

    // "Cofnij" restores the previous ciphertext
    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: `Zapisano „${service}”` })
      .getByRole("button", { name: "Cofnij" })
      .click();
    await expect(newVisiblePassword).toHaveCount(0);
    await details.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(visiblePassword).toBeVisible();

    // The access history recorded the view, the copy and the change on this device: without passwords and names
    await details.getByRole("button", { name: /^Historia/ }).click();
    const accessHistory = page.getByRole("dialog", { name: "Historia" });
    for (const event of ["Odszyfrowano tutaj", "Skopiowano hasło", "Zmieniono hasło"])
      await expect(accessHistory.getByRole("cell", { name: event }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(accessHistory).toHaveCount(0);
    const storedHistory = await page.evaluate(() =>
      Object.entries(localStorage)
        .filter(([key]) => key.startsWith("rhytm-vault-log:"))
        .map(([, value]) => String(value))
        .join(),
    );
    for (const kind of ["revealed", "copied", "changed"]) expect(storedHistory).toContain(kind);
    for (const name of [service, login]) expect(storedHistory, "the access history knows the name of the entry").not.toContain(name);
    checkRequests();
    await checkStorage();

    // Search works by service and login; a query equal to a secret does not find the entry
    const searchInput = page.getByRole("textbox", { name: "Szukaj serwisu lub loginu" });
    for (const query of [password, note, "nie-ma-takiego-serwisu"]) {
      await searchInput.fill(query);
      await expect(row).toHaveCount(0);
    }
    await searchInput.fill(login.toUpperCase());
    await expect(row).toHaveCount(1);
    await searchInput.fill("");

    // "Zablokuj teraz" with the password and the note visible: secrets, the table and entry names leave the DOM, and
    // only the number of entries stays under the card
    await expect(visiblePassword).toBeVisible();
    await details.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(visibleNote).toBeVisible();
    await bar.getByRole("button", { name: "Zablokuj teraz" }).click();
    const card = lockCard(page);
    await expect(card).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sejf jest zablokowany" })).toBeVisible();
    await expect(card.getByText("1 wpis", { exact: true })).toBeVisible();
    await expect(card.getByText("blokada po 5 min", { exact: true })).toBeVisible();
    for (const text of [password, note, generated, service, login]) await expect(page.getByText(text)).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Dodaj hasło" })).toHaveCount(0);

    // First an empty field, then a wrong password (it takes an attempt), then the right one
    const unlockButton = card.getByRole("button", { name: "Odblokuj sejf", exact: true });
    await unlockButton.click();
    await expect(card.getByRole("alert")).toHaveText("Wpisz hasło główne.");
    await card.getByLabel("Hasło główne", { exact: true }).fill(wrongMasterPassword);
    await unlockButton.click();
    await expect(card.getByRole("alert")).toHaveText("Nieprawidłowe hasło główne. Zostały 4 próby.", { timeout: 20_000 });
    await expect(card.getByText("4 próby do blokady", { exact: true })).toBeVisible();
    await expect(page.getByText(service)).toHaveCount(0);
    await checkStorage();
    await card.getByLabel("Hasło główne", { exact: true }).fill(masterPassword);
    await unlockButton.click();
    await expect(bar).toBeVisible({ timeout: 20_000 });
    await expect(card).toHaveCount(0);

    // After unlocking the entry comes back, the secrets are hidden again, and search narrows by name
    await expect(row).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Raport bezpieczeństwa" }).getByText("sejf w dobrej formie", { exact: true })).toBeVisible();
    await expect(page.getByText(password)).toHaveCount(0);
    await expect(page.getByText(note)).toHaveCount(0);
    await searchInput.fill("nie-ma-takiego-serwisu");
    await expect(row).toHaveCount(0);
    await searchInput.fill(service.toLowerCase());
    await expect(row).toHaveCount(1);

    await details.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(visiblePassword).toBeVisible();

    // No request of the whole test carried any of the passwords; also check that something was caught at all
    expect(requests.filter((request) => request.method === "POST").length).toBeGreaterThan(0);
    checkRequests();
    await checkStorage();
  });

  test("passwords: an entry from before the rebuild unlocks and reads, and a reset clears the secrets and leaves the entry", async ({ page }, info) => {
    // PBKDF2 in the browser ×2 (unlocking, setting up again)
    test.setTimeout(120_000);

    const suffix = randomBytes(6).toString("hex");
    const password = `Stare-Hasło ${suffix}!Ąę7`;
    const note = `stara notatka: żółć ${suffix}`;
    const masterPassword = `Dawne-${suffix}-Główne!Hasło1`;
    const newMasterPassword = `Nowe-${suffix}-Gl0wne!Dluuugie`;
    const service = `Dawny-${suffix}`;
    const login = `dawny-login-${suffix}`;
    const { requests, checkRequests, checkStorage } = watchSecrets(page, [password, note, masterPassword, newMasterPassword]);

    const userId = await createPagesAccount(page, info.project.name);
    // The first visit creates the system page
    await page.goto("/hasla");
    await expect(vaultSetup(page)).toBeVisible();

    // A vault and ciphertexts in format v1, computed independently of crypto.ts: a change of the format in the code
    // breaks this test
    const aesGcm = (key: Buffer, iv: Buffer, data: Buffer, aad?: string) => {
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      if (aad) cipher.setAAD(Buffer.from(aad));
      return Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]).toString("base64");
    };
    const salt = randomBytes(16);
    const keyIv = randomBytes(12);
    const dataKey = randomBytes(32);
    const passwordKey = pbkdf2Sync(masterPassword.normalize("NFC"), salt, 600_000, 32, "sha256");
    const encrypt = (text: string) => {
      const iv = randomBytes(12);
      return { v: 1, g: 1, iv: iv.toString("base64"), ct: aesGcm(dataKey, iv, Buffer.from(text), "rhytm-secret:v1:g1") };
    };

    const admin = adminClient();
    const { error: vaultError } = await admin.from("vaults").insert({
      user_id: userId,
      status: "active",
      generation: 1,
      kdf: { alg: "PBKDF2-SHA-256", iterations: 600_000, salt: salt.toString("base64") },
      wrapped_key: aesGcm(passwordKey, keyIv, dataKey),
      wrap_iv: keyIv.toString("base64"),
    });
    if (vaultError) throw new Error(`Could not seed the vault: ${vaultError.message}`);
    const { data: passwordsPage, error: pageError } = await admin
      .from("pages")
      .select("id")
      .eq("user_id", userId)
      .eq("template_key", "passwords")
      .eq("is_system", true)
      .single();
    if (pageError || !passwordsPage) throw new Error(`No system page for passwords: ${pageError?.message}`);
    // An entry without "Zmienione" and "2FA", added more than a year ago
    await seedRows(userId, passwordsPage.id, [
      { Serwis: service, Login: login, URL: "example.com", Kategoria: "Praca", Hasło: encrypt(password), Notatka: encrypt(note) },
    ]);
    const addedOn = shiftDate(warsawToday(), -400);
    const { error: dateError } = await admin.from("page_rows").update({ created_at: `${addedOn}T12:00:00Z` }).eq("user_id", userId);
    if (dateError) throw new Error(`Could not move the entry date back: ${dateError.message}`);

    await page.goto("/hasla");
    const card = lockCard(page);
    await expect(card.getByText("1 wpis", { exact: true })).toBeVisible();
    await expect(page.getByText(service)).toHaveCount(0);
    await card.getByLabel("Hasło główne", { exact: true }).fill(masterPassword);
    await card.getByRole("button", { name: "Odblokuj sejf", exact: true }).click();
    await expect(vaultBar(page)).toBeVisible({ timeout: 20_000 });

    // The only entry is selected; no change date = the day it was added, no mark = 2FA off
    const row = entryRow(page, service);
    const details = entryDetails(page, service);
    await expect(row).toHaveCount(1);
    await expect(row.getByText("stare", { exact: true })).toBeVisible();
    await expect(details.getByText(addedOn.split("-").reverse().join("."), { exact: true })).toBeVisible();
    await expect(details.getByText("Praca", { exact: true })).toBeVisible();
    await expect(details.getByText("wyłączone", { exact: true })).toBeVisible();
    await expect(details.getByText(`siła: mocne · ${[...password].length} zn.`, { exact: true })).toBeVisible();
    await details.getByRole("button", { name: "Pokaż hasło", exact: true }).click();
    await expect(details.getByText(password, { exact: true })).toBeVisible();
    await details.getByRole("button", { name: "Pokaż notatkę", exact: true }).click();
    await expect(details.getByText(note, { exact: true })).toBeVisible();
    checkRequests();
    await checkStorage();

    // After a page load the vault is locked; the reset works locked too
    await page.goto("/ustawienia/sejf");
    // "Sejf" is a heading in the top bar, the tab and the card, so wait for the state of the card
    await expect(page.getByText("Sejf zablokowany", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Zresetuj sejf…", exact: true }).click();
    const reset = page.getByRole("alertdialog", { name: "Zresetować sejf?" });
    await expect(reset).toBeVisible();
    await expect(reset.getByText("Tej operacji nie da się cofnąć.")).toBeVisible();
    await expect(reset.getByText("zostanie usunięte")).toBeVisible();
    // Two non-empty secrets: the password and the note
    await expect(reset.getByText("1 hasło i 1 notatka", { exact: true })).toBeVisible();
    await expect(reset.getByText("serwisy, loginy, adresy i kategorie")).toBeVisible();
    const resetButton = reset.getByRole("button", { name: "Zresetuj sejf", exact: true });
    await expect(resetButton).toHaveAttribute("aria-disabled", "true");
    await reset.getByRole("textbox", { name: "Wpisz RESETUJ, żeby potwierdzić" }).fill("RESETUJ");
    await expect(resetButton).toHaveAttribute("aria-disabled", "false");
    await resetButton.click();
    await expect(reset).toHaveCount(0);
    await expect(page.getByText("Sejf nie jest ustawiony")).toBeVisible({ timeout: 20_000 });
    // The database has no ciphertext left, and the plain columns stayed
    const { data: afterReset, error: readError } = await admin.from("page_rows").select("values").eq("user_id", userId).single();
    if (readError) throw readError;
    expect(JSON.stringify(afterReset.values)).not.toContain('"ct"');
    expect(JSON.stringify(afterReset.values)).toContain(service);

    // After the reset the entry stays, the secrets are empty, and the vault has to be set up again
    await page.goto("/hasla");
    const setupDialog = vaultSetup(page);
    await expect(setupDialog).toBeVisible();
    await setupDialog.getByLabel("Hasło główne", { exact: true }).fill(newMasterPassword);
    await setupDialog.getByLabel("Powtórz hasło", { exact: true }).fill(newMasterPassword);
    await setupDialog.getByRole("checkbox", { name: "Rozumiem, że zapomnianego hasła głównego nie da się odzyskać." }).click();
    await setupDialog.getByRole("button", { name: "Utwórz sejf" }).click();
    await expect(vaultBar(page)).toBeVisible({ timeout: 20_000 });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("cell", { name: login, exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: "Praca", exact: true })).toBeVisible();
    await expect(row.getByText("brak hasła", { exact: true })).toBeVisible();
    await expect(details.getByText("Ten wpis nie ma hasła. Ustaw nowe.")).toBeVisible();
    await expect(details.getByRole("button", { name: "Pokaż hasło", exact: true })).toBeDisabled();
    await expect(details.getByRole("button", { name: "Pokaż notatkę", exact: true })).toHaveCount(0);
    await expect(page.getByText(password)).toHaveCount(0);
    await expect(page.getByText(note)).toHaveCount(0);

    // No request of the whole test carried any of the passwords; also check that something was caught at all
    expect(requests.filter((request) => request.method === "POST").length).toBeGreaterThan(0);
    checkRequests();
    await checkStorage();
  });
});
