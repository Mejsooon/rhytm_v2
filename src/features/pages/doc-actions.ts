"use server";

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
import { SAVE_ERROR, PAGE_CHANGED, PAGE_GONE, ROW_GONE } from "./messages";
import { newView, type StoredSettings } from "./page-model";
import { databasePatchSchema, databaseStartSchema, idSchema, pageBodySchema, pageIconSchema, pagePatchSchema, refsSchema } from "./schemas";

// conflict = the same content changed in another tab; stale = the page or row no longer exists
type Failure = { ok: false; message: string; code?: "conflict" | "stale"; limit?: LimitKind };
const NOT_SAVED: Failure = { ok: false, message: SAVE_ERROR };

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, user };
}


type PageStart = { title: string; icon: string; body: DocBlock[] };
const EMPTY_PAGE: PageStart = { title: "", icon: "", body: [] };

async function insertPage(parent: { pageId: string; rowId: string | null } | null, start = EMPTY_PAGE): Promise<{ ok: true; id: string } | Failure> {
  const { supabase, user } = await signedIn();
  const { data: last, error: positionError } = await supabase
    .from("pages")
    .select("position")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (positionError) return NOT_SAVED;
  const { data, error } = await supabase
    .from("pages")
    .insert({ ...start, body: start.body as unknown as Json, position: (last?.position ?? -1) + 1, parent_id: parent?.pageId ?? null, row_id: parent?.rowId ?? null })
    .select("id")
    .single();
  return error ? NOT_SAVED : { ok: true, id: data.id };
}

export async function createBlankPage(): Promise<{ ok: true; id: string } | Failure> {
  const result = await insertPage(null);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const pageStartSchema = z.object({ title: pagePatchSchema.shape.title.unwrap().min(1), icon: pageIconSchema, kind: z.enum(["blank", "tasks", "database"]) });
export type PageKind = z.infer<typeof pageStartSchema>["kind"];

// The phone names a page and chooses what it starts with before there is one
export async function createNamedPage(input: { title: string; icon: string; kind: PageKind }): Promise<{ ok: true; id: string } | Failure> {
  const parsed = pageStartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { title, icon, kind } = parsed.data;
  const { supabase, user } = await signedIn();
  const page = await insertPage(null, { title, icon, body: kind === "tasks" ? [{ id: crypto.randomUUID(), type: "checkListItem", props: { checked: false } }] : [] });
  if (!page.ok) return page;
  if (kind === "database") {
    const view = newView("table");
    const added = await createDatabase({ id: crypto.randomUUID(), pageId: page.id, rowId: null, fieldId: crypto.randomUUID(), settings: { version: 2, views: [view], active_view_id: view.id, column_widths: {} } });
    if (!added.ok) {
      // Over the limit of databases: without one it is not the page the user asked for
      await supabase.from("pages").delete().eq("id", page.id).eq("user_id", user.id);
      return added;
    }
  }
  revalidatePath("/", "layout");
  return page;
}

// The editor adds the block with its id. No refresh: the screen already knows it.
export async function createSubpage(pageId: string, rowId: string | null): Promise<{ ok: true; id: string } | Failure> {
  if (!idSchema.safeParse(pageId).success || (rowId !== null && !idSchema.safeParse(rowId).success)) return NOT_SAVED;
  return insertPage({ pageId, rowId });
}

export async function updatePage(pageId: string, patch: { title?: string; icon?: string; cover?: number | null; narrow?: boolean }): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const id = idSchema.safeParse(pageId);
  const parsed = pagePatchSchema.safeParse(patch);
  if (!id.success) return NOT_SAVED;
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { error } = await supabase.from("pages").update(parsed.data).eq("id", id.data).eq("user_id", user.id);
  return error ? NOT_SAVED : { ok: true };
}

// removed / restored: databases and subpages that left the content or returned to it
export async function savePageBody(pageId: string, body: DocBlock[], version: number, removed: string[], restored: string[]): Promise<{ ok: true; version: number } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(pageId);
  const content = pageBodySchema.safeParse(body);
  const refs = z.tuple([refsSchema, refsSchema]).safeParse([removed, restored]);
  if (!id.success || !refs.success || !Number.isInteger(version)) return NOT_SAVED;
  if (!content.success) return { ok: false, message: content.error.issues[0].message };
  const { data, error } = await supabase.rpc("save_page_body", {
    p_page_id: id.data,
    p_body: content.data as unknown as Json,
    p_version: version,
    p_removed: refs.data[0],
    p_restored: refs.data[1],
  });
  if (error?.message === "body_conflict") return { ok: false, message: PAGE_CHANGED, code: "conflict" };
  if (error?.code === "P0002") return { ok: false, message: PAGE_GONE, code: "stale" };
  if (error || typeof data !== "number") return limitResult(error) ?? NOT_SAVED;
  return { ok: true, version: data };
}

// Subpages are not copied
export async function duplicatePage(pageId: string): Promise<{ ok: true; id: string } | Failure> {
  const { supabase, user } = await signedIn();
  if (!idSchema.safeParse(pageId).success) return NOT_SAVED;
  const { data: page } = await supabase.from("pages").select("title").eq("id", pageId).eq("user_id", user.id).is("deleted_at", null).maybeSingle();
  if (!page) return { ok: false, message: PAGE_GONE, code: "stale" };
  const { data, error } = await supabase.rpc("duplicate_page", { p_page_id: pageId, p_title: `${(page.title || "Nowa strona").slice(0, 190)} (kopia)` });
  if (error || !data) return limitResult(error) ?? NOT_SAVED;
  revalidatePath("/", "layout");
  return { ok: true, id: data };
}


// rowId null = the content of the page
export async function createDatabase(input: { id: string; pageId: string; rowId: string | null; fieldId: string; settings: StoredSettings }): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const parsed = z
    .object({ id: idSchema, pageId: idSchema, rowId: idSchema.nullable(), fieldId: idSchema, settings: databaseStartSchema.shape.settings })
    .safeParse(input);
  if (!parsed.success) return NOT_SAVED;
  const d = parsed.data;
  const { error } = await supabase.rpc("create_page_database", {
    p_id: d.id,
    p_page_id: d.pageId,
    // The generated types do not allow null in function arguments
    p_row_id: d.rowId as string,
    p_content: { title: "", fresh: true, settings: d.settings } as unknown as Json,
    p_fields: [{ id: d.fieldId, name: "Nazwa", type: "text", config: {}, is_title: true }],
    p_rows: [],
  });
  return error ? (limitResult(error) ?? NOT_SAVED) : { ok: true };
}

export async function cloneDatabase(input: { from: string; id: string; pageId: string; rowId: string | null }): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const parsed = z.object({ from: idSchema, id: idSchema, pageId: idSchema, rowId: idSchema.nullable() }).safeParse(input);
  if (!parsed.success) return NOT_SAVED;
  const d = parsed.data;
  const { error } = await supabase.rpc("clone_page_database", { p_from: d.from, p_id: d.id, p_page_id: d.pageId, p_row_id: d.rowId as string });
  return error ? (limitResult(error) ?? NOT_SAVED) : { ok: true };
}

export async function setDatabase(blockId: string, patch: { title?: string; fresh?: boolean }): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = databasePatchSchema.safeParse(patch);
  if (!id.success) return NOT_SAVED;
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { data: block, error: readError } = await supabase.from("page_blocks").select("content").eq("id", id.data).eq("user_id", user.id).maybeSingle();
  if (readError || !block) return NOT_SAVED;
  const { error } = await supabase
    .from("page_blocks")
    .update({ content: { ...((block.content ?? {}) as object), ...parsed.data } as Json })
    .eq("id", id.data)
    .eq("user_id", user.id);
  return error ? NOT_SAVED : { ok: true };
}

// Replaces the columns of an empty database
export async function fillDatabase(
  blockId: string,
  input: {
    title: string;
    settings: StoredSettings;
    fields: PageField[];
    columns: string[];
    rows: { id: string; parentId: string | null; position: number; cells: unknown[] }[];
  },
): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = databaseStartSchema.safeParse(input);
  if (!id.success) return NOT_SAVED;
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { title, settings, fields, columns, rows } = parsed.data;
  const orderedFields = columns.flatMap((c) => fields.find((f) => f.id === c) ?? []);
  if (orderedFields.length !== columns.length || fields.filter((f) => f.isTitle).length !== 1) return NOT_SAVED;
  const { error } = await supabase.rpc("set_page_database", {
    p_block_id: id.data,
    p_content: { title, fresh: false, settings } as unknown as Json,
    p_fields: fields.toSorted((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, type: f.type, config: f.config, is_title: f.isTitle })) as unknown as Json,
    p_rows: rows.map((r) => {
      const values: Record<string, CellValue> = {};
      orderedFields.forEach((p, i) => {
        const v = normalizeValue(p, r.cells[i]);
        if (v !== null) values[p.id] = v;
      });
      return { id: r.id, parent_id: r.parentId, position: r.position, values };
    }) as Json,
  });
  if (error?.message === "database_not_empty") return { ok: false, message: "Ta baza ma już wiersze. Odśwież stronę.", code: "stale" };
  return error ? NOT_SAVED : { ok: true };
}

export async function setRowIcon(rowId: string, icon: string): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const id = idSchema.safeParse(rowId);
  const parsedIcon = pageIconSchema.safeParse(icon);
  if (!id.success || !parsedIcon.success) return NOT_SAVED;
  const { data, error } = await supabase.from("page_rows").update({ icon: parsedIcon.data }).eq("id", id.data).eq("user_id", user.id).select("id");
  if (error) return NOT_SAVED;
  return data.length ? { ok: true } : { ok: false, message: ROW_GONE, code: "stale" };
}

export async function openRowContent(rowId: string): Promise<{ ok: true; databases: LoadedDatabase[]; pages: string[] } | Failure> {
  await signedIn();
  const result = await loadRowContent(rowId);
  return result ? { ok: true, ...result } : { ok: false, message: "Nie udało się wczytać treści wiersza." };
}


// The database returns to the end of the document it was in (reading the page adds it)
export async function restoreDatabase(id: string): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  if (!idSchema.safeParse(id).success) return NOT_SAVED;
  const { error } = await supabase.from("page_blocks").update({ deleted_at: null }).eq("id", id).eq("user_id", user.id);
  if (error?.message === "parent_in_trash") return { ok: false, message: `Najpierw przywróć wiersz „${error.details || "Bez nazwy"}”.` };
  if (error) return limitResult(error) ?? NOT_SAVED;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteDatabaseForever(id: string): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  if (!idSchema.safeParse(id).success) return NOT_SAVED;
  const { error } = await supabase.from("page_blocks").delete().eq("id", id).eq("user_id", user.id).not("deleted_at", "is", null);
  if (error) return NOT_SAVED;
  revalidatePath("/", "layout");
  return { ok: true };
}
