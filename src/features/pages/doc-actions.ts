"use server";

// Akcje dokumentu strony: treść, nagłówek, podstrony i bazy danych w treści. Wiersze i kolumny baz są w actions.ts.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { limitResult, type LimitKind } from "@/features/plan/limits";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { DocBlock } from "./doc-model";
import { normalizeValue } from "./fields";
import type { CellValue, PageField } from "./fields";
import { loadRowContent, type LoadedDatabase } from "./load-page";
import { BLAD_ZAPISU, STRONA_ZMIENIONA, STRONY_NIE_MA, WIERSZA_NIE_MA } from "./messages";
import type { StoredSettings } from "./page-model";
import { databasePatchSchema, databaseStartSchema, idSchema, pageBodySchema, pageIconSchema, pagePatchSchema, refsSchema } from "./schemas";

// conflict = ta sama treść zmieniona w innej karcie; stale = strony albo wiersza już nie ma
type Blad = { ok: false; message: string; code?: "conflict" | "stale"; limit?: LimitKind };
const NIEZAPISANE: Blad = { ok: false, message: BLAD_ZAPISU };

async function zalogowany() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, user };
}

// ---------- Strona ----------

async function zalozStrone(parent: { pageId: string; rowId: string | null } | null): Promise<{ ok: true; id: string } | Blad> {
  const { supabase, user } = await zalogowany();
  const { data: ostatnia, error: bladPozycji } = await supabase
    .from("pages")
    .select("position")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (bladPozycji) return NIEZAPISANE;
  const { data, error } = await supabase
    .from("pages")
    .insert({ title: "", icon: "", body: [], position: (ostatnia?.position ?? -1) + 1, parent_id: parent?.pageId ?? null, row_id: parent?.rowId ?? null })
    .select("id")
    .single();
  return error ? NIEZAPISANE : { ok: true, id: data.id };
}

// Pusta kartka z „+” paska i z ⌘K (r. 8)
export async function createBlankPage(): Promise<{ ok: true; id: string } | Blad> {
  const w = await zalozStrone(null);
  if (w.ok) revalidatePath("/", "layout");
  return w;
}

// Podstrona z treści strony albo wiersza; blok z jej id dopisuje edytor. Bez odświeżania: ekran już ją zna.
export async function createSubpage(pageId: string, rowId: string | null): Promise<{ ok: true; id: string } | Blad> {
  if (!idSchema.safeParse(pageId).success || (rowId !== null && !idSchema.safeParse(rowId).success)) return NIEZAPISANE;
  return zalozStrone({ pageId, rowId });
}

export async function updatePage(pageId: string, patch: { title?: string; icon?: string; cover?: number | null; narrow?: boolean }): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const id = idSchema.safeParse(pageId);
  const zmiany = pagePatchSchema.safeParse(patch);
  if (!id.success) return NIEZAPISANE;
  if (!zmiany.success) return { ok: false, message: zmiany.error.issues[0].message };
  const { error } = await supabase.from("pages").update(zmiany.data).eq("id", id.data).eq("user_id", user.id);
  return error ? NIEZAPISANE : { ok: true };
}

// Dokument strony z wersją. removed / restored: bazy i podstrony, które zniknęły z treści albo do niej wróciły.
export async function savePageBody(pageId: string, body: DocBlock[], version: number, removed: string[], restored: string[]): Promise<{ ok: true; version: number } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(pageId);
  const tresc = pageBodySchema.safeParse(body);
  const refs = z.tuple([refsSchema, refsSchema]).safeParse([removed, restored]);
  if (!id.success || !refs.success || !Number.isInteger(version)) return NIEZAPISANE;
  if (!tresc.success) return { ok: false, message: tresc.error.issues[0].message };
  const { data, error } = await supabase.rpc("save_page_body", {
    p_page_id: id.data,
    p_body: tresc.data as unknown as Json,
    p_version: version,
    p_removed: refs.data[0],
    p_restored: refs.data[1],
  });
  if (error?.message === "body_conflict") return { ok: false, message: STRONA_ZMIENIONA, code: "conflict" };
  if (error?.code === "P0002") return { ok: false, message: STRONY_NIE_MA, code: "stale" };
  if (error || typeof data !== "number") return limitResult(error) ?? NIEZAPISANE;
  return { ok: true, version: data };
}

// Kopia strony ze wszystkimi bazami; podstrony nie są kopiowane (r. 7)
export async function duplicatePage(pageId: string): Promise<{ ok: true; id: string } | Blad> {
  const { supabase, user } = await zalogowany();
  if (!idSchema.safeParse(pageId).success) return NIEZAPISANE;
  const { data: strona } = await supabase.from("pages").select("title").eq("id", pageId).eq("user_id", user.id).is("deleted_at", null).maybeSingle();
  if (!strona) return { ok: false, message: STRONY_NIE_MA, code: "stale" };
  const { data, error } = await supabase.rpc("duplicate_page", { p_page_id: pageId, p_title: `${(strona.title || "Nowa strona").slice(0, 190)} (kopia)` });
  if (error || !data) return limitResult(error) ?? NIEZAPISANE;
  revalidatePath("/", "layout");
  return { ok: true, id: data };
}

// ---------- Bazy danych ----------

// Nowa baza w treści strony (rowId null) albo wiersza, z jedną kolumną „Nazwa”
export async function createDatabase(input: { id: string; pageId: string; rowId: string | null; fieldId: string; settings: StoredSettings }): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const dane = z
    .object({ id: idSchema, pageId: idSchema, rowId: idSchema.nullable(), fieldId: idSchema, settings: databaseStartSchema.shape.settings })
    .safeParse(input);
  if (!dane.success) return NIEZAPISANE;
  const d = dane.data;
  const { error } = await supabase.rpc("create_page_database", {
    p_id: d.id,
    p_page_id: d.pageId,
    // Wygenerowane typy nie znają null w argumentach funkcji
    p_row_id: d.rowId as string,
    p_content: { title: "", fresh: true, settings: d.settings } as unknown as Json,
    p_fields: [{ id: d.fieldId, name: "Nazwa", type: "text", config: {}, is_title: true }],
    p_rows: [],
  });
  return error ? (limitResult(error) ?? NIEZAPISANE) : { ok: true };
}

export async function cloneDatabase(input: { from: string; id: string; pageId: string; rowId: string | null }): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const dane = z.object({ from: idSchema, id: idSchema, pageId: idSchema, rowId: idSchema.nullable() }).safeParse(input);
  if (!dane.success) return NIEZAPISANE;
  const d = dane.data;
  const { error } = await supabase.rpc("clone_page_database", { p_from: d.from, p_id: d.id, p_page_id: d.pageId, p_row_id: d.rowId as string });
  return error ? (limitResult(error) ?? NIEZAPISANE) : { ok: true };
}

// Tytuł bazy i ramka „Od czego zacząć?”
export async function setDatabase(blockId: string, patch: { title?: string; fresh?: boolean }): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const zmiany = databasePatchSchema.safeParse(patch);
  if (!id.success) return NIEZAPISANE;
  if (!zmiany.success) return { ok: false, message: zmiany.error.issues[0].message };
  const { data: blok, error: bladOdczytu } = await supabase.from("page_blocks").select("content").eq("id", id.data).eq("user_id", user.id).maybeSingle();
  if (bladOdczytu || !blok) return NIEZAPISANE;
  const { error } = await supabase
    .from("page_blocks")
    .update({ content: { ...((blok.content ?? {}) as object), ...zmiany.data } as Json })
    .eq("id", id.data)
    .eq("user_id", user.id);
  return error ? NIEZAPISANE : { ok: true };
}

// Szablon albo CSV w pustej bazie: zastępuje jej kolumny (r. 15)
export async function fillDatabase(
  blockId: string,
  input: {
    title: string;
    settings: StoredSettings;
    fields: PageField[];
    columns: string[];
    rows: { id: string; parentId: string | null; position: number; cells: unknown[] }[];
  },
): Promise<{ ok: true } | Blad> {
  const { supabase } = await zalogowany();
  const id = idSchema.safeParse(blockId);
  const dane = databaseStartSchema.safeParse(input);
  if (!id.success) return NIEZAPISANE;
  if (!dane.success) return { ok: false, message: dane.error.issues[0].message };
  const { title, settings, fields, columns, rows } = dane.data;
  const kolumny = columns.flatMap((c) => fields.find((f) => f.id === c) ?? []);
  if (kolumny.length !== columns.length || fields.filter((f) => f.isTitle).length !== 1) return NIEZAPISANE;
  const { error } = await supabase.rpc("set_page_database", {
    p_block_id: id.data,
    p_content: { title, fresh: false, settings } as unknown as Json,
    p_fields: fields.toSorted((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, type: f.type, config: f.config, is_title: f.isTitle })) as unknown as Json,
    p_rows: rows.map((r) => {
      const values: Record<string, CellValue> = {};
      kolumny.forEach((p, i) => {
        const v = normalizeValue(p, r.cells[i]);
        if (v !== null) values[p.id] = v;
      });
      return { id: r.id, parent_id: r.parentId, position: r.position, values };
    }) as Json,
  });
  if (error?.message === "database_not_empty") return { ok: false, message: "Ta baza ma już wiersze. Odśwież stronę.", code: "stale" };
  return error ? NIEZAPISANE : { ok: true };
}

export async function setRowIcon(rowId: string, icon: string): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  const id = idSchema.safeParse(rowId);
  const ikona = pageIconSchema.safeParse(icon);
  if (!id.success || !ikona.success) return NIEZAPISANE;
  const { data, error } = await supabase.from("page_rows").update({ icon: ikona.data }).eq("id", id.data).eq("user_id", user.id).select("id");
  if (error) return NIEZAPISANE;
  return data.length ? { ok: true } : { ok: false, message: WIERSZA_NIE_MA, code: "stale" };
}

// Bazy i podstrony z treści otwartego wiersza
export async function openRowContent(rowId: string): Promise<{ ok: true; databases: LoadedDatabase[]; pages: string[] } | Blad> {
  await zalogowany();
  const w = await loadRowContent(rowId);
  return w ? { ok: true, ...w } : { ok: false, message: "Nie udało się wczytać treści wiersza." };
}

// ---------- Kosz ----------

// Baza wraca na koniec dokumentu, w którym była (dokłada ją odczyt, r. 3)
export async function restoreDatabase(id: string): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  if (!idSchema.safeParse(id).success) return NIEZAPISANE;
  const { error } = await supabase.from("page_blocks").update({ deleted_at: null }).eq("id", id).eq("user_id", user.id);
  if (error?.message === "parent_in_trash") return { ok: false, message: `Najpierw przywróć wiersz „${error.details || "Bez nazwy"}”.` };
  if (error) return limitResult(error) ?? NIEZAPISANE;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteDatabaseForever(id: string): Promise<{ ok: true } | Blad> {
  const { supabase, user } = await zalogowany();
  if (!idSchema.safeParse(id).success) return NIEZAPISANE;
  const { error } = await supabase.from("page_blocks").delete().eq("id", id).eq("user_id", user.id).not("deleted_at", "is", null);
  if (error) return NIEZAPISANE;
  revalidatePath("/", "layout");
  return { ok: true };
}
