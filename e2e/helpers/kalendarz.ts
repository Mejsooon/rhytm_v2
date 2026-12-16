import {
  adminClient,
  createConfirmedUser,
  logInViaForm,
  randomPassword,
  uniqueEmail,
} from "./konto";
import { expect, type Page, type Response } from "@playwright/test";
import { idSubskrypcji, utworzSubscriptions } from "./strony";

// Stały tydzień testów: poniedziałek 11.01.2027, wtorek 12.01, kolejny wtorek 19.01.
// Daty są w przyszłości i niezależne od „dziś”, więc testy nie zależą od zegara.
export const WTOREK = "2027-01-12";
export const SRODA = "2027-01-13";
export const NASTEPNY_WTOREK = "2027-01-19";

// Kategorie jak po onboardingu (konta testowe omijają kreator, więc zakładamy je sami)
export const KATEGORIE = [
  { name: "Nauka", color: "#0070f3" },
  { name: "Sport", color: "#15803d" },
  { name: "Praca", color: "#7c3aed" },
];

// Konto po onboardingu, zalogowane, z trzema kategoriami; zwraca id użytkownika i id kategorii po nazwie
export async function zalozKontoKalendarza(page: Page, projekt: string) {
  const email = uniqueEmail(projekt);
  const haslo = randomPassword();
  const userId = await createConfirmedUser(email, haslo);
  const { data, error } = await adminClient()
    .from("categories")
    .insert(
      KATEGORIE.map((k, i) => ({
        user_id: userId,
        name: k.name,
        color: k.color,
        position: i + 1,
      })),
    )
    .select("id, name");
  if (error || !data)
    throw new Error(`Nie udało się zasiać kategorii: ${error?.message}`);
  const kategorie = Object.fromEntries(data.map((k) => [k.name, k.id]));

  await logInViaForm(page, email, haslo);
  await expect(page).toHaveURL(/\/dzis$/);
  return { userId, kategorie };
}

// Blok zasiany przez API administratora; `start` to „YYYY-MM-DD” i godzina w minutach od północy
export async function zasiejBlok(
  userId: string,
  blok: {
    title: string;
    date: string;
    startMin: number;
    durationMin?: number;
    categoryId?: string;
    recurrence?: {
      freq: "daily" | "weekdays" | "weekly" | "custom";
      byWeekday?: number[];
      until?: string;
    } | null;
    note?: string;
  },
): Promise<string> {
  const godzina = `${String(Math.floor(blok.startMin / 60)).padStart(2, "0")}:${String(blok.startMin % 60).padStart(2, "0")}:00`;
  const { data, error } = await adminClient()
    .from("blocks")
    .insert({
      user_id: userId,
      title: blok.title,
      category_id: blok.categoryId ?? null,
      note: blok.note ?? null,
      start_local: `${blok.date}T${godzina}`,
      duration_min: blok.durationMin ?? 60,
      timezone: "Europe/Warsaw",
      recurrence: blok.recurrence ?? null,
      remind: true,
    })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(`Nie udało się zasiać bloku: ${error?.message}`);
  return data.id;
}

// Zadanie przypięte do wystąpienia bloku (data = oryginalna data wystąpienia)
export async function zasiejZadanie(
  userId: string,
  blockId: string,
  date: string,
  title: string,
  done = false,
) {
  const { error } = await adminClient()
    .from("tasks")
    .insert({
      user_id: userId,
      title,
      block_id: blockId,
      occurrence_date: date,
      due_date: date,
      done,
    });
  if (error) throw new Error(`Nie udało się zasiać zadania: ${error.message}`);
}

// Czeka, aż siatka (cała doba o stałej wysokości godziny) zrobi początkowe przewinięcie do 07:00.
// #tresc: przy wczytywaniu Next trzyma obok chwilową, ukrytą kopię ekranu ze strumienia, a ona nie ma się liczyć.
// Klik czy przeciągnięcie przed tym trafiłoby w inną godzinę, a pomiar ramek bloków byłby przesunięty.
export async function czekajNaSiatke(page: Page) {
  await expect(page.locator("#tresc").getByTestId("przewijanie")).toHaveAttribute("data-gotowa", "true", { timeout: 10_000 });
}

// Wysokość godziny w px: kolumna dnia ma zawsze pełne 24 godziny
export async function wysokoscGodziny(page: Page, dzien: string) {
  await czekajNaSiatke(page);
  return (await page.locator("#tresc").getByTestId(`kolumna-${dzien}`).boundingBox())!.height / 24;
}

// Klik w pusty slot kolumny dnia o danej minucie od północy (ćwierć godziny w dół = środek pierwszej półgodziny)
export async function kliknijSlot(page: Page, dzien: string, minuta: number) {
  const godzina = await wysokoscGodziny(page, dzien);
  await page.locator("#tresc").getByTestId(`kolumna-${dzien}`).click({ position: { x: 40, y: (minuta / 60) * godzina + godzina / 4 } });
}

// Odpowiedź akcji serwera, która coś zapisuje: POST z nagłówkiem next-action i argumentami. Akcje bez argumentów
// (treść „[]”) to odczyty, np. getVault wołane przy każdym wczytaniu strony. Next wysyła akcje po kolei, więc zapis
// czeka na odczyt: złapanie odczytu kończyło czekanie, zanim zapis doszedł do serwera, i odświeżenie go ucinało
export const akcjaZapisu = (o: Response) =>
  o.request().method() === "POST" &&
  o.request().headers()["next-action"] !== undefined &&
  o.request().postData() !== "[]";

// Czeka na zakończenie zapisu (całą odpowiedź, razem z odświeżonymi danymi), żeby odświeżenie strony go nie ucięło
export async function poZapisie(page: Page) {
  const odp = await page.waitForResponse(akcjaZapisu);
  await odp.finished();
}

// Strona systemowa z subskrypcjami założona przy pierwszym wejściu na /pieniadze/subskrypcje i jej wiersz zasiany przez API administratora
// (wartości po id pól: Nazwa, Kwota cykliczna, Data odnowienia = kotwica serii, Aktywna); zwraca id strony
export async function zasiejOdnowienie(
  page: Page,
  userId: string,
  wiersz: {
    title: string;
    amount: number;
    cycle?: "month" | "year";
    date: string;
    active?: boolean;
  },
) {
  await utworzSubscriptions(page);
  const pageId = await idSubskrypcji(userId);
  const admin = adminClient();
  const { data: blok, error: bladBloku } = await admin
    .from("page_blocks")
    .select("id")
    .eq("page_id", pageId)
    .eq("type", "table")
    .single();
  if (bladBloku || !blok)
    throw new Error(`Brak tabeli na stronie: ${bladBloku?.message}`);
  const { data: pola, error: bladPol } = await admin
    .from("page_fields")
    .select("id, name")
    .eq("block_id", blok.id);
  if (bladPol || !pola)
    throw new Error(`Nie udało się wczytać pól: ${bladPol?.message}`);
  const idPola = (nazwa: string) => {
    const pole = pola.find((f) => f.name === nazwa);
    if (!pole) throw new Error(`Brak pola ${nazwa}`);
    return pole.id;
  };
  const { error } = await admin.from("page_rows").insert({
    user_id: userId,
    block_id: blok.id,
    values: {
      [idPola("Nazwa")]: wiersz.title,
      [idPola("Kwota cykliczna")]: {
        amount: wiersz.amount,
        cycle: wiersz.cycle ?? "month",
      },
      [idPola("Data odnowienia")]: wiersz.date,
      [idPola("Aktywna")]: wiersz.active ?? true,
    },
  });
  if (error)
    throw new Error(`Nie udało się zasiać subskrypcji: ${error.message}`);
  return pageId;
}
