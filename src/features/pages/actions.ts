"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { Json } from "@/types/database";
import { todayIso } from "@/components/controls/calendar-math";
import { syncRenewals } from "@/features/money/renewals-sync";
import { plPlural } from "@/features/sport/model";
import { rangeText } from "@/features/travel/model";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { isSecretValue } from "@/features/vault/crypto";
import { normalizeValue } from "./fields";
import { MOVED_PAGES } from "./catalog";
import {
  BLAD_ZAPISU,
  IMPORT_HASLA,
  MODUL_JUZ_JEST,
  SEJF_ZABLOKOWANY,
  SEJF_ZMIENIL_SIE,
  SEKRET_ZA_DLUGI,
  TRESC_ZMIENIONA,
  WIERSZA_NIE_MA,
  WPIS_ZMIENIONY,
  ZA_DUZO_OPCJI,
  ZA_DUZO_WIERSZY,
} from "./messages";
import type { CellValue, FieldConfig, FieldOption, FieldType, PageField } from "./fields";
import {
  columnDraftSchema,
  columnOptionSchema,
  columnUndoSchema,
  fieldConfigSchema,
  fieldNameSchema,
  idSchema,
  importNewFieldsSchema,
  importOptionsSchema,
  importRowsSchema,
  importSchema,
  linksSchema,
  newRowSchema,
  pageIconSchema,
  pageTitleSchema,
  refsSchema,
  rowBodySchema,
  rowCopiesSchema,
  rowIdsSchema,
  rowValuesSchema,
  storedSettingsSchema,
} from "./schemas";
import { linkTitles } from "./link-titles";
import { docRefs, eachBlock, rowDoc, type DocBlock } from "./doc-model";
import { fieldFromDraft, planColumnChange, readSettings, settingsAfterChange, storedSettings, type ColumnDraft, type StoredSettings } from "./page-model";
import type { TableRow } from "./table-model";
import { z } from "zod";
import { limitResult, type LimitKind } from "@/features/plan/limits";

const BRAK_STRONY = "Nie znaleziono strony.";
const BRAK_BLOKU = "Nie znaleziono bloku.";
const BRAK_WIERSZA = "Nie znaleziono wiersza.";
const SEKRET_TYP = "Nie można zmienić typu pola Sekret.";
const BEZ_TYTULU = "Bez tytułu";

// code: stale_generation = zapis Sekretu z inną generacją sejfu (klient blokuje sejf po kodzie, nie po treści);
// conflict = wiersz zmienił się lub zniknął w innej karcie (nie zgadza się wersja `expected`);
// stale = ekran strony pokazuje nieaktualne wiersze albo kolumny, klient pobiera dane od nowa
type Blad = { ok: false; message: string; code?: "stale_generation" | "conflict" | "stale"; limit?: LimitKind };
const NIEAKTUALNE: Blad = { ok: false, message: WPIS_ZMIENIONY, code: "stale" };
const BEZ_WIERSZA: Blad = { ok: false, message: WIERSZA_NIE_MA, code: "stale" };

// expected = updated_at z bazy (tekst, bo data w JS gubi mikrosekundy); strict = nieznane pole lub opcja to błąd, nie pominięcie
type RowWrite = { expected?: string; strict?: boolean };
const wersjaSchema = z.string().min(1).max(64).optional();
// UPDATE nie dotknął żadnego wiersza: z `expected` to konflikt wersji, bez niego wiersza nie ma
const brakZapisu = (expected?: string): Blad =>
  expected === undefined ? { ok: false, message: BRAK_WIERSZA } : { ok: false, message: WPIS_ZMIENIONY, code: "conflict" };

// ---------- Strony ----------

export async function renamePage(id: string, title: string): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  const tytul = pageTitleSchema.safeParse(title);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!tytul.success) return { ok: false, message: tytul.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .update({ title: tytul.data.trim() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setPageIcon(id: string, icon: string): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  const ikona = pageIconSchema.safeParse(icon);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!ikona.success) return { ok: false, message: ikona.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .update({ icon: ikona.data })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setFavorite(id: string, on: boolean): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success || !z.boolean().safeParse(on).success) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase
    .from("pages")
    .update({ favorite: on })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reorderPages(ids: string[]): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const lista = z.array(idSchema).max(500).safeParse(ids);
  if (!lista.success) return { ok: false, message: lista.error.issues[0].message };

  const { error } = await supabase.rpc("reorder_pages", { p_ids: lista.data });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Przeniesienie strony między sekcjami sidebaru: ulubione i pełna kolejność jednym wywołaniem (jedna transakcja)
export async function movePage(
  ids: string[],
  pageId: string,
  favorite: boolean,
): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const dane = z
    .object({ ids: z.array(idSchema).max(500), pageId: idSchema, favorite: z.boolean() })
    .refine((d) => d.ids.includes(d.pageId), { message: BLAD_ZAPISU })
    .safeParse({ ids, pageId, favorite });
  if (!dane.success) return { ok: false, message: dane.error.issues[0].message };

  const { error } = await supabase.rpc("move_page", {
    p_ids: dane.data.ids,
    p_page_id: dane.data.pageId,
    p_favorite: dane.data.favorite,
  });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Usunięcie to deleted_at = now(); „Cofnij” woła restorePage
export async function deletePage(id: string): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Liczba żywych wierszy w żywych tabelach strony (okno potwierdzenia usunięcia czyta ją na świeżo)
export async function countPageRows(pageId: string): Promise<{ ok: true; count: number } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(pageId);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const { count, error } = await supabase
    .from("page_rows")
    .select("id, page_blocks!inner(page_id, deleted_at)", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .eq("page_blocks.page_id", pageId)
    .is("page_blocks.deleted_at", null);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true, count: count ?? 0 };
}

// `naKoniec` (przywrócenie z kosza): strona wraca na koniec listy w pasku bocznym; „Cofnij” zostawia stare miejsce
export async function restorePage(id: string, naKoniec = false): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  let position: number | undefined;
  if (naKoniec) {
    const { data: ostatnia, error: bladPozycji } = await supabase
      .from("pages")
      .select("position")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (bladPozycji) return { ok: false, message: BLAD_ZAPISU };
    position = (ostatnia?.position ?? -1) + 1;
  }

  const { error } = await supabase
    .from("pages")
    .update(position === undefined ? { deleted_at: null } : { deleted_at: null, position })
    .eq("id", id)
    .eq("user_id", user.id);
  // 23505: indeks pages_one_module_per_kind — żywy moduł tego rodzaju już jest
  if (error?.code === "23505") return { ok: false, message: MODUL_JUZ_JEST };
  if (error?.message === "parent_in_trash") return { ok: false, message: `Najpierw przywróć „${error.details || "Nowa strona"}”.` };
  if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

// „Usuń na zawsze” z kosza: tylko to, co już leży w koszu (strona kaskadą zabiera bloki, pola i wiersze)
export async function deletePageForever(id: string): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteRowForever(id: string): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const { error } = await supabase
    .from("page_rows")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- Pola ----------

export async function updateField(
  fieldId: string,
  patch: { name?: string; config?: FieldConfig },
): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(fieldId);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const zmiany: { name?: string; config?: Json } = {};
  if (patch?.name !== undefined) {
    const nazwa = fieldNameSchema.safeParse(patch.name);
    if (!nazwa.success) return { ok: false, message: nazwa.error.issues[0].message };
    zmiany.name = nazwa.data;
  }
  if (patch?.config !== undefined) {
    const config = fieldConfigSchema.safeParse(patch.config);
    if (!config.success) return { ok: false, message: BLAD_ZAPISU };
    zmiany.config = config.data as Json;
  }
  if (Object.keys(zmiany).length === 0) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase
    .from("page_fields")
    .update(zmiany)
    .eq("id", fieldId)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true };
}

export async function reorderFields(
  blockId: string,
  ids: string[],
): Promise<{ ok: true } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const lista = z.array(idSchema).max(200).safeParse(ids);
  if (!idOk.success || !lista.success) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase.rpc("reorder_fields", {
    p_block_id: blockId,
    p_ids: lista.data,
  });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true };
}

// ---------- Wiersze ----------

export async function addRow(
  blockId: string,
  values: Record<string, unknown>,
  opts?: Pick<RowWrite, "strict">,
): Promise<{ ok: true; row: TableRow } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const wartosci = rowValuesSchema.safeParse(values ?? {});
  if (!idOk.success || !wartosci.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: pola, error: bladPol } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId);
  if (bladPol) return { ok: false, message: BLAD_ZAPISU };

  // Sekret: serwer sprawdza tylko kształt i generation aktywnego sejfu, niczego nie odszyfrowuje
  const maSekret = (pola ?? []).some(
    (p) => p.type === "secret" && wartosci.data[p.id] !== null && wartosci.data[p.id] !== undefined,
  );
  let sejf: { status: string; generation: number } | null = null;
  if (maSekret) {
    const { data: wierszSejfu, error: bladSejfu } = await supabase
      .from("vaults")
      .select("status, generation")
      .eq("user_id", user.id)
      .maybeSingle();
    if (bladSejfu) return { ok: false, message: BLAD_ZAPISU };
    sejf = wierszSejfu;
  }

  if (opts?.strict && Object.keys(wartosci.data).some((k) => !(pola ?? []).some((p) => p.id === k))) {
    return { ok: false, message: WPIS_ZMIENIONY };
  }

  // Wartości przez normalizeValue; puste pole tytułowe dostaje etykietę (empty_label)
  const nowe: Record<string, CellValue> = {};
  for (const p of pola ?? []) {
    const pole: PageField = {
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config: p.config as FieldConfig,
      position: p.position,
      isTitle: p.is_title,
    };
    if (!(p.id in wartosci.data) && !pole.isTitle) continue;
    const surowaSekret = wartosci.data[p.id];
    if (pole.type === "secret" && surowaSekret !== null && surowaSekret !== undefined) {
      // String i każdy inny kształt niż SecretValue to próba zapisu jawnego tekstu
      if (!isSecretValue(surowaSekret) || sejf === null) return { ok: false, message: SEJF_ZABLOKOWANY };
      // ct ponad 8192 znaki odrzuca też strażnik w bazie; tu z dokładnym komunikatem
      if (surowaSekret.ct.length > 8192) return { ok: false, message: SEKRET_ZA_DLUGI };
      // Złe g przy istniejącym wierszu sejfu (także po resecie) = zmiana w innej karcie
      if (surowaSekret.g !== sejf.generation) return { ok: false, message: SEJF_ZMIENIL_SIE, code: "stale_generation" };
      if (sejf.status !== "active") return { ok: false, message: SEJF_ZABLOKOWANY };
    }
    let v = normalizeValue(pole, wartosci.data[p.id]);
    // strict: opcja, której pole już nie ma, nie może po cichu zamienić się w puste
    if (opts?.strict && v === null && (pole.type === "select" || pole.type === "status") && typeof wartosci.data[p.id] === "string") {
      return { ok: false, message: WPIS_ZMIENIONY };
    }
    if (pole.isTitle && v === null) v = pole.config.empty_label ?? BEZ_TYTULU;
    nowe[p.id] = v;
  }

  const { data: ostatni, error: bladPozycji } = await supabase
    .from("page_rows")
    .select("position")
    .eq("block_id", blockId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (bladPozycji) return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("page_rows")
    .insert({
      block_id: blockId,
      user_id: user.id,
      values: nowe as Json,
      position: (ostatni?.position ?? -1) + 1,
    })
    .select("id, values, position, deleted_at, updated_at")
    .single();
  if (error || !data) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  return {
    ok: true,
    row: {
      id: data.id,
      values: (data.values ?? {}) as Record<string, unknown>,
      position: data.position,
      deletedAt: data.deleted_at,
      updatedAt: data.updated_at,
    },
  };
}

// Zmienia tylko podane komórki; wartości przez normalizeValue (błędny typ → null),
// pusty tytuł → empty_label pola, nieznane klucze są pomijane
export async function updateRow(
  rowId: string,
  values: Record<string, unknown>,
  opts?: RowWrite,
): Promise<{ ok: true; updatedAt: string } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const wartosci = rowValuesSchema.safeParse(values);
  const wersja = wersjaSchema.safeParse(opts?.expected);
  if (!idOk.success || !wartosci.success || !wersja.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: wiersz, error: bladWiersza } = await supabase
    .from("page_rows")
    .select("block_id, values")
    .eq("id", rowId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladWiersza) return { ok: false, message: BLAD_ZAPISU };
  if (!wiersz) return { ok: false, message: BRAK_WIERSZA };

  const { data: pola, error: bladPol } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", wiersz.block_id);
  if (bladPol) return { ok: false, message: BLAD_ZAPISU };

  // Sekret: serwer sprawdza tylko kształt i generation aktywnego sejfu, niczego nie odszyfrowuje
  const maSekret = Object.entries(wartosci.data).some(
    ([klucz, w]) =>
      w !== null && w !== undefined && (pola ?? []).some((f) => f.id === klucz && f.type === "secret"),
  );
  let sejf: { status: string; generation: number } | null = null;
  if (maSekret) {
    const { data: wierszSejfu, error: bladSejfu } = await supabase
      .from("vaults")
      .select("status, generation")
      .eq("user_id", user.id)
      .maybeSingle();
    if (bladSejfu) return { ok: false, message: BLAD_ZAPISU };
    sejf = wierszSejfu;
  }

  const nowe = { ...((wiersz.values ?? {}) as Record<string, unknown>) };
  for (const [klucz, surowa] of Object.entries(wartosci.data)) {
    const p = (pola ?? []).find((f) => f.id === klucz);
    if (!p) {
      if (opts?.strict) return { ok: false, message: WPIS_ZMIENIONY };
      continue;
    }
    const pole: PageField = {
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config: p.config as FieldConfig,
      position: p.position,
      isTitle: p.is_title,
    };
    if (pole.type === "secret" && surowa !== null && surowa !== undefined) {
      // String i każdy inny kształt niż SecretValue to próba zapisu jawnego tekstu
      if (!isSecretValue(surowa) || sejf === null) return { ok: false, message: SEJF_ZABLOKOWANY };
      // ct ponad 8192 znaki odrzuca też strażnik w bazie; tu z dokładnym komunikatem
      if (surowa.ct.length > 8192) return { ok: false, message: SEKRET_ZA_DLUGI };
      // Złe g przy istniejącym wierszu sejfu (także po resecie) = zmiana w innej karcie
      if (surowa.g !== sejf.generation) return { ok: false, message: SEJF_ZMIENIL_SIE, code: "stale_generation" };
      if (sejf.status !== "active") return { ok: false, message: SEJF_ZABLOKOWANY };
    }
    let v = normalizeValue(pole, surowa);
    // strict: opcja, której pole już nie ma, nie może po cichu zamienić się w puste
    if (opts?.strict && v === null && (pole.type === "select" || pole.type === "status") && typeof surowa === "string") {
      return { ok: false, message: WPIS_ZMIENIONY };
    }
    if (pole.isTitle && v === null) v = pole.config.empty_label ?? BEZ_TYTULU;
    nowe[klucz] = v;
  }

  // Wersja sprawdzana w samym UPDATE: zero wierszy z `expected` = wiersz zmieniony lub usunięty gdzie indziej
  let zapis = supabase
    .from("page_rows")
    .update({ values: nowe as Json })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (wersja.data !== undefined) zapis = zapis.eq("updated_at", wersja.data);
  const { data: zapisany, error } = await zapis.select("updated_at").maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zapisany) return brakZapisu(wersja.data);
  return { ok: true, updatedAt: zapisany.updated_at as string };
}

export async function deleteRow(rowId: string, expected?: string): Promise<{ ok: true; updatedAt: string } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const wersja = wersjaSchema.safeParse(expected);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!wersja.success) return { ok: false, message: BLAD_ZAPISU };

  let zapis = supabase
    .from("page_rows")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (wersja.data !== undefined) zapis = zapis.eq("updated_at", wersja.data);
  const { data, error } = await zapis.select("updated_at").maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data) return brakZapisu(wersja.data);
  return { ok: true, updatedAt: data.updated_at as string };
}

// Przed przywróceniem subskrypcji zapisuje zaległe odnowienia, inaczej następny zapis dopisałby okres w koszu.
// false = nie udało się, więc wiersza nie wolno przywrócić.
async function zapiszOdnowieniaPrzed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  ids: string[],
): Promise<boolean> {
  const { data, error } = await supabase
    .from("page_rows")
    .select("id, page_blocks!inner(pages!inner(id))")
    .in("id", ids)
    .eq("user_id", userId)
    .eq("page_blocks.pages.is_system", true)
    .eq("page_blocks.pages.template_key", "subscriptions")
    .limit(1);
  if (error) return false;
  return (data ?? []).length === 0 || zapiszOdnowienia(supabase, userId);
}

// Zaległe odnowienia sprzed zmiany w module Pieniądze; false = nie udało się, więc bez zmiany
async function zapiszOdnowienia(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<boolean> {
  const { data: profil, error: bladProfilu } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", userId)
    .maybeSingle();
  if (bladProfilu) return false;
  // Zapisane odnowienia i zmieniona lista zmieniają oba ekrany Pieniędzy i licznik w pasku bocznym
  revalidatePath("/", "layout");
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  return (await syncRenewals(supabase, userId, todayIso(safeTimezone(profil?.timezone)))).ok;
}

export async function restoreRow(rowId: string, expected?: string): Promise<{ ok: true; updatedAt: string } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const wersja = wersjaSchema.safeParse(expected);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!wersja.success) return { ok: false, message: BLAD_ZAPISU };

  if (!(await zapiszOdnowieniaPrzed(supabase, user.id, [rowId]))) return { ok: false, message: BLAD_ZAPISU };

  let zapis = supabase
    .from("page_rows")
    .update({ deleted_at: null })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (wersja.data !== undefined) zapis = zapis.eq("updated_at", wersja.data);
  const { data, error } = await zapis.select("updated_at").maybeSingle();
  if (error) return bladPrzywrocenia(error);
  if (!data) return brakZapisu(wersja.data);
  return { ok: true, updatedAt: data.updated_at as string };
}

// Podwiersz nie wraca, gdy jego nadrzędny jest w Koszu (strażnik w bazie); details to nazwa nadrzędnego
function bladPrzywrocenia(error: { message?: string; details?: string | null }): Blad {
  // Wiersz wraca razem z bazami ze swojej treści, a te liczą się do planu
  const limit = limitResult(error);
  if (limit) return limit;
  return { ok: false, message: error.message === "parent_in_trash" ? `Najpierw przywróć wiersz „${error.details || "Bez nazwy"}”.` : BLAD_ZAPISU };
}

// Import CSV w jednej akcji: nowe pola na końcu, nowe opcje wyboru, potem wiersze po ostatnim.
// W wierszach klucz „new:<indeks>” wskazuje nowe pole (kolejność newFields); pola Sekret są pomijane.
// newOptions: klucz = id istniejącego pola wyboru albo „new:<indeks>”.
// Bez transakcji: przy błędzie po pierwszym zapisie akcja sprząta po sobie (best effort) — kasuje wstawione
// wiersze i pola utworzone w tym wywołaniu oraz przywraca dawne opcje rozszerzonych pól.
export async function importCsvRows(
  blockId: string,
  newFields: { name: string; type: FieldType }[],
  rows: Record<string, unknown>[],
  newOptions: Record<string, FieldOption[]> = {},
): Promise<{ ok: true; fieldIds: string[]; count: number } | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const nowePola = importNewFieldsSchema.safeParse(newFields ?? []);
  const wiersze = importRowsSchema.safeParse(rows ?? []);
  const opcje = importOptionsSchema.safeParse(newOptions ?? {});
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!wiersze.success) return { ok: false, message: wiersze.error.issues[0].message };
  if (!nowePola.success || !opcje.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: blok, error: bladBloku } = await supabase
    .from("page_blocks")
    .select("type, page_id")
    .eq("id", blockId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (bladBloku) return { ok: false, message: BLAD_ZAPISU };
  if (!blok || blok.type !== "table") return { ok: false, message: BRAK_BLOKU };

  // Strona systemowa (Hasła) ma stałe kolumny i nie przyjmuje importu
  const { data: strona, error: bladStrony } = await supabase
    .from("pages")
    .select("is_system, template_key")
    .eq("id", blok.page_id)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (bladStrony) return { ok: false, message: BLAD_ZAPISU };
  if (!strona) return { ok: false, message: BRAK_STRONY };
  if (strona.is_system && strona.template_key === "passwords") return { ok: false, message: IMPORT_HASLA };

  const { data: istniejace, error: bladPol } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId);
  if (bladPol) return { ok: false, message: BLAD_ZAPISU };

  // Subskrypcje: zaległe odnowienia zapisują się przed importem, inaczej objęłyby też zaimportowane wiersze
  if (strona.is_system && strona.template_key === "subscriptions" && !(await zapiszOdnowienia(supabase, user.id))) {
    return { ok: false, message: BLAD_ZAPISU };
  }

  const pola: PageField[] = [];
  const kluczePol: string[] = [];
  let ostatniaPozycjaPola = -1;
  // Ślad zapisów do wycofania przy błędzie
  const stareConfigi: { id: string; config: Json }[] = [];
  const noweIds: string[] = [];
  const wstawioneIds: string[] = [];
  const wycofaj = async () => {
    if (wstawioneIds.length > 0) {
      await supabase.from("page_rows").delete().in("id", wstawioneIds).eq("user_id", user.id);
    }
    if (noweIds.length > 0) {
      await supabase.from("page_fields").delete().in("id", noweIds).eq("user_id", user.id);
    }
    for (const s of stareConfigi) {
      await supabase.from("page_fields").update({ config: s.config }).eq("id", s.id).eq("user_id", user.id);
    }
  };
  for (const p of istniejace ?? []) {
    ostatniaPozycjaPola = Math.max(ostatniaPozycjaPola, p.position);
    let config = p.config as FieldConfig;
    const dodatkowe = opcje.data[p.id];
    if ((p.type === "select" || p.type === "status") && dodatkowe && dodatkowe.length > 0) {
      // Nowe opcje dochodzą na koniec, bez duplikatów id i do limitu 100
      const stare = config.options ?? [];
      const doDodania = dodatkowe.filter((o) => !stare.some((s) => s.id === o.id)).slice(0, 100 - stare.length);
      if (doDodania.length > 0) {
        stareConfigi.push({ id: p.id, config: p.config });
        config = { ...config, options: [...stare, ...doDodania] };
        const { error: bladOpcji } = await supabase
          .from("page_fields")
          .update({ config: config as Json })
          .eq("id", p.id)
          .eq("user_id", user.id);
        if (bladOpcji) {
          await wycofaj();
          return { ok: false, message: BLAD_ZAPISU };
        }
      }
    }
    pola.push({
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config,
      position: p.position,
      isTitle: p.is_title,
    });
    kluczePol.push(p.id);
  }

  for (let i = 0; i < nowePola.data.length; i++) {
    const nowe = nowePola.data[i];
    const config: FieldConfig =
      (nowe.type === "select" || nowe.type === "status") && opcje.data[`new:${i}`]
        ? { options: opcje.data[`new:${i}`] }
        : {};
    const { data, error } = await supabase
      .from("page_fields")
      .insert({
        block_id: blockId,
        user_id: user.id,
        name: nowe.name,
        type: nowe.type,
        config: config as Json,
        position: ostatniaPozycjaPola + 1 + i,
        is_title: false,
      })
      .select("id, name, type, config, position, is_title")
      .single();
    if (error || !data) {
      await wycofaj();
      return { ok: false, message: BLAD_ZAPISU };
    }
    noweIds.push(data.id);
    pola.push({
      id: data.id,
      name: data.name,
      type: data.type as FieldType,
      config: data.config as FieldConfig,
      position: data.position,
      isTitle: data.is_title,
    });
    kluczePol.push(`new:${i}`);
  }

  const { data: ostatni, error: bladPozycji } = await supabase
    .from("page_rows")
    .select("position")
    .eq("block_id", blockId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (bladPozycji) {
    await wycofaj();
    return { ok: false, message: BLAD_ZAPISU };
  }
  const pierwsza = (ostatni?.position ?? -1) + 1;

  // Wartości przez normalizeValue; puste komórki nie są zapisywane, pusty tytuł dostaje etykietę pola
  const doWstawienia: { block_id: string; user_id: string; values: Json; position: number }[] = [];
  for (let r = 0; r < wiersze.data.length; r++) {
    const surowy = wiersze.data[r];
    const wartosci: Record<string, CellValue> = {};
    for (let i = 0; i < pola.length; i++) {
      const pole = pola[i];
      if (pole.type === "secret") continue;
      let v = normalizeValue(pole, surowy[kluczePol[i]]);
      // Kolumna bez mapowania (brak klucza w wierszu) dostaje wartość domyślną pola, jak w „Nowy wiersz”
      if (!(kluczePol[i] in surowy)) {
        const domyslna = pole.config.default_option;
        if (
          (pole.type === "select" || pole.type === "status") &&
          domyslna !== undefined &&
          (pole.config.options ?? []).some((o) => o.id === domyslna)
        ) {
          v = domyslna;
        }
        if (pole.type === "checkbox" && pole.config.default_checked === true) v = true;
      }
      if (pole.isTitle && v === null) v = pole.config.empty_label ?? BEZ_TYTULU;
      if (v !== null) wartosci[pole.id] = v;
    }
    doWstawienia.push({ block_id: blockId, user_id: user.id, values: wartosci as Json, position: pierwsza + r });
  }
  for (let od = 0; od < doWstawienia.length; od += 500) {
    const { data, error } = await supabase
      .from("page_rows")
      .insert(doWstawienia.slice(od, od + 500))
      .select("id");
    if (error || !data) {
      await wycofaj();
      return { ok: false, message: BLAD_ZAPISU };
    }
    for (const w of data) wstawioneIds.push(w.id);
  }
  return { ok: true, fieldIds: noweIds, count: doWstawienia.length };
}

// ---------- Ustawienia tabeli ----------

// Widoki i szerokości kolumn bazy; pozostałe klucze content.settings (dawne stopki i karty) zostają
export async function saveTableSettings(blockId: string, settings: StoredSettings): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const idOk = idSchema.safeParse(blockId);
  const nowe = storedSettingsSchema.safeParse(settings);
  if (!idOk.success) return { ok: false, message: BLAD_ZAPISU };
  if (!nowe.success) return { ok: false, message: nowe.error.issues[0].message };

  const { data: blok, error: bladOdczytu } = await supabase.from("page_blocks").select("type, content").eq("id", blockId).eq("user_id", user.id).maybeSingle();
  if (bladOdczytu) return { ok: false, message: BLAD_ZAPISU };
  if (blok?.type !== "table") return { ok: false, message: BRAK_BLOKU };
  const tresc = (blok.content ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("page_blocks")
    .update({ content: { ...tresc, settings: { ...((tresc.settings ?? {}) as object), ...nowe.data } } as Json })
    .eq("id", blockId)
    .eq("user_id", user.id);
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// ---------- Bazy danych w Stronach (database-store) ----------

type Klient = Awaited<ReturnType<typeof createClient>>;

async function zalogowany() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, user };
}

async function polaBloku(supabase: Klient, blockId: string): Promise<PageField[] | null> {
  const { data, error } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId)
    .order("position", { ascending: true });
  if (error || !data?.length) return null;
  return data.map((p) => ({ id: p.id, name: p.name, type: p.type as FieldType, config: p.config as FieldConfig, position: p.position, isTitle: p.is_title }));
}

// Wartości wszystkich wierszy bloku, także z Kosza: zmiana i usunięcie kolumny czyszczą i je
async function wartosciBloku(supabase: Klient, blockId: string): Promise<{ id: string; values: Record<string, unknown> }[] | null> {
  const wszystkie: { id: string; values: Record<string, unknown> }[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase
      .from("page_rows")
      .select("id, values")
      .eq("block_id", blockId)
      .order("id", { ascending: true })
      .range(od, od + 999);
    if (error || !data) return null;
    wszystkie.push(...data.map((w) => ({ id: w.id, values: (w.values ?? {}) as Record<string, unknown> })));
    if (data.length < 1000) return wszystkie;
  }
}

// Wartości do zapisu po normalizeValue; null = kolumna albo opcja już nie istnieje albo wartość nie pasuje
function sprawdzoneWartosci(pola: PageField[], values: Record<string, unknown>): Record<string, CellValue> | null {
  const wynik: Record<string, CellValue> = {};
  for (const [id, surowa] of Object.entries(values)) {
    const pole = pola.find((p) => p.id === id);
    if (!pole || pole.type === "secret") return null;
    const v = normalizeValue(pole, surowa);
    const pusta = surowa === null || surowa === undefined || surowa === "";
    if (v === null && !pusta) return null;
    wynik[id] = v;
  }
  return wynik;
}

// Nazwy stron w kolejności adresów (blok Link); gdy się nie uda, nazwą jest domena bez końcówki
export async function fetchLinkTitles(urls: string[]): Promise<{ ok: true; titles: string[] } | Blad> {
  await zalogowany();
  const lista = linksSchema.safeParse(urls);
  if (!lista.success) return { ok: false, message: lista.error.issues[0].message };
  return { ok: true, titles: await linkTitles(lista.data) };
}

// Komórki wielu wierszy naraz ({id wiersza: {id pola: wartość | null}}); pozostałe komórki zostają
export async function setRowValues(blockId: string, values: Record<string, Record<string, unknown>>): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = z.record(idSchema, rowValuesSchema).safeParse(values);
  if (!id.success || !dane.success) return { ok: false, message: BLAD_ZAPISU };
  const wiersze = Object.entries(dane.data);
  if (wiersze.length > 500) return { ok: false, message: ZA_DUZO_WIERSZY };

  const pola = await polaBloku(supabase, id.data);
  if (!pola) return { ok: false, message: BLAD_ZAPISU };
  const zapis: Record<string, Record<string, CellValue>> = {};
  for (const [rowId, v] of wiersze) {
    const sprawdzone = sprawdzoneWartosci(pola, v);
    if (!sprawdzone) return NIEAKTUALNE;
    zapis[rowId] = sprawdzone;
  }
  const { error } = await supabase.rpc("set_row_values", { p_block_id: id.data, p_values: zapis as Json });
  if (error?.message === "row_missing") return BEZ_WIERSZA;
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// Nowa opcja Wyboru albo Statusu, wybrana od razu w podanych wierszach. Baza dopisuje ją do opcji, które ma teraz;
// `option` w wyniku to opcja wybrana, czyli istniejąca, gdy nazwa już była.
export async function addOption(fieldId: string, option: FieldOption, rowIds: string[]): Promise<{ ok: true; option: FieldOption } | Blad> {
  const { supabase } = await zalogowany();
  const dane = z.object({ fieldId: idSchema, option: columnOptionSchema, rowIds: z.array(idSchema).max(500) }).safeParse({ fieldId, option, rowIds });
  if (!dane.success) return { ok: false, message: BLAD_ZAPISU };
  const d = dane.data;
  const { data, error } = await supabase.rpc("add_field_option", { p_field_id: d.fieldId, p_option: d.option, p_row_ids: d.rowIds });
  if (error?.message === "options_limit") return { ok: false, message: ZA_DUZO_OPCJI, code: "stale" };
  if (error?.message === "field_changed") return NIEAKTUALNE;
  if (error?.message === "row_missing") return BEZ_WIERSZA;
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };
  return { ok: true, option: data as unknown as FieldOption };
}

// Nowy wiersz albo podwiersz na końcu, z id z przeglądarki
export async function insertRow(blockId: string, row: { id: string; parentId: string | null; values: Record<string, unknown> }): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = newRowSchema.safeParse(row);
  if (!id.success || !dane.success) return { ok: false, message: BLAD_ZAPISU };
  const pola = await polaBloku(supabase, id.data);
  if (!pola) return { ok: false, message: BLAD_ZAPISU };
  const values = sprawdzoneWartosci(pola, dane.data.values);
  if (!values) return NIEAKTUALNE;
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: [{ id: dane.data.id, parent_id: dane.data.parentId, values }] as Json });
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// Kopie wierszy razem z treścią i bazami z niej; wartości bierze z bazy, a nową nazwę (title) z przeglądarki.
// `bodies`: treść tych kopii, w których bazy dostały nowe id.
export async function copyRows(
  blockId: string,
  copies: { from: string; id: string; parentId: string | null; position: number; title?: string }[],
): Promise<{ ok: true; bodies: Record<string, DocBlock[]> } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = rowCopiesSchema.safeParse(copies);
  if (!id.success || !dane.success) return { ok: false, message: BLAD_ZAPISU };
  const tytul = (await polaBloku(supabase, id.data))?.find((p) => p.isTitle);
  if (!tytul) return { ok: false, message: BLAD_ZAPISU };

  // Po 200, bo lista id idzie w adresie zapytania
  const zrodla = new Map<string, { values: Json; body: Json; icon: string }>();
  for (let od = 0; od < dane.data.length; od += 200) {
    const { data, error } = await supabase
      .from("page_rows")
      .select("id, values, body, icon")
      .eq("block_id", id.data)
      .is("deleted_at", null)
      .in("id", dane.data.slice(od, od + 200).map((k) => k.from));
    if (error) return { ok: false, message: BLAD_ZAPISU };
    for (const w of data ?? []) zrodla.set(w.id, w);
  }
  if (dane.data.some((k) => !zrodla.has(k.from))) return BEZ_WIERSZA;
  // Baza z Kosza albo usunięta na zawsze nie ma kopii: jej blok zostaje w treści tak jak w oryginale
  const wTresci = [...zrodla.values()].flatMap((w) => [...docRefs(rowDoc(w.body))]);
  const { data: zywe, error: bladBaz } = wTresci.length ? await supabase.from("page_blocks").select("id").in("id", wTresci).is("deleted_at", null) : { data: [], error: null };
  if (bladBaz) return { ok: false, message: BLAD_ZAPISU };
  const bodies: Record<string, DocBlock[]> = {};
  const bazy: { from: string; id: string; rowId: string }[] = [];
  const wiersze = dane.data.map((k) => {
    const { values, body: surowa, icon } = zrodla.get(k.from)!;
    let body: Json = surowa;
    const doc = structuredClone(rowDoc(surowa));
    for (const b of eachBlock(doc)) {
      if (b.type !== "database" || !zywe?.some((z) => z.id === b.props?.ref)) continue;
      const id = crypto.randomUUID();
      bazy.push({ from: b.props!.ref as string, id, rowId: k.id });
      b.props!.ref = id;
      bodies[k.id] = doc;
      body = doc as unknown as Json;
    }
    return { id: k.id, parent_id: k.parentId, position: k.position, body, icon, values: { ...(values as Record<string, Json>), ...(k.title !== undefined && { [tytul.id]: k.title }) } };
  });
  const { data: blok } = bazy.length ? await supabase.from("page_blocks").select("page_id").eq("id", id.data).maybeSingle() : { data: null };
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: wiersze as Json });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  for (const b of bazy) {
    const { error: bladKopii } = await supabase.rpc("clone_page_database", { p_from: b.from, p_id: b.id, p_page_id: blok?.page_id ?? "", p_row_id: b.rowId });
    if (!bladKopii) continue;
    // Wszystko albo nic: kopie wierszy znikają razem z bazami, które już powstały
    await supabase.rpc("purge_page_rows", { p_block_id: id.data, p_ids: wiersze.map((w) => w.id), p_field_ids: [] });
    return limitResult(bladKopii) ?? { ok: false, message: BLAD_ZAPISU };
  }
  return { ok: true, bodies };
}

// Do Kosza razem z podwierszami
export async function deletePageRows(ids: string[]): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const lista = rowIdsSchema.safeParse(ids);
  if (!lista.success) return { ok: false, message: lista.error.issues[0].message };
  const { error } = await supabase.rpc("delete_page_rows", { p_ids: lista.data });
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// Z Kosza: wiersz nadrzędny wraca z podwierszami usuniętymi razem z nim (r. 16)
export async function restorePageRows(ids: string[]): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const lista = rowIdsSchema.safeParse(ids);
  if (!lista.success) return { ok: false, message: lista.error.issues[0].message };
  const { error } = await supabase.rpc("restore_page_rows", { p_ids: lista.data });
  return error ? bladPrzywrocenia(error) : { ok: true };
}

// „Cofnij” dodania, kopii i importu: wiersze i kolumny znikają na zawsze, a istniejące kolumny tracą opcje z importu
export async function purgePageRows(blockId: string, rowIds: string[], fieldIds: string[] = [], options: Record<string, string[]> = {}): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const dane = z
    .object({ blockId: idSchema, rowIds: z.array(idSchema).max(5000), fieldIds: z.array(idSchema).max(100), options: z.record(idSchema, z.array(z.string().max(64)).max(100)) })
    .safeParse({ blockId, rowIds, fieldIds, options });
  if (!dane.success) return { ok: false, message: BLAD_ZAPISU };
  const d = dane.data;
  const { error } = await supabase.rpc("purge_page_rows", { p_block_id: d.blockId, p_ids: d.rowIds, p_field_ids: d.fieldIds });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (Object.keys(d.options).length === 0) return { ok: true };
  for (const p of (await polaBloku(supabase, d.blockId)) ?? []) {
    if (!d.options[p.id]) continue;
    const config = { ...p.config, options: p.config.options?.filter((o) => !d.options[p.id].includes(o.id)) };
    const { error: bladOpcji } = await supabase.from("page_fields").update({ config: config as Json }).eq("id", p.id).eq("user_id", user.id);
    if (bladOpcji) return { ok: false, message: BLAD_ZAPISU };
  }
  return { ok: true };
}

// Treść wiersza z wersją; zapis ze starą wersją wraca z kodem conflict. removed / restored: bazy i podstrony, które zniknęły
// z treści albo do niej wróciły (do Kosza i z Kosza).
export async function saveRowBody(rowId: string, body: DocBlock[], version: number, removed: string[], restored: string[]): Promise<{ ok: true; version: number } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(rowId);
  const tresc = rowBodySchema.safeParse(body);
  const refs = z.tuple([refsSchema, refsSchema]).safeParse([removed, restored]);
  if (!id.success || !refs.success || !Number.isInteger(version)) return { ok: false, message: BLAD_ZAPISU };
  if (!tresc.success) return { ok: false, message: tresc.error.issues[0].message };
  const { data, error } = await supabase.rpc("save_row_body", {
    p_row_id: id.data,
    p_body: tresc.data as unknown as Json,
    p_version: version,
    p_removed: refs.data[0],
    p_restored: refs.data[1],
  });
  if (error?.message === "body_conflict") return { ok: false, message: TRESC_ZMIENIONA, code: "conflict" };
  if (error?.code === "P0002") return BEZ_WIERSZA;
  if (error || typeof data !== "number") return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  return { ok: true, version: data };
}

// Kolumna sprzed zmiany: wartości (także wierszy z Kosza) i ustawienia tabeli, null = ustawienia się nie zmieniły
export type ColumnUndo = {
  field: Pick<PageField, "id" | "name" | "type" | "config" | "position">;
  values: Record<string, unknown>;
  settings: Record<string, unknown> | null;
};
const bezTytulu = ({ id, name, type, config, position }: PageField) => ({ id, name, type, config, position });

// Nowa kolumna; Status od razu ma pierwszą opcję we wszystkich wierszach (r. 14)
export async function addColumn(blockId: string, fieldId: string, draft: ColumnDraft, position: number): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const ids = z.object({ blockId: idSchema, fieldId: idSchema, position: z.number().int().min(0).max(100_000) }).safeParse({ blockId, fieldId, position });
  const d = columnDraftSchema.safeParse(draft);
  if (!ids.success) return { ok: false, message: BLAD_ZAPISU };
  if (!d.success) return { ok: false, message: d.error.issues[0].message };
  const pole = fieldFromDraft(d.data, fieldId, position);
  const values: Record<string, CellValue> = {};
  const pierwsza = pole.type === "status" ? pole.config.options?.[0]?.id : undefined;
  if (pierwsza) {
    const wiersze = await wartosciBloku(supabase, blockId);
    if (!wiersze) return { ok: false, message: BLAD_ZAPISU };
    for (const w of wiersze) values[w.id] = pierwsza;
  }
  const { error } = await supabase.rpc("restore_field", { p_block_id: blockId, p_field: bezTytulu(pole) as Json, p_values: values as Json, p_settings: null });
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

async function stanKolumny(supabase: Klient, blockId: string, fieldId: string) {
  if (!idSchema.safeParse(blockId).success || !idSchema.safeParse(fieldId).success) return { ok: false as const, message: BLAD_ZAPISU };
  const [pola, wiersze, { data: blok }] = await Promise.all([
    polaBloku(supabase, blockId),
    wartosciBloku(supabase, blockId),
    supabase.from("page_blocks").select("content").eq("id", blockId).maybeSingle(),
  ]);
  if (!pola || !wiersze || !blok) return { ok: false as const, message: BLAD_ZAPISU };
  const pole = pola.find((p) => p.id === fieldId);
  if (!pole) return { ok: false as const, message: "Tej kolumny już nie ma. Odśwież stronę.", code: "stale" as const };
  if (pole.type === "secret") return { ok: false as const, message: SEKRET_TYP };
  const ustawienia = ((blok.content as Record<string, unknown> | null)?.settings ?? {}) as Record<string, unknown>;
  return { ok: true as const, pole, pola, wiersze, ustawienia };
}

// Zmiana kolumny: nazwa, typ, ustawienia i wartości w jednym poleceniu bazy (r. 10)
export async function saveColumn(blockId: string, fieldId: string, draft: ColumnDraft): Promise<{ ok: true; undo: ColumnUndo } | Blad> {
  const { supabase } = await zalogowany();
  const d = columnDraftSchema.safeParse(draft);
  if (!d.success) return { ok: false, message: d.error.issues[0].message };
  const stan = await stanKolumny(supabase, blockId, fieldId);
  if (!stan.ok) return stan;
  // Opcja dodana w innej karcie po otwarciu okienka zniknęłaby razem z wartościami
  const { known, options } = d.data;
  if (known && stan.pole.config.options?.some((o) => !known.includes(o.id) && !options.some((x) => x.id === o.id))) return NIEAKTUALNE;

  const plan = planColumnChange(stan.pole, d.data, stan.wiersze);
  const przed = readSettings(stan.ustawienia, stan.pola);
  const poZmianie = settingsAfterChange(przed, stan.pole, plan.field);
  const { error } = await supabase.rpc("restore_field", {
    p_block_id: blockId,
    p_field: bezTytulu(plan.field) as Json,
    p_values: plan.values as Json,
    p_settings: poZmianie && ({ ...stan.ustawienia, ...storedSettings(poZmianie) } as unknown as Json),
  });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  const zmienione = stan.wiersze.filter((w) => w.id in plan.values);
  return {
    ok: true,
    undo: { field: bezTytulu(stan.pole), values: Object.fromEntries(zmienione.map((w) => [w.id, w.values[fieldId] ?? null])), settings: poZmianie && stan.ustawienia },
  };
}

// Usunięcie kolumny; w undo są wartości wszystkich wierszy, także z Kosza
export async function deleteColumn(blockId: string, fieldId: string): Promise<{ ok: true; undo: ColumnUndo } | Blad> {
  const { supabase } = await zalogowany();
  const stan = await stanKolumny(supabase, blockId, fieldId);
  if (!stan.ok) return stan;
  if (stan.pole.isTitle) return { ok: false, message: "Kolumny z nazwą wiersza nie da się usunąć." };
  const { error } = await supabase.rpc("delete_field", { p_field_id: fieldId });
  if (error) return { ok: false, message: BLAD_ZAPISU };
  const pelne = stan.wiersze.filter((w) => fieldId in w.values);
  return { ok: true, undo: { field: bezTytulu(stan.pole), values: Object.fromEntries(pelne.map((w) => [w.id, w.values[fieldId]])), settings: stan.ustawienia } };
}

// „Cofnij” zmiany albo usunięcia kolumny.
// shortcut: wartości kolumny wracają przez przeglądarkę, więc kolumna z ponad 4 MB tekstu się nie cofnie (limit akcji); wtedy trzymać je w bazie
export async function restoreColumn(blockId: string, undo: ColumnUndo): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = columnUndoSchema.safeParse(undo);
  if (!id.success || !dane.success) return { ok: false, message: BLAD_ZAPISU };
  const { field, values, settings } = dane.data;
  const { error } = await supabase.rpc("restore_field", { p_block_id: id.data, p_field: field as Json, p_values: values, p_settings: settings as Json | null });
  return error ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

// Import CSV z gotowego planu (importPlan): nowe kolumny, nowe opcje, wiersze. Przy błędzie sprząta po sobie.
export async function importRows(
  blockId: string,
  input: {
    fields: Omit<PageField, "isTitle">[];
    options: Record<string, FieldOption[]>;
    columns: string[];
    rows: { id: string; parentId: string | null; position: number; cells: unknown[] }[];
  },
): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = importSchema.safeParse(input);
  if (!id.success) return { ok: false, message: BLAD_ZAPISU };
  if (!dane.success) return { ok: false, message: dane.error.issues[0].message };
  const { fields, options, columns, rows } = dane.data;

  const [obecne, { data: zapisane, error: bladWierszy }] = await Promise.all([
    polaBloku(supabase, id.data),
    supabase.from("page_rows").select("id").eq("block_id", id.data).eq("id", rows[0].id),
  ]);
  if (!obecne || bladWierszy) return { ok: false, message: BLAD_ZAPISU };
  // Ponowienie po zerwanej odpowiedzi: wiersze wchodzą na końcu i wszystkie naraz, więc pierwszy znaczy, że jest już cały import
  if (zapisane?.some((w) => w.id === rows[0].id)) return { ok: true };
  for (const p of obecne) options[p.id] &&= options[p.id].filter((o) => !p.config.options?.some((x) => x.id === o.id));
  const pola: PageField[] = [
    ...obecne.map((p) => (options[p.id] ? { ...p, config: { ...p.config, options: [...(p.config.options ?? []), ...options[p.id]].slice(0, 100) } } : p)),
    ...fields.filter((f) => !obecne.some((p) => p.id === f.id)).map((f) => ({ ...f, isTitle: false })),
  ];
  const kolumny = columns.flatMap((c) => pola.find((p) => p.id === c && p.type !== "secret") ?? []);
  if (kolumny.length !== columns.length) return NIEAKTUALNE;
  const tytul = obecne.find((p) => p.isTitle);
  const wiersze = rows.map((r) => {
    const values: Record<string, CellValue> = {};
    kolumny.forEach((p, i) => {
      const v = normalizeValue(p, r.cells[i]);
      if (v !== null) values[p.id] = v;
    });
    if (tytul) values[tytul.id] ??= tytul.config.empty_label ?? BEZ_TYTULU;
    return { id: r.id, parent_id: r.parentId, position: r.position, values };
  });

  const doZmiany = obecne.filter((p) => options[p.id]);
  const wycofaj = async (): Promise<Blad> => {
    if (fields.length) await supabase.rpc("purge_page_rows", { p_block_id: id.data, p_ids: [], p_field_ids: fields.map((f) => f.id) });
    for (const p of doZmiany) await supabase.from("page_fields").update({ config: p.config as Json }).eq("id", p.id).eq("user_id", user.id);
    return { ok: false, message: BLAD_ZAPISU };
  };
  if (fields.length) {
    const { error } = await supabase
      .from("page_fields")
      .upsert(
        fields.map((f) => ({ id: f.id, block_id: id.data, user_id: user.id, name: f.name, type: f.type, config: f.config as Json, position: f.position, is_title: false })),
        { onConflict: "id", ignoreDuplicates: true },
      );
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  for (const p of doZmiany) {
    const config = pola.find((x) => x.id === p.id)!.config;
    const { error } = await supabase.from("page_fields").update({ config: config as Json }).eq("id", p.id).eq("user_id", user.id);
    if (error) return wycofaj();
  }
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: wiersze as Json });
  return error ? wycofaj() : { ok: true };
}

// ---------- Kosz ----------

export type TrashData = {
  // subpages: podstrony usunięte razem ze stroną (bez osobnych wpisów)
  pages: { id: string; title: string; subpages: number; deletedAt: string }[];
  databases: { id: string; title: string; pageTitle: string; rows: number; deletedAt: string }[];
  // children: podwiersze usunięte razem z wierszem (bez osobnych wpisów)
  // module: wiersz modułu (hasło, subskrypcja) zamiast zwykłej bazy danych
  rows: { id: string; title: string; pageTitle: string; children: number; module?: string | null; deletedAt: string }[];
  learn: { kind: "book" | "course"; id: string; title: string; detail: string; deletedAt: string }[];
  // inside: wpisy, które znikną razem z pozycją
  projects: { kind: "project" | "task"; id: string; title: string; detail: string; inside?: number; deletedAt: string }[];
  travel: { kind: "trip" | "point" | "booking"; id: string; title: string; detail: string; inside?: number; deletedAt: string }[];
  food: { kind: "recipe" | "product"; id: string; title: string; detail: string; deletedAt: string }[];
  habits: { id: string; title: string; inside: number; deletedAt: string }[];
  // start „RRRR-MM-DDTGG:MM:SS”; series: blok cykliczny
  blocks: { id: string; title: string; category: string; inside: number; start: string; durationMin: number; series: boolean; deletedAt: string }[];
  // amount ze znakiem, w złotych; category: kategoria wydatku albo rodzaj
  transactions: { id: string; title: string; amount: number; category: string; deletedAt: string }[];
};

// Usunięte strony, usunięte wiersze z żywych tabel żywych stron, książki, kursy, projekty i zadania żywych projektów,
// wyjazdy, punkty planu i rezerwacje (także z usuniętego wyjazdu), przepisy i produkty, od najnowszych. Bez dawnych stron Książek i Projektów i ich wierszy: to samo jest w nowych modułach.
export async function loadTrash(): Promise<({ ok: true } & TrashData) | Blad> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [stronyRes, bazyRes, wierszeRes, ksiazkiRes, kursyRes, projektyRes, zadaniaRes, przepisyRes, produktyRes, wyjazdyRes, punktyRes, rezerwacjeRes, migawkiRes, transakcjeRes] = await Promise.all([
    supabase
      .from("pages")
      .select("id, title, deleted_at, template_key, parent_id, row_id")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase.rpc("trash_page_databases"),
    supabase.rpc("trash_page_rows"),
    supabase
      .from("learn_books")
      .select("id, title, author, status, deleted_at")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("learn_courses")
      .select("id, title, platform, deleted_at")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("projects")
      .select("id, title, deleted_at, project_areas(name), project_tasks(count)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    // Zadania usuniętego projektu wracają razem z nim, a usunięte osobno pokażą się po jego przywróceniu
    supabase
      .from("project_tasks")
      .select("id, title, deleted_at, projects!inner(title)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .is("projects.deleted_at", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("food_recipes")
      .select("id, name, time_min, servings, deleted_at")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("food_products")
      .select("id, name, unit, kcal, deleted_at")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("trips")
      .select("id, title, start_date, end_date, deleted_at, trip_points(count), trip_bookings(count)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("trip_points")
      .select("id, title, day, deleted_at, trips!inner(title)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    supabase
      .from("trip_bookings")
      .select("id, title, code, deleted_at, trips!inner(title)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
    // Nawyki i bloki leżą w Koszu jako migawka (trash_items); z bloku potrzebny jest tylko termin
    supabase
      .from("trash_items")
      .select("id, kind, title, detail, inside, deleted_at, start:payload->block->>start_local, duration:payload->block->>duration_min, recurrence:payload->block->recurrence")
      .eq("user_id", user.id)
      .order("deleted_at", { ascending: false })
      .limit(500),
    // Bez odnowień (usuniętego nie wolno skasować, bo synchronizacja zapisałaby je od nowa)
    supabase
      .from("money_transactions")
      .select("id, kind, description, amount, deleted_at, money_categories(name), trips(deleted_at), trip_bookings(deleted_at)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .is("renewal_date", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
  ]);
  if (stronyRes.error || bazyRes.error || wierszeRes.error || ksiazkiRes.error || kursyRes.error) return { ok: false, message: BLAD_ZAPISU };
  // Błąd pozostałych modułów chowa tylko ich pozycje
  for (const w of [projektyRes, zadaniaRes]) if (w.error) console.error("Kosz: nie udało się wczytać Projektów", w.error);
  for (const w of [przepisyRes, produktyRes]) if (w.error) console.error("Kosz: nie udało się wczytać Odżywiania", w.error);
  for (const w of [wyjazdyRes, punktyRes, rezerwacjeRes]) if (w.error) console.error("Kosz: nie udało się wczytać Podróży", w.error);
  if (migawkiRes.error) console.error("Kosz: nie udało się wczytać nawyków i bloków", migawkiRes.error);
  if (transakcjeRes.error) console.error("Kosz: nie udało się wczytać transakcji", transakcjeRes.error);
  const migawki = (migawkiRes.data ?? []) as unknown as {
    id: string; kind: string; title: string; detail: string; inside: number; deleted_at: string; start: string | null; duration: string | null; recurrence: unknown;
  }[];

  // Podstrona usunięta razem z nadrzędną (ten sam deleted_at) nie ma własnego wpisu, liczy się przy tej na górze
  const usuniete = (stronyRes.data ?? []).filter((s) => !MOVED_PAGES[s.template_key ?? ""]);
  // Podstrona z treści usuniętego wiersza wraca razem z nim, więc też nie ma wpisu
  // To samo z podstroną w wierszu usuniętej bazy: sam wiersz jest wtedy żywy.
  // shortcut: pierwsze 200 takich podstron, bo id idą w adresie zapytania; reszta dostanie w Koszu własny wpis
  const wiersze = usuniete.flatMap((s) => s.row_id ?? []).slice(0, 200);
  const { data: wBazach } = wiersze.length ? await supabase.from("page_rows").select("id, page_blocks!inner(deleted_at)").eq("user_id", user.id).in("id", wiersze) : { data: [] };
  const zWierszem = (s: (typeof usuniete)[number]) =>
    wierszeRes.data.some((w) => w.id === s.row_id && w.deleted_at === s.deleted_at) || !!wBazach?.some((w) => w.id === s.row_id && w.page_blocks.deleted_at === s.deleted_at);
  const podstrony = new Map<string, number>();
  const glowne = usuniete.filter((s) => {
    let gora = s;
    for (;;) {
      const nad = usuniete.find((n) => n.id === gora.parent_id && n.deleted_at === s.deleted_at);
      if (!nad) break;
      gora = nad;
    }
    if (gora !== s) podstrony.set(gora.id, (podstrony.get(gora.id) ?? 0) + 1);
    return gora === s && !zWierszem(s);
  });

  return {
    ok: true,
    pages: glowne.map((s) => ({ id: s.id, title: s.title, subpages: podstrony.get(s.id) ?? 0, deletedAt: s.deleted_at ?? "" })),
    databases: (bazyRes.data ?? []).map((b) => ({ id: b.id, title: b.title ?? "", pageTitle: b.page_title, rows: b.rows, deletedAt: b.deleted_at })),
    rows: (wierszeRes.data ?? []).map((w) => ({ id: w.id, title: w.title?.trim() ? w.title : "Bez nazwy", pageTitle: w.page_title, children: w.children, module: w.module, deletedAt: w.deleted_at })),
    learn: [
      ...(ksiazkiRes.data ?? []).map((k) => ({
        kind: "book" as const,
        id: k.id,
        title: k.title,
        detail: ["Książka", k.author, k.status === "drop" ? "porzucona" : ""].filter(Boolean).join(" · "),
        deletedAt: k.deleted_at ?? "",
      })),
      ...(kursyRes.data ?? []).map((k) => ({
        kind: "course" as const,
        id: k.id,
        title: k.title,
        detail: `Kurs · ${k.platform}`,
        deletedAt: k.deleted_at ?? "",
      })),
    ],
    projects: [
      ...(projektyRes.data ?? []).map((p) => ({
        kind: "project" as const,
        id: p.id,
        title: p.title,
        detail: `Projekt · ${p.project_areas.name}`,
        inside: p.project_tasks?.[0]?.count ?? 0,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(zadaniaRes.data ?? []).map((z) => ({
        kind: "task" as const,
        id: z.id,
        title: z.title,
        detail: `Zadanie · Projekt · ${z.projects.title}`,
        deletedAt: z.deleted_at ?? "",
      })),
    ],
    travel: [
      ...(wyjazdyRes.data ?? []).map((w) => ({
        kind: "trip" as const,
        id: w.id,
        title: w.title,
        detail: `Wyjazd · ${rangeText(w.start_date, w.end_date, true)}`,
        inside: (w.trip_points?.[0]?.count ?? 0) + (w.trip_bookings?.[0]?.count ?? 0),
        deletedAt: w.deleted_at ?? "",
      })),
      ...(punktyRes.data ?? []).map((p) => ({
        kind: "point" as const,
        id: p.id,
        title: p.title,
        detail: `Punkt planu · Podróż · ${p.trips.title}, dzień ${p.day}`,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(rezerwacjeRes.data ?? []).map((r) => ({
        kind: "booking" as const,
        id: r.id,
        title: r.title,
        detail: ["Rezerwacja", "Podróż", r.trips.title, r.code].filter(Boolean).join(" · "),
        deletedAt: r.deleted_at ?? "",
      })),
    ],
    food: [
      ...(przepisyRes.data ?? []).map((p) => ({
        kind: "recipe" as const,
        id: p.id,
        title: p.name,
        detail: `Przepis · ${p.time_min} min · ${plPlural(p.servings, "porcja", "porcje", "porcji")}`,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(produktyRes.data ?? []).map((p) => ({
        kind: "product" as const,
        id: p.id,
        title: p.name,
        detail: `Produkt · ${Math.round(p.kcal)} kcal na 100 ${p.unit}`,
        deletedAt: p.deleted_at ?? "",
      })),
    ],
    habits: migawki.filter((m) => m.kind === "habit").map((m) => ({ id: m.id, title: m.title, inside: m.inside, deletedAt: m.deleted_at })),
    blocks: migawki
      .filter((m) => m.kind === "block")
      .map((m) => ({
        id: m.id,
        title: m.title,
        category: m.detail,
        inside: m.inside,
        start: m.start ?? "",
        durationMin: Number(m.duration ?? 0),
        series: m.recurrence !== null,
        deletedAt: m.deleted_at,
      })),
    // Zapłata usunięta razem z wyjazdem albo rezerwacją wraca z nimi, więc nie ma własnego wpisu
    transactions: (transakcjeRes.data ?? [])
      .filter((t) => t.trips?.deleted_at !== t.deleted_at && t.trip_bookings?.deleted_at !== t.deleted_at)
      .map((t) => ({
        id: t.id,
        title: t.description.trim() || { expense: "Wydatek", income: "Przychód", transfer: "Przelew", correction: "Korekta salda" }[t.kind as "expense"] || "Transakcja",
        amount: t.kind === "expense" ? -t.amount : t.amount,
        category: t.money_categories?.name ?? (t.kind === "income" ? "Przychód" : t.kind === "transfer" ? "Przelew" : "Korekta"),
        deletedAt: t.deleted_at ?? "",
      })),
  };
}
