"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { limitResult } from "@/features/plan/limits";
import { BLAD_ZAPISU } from "@/features/pages/messages";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { BEZ_AUTORA, type Book, type Genre } from "./model";
import {
  bookGoalSchema,
  bookInputSchema,
  bookUndoSchema,
  finishInputSchema,
  genreInputSchema,
  idSchema,
  MAKS_AUTOR,
  MAKS_TYTUL,
  ZLA_DATA,
} from "./schemas";

const BRAK_KSIAZKI = "Nie znaleziono książki.";
const BRAK_GATUNKU = "Nie znaleziono gatunku.";
const ZAJETY_GATUNEK = "Taki gatunek już jest.";
const ZLE_STRONY = "Podaj liczbę stron od 1 do 4999.";

export type BookInput = {
  title: string;
  author: string;
  status: Book["status"];
  pages: number | null;
  page: number;
  genreId: string | null;
  rating: number;
  finishedOn: IsoDate | null;
  note: string;
};
// Wszystko, co zmienia zapis książki; „Cofnij” wpisuje te pola z powrotem
export type BookUndo = Pick<Book, "id" | "title" | "author" | "status" | "pages" | "page" | "pct" | "genreId" | "rating" | "finishedOn" | "note">;

const KOLUMNY = "id, title, author, status, pages, page, progress_pct, genre_id, rating, finished_on, note";

async function zaloguj() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// Dziś w strefie profilu; null przy błędzie odczytu (akcja zwraca wtedy błąd, zamiast liczyć w strefie serwera)
async function todayFor(supabase: SupabaseClient<Database>, userId: string): Promise<IsoDate | null> {
  const { data, error } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  return error ? null : todayIso(safeTimezone(data?.timezone));
}

function odswiez(kosz = false) {
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  if (kosz) revalidatePath("/ustawienia/kosz");
}

type Zapisana = Database["public"]["Tables"]["learn_books"]["Row"];
type Stan = Pick<Zapisana, "id" | "title" | "author" | "status" | "pages" | "page" | "progress_pct" | "genre_id" | "rating" | "finished_on" | "note">;

async function wczytajKsiazke(
  supabase: SupabaseClient<Database>,
  userId: string,
  id: string,
): Promise<{ ok: true; stan: Stan } | { ok: false; message: string }> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KSIAZKI };
  const { data, error } = await supabase.from("learn_books").select(KOLUMNY).eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KSIAZKI };
  return { ok: true, stan: data };
}

const cofniecie = (s: Stan): BookUndo => ({
  id: s.id, title: s.title, author: s.author, status: s.status as Book["status"], pages: s.pages, page: s.page, pct: s.progress_pct,
  genreId: s.genre_id, rating: s.rating, finishedOn: s.finished_on as IsoDate | null, note: s.note,
});
const naWejscie = (s: Stan): BookInput => ({
  title: s.title, author: s.author, status: s.status as Book["status"], pages: s.pages, page: s.page, genreId: s.genre_id,
  rating: s.rating, finishedOn: s.finished_on as IsoDate | null, note: s.note,
});

// Wspólne dla dodania, edycji, szybkiej zmiany i ukończenia. `stara` (przy edycji) pozwala zostawić
// to, co przejęto ze starej tabeli: długi tytuł i autora, pustą liczbę stron, procent postępu, usunięty gatunek.
async function sprawdzKsiazke(supabase: SupabaseClient<Database>, userId: string, input: BookInput, stara: Stan | null) {
  const parsed = bookInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const k = parsed.data;
  // Przejęta bez autora zostaje bez niego
  const author = k.author === "" && stara?.author !== "" ? BEZ_AUTORA : k.author;
  if (k.title.length > MAKS_TYTUL && k.title !== stara?.title) return { ok: false as const, message: `Tytuł może mieć maksymalnie ${MAKS_TYTUL} znaków.` };
  if (author.length > MAKS_AUTOR && author !== stara?.author) return { ok: false as const, message: `Autor może mieć maksymalnie ${MAKS_AUTOR} znaków.` };
  if (k.pages === null ? stara?.pages !== null : k.pages > 4999 && k.pages !== stara?.pages) return { ok: false as const, message: ZLE_STRONY };
  // Przeczytana przejęta bez daty może jej dalej nie mieć, inaczej nie dałoby się jej ocenić
  if (k.status === "read" && k.finishedOn === null && !(stara?.status === "read" && stara.finished_on === null)) return { ok: false as const, message: "Podaj datę skończenia." };
  // Bez liczby stron strona zostaje taka, jaka była (przejęte książki mają 0)
  if (k.pages === null && k.page > 0 && k.page !== stara?.page) return { ok: false as const, message: "Najpierw podaj liczbę stron." };

  const zmienionyGatunek = k.genreId !== null && k.genreId !== stara?.genre_id;
  const [dzis, gatunek] = await Promise.all([
    todayFor(supabase, userId),
    zmienionyGatunek
      ? supabase.from("learn_genres").select("id").eq("id", k.genreId!).eq("user_id", userId).is("deleted_at", null).maybeSingle()
      : null,
  ]);
  if (dzis === null || gatunek?.error) return { ok: false as const, message: BLAD_ZAPISU };
  // Zapisana data może zostać, jaka była, także starsza niż 2000 albo z przyszłości (przejęte książki)
  if (k.finishedOn !== null && k.finishedOn !== stara?.finished_on && (k.finishedOn > dzis || k.finishedOn < "2000-01-01")) return { ok: false as const, message: ZLA_DATA };
  if (gatunek && !gatunek.data) return { ok: false as const, message: "Wybierz gatunek z listy." };

  // Procent (tylko przejęte książki bez liczby stron) zamienia się na stronę, gdy ktoś wpisze liczbę stron
  let page = k.page;
  let pct = stara?.progress_pct ?? null;
  if (k.pages !== null && pct !== null) {
    if (page === 0) page = Math.round((pct * k.pages) / 100);
    pct = null;
  }
  if (k.status === "want") {
    page = 0;
    pct = null;
  }
  if (k.status === "read") {
    if (k.pages !== null) page = k.pages;
    pct = null;
  }
  return {
    ok: true as const,
    kolumny: {
      title: k.title, author, status: k.status, pages: k.pages, page, progress_pct: pct, genre_id: k.genreId,
      rating: k.rating, finished_on: k.finishedOn, note: k.note,
    },
  };
}

export async function addBook(input: BookInput): Promise<ActionResult & { id?: string }> {
  const { supabase, userId } = await zaloguj();
  const dane = await sprawdzKsiazke(supabase, userId, input, null);
  if (!dane.ok) return dane;
  const { data, error } = await supabase.from("learn_books").insert({ user_id: userId, ...dane.kolumny }).select("id").single();
  if (error || !data) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true, id: data.id };
}

// Wspólny zapis dla edycji, szybkich zmian i ukończenia; `zmiana` składa dane z zapisanego stanu
async function zapiszKsiazke(
  id: string,
  zmiana: (stan: Stan) => BookInput | { message: string },
): Promise<ActionResult & { undo?: BookUndo }> {
  const { supabase, userId } = await zaloguj();
  const zapisana = await wczytajKsiazke(supabase, userId, id);
  if (!zapisana.ok) return zapisana;
  const input = zmiana(zapisana.stan);
  if ("message" in input) return { ok: false, message: input.message };
  const dane = await sprawdzKsiazke(supabase, userId, input, zapisana.stan);
  if (!dane.ok) return dane;
  const { data, error } = await supabase
    .from("learn_books")
    .update(dane.kolumny)
    .eq("id", id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KSIAZKI };
  odswiez();
  return { ok: true, undo: cofniecie(zapisana.stan) };
}

export async function updateBook(id: string, input: BookInput) {
  return zapiszKsiazke(id, () => input);
}

// Okno „Skończone!” nie zna reszty książki, więc dane składa się z zapisanego stanu
export async function patchBook(id: string, p: Partial<Pick<BookInput, "status" | "page" | "rating" | "genreId">>) {
  if (p.status === "read") return { ok: false as const, message: "Książkę kończy się przez „Skończone!”." };
  return zapiszKsiazke(id, (stan) => ({ ...naWejscie(stan), ...p }));
}

export async function finishBook(id: string, i: { rating: number; finishedOn: IsoDate; note: string }) {
  const parsed = finishInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false as const, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  return zapiszKsiazke(id, (stan) => ({ ...naWejscie(stan), status: "read", ...parsed.data }));
}

// Wpisuje z powrotem każde pole zapisane przy zmianie
export async function undoBook(u: BookUndo): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const parsed = bookUndoSchema.safeParse(u);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const k = parsed.data;
  const { data, error } = await supabase
    .from("learn_books")
    .update({
      title: k.title, author: k.author, status: k.status, pages: k.pages, page: k.page, progress_pct: k.pct,
      genre_id: k.genreId, rating: k.rating, finished_on: k.finishedOn, note: k.note,
    })
    .eq("id", k.id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KSIAZKI };
  odswiez();
  return { ok: true };
}

// Usunięcie rusza tylko żywy wiersz (ponowne nie odnawia 30 dni Kosza), przywrócenie tylko usunięty
async function ustawUsuniecie(id: string, deletedAt: string | null): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KSIAZKI };
  const zapytanie = supabase.from("learn_books").update({ deleted_at: deletedAt }).eq("id", id).eq("user_id", userId);
  const { data, error } = await (deletedAt === null ? zapytanie.not("deleted_at", "is", null) : zapytanie.is("deleted_at", null))
    .select("id")
    .maybeSingle();
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KSIAZKI };
  odswiez(true);
  return { ok: true };
}

export async function deleteBook(id: string): Promise<ActionResult> {
  return ustawUsuniecie(id, new Date().toISOString());
}

export async function restoreBook(id: string): Promise<ActionResult> {
  return ustawUsuniecie(id, null);
}

// Tylko z Kosza
export async function deleteBookForever(id: string): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_KSIAZKI };
  const { data, error } = await supabase
    .from("learn_books")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_KSIAZKI };
  odswiez(true);
  return { ok: true };
}

// Cel roczny. Tylko zmiana: wiersz ustawień znaczy „książki przejęte”, więc zakłada go wyłącznie ensure_learn.
export async function setBookGoal(n: number): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  const cel = bookGoalSchema.safeParse(n);
  if (!cel.success) return { ok: false, message: cel.error.issues[0]?.message ?? BLAD_ZAPISU };
  const { data, error } = await supabase.from("learn_settings").update({ book_goal: cel.data }).eq("user_id", userId).select("user_id").maybeSingle();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  odswiez();
  return { ok: true };
}

// ---------- Gatunki ----------

// Nowy gatunek idzie na koniec listy. „Cofnij” zmiany = saveGenre z `before`, nowego = deleteGenre.
export async function saveGenre(i: {
  id: string | null;
  name: string;
  color: string;
}): Promise<ActionResult & { id?: string; before?: Genre }> {
  const { supabase, userId } = await zaloguj();
  const parsed = genreInputSchema.safeParse(i);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const g = parsed.data;
  // Baza ma niepowtarzalną nazwę, ale „bez gatunku” to napis ekranu, nie wiersz
  if (g.name.toLowerCase() === "bez gatunku") return { ok: false, message: ZAJETY_GATUNEK };

  if (g.id === null) {
    const { data: ostatni, error: bladPozycji } = await supabase.from("learn_genres").select("position").eq("user_id", userId).order("position", { ascending: false }).limit(1).maybeSingle();
    if (bladPozycji) return { ok: false, message: BLAD_ZAPISU };
    const { data, error } = await supabase
      .from("learn_genres")
      .insert({ user_id: userId, name: g.name, color: g.color, position: (ostatni?.position ?? -1) + 1 })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.code === "23505" ? ZAJETY_GATUNEK : BLAD_ZAPISU };
    odswiez();
    return { ok: true, id: data.id };
  }

  const { data: stary, error: bladOdczytu } = await supabase
    .from("learn_genres")
    .select("id, name, color")
    .eq("id", g.id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
  if (!stary) return { ok: false, message: BRAK_GATUNKU };
  const { data: zapisany, error } = await supabase
    .from("learn_genres")
    .update({ name: g.name, color: g.color })
    .eq("id", g.id)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETY_GATUNEK : BLAD_ZAPISU };
  if (!zapisany) return { ok: false, message: BRAK_GATUNKU };
  odswiez();
  return { ok: true, id: g.id, before: { id: stary.id, name: stary.name, color: stary.color } };
}

// Usunięcie rusza tylko żywy gatunek, przywrócenie tylko usunięty. Miękko; książki zostają z gatunkiem w bazie, loader i ekran traktują usunięty jak brak
async function ustawUsuniecieGatunku(id: string, deletedAt: string | null): Promise<ActionResult> {
  const { supabase, userId } = await zaloguj();
  if (!idSchema.safeParse(id).success) return { ok: false, message: BRAK_GATUNKU };
  const zapytanie = supabase.from("learn_genres").update({ deleted_at: deletedAt }).eq("id", id).eq("user_id", userId);
  const { data, error } = await (deletedAt === null ? zapytanie.not("deleted_at", "is", null) : zapytanie.is("deleted_at", null))
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.code === "23505" ? ZAJETY_GATUNEK : BLAD_ZAPISU };
  if (!data) return { ok: false, message: BRAK_GATUNKU };
  odswiez();
  return { ok: true };
}

export async function deleteGenre(id: string): Promise<ActionResult> {
  return ustawUsuniecieGatunku(id, new Date().toISOString());
}

export async function restoreGenre(id: string): Promise<ActionResult> {
  return ustawUsuniecieGatunku(id, null);
}
