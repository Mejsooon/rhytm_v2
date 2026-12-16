import { expect, test, type Page } from "@playwright/test";

import { kliknijSlot, poZapisie, zasiejBlok, zasiejZadanie } from "./helpers/kalendarz";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./helpers/konto";
import { przesunDate } from "./helpers/nawyki";
import { kontoWPoludnie, stanProjektow, wybierzDate, zasiejBlokProjektu, zasiejProjekt } from "./helpers/projekty";
import { zasiejStrone, zasiejTabele, zasiejWiersze } from "./helpers/strony";

// Konta mają w profilu strefę, w której jest teraz 12:00–12:59 (kontoWPoludnie), więc 9:00 zawsze minęła, 15:00 jest
// zawsze przed nami, a północ nigdy nie wypada w trakcie testu.
const DNI = ["niedziela", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota"];
// 1 = poniedziałek … 7 = niedziela, jak w bazie
const nrDnia = (data: string) => new Date(data).getUTCDay() || 7;
const dzienTygodnia = (data: string) => DNI[new Date(data).getUTCDay()];

const odczyt = (page: Page, nazwa: string) => page.getByRole("group", { name: nazwa, exact: true });
const toast = (page: Page, tekst: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: tekst });
const dziennik = (page: Page) => page.getByRole("region", { name: /Dziennik/ }).getByRole("listitem");
// Wiersz projektu w tabeli portfela
const wiersz = (page: Page, nazwa: string) => page.getByRole("tabpanel").getByRole("row").filter({ hasText: nazwa });

// Bloki użytkownika: tytuł → skąd przypięty do projektu (null = bez projektu)
async function przypiecia(userId: string) {
  const { data, error } = await adminClient().from("blocks").select("title, project_blocks(origin)").eq("user_id", userId);
  if (error) throw error;
  // Klucz powiązania to id bloku, więc PostgREST zwraca jeden obiekt albo null
  return Object.fromEntries(data.map((b) => [b.title, (b.project_blocks as unknown as { origin: string } | null)?.origin ?? null]));
}

type Blok = {
  id: string;
  title: string;
  start_local: string;
  duration_min: number;
  recurrence: { byWeekday?: number[]; until?: string } | null;
  project_blocks: { project_id: string; origin: string } | null;
  tasks: { title: string; occurrence_date: string; project_task_id: string | null }[];
};
// Bloki z przypięciem i zadaniami, od najwcześniejszego
async function bloki(userId: string): Promise<Blok[]> {
  const { data, error } = await adminClient()
    .from("blocks")
    .select("id, title, start_local, duration_min, recurrence, project_blocks(project_id, origin), tasks(title, occurrence_date, project_task_id)")
    .eq("user_id", userId)
    .order("start_local");
  if (error) throw error;
  return data as unknown as Blok[];
}
const skrot = (b: Blok) => `${b.title} ${b.start_local} ${b.project_blocks?.origin ?? "bez projektu"}`;

// Projekt w toku ze wszystkimi rodzajami bloków: stały, blok zadania, dodany w Kalendarzu i wczorajszy, który ma zostać
async function projektZBlokami(userId: string, title: string, dzis: string) {
  const jutro = przesunDate(dzis, 1);
  const due = przesunDate(dzis, 30);
  const projekt = await zasiejProjekt(userId, {
    title,
    start: przesunDate(dzis, -10),
    due,
    resumed: przesunDate(dzis, -10),
    series: { days: [nrDnia(jutro)], startMin: 600 },
    tasks: [{ title: "Rozdział pierwszy" }, { title: "Rozdział drugi" }],
  });
  await zasiejBlokProjektu(userId, projekt.id, "project", { title, date: przesunDate(dzis, -1), startMin: 600 });
  await zasiejBlokProjektu(userId, projekt.id, "series", { title, date: jutro, startMin: 600, durationMin: 180, recurrence: { freq: "custom", byWeekday: [nrDnia(jutro)], until: due } });
  await zasiejBlokProjektu(userId, projekt.id, "project", { title, date: jutro, startMin: 900 }, { id: projekt.zadania["Rozdział pierwszy"], title: "Rozdział pierwszy" });
  await zasiejBlokProjektu(userId, projekt.id, "calendar", { title: "Promotor", date: przesunDate(dzis, 2), startMin: 720 });
  // Po wyjściu z „W toku” zostają miniony i ten z Kalendarza
  const zostaja = [`${title} ${przesunDate(dzis, -1)}T10:00:00 project`, `Promotor ${przesunDate(dzis, 2)}T12:00:00 calendar`];
  return { ...projekt, jutro, due, zostaja };
}

test.describe("Projekty", () => {
  test.use({ actionTimeout: 10_000 });
  test.skip(!process.env.E2E_SUPABASE, "wymaga lokalnego Supabase");

  test("nowy projekt z kamieniami i stałym blokiem: seria w Kalendarzu, a zmiana terminu i godziny nie gubi zadania wpisanego do bloku", async ({ page }, info) => {
    test.slow();
    const { dzis } = await kontoWPoludnie(page, info.project.name);
    const jutro = przesunDate(dzis, 1);
    const zaTydzien = przesunDate(jutro, 7);

    await page.goto("/projekty");
    await page.getByRole("button", { name: "Dodaj projekt", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Dodaj projekt" });
    await okno.getByLabel("Nazwa projektu").fill("Sieci");
    await okno.getByRole("radio", { name: "W toku" }).click();
    await wybierzDate(page, okno.getByRole("button", { name: /^Termin projektu: / }), przesunDate(dzis, 20), dzis);
    await okno.getByLabel("Kamień 1 — nazwa").fill("Topologia");
    await wybierzDate(page, okno.getByRole("button", { name: /^Kamień 1 — data: / }), przesunDate(dzis, 7), dzis);
    await okno.getByRole("button", { name: "Dodaj kamień" }).click();
    await okno.getByLabel("Kamień 2 — nazwa").fill("Raport");
    await wybierzDate(page, okno.getByRole("button", { name: /^Kamień 2 — data: / }), przesunDate(dzis, 14), dzis);
    await okno.getByRole("switch", { name: "Zaplanuj bloki w Kalendarzu" }).click();
    // Podpowiedź przychodzi z serwera; dopiero po niej wybieramy własny termin: jutro o 10:00, plan 3 h to jeden blok
    await expect(okno.getByText(/termin wolny/)).toBeVisible();
    const dni = okno.getByRole("toolbar", { name: "Dni tygodnia" });
    for (const nazwa of DNI) {
      const dzien = dni.getByRole("button", { name: nazwa, exact: true });
      if (((await dzien.getAttribute("aria-pressed")) === "true") !== (nazwa === dzienTygodnia(jutro))) await dzien.click();
    }
    await okno.getByLabel("Godzina bloków").fill("10:00");
    await okno.getByRole("button", { name: "Dodaj projekt", exact: true }).click();
    await expect(toast(page, "Dodano „Sieci” · 2 kamienie · bloki: ")).toBeVisible();
    await expect(okno).toBeHidden();

    await wiersz(page, "Sieci").getByRole("link", { name: /^Sieci/ }).click();
    await expect(page).toHaveURL(/\/projekty\/[0-9a-f-]{36}$/);
    const adres = page.url();
    for (const nazwa of ["Topologia", "Raport"]) await expect(page.getByRole("button", { name: `Filtruj zadania: ${nazwa}`, exact: true })).toBeVisible();

    // Kalendarz: seria z projektem w dymku; do bloku za tydzień wpisujemy własne zadanie
    const blok = (godziny: string) => page.getByRole("button", { name: new RegExp(`^Sieci, ${dzienTygodnia(jutro)} ${godziny}.*cykliczny$`, "i") });
    const dymek = page.getByRole("dialog", { name: "Szczegóły bloku" });
    const zadanie = dymek.getByRole("checkbox", { name: "Kupić kabel" });
    await page.goto(`/kalendarz?widok=dzien&data=${jutro}`);
    await expect(blok("10:00–13:00")).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${zaTydzien}`);
    await blok("10:00–13:00").click();
    await expect(dymek.getByRole("link", { name: "Projekt: Sieci" })).toHaveAttribute("href", new URL(adres).pathname);
    const dopisanie = poZapisie(page);
    await dymek.getByLabel("Nowe zadanie").fill("Kupić kabel");
    await dymek.getByLabel("Nowe zadanie").press("Enter");
    await dopisanie;
    await expect(zadanie).toBeEnabled();

    // Termin o tydzień później: seria się wydłuża, zadanie zostaje
    const edycja = page.getByRole("dialog", { name: "Edytuj projekt" });
    const otworzEdycje = async () => {
      await page.goto(adres);
      await page.getByRole("button", { name: "Edytuj", exact: true }).click();
      await expect(edycja.getByText(/termin wolny/)).toBeVisible();
    };
    await otworzEdycje();
    await wybierzDate(page, edycja.getByRole("button", { name: /^Termin projektu: / }), przesunDate(dzis, 27), dzis);
    await edycja.getByRole("button", { name: "Zapisz projekt" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(edycja).toBeHidden();
    await page.goto(`/kalendarz?widok=dzien&data=${zaTydzien}`);
    await blok("10:00–13:00").click();
    await expect(zadanie).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${przesunDate(jutro, 21)}`);
    await expect(blok("10:00–13:00")).toBeVisible();
    await page.goto(`/kalendarz?widok=dzien&data=${przesunDate(jutro, 28)}`);
    await expect(page.locator("#tresc").getByTestId(`kolumna-${przesunDate(jutro, 28)}`)).toBeVisible();
    await expect(blok("10:00–13:00")).toHaveCount(0);

    // Inna godzina zakłada nową serię, która przejmuje zadanie
    await otworzEdycje();
    await edycja.getByLabel("Godzina bloków").fill("15:00");
    await edycja.getByRole("button", { name: "Zapisz projekt" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(edycja).toBeHidden();
    await page.goto(`/kalendarz?widok=dzien&data=${zaTydzien}`);
    await blok("15:00–18:00").click();
    await expect(zadanie).toBeVisible();
    await expect(blok("10:00–13:00")).toHaveCount(0);
  });

  test("„Dodaj z projektu” w dymku bloku: zadanie przechodzi z innego bloku, „Cofnij” je oddaje, a odhaczenie widać w projekcie i na Dziś", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const jutro = przesunDate(dzis, 1);
    const { id, zadania } = await zasiejProjekt(userId, { title: "Sieci", start: dzis, due: przesunDate(dzis, 20), resumed: dzis, tasks: [{ title: "Topologia" }, { title: "Raport" }] });
    await zasiejBlokProjektu(userId, id, "calendar", { title: "Laboratorium", date: dzis, startMin: 900 });
    await zasiejBlokProjektu(userId, id, "calendar", { title: "Konsultacje", date: jutro, startMin: 900 }, { id: zadania["Topologia"], title: "Topologia" });
    const gdzie = async () => (await bloki(userId)).flatMap((b) => b.tasks.map((t) => `${b.title}: ${t.title}`)).sort();

    await page.goto(`/kalendarz?widok=dzien&data=${dzis}`);
    await page.getByRole("button", { name: /^Laboratorium/ }).click();
    const dymek = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await dymek.getByRole("button", { name: "Dodaj z projektu" }).click();
    await expect(dymek.getByRole("checkbox", { name: /^Topologia/ })).toContainText("teraz");
    await dymek.getByRole("checkbox", { name: /^Topologia/ }).click();
    await dymek.getByRole("checkbox", { name: /^Raport/ }).click();
    await dymek.getByRole("button", { name: "Dodaj 2 zadania" }).click();
    const przypieto = toast(page, "Przypięto 2 zadania do „Laboratorium” · z innego bloku: 1");
    await expect(przypieto).toBeVisible();
    expect(await gdzie()).toEqual(["Laboratorium: Raport", "Laboratorium: Topologia"]);
    await expect(dymek.getByText("z projektu", { exact: true })).toHaveCount(2);

    await przypieto.getByRole("button", { name: "Cofnij" }).click();
    await expect.poll(gdzie).toEqual(["Konsultacje: Topologia"]);

    // Jeszcze raz, tym razem jedno zadanie i odhaczenie w dymku
    await page.goto(`/kalendarz?widok=dzien&data=${dzis}`);
    await page.getByRole("button", { name: /^Laboratorium/ }).click();
    await dymek.getByRole("button", { name: "Dodaj z projektu" }).click();
    await dymek.getByRole("checkbox", { name: /^Raport/ }).click();
    await dymek.getByRole("button", { name: "Dodaj 1 zadanie" }).click();
    await expect(toast(page, "Przypięto 1 zadanie do „Laboratorium”")).toBeVisible();
    const zadanie = dymek.getByRole("checkbox", { name: /^Raport/ });
    await expect(zadanie).toBeEnabled();
    await zadanie.click();
    await expect
      .poll(async () => (await adminClient().from("project_tasks").select("status").eq("id", zadania["Raport"]).single()).data?.status)
      .toBe("done");

    // Na Dziś zadanie ma odnośnik do projektu
    await page.goto("/dzis");
    const plan = page.getByTestId("web-dzis").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await plan.getByRole("button", { name: /^Laboratorium/ }).click();
    await expect(plan.getByRole("button", { name: "Odznacz: Raport", exact: true })).toBeVisible();
    await expect(plan.getByRole("link", { name: "Sieci", exact: true })).toHaveAttribute("href", `/projekty/${id}`);
  });

  test("zadanie z blokiem dziś odhaczone na Dziś jest zrobione w projekcie, a „Cofnij” w projekcie odznacza je na Dziś", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { id } = await zasiejProjekt(userId, { title: "Bazy danych", start: dzis, due: przesunDate(dzis, 20), resumed: dzis });

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Dodaj zadanie", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Nowe zadanie" });
    await okno.getByLabel("Nazwa zadania").fill("Schemat bazy");
    await okno.getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" }).click();
    await wybierzDate(page, okno.getByRole("button", { name: /^Dzień bloku: / }), dzis, dzis);
    await okno.getByLabel("Początek bloku").fill("15:00");
    await okno.getByLabel("Koniec bloku").fill("16:00");
    await okno.getByRole("button", { name: "Dodaj zadanie", exact: true }).click();
    await expect(toast(page, "Dodano „Schemat bazy” · 1 zadanie · blok dziś 15:00–16:00")).toBeVisible();

    // Dziś w drugiej karcie: w pierwszej zostaje toast z „Cofnij”
    const dzisiaj = await page.context().newPage();
    const plan = dzisiaj.getByTestId("web-dzis").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    const naDzis = async (stan: "Odhacz" | "Odznacz") => {
      await dzisiaj.goto("/dzis");
      await plan.getByRole("button", { name: /^Bazy danych/ }).click();
      await expect(plan.getByRole("button", { name: `${stan}: Schemat bazy`, exact: true })).toBeVisible();
    };
    await naDzis("Odhacz");
    const odhaczenie = poZapisie(dzisiaj);
    await plan.getByRole("button", { name: "Odhacz: Schemat bazy", exact: true }).click();
    await odhaczenie;

    const kolumna = (nazwa: string) => page.getByRole("region", { name: nazwa, exact: true }).getByRole("article", { name: "Schemat bazy", exact: true });
    const ptaszek = page.getByRole("checkbox", { name: "Zrobione: Schemat bazy", exact: true });
    await page.reload();
    await expect(kolumna("Zrobione")).toBeVisible();
    await expect(dziennik(page).filter({ hasText: "zrobione: Schemat bazy" })).toHaveCount(1);

    // Odznaczenie i ponowne odhaczenie w projekcie widać na Dziś
    await ptaszek.click();
    await expect(toast(page, "„Schemat bazy” → Do zrobienia")).toBeVisible();
    await expect(kolumna("Do zrobienia")).toBeVisible();
    await naDzis("Odhacz");
    await ptaszek.click();
    const zrobione = toast(page, "Wszystkie zadania zrobione · 1/1");
    await expect(zrobione).toBeVisible();
    // Mysz nad toastem zatrzymuje jego zegar, więc „Cofnij” poczeka na Dziś
    await zrobione.hover();
    await naDzis("Odznacz");
    const cofniecie = poZapisie(page);
    await zrobione.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    await expect(kolumna("Do zrobienia")).toBeVisible();
    await naDzis("Odhacz");
    // „Cofnij” zabiera też swój wpis: zostaje odhaczenie z Dziś i odznaczenie w projekcie
    await expect(dziennik(page).filter({ hasText: "zrobione: Schemat bazy" })).toHaveCount(1);
    await expect(dziennik(page).filter({ hasText: "do zrobienia: Schemat bazy" })).toHaveCount(1);
  });

  test("blok dodany w Kalendarzu z projektem, oznaczony „Zrobione”, podnosi „Czas w tygodniu”", async ({ page }, info) => {
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { id } = await zasiejProjekt(userId, { title: "Strona koła", resumed: dzis });
    await page.goto("/projekty");
    await expect(odczyt(page, "Czas w tygodniu")).toContainText("0:00");

    await page.goto(`/kalendarz?widok=dzien&data=${dzis}`);
    await kliknijSlot(page, dzis, 540);
    await page.getByRole("dialog", { name: "Nowy wpis" }).getByRole("button", { name: /^Blok/ }).click();
    const okno = page.getByRole("dialog", { name: "Nowy blok" });
    await okno.getByLabel("Tytuł").fill("Makieta strony");
    await okno.getByRole("combobox", { name: "Projekt: Bez projektu" }).click();
    await page.getByRole("option", { name: /^Strona koła/ }).click();
    await expect(okno.getByRole("combobox", { name: "Projekt: Strona koła" })).toBeVisible();
    const dodanie = poZapisie(page);
    await okno.getByRole("button", { name: "Dodaj blok" }).click();
    await dodanie;
    await expect(okno).toBeHidden();

    await page.getByRole("button", { name: /^Makieta strony, .* 09:00–10:00/ }).click();
    const dymek = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(dymek.getByRole("link", { name: "Projekt: Strona koła" })).toBeVisible();
    const zrobienie = poZapisie(page);
    await dymek.getByRole("button", { name: "Zrobione", exact: true }).click();
    await zrobienie;

    await page.goto("/projekty");
    await expect(odczyt(page, "Czas w tygodniu")).toContainText("1:00");
    await page.goto(`/projekty/${id}`);
    await expect(odczyt(page, "Czas w tygodniu")).toContainText("1:00");
    await expect(page.getByRole("region", { name: /Bloki projektu/ })).toContainText("Makieta strony");
  });

  test("„Zakończ projekt” z otwartym zadaniem i przypiętym blokiem: pytanie, „Oddany · 1/2”, a „Cofnij” oddaje projekt i blok", async ({ page }, info) => {
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const jutro = przesunDate(dzis, 1);
    const { id } = await zasiejProjekt(userId, {
      title: "Portfolio",
      start: przesunDate(dzis, -10),
      due: przesunDate(dzis, 20),
      resumed: dzis,
      tasks: [{ title: "Układ strony", doneOn: dzis }, { title: "Teksty" }],
    });
    const konsultacje = await zasiejBlok(userId, { title: "Konsultacje", date: jutro, startMin: 600 });
    const { error } = await adminClient().from("project_blocks").insert({ block_id: konsultacje, user_id: userId, project_id: id, origin: "calendar" });
    expect(error).toBeNull();

    await page.goto("/projekty");
    await page.getByRole("button", { name: "Akcje: Portfolio", exact: true }).click();
    await page.getByRole("menuitem", { name: "Zakończ projekt" }).click();
    const okno = page.getByRole("dialog", { name: "Zakończyć „Portfolio”?" });
    await expect(okno).toContainText("Zostało 1 otwarte zadanie z 2.");
    await expect(okno.getByRole("radiogroup", { name: "Otwarte zadania" }).getByRole("radio").first()).toBeChecked();
    await okno.getByRole("radiogroup", { name: "1 blok dodany w Kalendarzu" }).getByRole("radio").last().click();
    await okno.getByRole("button", { name: "Zakończ projekt" }).click();
    const zakonczono = toast(page, "Zakończono „Portfolio” · 1/2 · pominięto 1 · usunięto 1 blok");
    await expect(zakonczono).toBeVisible();
    // Zegar toastu stoi, dopóki mysz jest nad nim; zakładkę zmieniamy klawiaturą
    await zakonczono.hover();
    await page.getByRole("tab", { name: /^Zrobione/ }).press("Enter");
    await expect(wiersz(page, "Portfolio")).toContainText("Oddany · 1/2");
    expect(await przypiecia(userId)).toEqual({});

    const cofniecie = poZapisie(page);
    await zakonczono.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    await page.getByRole("tab", { name: /^Aktywne/ }).click();
    await expect(wiersz(page, "Portfolio")).toContainText("1/2");
    await expect(wiersz(page, "Portfolio")).not.toContainText("Oddany");
    expect(await przypiecia(userId)).toEqual({ Konsultacje: "calendar" });
    await page.goto(`/kalendarz?widok=dzien&data=${jutro}`);
    await page.getByRole("button", { name: /^Konsultacje, / }).click();
    await expect(page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("link", { name: "Projekt: Portfolio" })).toBeVisible();
  });

  test("dawna tabela Projektów: statusy, własny obszar i wiersz z Kosza są w module raz, a stary adres do niego prowadzi", async ({ page }, info) => {
    const admin = adminClient();
    const email = uniqueEmail(info.project.name);
    const haslo = randomPassword();
    const userId = await createConfirmedUser(email, haslo);

    // Przed pierwszym wejściem: strona z szablonu z własnym obszarem „Hobby” i pięcioma wierszami, ostatni w Koszu
    const dawna = await zasiejStrone(userId, "projects", "Projekty");
    await zasiejTabele(userId, dawna, "projects");
    const { data: pole, error: bladPola } = await admin.from("page_fields").select("id, config").eq("user_id", userId).eq("name", "Obszar").single();
    if (bladPola) throw bladPola;
    const { error: bladOpcji } = await admin
      .from("page_fields")
      .update({ config: { ...pole.config, options: [...pole.config.options, { id: crypto.randomUUID(), label: "Hobby", color: "#525252" }] } })
      .eq("id", pole.id);
    expect(bladOpcji).toBeNull();
    await zasiejWiersze(userId, dawna, [
      { Nazwa: "Robot", Status: "W toku", Obszar: "Hobby", Termin: "2030-05-10", Repo: "https://github.com/rhytm/robot" },
      { Nazwa: "Praca zaliczeniowa", Status: "Do zrobienia", Obszar: "Studia" },
      { Nazwa: "Sklep", Status: "Wstrzymane", Obszar: "Klient" },
      { Nazwa: "Wizytówka", Status: "Zrobione", Obszar: "Praca" },
      { Nazwa: "Stary blog", Status: "W toku" },
    ]);
    const { error: bladKosza } = await admin.from("page_rows").update({ deleted_at: new Date().toISOString() }).eq("user_id", userId).eq("position", 4);
    expect(bladKosza).toBeNull();
    const wBazie = async () => {
      const { data, error } = await admin.from("projects").select("title, status, deleted_at, project_areas(name)").eq("user_id", userId);
      if (error) throw error;
      return data.map((p) => `${p.title}: ${p.status}, ${(p.project_areas as unknown as { name: string }).name}${p.deleted_at ? " (Kosz)" : ""}`).sort();
    };
    const przejete = ["Praca zaliczeniowa: plan, Studia", "Robot: wip, Hobby", "Sklep: hold, Klient", "Stary blog: wip, Własne (Kosz)", "Wizytówka: done, Praca"];

    await logInViaForm(page, email, haslo);
    await expect(page).toHaveURL(/\/dzis$/);
    await page.goto("/projekty");
    for (const [zakladka, nazwa] of [["Aktywne", "Robot"], ["Planowane", "Praca zaliczeniowa"], ["Wstrzymane", "Sklep"], ["Zrobione", "Wizytówka"]]) {
      await page.getByRole("tab", { name: new RegExp(`^${zakladka}\\s*1$`) }).click();
      await expect(wiersz(page, nazwa)).toHaveCount(1);
    }
    await expect(page.getByRole("radio", { name: /^Hobby\s*1$/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Stary blog")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Główna nawigacja", exact: true }).getByRole("link", { name: /^Projekty\s*4$/ })).toBeVisible();
    expect(await wBazie()).toEqual(przejete);

    // Termin i repozytorium przechodzą bez zmian
    await page.getByRole("tab", { name: /^Aktywne/ }).click();
    await wiersz(page, "Robot").getByRole("link", { name: /^Robot/ }).click();
    await expect(odczyt(page, "Termin")).toContainText("10.05");
    await expect(page.getByRole("link", { name: "https://github.com/rhytm/robot" })).toHaveAttribute("href", "https://github.com/rhytm/robot");

    // Kolejne wejścia nie kopiują drugi raz, a dawny adres prowadzi do modułu
    await page.goto(`/strony/${dawna}`);
    await expect(page).toHaveURL(/\/projekty$/);
    expect(await wBazie()).toEqual(przejete);

    // Kosz: ten sam projekt leży też jako wiersz dawnej strony, ale na liście jest raz
    await page.goto("/ustawienia/kosz");
    const wKoszu = page.getByRole("main").getByRole("listitem").filter({ visible: true });
    await expect(wKoszu.filter({ hasText: "Stary blog" })).toHaveCount(1);
    await expect(wKoszu.filter({ hasText: "Stary blog" })).toContainText("Projekt · Własne");
    const zapis = poZapisie(page);
    await wKoszu.filter({ hasText: "Stary blog" }).getByRole("button", { name: "Przywróć" }).click();
    await zapis;
    await page.goto("/projekty");
    await expect(wiersz(page, "Stary blog")).toHaveCount(1);
  });

  test("zadanie projektu przeniesione na Dziś („Zakończ” → „Przenieś na jutro”) i cofnięte nadal odhacza się w projekcie", async ({ page }, info) => {
    const { userId, dzis, kategoria } = await kontoWPoludnie(page, info.project.name);
    const jutro = przesunDate(dzis, 1);
    const { id, zadania } = await zasiejProjekt(userId, { title: "Aplikacja", resumed: dzis, tasks: [{ title: "Ekran logowania" }, { title: "Testy" }] });
    // Trwający blok z zadaniem projektu (zadanie samo go przypina) i jutrzejszy blok tej kategorii, bez projektu
    const trwa = await zasiejBlok(userId, { title: "Kodowanie", date: dzis, startMin: 690, durationMin: 180, categoryId: kategoria });
    await zasiejBlok(userId, { title: "Sprint", date: jutro, startMin: 600, categoryId: kategoria });
    const { error } = await adminClient()
      .from("tasks")
      .insert({ user_id: userId, title: "Ekran logowania", block_id: trwa, occurrence_date: dzis, due_date: dzis, project_task_id: zadania["Ekran logowania"] });
    expect(error).toBeNull();
    const gdzie = async () => {
      const { data } = await adminClient().from("tasks").select("occurrence_date, project_task_id").eq("user_id", userId);
      return data;
    };

    await page.goto("/dzis");
    const plan = page.getByTestId("web-dzis").getByRole("list", { name: "Plan dnia w kolejności godzin" });
    await plan.getByRole("button", { name: "Zakończ", exact: true }).click();
    const okno = page.getByRole("dialog", { name: "Zakończyć „Kodowanie”?" });
    await expect(okno.getByRole("radio", { name: /^Przenieś na jutro/ })).toBeChecked();
    await okno.getByRole("button", { name: "Zakończ blok" }).click();
    const zakonczono = toast(page, "Kodowanie · częściowo zrobiony · 1 zadanie → jutro");
    await expect(zakonczono).toBeVisible();
    await zakonczono.hover();
    expect(await gdzie()).toEqual([{ occurrence_date: jutro, project_task_id: zadania["Ekran logowania"] }]);
    expect(await przypiecia(userId)).toEqual({ Kodowanie: "calendar", Sprint: "calendar" });

    await zakonczono.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect.poll(gdzie).toEqual([{ occurrence_date: dzis, project_task_id: zadania["Ekran logowania"] }]);
    await expect.poll(() => przypiecia(userId)).toEqual({ Kodowanie: "calendar", Sprint: null });

    await page.reload();
    const zapis = poZapisie(page);
    await plan.getByRole("button", { name: "Odhacz: Ekran logowania", exact: true }).click();
    await zapis;
    await page.goto(`/projekty/${id}`);
    await expect(page.getByRole("region", { name: "Zrobione", exact: true }).getByRole("article", { name: "Ekran logowania", exact: true })).toBeVisible();
    await expect(odczyt(page, "Postęp")).toContainText(/1\s*\/ 2/);
  });

  test("Kosz i Ctrl K: usunięte zadanie wraca z Kosza, projekt i zadanie są w wyszukiwarce", async ({ page }, info) => {
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { id } = await zasiejProjekt(userId, { title: "Inżynierka", resumed: dzis, tasks: [{ title: "Wstęp teoretyczny", due: przesunDate(dzis, 3) }, { title: "Bibliografia" }] });

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Akcje: Bibliografia", exact: true }).click();
    await page.getByRole("menuitem", { name: "Usuń zadanie" }).click();
    await expect(toast(page, "Usunięto zadanie „Bibliografia”")).toBeVisible();
    await page.goto("/ustawienia/kosz");
    const pozycja = page.getByRole("main").getByRole("listitem").filter({ hasText: "Bibliografia", visible: true });
    await expect(pozycja).toContainText("Zadanie w Inżynierka");
    const zapis = poZapisie(page);
    await pozycja.getByRole("button", { name: "Przywróć" }).click();
    await zapis;
    await page.reload();
    await expect(page.getByRole("main").getByText("Kosz jest pusty.")).toBeVisible();

    // Skrót naciśnięty przed hydratacją przepada, więc powtarzamy go do skutku
    const szukaj = page.getByRole("dialog", { name: "Szukaj" });
    const opcje = szukaj.getByRole("listbox", { name: "Wyniki" }).getByRole("option");
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(szukaj).toBeVisible({ timeout: 1000 });
    }).toPass();
    // Puste pole: projekt w toku i jego zadania
    await expect(opcje.filter({ hasText: "Własne · W toku" })).toContainText("Inżynierka");
    await expect(opcje.filter({ hasText: "zadanie · Inżynierka" })).toHaveCount(2);
    await szukaj.getByRole("combobox").fill("inżyn");
    await expect(opcje.filter({ hasText: "zadanie · Inżynierka" })).toHaveCount(0);
    await expect(opcje.filter({ hasText: "Własne · W toku" })).toContainText("Inżynierka");
    await szukaj.getByRole("combobox").fill("wstęp");
    await opcje.filter({ hasText: "Wstęp teoretyczny" }).filter({ hasText: "zadanie · Inżynierka" }).click();
    await expect(page).toHaveURL(new RegExp(`/projekty/${id}\\?zadanie=`));
    await expect(page.getByRole("dialog", { name: "Zadanie" }).getByLabel("Nazwa zadania")).toHaveValue("Wstęp teoretyczny");
  });

  test("wstrzymanie zwalnia stały blok i blok zadania, zostawia blok z Kalendarza; „Cofnij” oddaje wszystko, „Wznów” zakłada jedną serię", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { jutro, due, zostaja } = await projektZBlokami(userId, "Magisterka", dzis);
    const przed = await stanProjektow(userId);
    await page.goto("/projekty");
    const wstrzymano = toast(page, "Wstrzymano „Magisterka” · usunięto 1 blok i stały blok · został 1 blok");
    const wstrzymaj = async () => {
      await page.getByRole("button", { name: "Akcje: Magisterka", exact: true }).click();
      await page.getByRole("menuitem", { name: "Wstrzymaj" }).click();
      const okno = page.getByRole("dialog", { name: "Wstrzymać „Magisterka”?" });
      await expect(okno.getByRole("radiogroup", { name: "1 blok dodany w Kalendarzu" }).getByRole("radio", { name: /^Zostaw/ })).toBeChecked();
      await okno.getByRole("button", { name: "Wstrzymaj projekt" }).click();
      await expect(wstrzymano).toBeVisible();
      expect((await bloki(userId)).map(skrot)).toEqual(zostaja);
    };

    await wstrzymaj();
    const cofniecie = poZapisie(page);
    await wstrzymano.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    expect(await stanProjektow(userId)).toEqual(przed);
    await expect(wstrzymano).toHaveCount(0);

    await expect(wiersz(page, "Magisterka")).toHaveCount(1);
    await wstrzymaj();
    await page.getByRole("tab", { name: /^Wstrzymane\s*1$/ }).click();
    await page.getByRole("button", { name: "Akcje: Magisterka", exact: true }).click();
    await page.getByRole("menuitem", { name: "Wznów" }).click();
    await expect(toast(page, "Wznowiono „Magisterka” · bloki: ")).toBeVisible();
    const po = await bloki(userId);
    expect(po.map(skrot)).toEqual([zostaja[0], `Magisterka ${jutro}T10:00:00 series`, zostaja[1]]);
    expect(po[1]).toMatchObject({ duration_min: 180, recurrence: { byWeekday: [nrDnia(jutro)], until: due } });
    await page.goto(`/kalendarz?widok=dzien&data=${jutro}`);
    await expect(page.getByRole("button", { name: /^Magisterka, .* 10:00–13:00.*cykliczny$/ })).toHaveCount(1);
  });

  test("usunięcie projektu: „Cofnij” oddaje bloki z powiązaniami, Kosz oddaje projekt bez nich, a „Usuń na zawsze” zostawia blok bez projektu", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const blog = await projektZBlokami(userId, "Blog", dzis);
    const sklep = await zasiejProjekt(userId, { title: "Sklep", tasks: [{ title: "Regulamin" }] });
    await zasiejBlokProjektu(userId, sklep.id, "calendar", { title: "Dostawa", date: przesunDate(dzis, 3), startMin: 600 }, { id: sklep.zadania.Regulamin, title: "Regulamin" });
    const dostawa = (origin: string) => `Dostawa ${przesunDate(dzis, 3)}T10:00:00 ${origin}`;
    const przed = await stanProjektow(userId);

    await page.goto("/projekty");
    const usun = async (nazwa: string) => {
      await page.getByRole("button", { name: `Akcje: ${nazwa}`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Usuń projekt" }).click();
      const okno = page.getByRole("dialog", { name: `Usunąć „${nazwa}”?` });
      await expect(okno.getByRole("radio", { name: /^Zostaw/ })).toBeChecked();
      await okno.getByRole("button", { name: "Usuń projekt" }).click();
      await expect(toast(page, `Usunięto „${nazwa}”`)).toBeVisible();
    };
    await usun("Blog");
    const usunieto = toast(page, "Usunięto „Blog” · usunięto 1 blok i stały blok · został 1 blok bez projektu");
    await expect(usunieto).toBeVisible();
    const cofniecie = poZapisie(page);
    await usunieto.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    expect(await stanProjektow(userId)).toEqual(przed);
    await expect(usunieto).toHaveCount(0);
    await expect(wiersz(page, "Blog")).toHaveCount(1);

    await usun("Blog");
    await usun("Sklep");
    await expect(page.getByRole("button", { name: /^Akcje: / })).toHaveCount(0);
    // Zostawiony blok nie pokazuje projektu z Kosza
    await page.goto(`/kalendarz?widok=dzien&data=${przesunDate(dzis, 2)}`);
    await page.getByRole("button", { name: /^Promotor, / }).click();
    const dymek = page.getByRole("dialog", { name: "Szczegóły bloku" });
    await expect(dymek.getByRole("heading", { name: "Promotor" })).toBeVisible();
    await expect(dymek.getByRole("link", { name: /^Projekt: / })).toHaveCount(0);

    await page.goto("/ustawienia/kosz");
    const pozycja = (nazwa: string) => page.getByRole("main").getByRole("listitem", { name: nazwa, exact: true }).filter({ visible: true });
    await pozycja("Blog").getByRole("button", { name: "Przywróć" }).click();
    await expect(toast(page, "Przywrócono „Blog”.")).toBeVisible();
    await pozycja("Sklep").getByRole("button", { name: "Usuń na zawsze" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Usuń na zawsze" }).click();
    await expect(toast(page, "Usunięto na zawsze „Sklep”.")).toBeVisible();

    const po = await bloki(userId);
    expect(po.map(skrot)).toEqual([...blog.zostaja, dostawa("bez projektu")]);
    expect(po[2].tasks).toEqual([{ title: "Regulamin", occurrence_date: przesunDate(dzis, 3), project_task_id: null }]);
    const { data: projekty } = await adminClient().from("projects").select("title, status, resumed_on, deleted_at, project_tasks(title)").eq("user_id", userId);
    expect(projekty).toEqual([{ title: "Blog", status: "wip", resumed_on: dzis, deleted_at: null, project_tasks: expect.arrayContaining([{ title: "Rozdział pierwszy" }, { title: "Rozdział drugi" }]) }]);
    await page.goto("/projekty");
    await expect(wiersz(page, "Blog")).toContainText("0/2");
  });

  test("„Wymaga uwagi”: wolne terminy z Kalendarza, „Dodaj 2 bloki” i bloki z zadaniami na liście", async ({ page }, info) => {
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const jutro = przesunDate(dzis, 1);
    const pojutrze = przesunDate(dzis, 2);
    // Jedno zadanie w 14 dni i dwa otwarte na 5 dni: zagrożony
    const { id, zadania } = await zasiejProjekt(userId, {
      title: "Raport",
      start: przesunDate(dzis, -20),
      due: przesunDate(dzis, 5),
      resumed: przesunDate(dzis, -20),
      tasks: [{ title: "Plan", doneOn: przesunDate(dzis, -10) }, { title: "Wnioski", due: przesunDate(dzis, 4) }, { title: "Analiza", due: przesunDate(dzis, 2) }],
    });
    // Jutro 17:00–19:00 zajęte, więc pierwsza wolna pora to 10:00
    await zasiejBlok(userId, { title: "Angielski", date: jutro, startMin: 1020, durationMin: 120 });

    await page.goto("/projekty");
    const uwaga = page.getByRole("region", { name: /Wymaga uwagi/ });
    await expect(uwaga).toContainText("Brakuje 2 zadań");
    await uwaga.getByRole("button", { name: "Zaplanuj w Kalendarzu" }).click();
    const propozycje = uwaga.getByRole("list", { name: "Proponowane wolne terminy" }).getByRole("listitem");
    await expect(propozycje).toHaveCount(2);
    await expect(propozycje.nth(0)).toContainText("10:00–12:00");
    await expect(propozycje.nth(1)).toContainText("17:00–19:00");
    await uwaga.getByRole("button", { name: "Dodaj 2 bloki" }).click();
    await expect(toast(page, "Dodano 2 bloki „Raport”: ")).toBeVisible();
    await expect(uwaga).toContainText("2 bloki w Kalendarzu");

    // Najpierw zadanie z bliższym terminem
    const wKalendarzu = (await bloki(userId)).filter((b) => b.project_blocks);
    expect(wKalendarzu.map((b) => ({ start: b.start_local, min: b.duration_min, ...b.project_blocks, tasks: b.tasks }))).toEqual([
      { start: `${jutro}T10:00:00`, min: 120, project_id: id, origin: "project", tasks: [{ title: "Analiza", occurrence_date: jutro, project_task_id: zadania.Analiza }] },
      { start: `${pojutrze}T17:00:00`, min: 120, project_id: id, origin: "project", tasks: [{ title: "Wnioski", occurrence_date: pojutrze, project_task_id: zadania.Wnioski }] },
    ]);
    await page.goto(`/kalendarz?widok=dzien&data=${jutro}`);
    await page.getByRole("button", { name: /^Raport, .* 10:00–12:00/ }).click();
    await expect(page.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("checkbox", { name: "Analiza" })).toBeVisible();
  });

  test("okno zadania: blok dodany, przesunięty bez zakładania drugiego, nietknięty przy samej notatce i zdjęty", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const { id, zadania } = await zasiejProjekt(userId, { title: "Kurs SQL", tasks: [{ title: "Lekcja o indeksach" }] });
    const dzien = przesunDate(dzis, 3);
    const okno = page.getByRole("dialog", { name: "Zadanie", exact: true });
    const przelacznik = okno.getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" });
    const otworz = async () => {
      await page.goto(`/projekty/${id}`);
      await page.getByRole("article").getByRole("button", { name: "Lekcja o indeksach", exact: true }).click();
      await expect(okno).toBeVisible();
    };
    const zapisz = async (komunikat: string | RegExp) => {
      await okno.getByRole("button", { name: "Zapisz", exact: true }).click();
      await expect(toast(page, komunikat)).toBeVisible();
      await expect(okno).toBeHidden();
    };

    await otworz();
    await przelacznik.click();
    await okno.getByLabel("Początek bloku").fill("08:00");
    await okno.getByLabel("Koniec bloku").fill("09:00");
    await zapisz(/Zapisano „Lekcja o indeksach” · blok /);
    const [dodany, ...inne] = await bloki(userId);
    expect(inne).toEqual([]);
    const oczekiwany = (data: string, start: string, duration_min: number) => ({
      ...dodany,
      start_local: `${data}T${start}`,
      duration_min,
      project_blocks: { project_id: id, origin: "project" },
      tasks: [{ title: "Lekcja o indeksach", occurrence_date: data, project_task_id: zadania["Lekcja o indeksach"] }],
    });
    expect(dodany).toEqual(oczekiwany(przesunDate(dzis, 2), "08:00:00", 60));

    // Inny dzień i godziny: ten sam blok
    await otworz();
    await expect(przelacznik).toBeChecked();
    await wybierzDate(page, okno.getByRole("button", { name: /^Dzień bloku: / }), dzien, dzis);
    await okno.getByLabel("Początek bloku").fill("10:00");
    await okno.getByLabel("Koniec bloku").fill("11:30");
    await zapisz(/Zapisano „Lekcja o indeksach” · blok /);
    expect(await bloki(userId)).toEqual([oczekiwany(dzien, "10:00:00", 90)]);

    // Okno otwarte, a blok przesuwa się w Kalendarzu: zapis samej notatki go nie rusza
    await otworz();
    const kalendarz = await page.context().newPage();
    await kalendarz.goto(`/kalendarz?widok=dzien&data=${dzien}`);
    await kalendarz.getByRole("button", { name: /^Kurs SQL, .* 10:00–11:30/ }).click();
    await kalendarz.getByRole("dialog", { name: "Szczegóły bloku" }).getByRole("button", { name: "Edytuj" }).click();
    const blok = kalendarz.getByRole("dialog", { name: "Edytuj blok" });
    await blok.getByRole("button", { name: "Od", exact: true }).click();
    const wybor = kalendarz.getByRole("dialog").filter({ hasText: "Minuty" });
    await wybor.getByRole("button", { name: "14", exact: true }).click();
    await wybor.getByRole("button", { name: ":00", exact: true }).click();
    await blok.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(blok).toBeHidden();
    const przesuniety = [oczekiwany(dzien, "14:00:00", 90)];
    await expect.poll(() => bloki(userId)).toEqual(przesuniety);
    await okno.getByLabel("Notatka").fill("B-drzewa i EXPLAIN");
    await zapisz(/Zapisano „Lekcja o indeksach”/);
    expect(await bloki(userId)).toEqual(przesuniety);
    const zadanie = async () => (await adminClient().from("project_tasks").select("note, status, deleted_at").eq("user_id", userId)).data;
    expect(await zadanie()).toEqual([{ note: "B-drzewa i EXPLAIN", status: "todo", deleted_at: null }]);

    await otworz();
    await expect(okno.getByLabel("Początek bloku")).toHaveValue("14:00");
    await przelacznik.click();
    await zapisz("Zapisano „Lekcja o indeksach” · blok zdjęty z Kalendarza");
    expect(await bloki(userId)).toEqual([]);
    expect((await stanProjektow(userId)).tasks).toEqual([]);
    expect(await zadanie()).toEqual([{ note: "B-drzewa i EXPLAIN", status: "todo", deleted_at: null }]);
  });

  test("obszar dodany w oknie projektu, usunięty z przeniesieniem projektu, a „Cofnij” oddaje obszar i projekt", async ({ page }, info) => {
    const { userId } = await kontoWPoludnie(page, info.project.name);
    await page.goto("/projekty");
    await page.getByRole("button", { name: "Dodaj projekt", exact: true }).first().click();
    const okno = page.getByRole("dialog", { name: "Dodaj projekt" });
    await okno.getByLabel("Nazwa projektu").fill("Zbiórka");
    await okno.getByRole("button", { name: "+ Nowy" }).click();
    await okno.getByRole("textbox", { name: "Nowy obszar" }).fill("Wolontariat");
    await okno.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(okno.getByRole("radio", { name: "Wolontariat" })).toBeChecked();
    await okno.getByRole("button", { name: "Dodaj projekt", exact: true }).click();
    await expect(toast(page, "Dodano „Zbiórka”")).toBeVisible();
    await expect(wiersz(page, "Zbiórka")).toContainText("Wolontariat");
    const przed = await stanProjektow(userId);

    await page.getByRole("button", { name: "Edytuj obszary" }).click();
    await page.getByRole("dialog", { name: "Obszary" }).getByRole("button", { name: "Usuń obszar: Wolontariat" }).click();
    const pytanie = page.getByRole("dialog", { name: "Usunąć „Wolontariat”?" });
    await expect(pytanie).toContainText("Ma 1 projekt.");
    await pytanie.getByRole("radio", { name: "Studia" }).click();
    await pytanie.getByRole("button", { name: "Przenieś i usuń" }).click();
    const usunieto = toast(page, "Usunięto obszar „Wolontariat” · 1 projekt w „Studia”");
    await expect(usunieto).toBeVisible();
    await page.getByRole("dialog", { name: "Obszary" }).getByRole("button", { name: "Gotowe" }).click();
    await usunieto.hover();
    await expect(wiersz(page, "Zbiórka")).toContainText("Studia");
    const admin = adminClient();
    const { data: projekty } = await admin.from("projects").select("title, project_areas(name)").eq("user_id", userId);
    expect(projekty).toEqual([{ title: "Zbiórka", project_areas: { name: "Studia" } }]);
    const { data: obszary } = await admin.from("project_areas").select("name").eq("user_id", userId).order("position");
    expect(obszary?.map((o) => o.name)).toEqual(["Studia", "Własne", "Klient", "Praca"]);

    const cofniecie = poZapisie(page);
    await usunieto.getByRole("button", { name: "Cofnij", exact: true }).click();
    await cofniecie;
    expect(await stanProjektow(userId)).toEqual(przed);
    await expect(wiersz(page, "Zbiórka")).toContainText("Wolontariat");
  });

  test("zmiana dni stałego bloku: zadanie z dnia, który zostaje, przechodzi, a z wypadającego pyta; „Zaplanuj blok” otwiera Kalendarz z projektem", async ({ page }, info) => {
    test.slow();
    const { userId, dzis } = await kontoWPoludnie(page, info.project.name);
    const [zostaje, wypada, nowy] = [1, 3, 5].map((n) => przesunDate(dzis, n));
    const zaTydzien = przesunDate(zostaje, 7);
    const due = przesunDate(dzis, 30);
    const dni = [nrDnia(zostaje), nrDnia(wypada)];
    const { id } = await zasiejProjekt(userId, { title: "Warsztat", start: dzis, due, resumed: dzis, hours: 4, series: { days: [...dni].sort(), startMin: 600 } });
    const stary = await zasiejBlokProjektu(userId, id, "series", { title: "Warsztat", date: zostaje, startMin: 600, durationMin: 120, recurrence: { freq: "custom", byWeekday: [...dni].sort(), until: due } });
    await zasiejZadanie(userId, stary, zaTydzien, "Kupić klej");
    await zasiejZadanie(userId, stary, wypada, "Oddać wiertarkę");
    const przed = await stanProjektow(userId);

    await page.goto(`/projekty/${id}`);
    await page.getByRole("button", { name: "Edytuj", exact: true }).click();
    const edycja = page.getByRole("dialog", { name: "Edytuj projekt" });
    await expect(edycja.getByText(/termin wolny/)).toBeVisible();
    const dniTygodnia = edycja.getByRole("toolbar", { name: "Dni tygodnia" });
    await dniTygodnia.getByRole("button", { name: dzienTygodnia(wypada), exact: true }).click();
    await dniTygodnia.getByRole("button", { name: dzienTygodnia(nowy), exact: true }).click();
    await edycja.getByRole("button", { name: "Zapisz projekt" }).click();
    const pytanie = page.getByRole("alertdialog", { name: "Zmienić stały blok?" });
    await expect(pytanie).toContainText("1 zadanie wpisane do tych bloków zniknie z Kalendarza.");
    await pytanie.getByRole("button", { name: "Wróć" }).click();
    expect(await stanProjektow(userId)).toEqual(przed);
    await edycja.getByRole("button", { name: "Zapisz projekt" }).click();
    await pytanie.getByRole("button", { name: "Zmień mimo to" }).click();
    await expect(toast(page, "Zapisano projekt")).toBeVisible();
    await expect(edycja).toBeHidden();
    const poZmianie = await bloki(userId);
    expect(poZmianie).toHaveLength(1);
    expect(poZmianie[0]).toMatchObject({
      start_local: `${zostaje}T10:00:00`,
      duration_min: 120,
      recurrence: { byWeekday: [nrDnia(zostaje), nrDnia(nowy)].sort(), until: due },
      project_blocks: { project_id: id, origin: "series" },
      tasks: [{ title: "Kupić klej", occurrence_date: zaTydzien }],
    });

    await page.getByRole("link", { name: "Zaplanuj blok" }).click();
    const okno = page.getByRole("dialog", { name: "Nowy blok" });
    await expect(okno.getByLabel("Tytuł")).toHaveValue("Warsztat");
    await expect(okno.getByRole("combobox", { name: "Projekt: Warsztat" })).toBeVisible();
    await okno.getByRole("button", { name: "Dodaj blok" }).click();
    await expect(okno).toBeHidden();
    // Godzina bloku to najbliższa pełna, więc o 12:59 bywa różna
    await expect.poll(async () => (await bloki(userId)).map((b) => `${b.start_local.slice(0, 10)} ${b.project_blocks?.origin}`)).toEqual([`${zostaje} series`, `${zostaje} project`]);
  });
});
