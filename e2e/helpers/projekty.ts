import { expect, type Locator, type Page } from "@playwright/test";

import { zasiejBlok } from "./kalendarz";
import { adminClient, createConfirmedUser, logInViaForm, randomPassword, uniqueEmail } from "./konto";

const MIESIACE = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

// Strefa, w której jest teraz południe (12:00–12:59). Wszystko liczy się ze strefy profilu, więc testy z blokami „dziś”
// nie zależą od pory uruchomienia, a północ jest zawsze daleko. `dzis` to wtedy także data UTC.
export function strefaPoludnia(): { timezone: string; dzis: string } {
  const teraz = new Date();
  const przesuniecie = 12 - teraz.getUTCHours();
  // W nazwach Etc/GMT znak jest odwrócony: Etc/GMT-3 to UTC+3
  return { timezone: `Etc/GMT${przesuniecie > 0 ? "-" : "+"}${Math.abs(przesuniecie)}`, dzis: teraz.toISOString().slice(0, 10) };
}

// Konto po onboardingu, zalogowane, z południem w profilu i kategorią „Praca”
export async function kontoWPoludnie(page: Page, projekt: string): Promise<{ userId: string; dzis: string; kategoria: string }> {
  const admin = adminClient();
  const email = uniqueEmail(projekt);
  const haslo = randomPassword();
  const userId = await createConfirmedUser(email, haslo);
  const { timezone, dzis } = strefaPoludnia();
  const { error } = await admin.from("profiles").update({ timezone, block_status_since: dzis, pending_pages: [] }).eq("user_id", userId);
  if (error) throw new Error(`Nie udało się ustawić strefy: ${error.message}`);
  const { data, error: bladKategorii } = await admin.from("categories").insert({ user_id: userId, name: "Praca", color: "#7c3aed", position: 1 }).select("id").single();
  if (bladKategorii || !data) throw new Error(`Nie udało się zasiać kategorii: ${bladKategorii?.message}`);
  await logInViaForm(page, email, haslo);
  await expect(page).toHaveURL(/\/dzis$/);
  return { userId, dzis, kategoria: data.id };
}

// Projekt z kamieniami i zadaniami przez API administratora; `milestone` to numer kamienia od zera
export async function zasiejProjekt(
  userId: string,
  p: {
    title: string;
    status?: "plan" | "wip" | "hold" | "done";
    area?: string;
    start?: string;
    due?: string;
    finished?: string;
    // Dzień wejścia w „W toku” (tempo liczy się od niego)
    resumed?: string;
    repo?: string;
    description?: string;
    // Plan godzin w tygodniu (domyślnie 3) i zapamiętany stały blok; sam blok zasiewa zasiejBlokProjektu
    hours?: number;
    series?: { days: number[]; startMin: number };
    milestones?: { name: string; from: string; to: string }[];
    tasks?: { title: string; status?: "todo" | "doing"; doneOn?: string; due?: string; priority?: "hi" | "mid" | "lo"; milestone?: number }[];
  },
): Promise<{ id: string; zadania: Record<string, string> }> {
  const admin = adminClient();
  // Obszary zakłada aplikacja przy pierwszym wejściu, a pasek boczny doczytuje się po adresie
  let obszar = "";
  await expect
    .poll(async () => {
      const { data } = await admin.from("project_areas").select("id").eq("user_id", userId).eq("name", p.area ?? "Własne");
      return (obszar = data?.[0]?.id ?? "");
    }, { message: "Aplikacja nie założyła obszarów" })
    .not.toBe("");
  const { data: projekt, error } = await admin
    .from("projects")
    .insert({
      user_id: userId,
      title: p.title,
      area_id: obszar,
      status: p.status ?? "wip",
      start_on: p.start ?? null,
      due_on: p.due ?? null,
      finished_on: p.finished ?? null,
      resumed_on: p.resumed ?? null,
      repo: p.repo ?? "",
      description: p.description ?? "",
      plan_hours: p.hours ?? 3,
      block_plan: p.series ?? null,
    })
    .select("id")
    .single();
  if (error || !projekt) throw new Error(`Nie udało się zasiać projektu: ${error?.message}`);
  const kamienie = (p.milestones ?? []).map((m, position) => ({ id: crypto.randomUUID(), user_id: userId, project_id: projekt.id, name: m.name, start_on: m.from, end_on: m.to, position }));
  if (kamienie.length > 0) {
    const { error: blad } = await admin.from("project_milestones").insert(kamienie);
    if (blad) throw new Error(`Nie udało się zasiać kamieni: ${blad.message}`);
  }
  const zadania = (p.tasks ?? []).map((z) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    project_id: projekt.id,
    title: z.title,
    status: z.doneOn ? "done" : (z.status ?? "todo"),
    done_on: z.doneOn ?? null,
    due_on: z.due ?? null,
    priority: z.priority ?? "mid",
    milestone_id: z.milestone === undefined ? null : kamienie[z.milestone].id,
  }));
  if (zadania.length > 0) {
    const { error: blad } = await admin.from("project_tasks").insert(zadania);
    if (blad) throw new Error(`Nie udało się zasiać zadań: ${blad.message}`);
  }
  return { id: projekt.id, zadania: Object.fromEntries(zadania.map((z) => [z.title, z.id])) };
}

// Blok przypięty do projektu i, gdy podane, zadanie projektu na jego liście
export async function zasiejBlokProjektu(
  userId: string,
  projekt: string,
  origin: "series" | "project" | "calendar",
  blok: Parameters<typeof zasiejBlok>[1],
  zadanie?: { id: string; title: string },
): Promise<string> {
  const admin = adminClient();
  const id = await zasiejBlok(userId, blok);
  const { error } = await admin.from("project_blocks").insert({ block_id: id, user_id: userId, project_id: projekt, origin });
  if (error) throw new Error(`Nie udało się przypiąć bloku: ${error.message}`);
  if (zadanie) {
    const { error: blad } = await admin
      .from("tasks")
      .insert({ user_id: userId, title: zadanie.title, block_id: id, occurrence_date: blok.date, due_date: blok.date, project_task_id: zadanie.id });
    if (blad) throw new Error(`Nie udało się zasiać zadania bloku: ${blad.message}`);
  }
  return id;
}

// Całe wiersze wszystkiego, co rusza zapis projektu: „Cofnij” ma oddać dokładnie to samo, razem z wersjami
const TABELE = ["project_areas", "projects", "project_milestones", "project_tasks", "project_log", "project_blocks", "blocks", "block_exceptions", "block_statuses", "tasks"];
export async function stanProjektow(userId: string): Promise<Record<string, string[]>> {
  const wiersze = await Promise.all(
    TABELE.map(async (tabela) => {
      const { data, error } = await adminClient().from(tabela).select("*").eq("user_id", userId);
      if (error) throw new Error(`${tabela}: ${error.message}`);
      return [tabela, data.map((w) => JSON.stringify(w)).sort()] as const;
    }),
  );
  return Object.fromEntries(wiersze);
}

// Data w polu z kalendarzykiem (DateField z pełną datą). Miesiąc otwarcia wynika z napisu pola, a bez daty to bieżący.
export async function wybierzDate(page: Page, pole: Locator, data: string, dzis: string) {
  const napis = /(\d{2})\.(\d{2})\.(\d{4})/.exec((await pole.getAttribute("aria-label")) ?? "");
  const miesiace = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const o = miesiace(data) - miesiace(napis ? `${napis[3]}-${napis[2]}` : dzis);
  await pole.click();
  const kalendarzyk = page.getByRole("dialog", { name: "Wybierz datę" });
  for (let i = 0; i < Math.abs(o); i++) await kalendarzyk.locator(o > 0 ? ".rdp-button_next" : ".rdp-button_previous").click();
  // Nazwa dnia kończy się pełną datą; „1 grudnia” nie może trafić w „21 grudnia”
  await kalendarzyk.getByRole("button", { name: new RegExp(`(^|\\D)${Number(data.slice(8))} ${MIESIACE[Number(data.slice(5, 7)) - 1]}`) }).click();
  await expect(pole).toHaveAccessibleName(new RegExp(`${data.slice(8)}\\.${data.slice(5, 7)}\\.${data.slice(0, 4)}$`));
  // Closing the calendar moves the focus back, which can disturb typing in the next field
  await expect(kalendarzyk).toBeHidden();
}
