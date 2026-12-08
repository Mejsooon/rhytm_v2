import { expect, test, type Page } from "@playwright/test";

import { poZapisie, zasiejBlok, zasiejZadanie } from "./helpers/kalendarz";
import { adminClient } from "./helpers/konto";
import {
  dzisWarszawa,
  przesunDate,
  zalozKontoNawykow,
  zasiejNawyk,
  zasiejSen,
} from "./helpers/nawyki";
import { zasiejBieg } from "./helpers/sport";

// Dziś pracuje na prawdziwym „dziś” w strefie profilu (Europe/Warsaw), więc dane zasiewamy względem niego.

// Konto z danymi: blok „Matematyka” wczoraj 10:00–11:30 z dwoma zadaniami (czeka na potwierdzenie: granica historii
// statusów tydzień temu), nawyk „Czytanie” (codziennie), bieg dziś o 07:00 i wpis snu z ostatniej nocy.
// Po zasianiu strona Dziś jest wczytana na nowo.
async function zalozPelneDzis(page: Page, projekt: string) {
  const userId = await zalozKontoNawykow(page, projekt);
  const dzis = dzisWarszawa();
  const wczoraj = przesunDate(dzis, -1);
  const blokId = await zasiejBlok(userId, {
    title: "Matematyka",
    date: wczoraj,
    startMin: 600,
    durationMin: 90,
  });
  await zasiejZadanie(userId, blokId, wczoraj, "Zadania z analizy");
  await zasiejZadanie(userId, blokId, wczoraj, "Powtórka wzorów");
  const { error } = await adminClient()
    .from("profiles")
    .update({ block_status_since: przesunDate(dzis, -7) })
    .eq("user_id", userId);
  if (error) throw new Error(`Nie udało się ustawić granicy statusów: ${error.message}`);
  await zasiejNawyk(userId, { name: "Czytanie" });
  await zasiejBieg(userId, { dniTemu: 0, km: 8, sekundy: 2880 });
  await zasiejSen(userId, 0, "23:00", "07:00");
  await page.goto("/dzis");
  return { userId, blokId, wczoraj };
}

// Status wystąpienia w bazie (null, gdy nie ma wiersza)
async function statusBloku(blokId: string, data: string) {
  const { data: wiersz } = await adminClient()
    .from("block_statuses")
    .select("status, reason")
    .eq("block_id", blokId)
    .eq("occurrence_date", data)
    .maybeSingle();
  return wiersz;
}

test.describe("Dziś (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
  });

  test("✓ w „Do potwierdzenia” → wiersz znika, toast, „zrobione” w bazie, także po odświeżeniu", async ({
    page,
  }, info) => {
    const { blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    await expect(web.getByRole("button", { name: /^Podsumuj dzień/ })).toContainText("1");
    const zrobione = web.getByRole("button", { name: "Oznacz „Matematyka” jako zrobione" });
    const zapis = poZapisie(page);
    await zrobione.click();
    await expect(zrobione).toBeHidden();
    await expect(page.getByText("„Matematyka” zrobione", { exact: true })).toBeVisible();
    await zapis;
    await expect.poll(() => statusBloku(blokId, wczoraj)).toEqual({ status: "done", reason: null });

    await page.reload();
    await expect(web.getByText("Wszystko potwierdzone.")).toBeVisible();
  });

  test("✗ → „Zostaw jako niezrobiony” z powodem → „niezrobione” w bazie", async ({ page }, info) => {
    const { blokId, wczoraj } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    await web.getByRole("button", { name: "Niezrobione: „Matematyka” — zostaw albo przenieś" }).click();
    const okno = page.getByRole("dialog", { name: "Matematyka — niezrobione?" });
    await okno.getByRole("radio", { name: /^Zostaw jako niezrobiony/ }).click();
    await okno.getByRole("button", { name: "Brak czasu" }).click();
    await okno.getByRole("button", { name: "Zostaw jako niezrobiony" }).click();
    await expect(okno).toBeHidden();
    await expect.poll(() => statusBloku(blokId, wczoraj)).toEqual({ status: "missed", reason: "no_time" });
  });

  test("kwadrat nawyku „Czytanie” → odhaczony, licznik „1/1”, także po odświeżeniu", async ({
    page,
  }, info) => {
    await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");
    const nawyki = web.getByRole("region", { name: "Nawyki na dziś" });
    const czytanie = nawyki.getByRole("button", { name: /nawyk: Czytanie$/ });
    await expect(czytanie).toHaveAttribute("aria-pressed", "false");
    await expect(nawyki.getByTestId("licznik-nawykow")).toHaveText("0/1");

    const zapis = poZapisie(page);
    await czytanie.click();
    await expect(czytanie).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki.getByTestId("licznik-nawykow")).toHaveText("1/1");
    await zapis;

    await page.reload();
    await expect(czytanie).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki.getByTestId("licznik-nawykow")).toHaveText("1/1");
  });

  test("„Dodaj blok” → okno → zapis → blok w bazie", async ({
    page,
  }, info) => {
    const { userId } = await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");

    await web.getByRole("button", { name: "Dodaj blok", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Nowy blok" });
    await okno.getByLabel("Tytuł").fill("Algebra");
    await okno.getByRole("button", { name: "Zapisz blok" }).click();
    await expect(okno).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("blocks")
          .select("duration_min")
          .eq("user_id", userId)
          .eq("title", "Algebra");
        return data ?? [];
      })
      .toEqual([{ duration_min: 60 }]);
  });

  test("przełącznik „Poprzedni” zmienia tytuł hero", async ({ page }, info) => {
    await zalozPelneDzis(page, info.project.name);
    const web = page.getByTestId("web-dzis");
    await expect(web.getByRole("heading", { name: /bloków? za Tobą$/ })).toBeVisible();
    await web.getByRole("radio", { name: "Poprzedni" }).click();
    await expect(web.getByRole("heading", { name: /^Zeszły tydzień: / })).toBeVisible();
  });
});

test.describe("Dziś: menu i pierwsze kroki (web)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "web", "układ webowy");
  });

  test("ręczne odhaczenie kroku zostaje po odświeżeniu, ukryta lista znika", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/dzis");
    const web = page.getByTestId("web-dzis");
    // Zapis sprawdzamy w bazie: strona wysyła też inne POST-y, więc czekanie na odpowiedź
    // potrafiło złapać nie ten i odświeżenie ucinało zapis
    const profil = async () => {
      const { data } = await adminClient()
        .from("profiles")
        .select("first_steps, first_steps_hidden")
        .eq("user_id", userId)
        .single();
      return data;
    };
    const kroki = web.getByRole("region", { name: "Pierwsze kroki" });

    await kroki.getByRole("button", { name: "Oznacz jako zrobione: Włącz powiadomienia" }).click();
    await expect.poll(async () => (await profil())?.first_steps).toEqual({ push: true });
    await page.reload();
    await expect(
      kroki.getByRole("button", { name: "Odznacz: Włącz powiadomienia" }),
    ).toBeVisible();

    await kroki.getByRole("button", { name: "Ukryj", exact: true }).click();
    await expect(web.getByRole("status")).toContainText("jest ukryta");
    await expect.poll(async () => (await profil())?.first_steps_hidden).toBe(true);
    await page.reload();
    await expect(web.getByRole("heading", { name: "Godziny w blokach · 7 dni" })).toBeVisible();
    await expect(kroki).toBeHidden();
  });

  test("Ctrl+Shift+K → „bieg 10 km jutro 18:00” → Enter → bieg w bazie", async ({
    page,
  }, info) => {
    const userId = await zalozKontoNawykow(page, info.project.name);
    await page.goto("/dzis");
    await expect(
      page.getByTestId("web-dzis").getByRole("heading", { name: "Godziny w blokach · 7 dni" }),
    ).toBeVisible();
    const okno = page.getByRole("dialog", { name: "Szybkie dodawanie" });
    // Skrót działa dopiero po hydratacji, a nagłówek widać już z HTML serwera
    await expect(async () => {
      await page.keyboard.press("Control+Shift+K");
      await expect(okno).toBeVisible({ timeout: 1000 });
    }).toPass();
    await okno.getByLabel("Co dodać?").fill("bieg 10 km jutro 18:00");
    await expect(okno.getByTestId("rozumiem")).toContainText("10 km");
    await okno.getByLabel("Co dodać?").press("Enter");
    await expect(okno).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("sport_sessions")
          .select("type, start_local")
          .eq("user_id", userId);
        return data ?? [];
      })
      .toEqual([
        { type: "run", start_local: `${przesunDate(dzisWarszawa(), 1)}T18:00:00` },
      ]);
  });
});

test.describe("Dziś (telefon)", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "mobile", "układ telefonu");
  });

  test("„+” → Blok „Kupić mleko” „Jutro” → Dodaj → toast „Dodano”, blok w bazie na jutro 09:00", async ({
    page,
  }, info) => {
    const { userId } = await zalozPelneDzis(page, info.project.name);
    const jutro = przesunDate(dzisWarszawa(), 1);
    const m = page.getByTestId("m-dzis");

    await m.getByRole("button", { name: "Szybko dodaj" }).click();
    const arkusz = page.getByRole("dialog", { name: "Szybko dodaj" });
    // Domyślny rodzaj to „Blok” (rodzaju „Zadanie” nie ma)
    await expect(
      arkusz.getByRole("radio", { name: "Blok" }),
    ).toHaveAttribute("aria-checked", "true");
    await arkusz.getByRole("textbox").fill("Kupić mleko");
    const chipJutro = arkusz
      .getByRole("group", { name: "Kiedy" })
      .getByRole("button", { name: "Jutro", exact: true });
    await chipJutro.click();
    await expect(chipJutro).toHaveAttribute("aria-pressed", "true");
    await arkusz.getByRole("button", { name: "Dodaj blok", exact: true }).click();

    await expect(arkusz).toBeHidden();
    await expect(page.getByText("Dodano", { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("blocks")
          .select("start_local, duration_min")
          .eq("user_id", userId)
          .eq("title", "Kupić mleko");
        return data ?? [];
      })
      .toEqual([{ start_local: `${jutro}T09:00:00`, duration_min: 60 }]);
  });

  test("„+” → Siłownia → „Rozpocznij teraz” otwiera dziennik", async ({ page }, info) => {
    await zalozPelneDzis(page, info.project.name);
    await page.getByTestId("m-dzis").getByRole("button", { name: "Szybko dodaj" }).click();
    const arkusz = page.getByRole("dialog", { name: "Szybko dodaj" });
    await arkusz.getByRole("radio", { name: "Siłownia" }).click();
    await arkusz.getByRole("button", { name: "Rozpocznij teraz" }).click();
    await expect(page).toHaveURL(/\/sport\/trening\/[0-9a-f-]+$/);
  });

  test("nawyk odhaczony na Dziś → kółko „Czytanie” wciśnięte, licznik „1/1”, także po odświeżeniu", async ({
    page,
  }, info) => {
    await zalozPelneDzis(page, info.project.name);
    const m = page.getByTestId("m-dzis");
    // Sekcja „Nawyki dziś” z kółkami (aria-pressed) i licznikiem „x/y”
    const nawyki = m.getByRole("region", { name: "Nawyki dziś" });
    const czytanie = nawyki.getByRole("button", { name: "Czytanie" });
    await expect(czytanie).toHaveAttribute("aria-pressed", "false");
    await expect(nawyki).toContainText("0/1");

    const zapis = poZapisie(page);
    await czytanie.click();
    await expect(czytanie).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki).toContainText("1/1");
    await zapis;

    await page.reload();
    await expect(czytanie).toHaveAttribute("aria-pressed", "true");
    await expect(nawyki).toContainText("1/1");
  });
});
