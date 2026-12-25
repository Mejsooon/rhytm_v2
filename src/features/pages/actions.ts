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
  SAVE_ERROR,
  NO_PASSWORDS_IMPORT,
  MODULE_EXISTS,
  VAULT_LOCKED,
  VAULT_CHANGED,
  SECRET_TOO_LONG,
  BODY_CHANGED,
  ROW_GONE,
  ROW_CHANGED,
  TOO_MANY_OPTIONS,
  TOO_MANY_ROWS,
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
  rowMoveSchema,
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
import { takeLinkTitles } from "@/lib/auth/attempt-limit";
import { docRefs, eachBlock, rowDoc, type DocBlock } from "./doc-model";
import { fieldFromDraft, linkName, planColumnChange, readSettings, settingsAfterChange, storedSettings, type ColumnDraft, type StoredSettings } from "./page-model";
import type { TableRow } from "./table-model";
import { z } from "zod";
import { LIMIT_INFO, limitResult, type LimitKind } from "@/features/plan/limits";

const PAGE_NOT_FOUND = "Nie znaleziono strony.";
const BLOCK_NOT_FOUND = "Nie znaleziono bloku.";
const ROW_NOT_FOUND = "Nie znaleziono wiersza.";
const SECRET_TYPE = "Nie można zmienić typu pola Sekret.";
const UNTITLED = "Bez tytułu";
const MAX_COPY_CHARS = 20_000_000;

// code: stale_generation = a Secret saved with another vault generation (the client locks the vault by the code, not by
// the text); conflict = the row changed or disappeared in another tab (the `expected` version does not match); stale =
// the page screen shows outdated rows or columns and the client fetches the data again
type Failure = { ok: false; message: string; code?: "stale_generation" | "conflict" | "stale"; limit?: LimitKind };
const STALE: Failure = { ok: false, message: ROW_CHANGED, code: "stale" };
const MISSING_ROW: Failure = { ok: false, message: ROW_GONE, code: "stale" };

// expected = updated_at from the database (text, because a JS date loses microseconds); strict = an unknown field or
// option is an error instead of being skipped
type RowWrite = { expected?: string; strict?: boolean };
const versionSchema = z.string().min(1).max(64).optional();
// The UPDATE touched no row: with `expected` that is a version conflict, without it the row does not exist
const notUpdated = (expected?: string): Failure =>
  expected === undefined ? { ok: false, message: ROW_NOT_FOUND } : { ok: false, message: ROW_CHANGED, code: "conflict" };


export async function renamePage(id: string, title: string): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  const parsedTitle = pageTitleSchema.safeParse(title);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!parsedTitle.success) return { ok: false, message: parsedTitle.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .update({ title: parsedTitle.data.trim() })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setPageIcon(id: string, icon: string): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  const parsedIcon = pageIconSchema.safeParse(icon);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!parsedIcon.success) return { ok: false, message: parsedIcon.error.issues[0].message };

  const { error } = await supabase
    .from("pages")
    .update({ icon: parsedIcon.data })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setFavorite(id: string, on: boolean): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success || !z.boolean().safeParse(on).success) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase
    .from("pages")
    .update({ favorite: on })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reorderPages(ids: string[]): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedIds = z.array(idSchema).max(500).safeParse(ids);
  if (!parsedIds.success) return { ok: false, message: parsedIds.error.issues[0].message };

  const { error } = await supabase.rpc("reorder_pages", { p_ids: parsedIds.data });
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Favorites and the full order in one call, so in one transaction
export async function movePage(
  ids: string[],
  pageId: string,
  favorite: boolean,
): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = z
    .object({ ids: z.array(idSchema).max(500), pageId: idSchema, favorite: z.boolean() })
    .refine((d) => d.ids.includes(d.pageId), { message: SAVE_ERROR })
    .safeParse({ ids, pageId, favorite });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const { error } = await supabase.rpc("move_page", {
    p_ids: parsed.data.ids,
    p_page_id: parsed.data.pageId,
    p_favorite: parsed.data.favorite,
  });
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deletePage(id: string): Promise<{ ok: true } | Failure> {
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
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

// The delete confirmation reads this fresh
export async function countPageRows(pageId: string): Promise<{ ok: true; count: number } | Failure> {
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
  if (error) return { ok: false, message: SAVE_ERROR };
  return { ok: true, count: count ?? 0 };
}

// `atEnd` (restoring from the trash) puts the page at the end of the sidebar list; undo keeps its old place
export async function restorePage(id: string, atEnd = false): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(id);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  let position: number | undefined;
  if (atEnd) {
    const { data: last, error: positionError } = await supabase
      .from("pages")
      .select("position")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (positionError) return { ok: false, message: SAVE_ERROR };
    position = (last?.position ?? -1) + 1;
  }

  const { error } = await supabase
    .from("pages")
    .update(position === undefined ? { deleted_at: null } : { deleted_at: null, position })
    .eq("id", id)
    .eq("user_id", user.id);
  // 23505: index pages_one_module_per_kind, a live module of this kind already exists
  if (error?.code === "23505") return { ok: false, message: MODULE_EXISTS };
  if (error?.message === "parent_in_trash") return { ok: false, message: `Najpierw przywróć „${error.details || "Nowa strona"}”.` };
  if (error) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Only what is already in the trash; the page cascades to its blocks, fields and rows
export async function deletePageForever(id: string): Promise<{ ok: true } | Failure> {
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
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteRowForever(id: string): Promise<{ ok: true } | Failure> {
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
  if (error) return { ok: false, message: SAVE_ERROR };
  revalidatePath("/", "layout");
  return { ok: true };
}


export async function updateField(
  fieldId: string,
  patch: { name?: string; config?: FieldConfig },
): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(fieldId);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };

  const changes: { name?: string; config?: Json } = {};
  if (patch?.name !== undefined) {
    const parsedName = fieldNameSchema.safeParse(patch.name);
    if (!parsedName.success) return { ok: false, message: parsedName.error.issues[0].message };
    changes.name = parsedName.data;
  }
  if (patch?.config !== undefined) {
    const config = fieldConfigSchema.safeParse(patch.config);
    if (!config.success) return { ok: false, message: SAVE_ERROR };
    changes.config = config.data as Json;
  }
  if (Object.keys(changes).length === 0) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase
    .from("page_fields")
    .update(changes)
    .eq("id", fieldId)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: SAVE_ERROR };
  return { ok: true };
}

export async function reorderFields(
  blockId: string,
  ids: string[],
): Promise<{ ok: true } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const parsedIds = z.array(idSchema).max(200).safeParse(ids);
  if (!idOk.success || !parsedIds.success) return { ok: false, message: SAVE_ERROR };

  const { error } = await supabase.rpc("reorder_fields", {
    p_block_id: blockId,
    p_ids: parsedIds.data,
  });
  if (error) return { ok: false, message: SAVE_ERROR };
  return { ok: true };
}


export async function addRow(
  blockId: string,
  values: Record<string, unknown>,
  opts?: Pick<RowWrite, "strict">,
): Promise<{ ok: true; row: TableRow } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const parsedValues = rowValuesSchema.safeParse(values ?? {});
  if (!idOk.success || !parsedValues.success) return { ok: false, message: SAVE_ERROR };

  const { data: fields, error: fieldsError } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId);
  if (fieldsError) return { ok: false, message: SAVE_ERROR };

  // Secret: the server checks only the shape and the generation of the active vault and decrypts nothing
  const hasSecret = (fields ?? []).some(
    (p) => p.type === "secret" && parsedValues.data[p.id] !== null && parsedValues.data[p.id] !== undefined,
  );
  let vault: { status: string; generation: number } | null = null;
  if (hasSecret) {
    const { data: vaultRow, error: vaultError } = await supabase
      .from("vaults")
      .select("status, generation")
      .eq("user_id", user.id)
      .maybeSingle();
    if (vaultError) return { ok: false, message: SAVE_ERROR };
    vault = vaultRow;
  }

  if (opts?.strict && Object.keys(parsedValues.data).some((k) => !(fields ?? []).some((p) => p.id === k))) {
    return { ok: false, message: ROW_CHANGED };
  }

  // An empty title field gets its label (empty_label)
  const nextValues: Record<string, CellValue> = {};
  for (const p of fields ?? []) {
    const field: PageField = {
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config: p.config as FieldConfig,
      position: p.position,
      isTitle: p.is_title,
    };
    if (!(p.id in parsedValues.data) && !field.isTitle) continue;
    const rawSecret = parsedValues.data[p.id];
    if (field.type === "secret" && rawSecret !== null && rawSecret !== undefined) {
      // A string or any shape other than SecretValue is an attempt to save plain text
      if (!isSecretValue(rawSecret) || vault === null) return { ok: false, message: VAULT_LOCKED };
      // The database guard also rejects a ct over 8192 characters; here the message is exact
      if (rawSecret.ct.length > 8192) return { ok: false, message: SECRET_TOO_LONG };
      // A wrong g while the vault row exists (also after a reset) = changed in another tab
      if (rawSecret.g !== vault.generation) return { ok: false, message: VAULT_CHANGED, code: "stale_generation" };
      if (vault.status !== "active") return { ok: false, message: VAULT_LOCKED };
    }
    let v = normalizeValue(field, parsedValues.data[p.id]);
    // strict: an option the field no longer has must not silently turn into an empty value
    if (opts?.strict && v === null && (field.type === "select" || field.type === "status") && typeof parsedValues.data[p.id] === "string") {
      return { ok: false, message: ROW_CHANGED };
    }
    if (field.isTitle && v === null) v = field.config.empty_label ?? UNTITLED;
    nextValues[p.id] = v;
  }

  const { data: last, error: positionError } = await supabase
    .from("page_rows")
    .select("position")
    .eq("block_id", blockId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (positionError) return { ok: false, message: SAVE_ERROR };

  const { data, error } = await supabase
    .from("page_rows")
    .insert({
      block_id: blockId,
      user_id: user.id,
      values: nextValues as Json,
      position: (last?.position ?? -1) + 1,
    })
    .select("id, values, position, deleted_at, updated_at")
    .single();
  if (error || !data) return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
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

// Changes only the given cells; a value of the wrong type becomes null, an empty title gets empty_label, unknown keys
// are skipped
export async function updateRow(
  rowId: string,
  values: Record<string, unknown>,
  opts?: RowWrite,
): Promise<{ ok: true; updatedAt: string } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const parsedValues = rowValuesSchema.safeParse(values);
  const parsedVersion = versionSchema.safeParse(opts?.expected);
  if (!idOk.success || !parsedValues.success || !parsedVersion.success) return { ok: false, message: SAVE_ERROR };

  const { data: row, error: rowError } = await supabase
    .from("page_rows")
    .select("block_id, values")
    .eq("id", rowId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (rowError) return { ok: false, message: SAVE_ERROR };
  if (!row) return { ok: false, message: ROW_NOT_FOUND };

  const { data: fields, error: fieldsError } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", row.block_id);
  if (fieldsError) return { ok: false, message: SAVE_ERROR };

  // Secret: the server checks only the shape and the generation of the active vault and decrypts nothing
  const hasSecret = Object.entries(parsedValues.data).some(
    ([key, value]) =>
      value !== null && value !== undefined && (fields ?? []).some((f) => f.id === key && f.type === "secret"),
  );
  let vault: { status: string; generation: number } | null = null;
  if (hasSecret) {
    const { data: vaultRow, error: vaultError } = await supabase
      .from("vaults")
      .select("status, generation")
      .eq("user_id", user.id)
      .maybeSingle();
    if (vaultError) return { ok: false, message: SAVE_ERROR };
    vault = vaultRow;
  }

  const nextValues = { ...((row.values ?? {}) as Record<string, unknown>) };
  for (const [key, raw] of Object.entries(parsedValues.data)) {
    const p = (fields ?? []).find((f) => f.id === key);
    if (!p) {
      if (opts?.strict) return { ok: false, message: ROW_CHANGED };
      continue;
    }
    const field: PageField = {
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config: p.config as FieldConfig,
      position: p.position,
      isTitle: p.is_title,
    };
    if (field.type === "secret" && raw !== null && raw !== undefined) {
      // A string or any shape other than SecretValue is an attempt to save plain text
      if (!isSecretValue(raw) || vault === null) return { ok: false, message: VAULT_LOCKED };
      // The database guard also rejects a ct over 8192 characters; here the message is exact
      if (raw.ct.length > 8192) return { ok: false, message: SECRET_TOO_LONG };
      // A wrong g while the vault row exists (also after a reset) = changed in another tab
      if (raw.g !== vault.generation) return { ok: false, message: VAULT_CHANGED, code: "stale_generation" };
      if (vault.status !== "active") return { ok: false, message: VAULT_LOCKED };
    }
    let v = normalizeValue(field, raw);
    // strict: an option the field no longer has must not silently turn into an empty value
    if (opts?.strict && v === null && (field.type === "select" || field.type === "status") && typeof raw === "string") {
      return { ok: false, message: ROW_CHANGED };
    }
    if (field.isTitle && v === null) v = field.config.empty_label ?? UNTITLED;
    nextValues[key] = v;
  }

  // The version is checked in the UPDATE itself: zero rows with `expected` = the row was changed or deleted elsewhere
  let update = supabase
    .from("page_rows")
    .update({ values: nextValues as Json })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (parsedVersion.data !== undefined) update = update.eq("updated_at", parsedVersion.data);
  const { data: updated, error } = await update.select("updated_at").maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!updated) return notUpdated(parsedVersion.data);
  return { ok: true, updatedAt: updated.updated_at as string };
}

export async function deleteRow(rowId: string, expected?: string): Promise<{ ok: true; updatedAt: string } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const parsedVersion = versionSchema.safeParse(expected);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!parsedVersion.success) return { ok: false, message: SAVE_ERROR };

  let update = supabase
    .from("page_rows")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (parsedVersion.data !== undefined) update = update.eq("updated_at", parsedVersion.data);
  const { data, error } = await update.select("updated_at").maybeSingle();
  if (error) return { ok: false, message: SAVE_ERROR };
  if (!data) return notUpdated(parsedVersion.data);
  return { ok: true, updatedAt: data.updated_at as string };
}

// Saves overdue renewals before a subscription is restored, otherwise the next save would add a period spent in the
// trash. false = it failed, so the row must not be restored.
async function saveRenewalsBefore(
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
  return (data ?? []).length === 0 || saveRenewals(supabase, userId);
}

// Overdue renewals from before a change in the Money module; false = it failed, so nothing may change
async function saveRenewals(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<boolean> {
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) return false;
  // Saved renewals and the changed list affect both Money screens and the sidebar counter
  revalidatePath("/", "layout");
  revalidatePath("/pieniadze");
  revalidatePath("/pieniadze/subskrypcje");
  return (await syncRenewals(supabase, userId, todayIso(safeTimezone(profile?.timezone)))).ok;
}

export async function restoreRow(rowId: string, expected?: string): Promise<{ ok: true; updatedAt: string } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(rowId);
  const parsedVersion = versionSchema.safeParse(expected);
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!parsedVersion.success) return { ok: false, message: SAVE_ERROR };

  if (!(await saveRenewalsBefore(supabase, user.id, [rowId]))) return { ok: false, message: SAVE_ERROR };

  let update = supabase
    .from("page_rows")
    .update({ deleted_at: null })
    .eq("id", rowId)
    .eq("user_id", user.id);
  if (parsedVersion.data !== undefined) update = update.eq("updated_at", parsedVersion.data);
  const { data, error } = await update.select("updated_at").maybeSingle();
  if (error) return restoreError(error);
  if (!data) return notUpdated(parsedVersion.data);
  return { ok: true, updatedAt: data.updated_at as string };
}

// A child does not return while its parent is in the trash (database guard); details is the parent name
function restoreError(error: { message?: string; details?: string | null }): Failure {
  // A row returns together with the databases of its body, and those count towards the plan
  const limit = limitResult(error);
  if (limit) return limit;
  return { ok: false, message: error.message === "parent_in_trash" ? `Najpierw przywróć wiersz „${error.details || "Bez nazwy"}”.` : SAVE_ERROR };
}

// CSV import in one action: new fields at the end, new select options, then rows after the last one. In rows the key
// "new:<index>" points to a new field (order of newFields); Secret fields are skipped. newOptions: key = id of an
// existing select field or "new:<index>". No transaction: on an error after the first write the action cleans up after
// itself (best effort), so it deletes the inserted rows and the fields created in this call and restores the previous
// options of extended fields.
export async function importCsvRows(
  blockId: string,
  newFields: { name: string; type: FieldType }[],
  rows: Record<string, unknown>[],
  newOptions: Record<string, FieldOption[]> = {},
): Promise<{ ok: true; fieldIds: string[]; rowIds: string[]; count: number } | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const idOk = idSchema.safeParse(blockId);
  const parsedNewFields = importNewFieldsSchema.safeParse(newFields ?? []);
  const parsedRows = importRowsSchema.safeParse(rows ?? []);
  const parsedOptions = importOptionsSchema.safeParse(newOptions ?? {});
  if (!idOk.success) return { ok: false, message: idOk.error.issues[0].message };
  if (!parsedRows.success) return { ok: false, message: parsedRows.error.issues[0].message };
  if (!parsedNewFields.success || !parsedOptions.success) return { ok: false, message: SAVE_ERROR };

  const { data: block, error: blockError } = await supabase
    .from("page_blocks")
    .select("type, page_id")
    .eq("id", blockId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (blockError) return { ok: false, message: SAVE_ERROR };
  if (!block || block.type !== "table") return { ok: false, message: BLOCK_NOT_FOUND };

  // A system page (Passwords) has fixed columns and takes no import
  const { data: page, error: pageError } = await supabase
    .from("pages")
    .select("is_system, template_key")
    .eq("id", block.page_id)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (pageError) return { ok: false, message: SAVE_ERROR };
  if (!page) return { ok: false, message: PAGE_NOT_FOUND };
  if (page.is_system && page.template_key === "passwords") return { ok: false, message: NO_PASSWORDS_IMPORT };

  const { data: existingFields, error: fieldsError } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId);
  if (fieldsError) return { ok: false, message: SAVE_ERROR };

  // Subscriptions: overdue renewals are saved before the import, otherwise they would include the imported rows
  if (page.is_system && page.template_key === "subscriptions" && !(await saveRenewals(supabase, user.id))) {
    return { ok: false, message: SAVE_ERROR };
  }

  const fields: PageField[] = [];
  const fieldKeys: string[] = [];
  let lastFieldPosition = -1;
  // What to take back on an error
  const previousConfigs: { id: string; config: Json }[] = [];
  const newIds: string[] = [];
  const insertedIds: string[] = [];
  const rollBack = async () => {
    if (insertedIds.length > 0) {
      await supabase.from("page_rows").delete().in("id", insertedIds).eq("user_id", user.id);
    }
    if (newIds.length > 0) {
      await supabase.from("page_fields").delete().in("id", newIds).eq("user_id", user.id);
    }
    for (const s of previousConfigs) {
      await supabase.from("page_fields").update({ config: s.config }).eq("id", s.id).eq("user_id", user.id);
    }
  };
  for (const p of existingFields ?? []) {
    lastFieldPosition = Math.max(lastFieldPosition, p.position);
    let config = p.config as FieldConfig;
    const additional = parsedOptions.data[p.id];
    if ((p.type === "select" || p.type === "status") && additional && additional.length > 0) {
      // New options go at the end, without duplicate ids and up to the limit of 100
      const existingOptions = config.options ?? [];
      const toAdd = additional.filter((o) => !existingOptions.some((s) => s.id === o.id)).slice(0, 100 - existingOptions.length);
      if (toAdd.length > 0) {
        previousConfigs.push({ id: p.id, config: p.config });
        config = { ...config, options: [...existingOptions, ...toAdd] };
        const { error: optionsError } = await supabase
          .from("page_fields")
          .update({ config: config as Json })
          .eq("id", p.id)
          .eq("user_id", user.id);
        if (optionsError) {
          await rollBack();
          return { ok: false, message: SAVE_ERROR };
        }
      }
    }
    fields.push({
      id: p.id,
      name: p.name,
      type: p.type as FieldType,
      config,
      position: p.position,
      isTitle: p.is_title,
    });
    fieldKeys.push(p.id);
  }

  for (let i = 0; i < parsedNewFields.data.length; i++) {
    const newField = parsedNewFields.data[i];
    const config: FieldConfig =
      (newField.type === "select" || newField.type === "status") && parsedOptions.data[`new:${i}`]
        ? { options: parsedOptions.data[`new:${i}`] }
        : {};
    const { data, error } = await supabase
      .from("page_fields")
      .insert({
        block_id: blockId,
        user_id: user.id,
        name: newField.name,
        type: newField.type,
        config: config as Json,
        position: lastFieldPosition + 1 + i,
        is_title: false,
      })
      .select("id, name, type, config, position, is_title")
      .single();
    if (error || !data) {
      await rollBack();
      return { ok: false, message: SAVE_ERROR };
    }
    newIds.push(data.id);
    fields.push({
      id: data.id,
      name: data.name,
      type: data.type as FieldType,
      config: data.config as FieldConfig,
      position: data.position,
      isTitle: data.is_title,
    });
    fieldKeys.push(`new:${i}`);
  }

  const { data: last, error: positionError } = await supabase
    .from("page_rows")
    .select("position")
    .eq("block_id", blockId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (positionError) {
    await rollBack();
    return { ok: false, message: SAVE_ERROR };
  }
  const firstPosition = (last?.position ?? -1) + 1;

  const toInsert: { block_id: string; user_id: string; values: Json; position: number }[] = [];
  for (let r = 0; r < parsedRows.data.length; r++) {
    const rawRow = parsedRows.data[r];
    const cells: Record<string, CellValue> = {};
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i];
      if (field.type === "secret") continue;
      let v = normalizeValue(field, rawRow[fieldKeys[i]]);
      // A column without a mapping (no key in the row) gets the field default, as a new row does
      if (!(fieldKeys[i] in rawRow)) {
        const defaultOption = field.config.default_option;
        if (
          (field.type === "select" || field.type === "status") &&
          defaultOption !== undefined &&
          defaultOption.length <= 64 &&
          (field.config.options ?? []).some((o) => o.id === defaultOption)
        ) {
          v = defaultOption;
        }
        if (field.type === "checkbox" && field.config.default_checked === true) v = true;
      }
      if (field.isTitle && v === null) v = field.config.empty_label?.slice(0, 60) ?? UNTITLED;
      if (v !== null) cells[field.id] = v;
    }
    toInsert.push({ block_id: blockId, user_id: user.id, values: cells as Json, position: firstPosition + r });
  }
  for (let offset = 0; offset < toInsert.length; offset += 500) {
    const { data, error } = await supabase
      .from("page_rows")
      .insert(toInsert.slice(offset, offset + 500))
      .select("id");
    if (error || !data) {
      await rollBack();
      // Without `limit`: its window says the plan is already full, and here only the file has too many rows
      const limit = limitResult(error)?.limit;
      return { ok: false, message: limit ? `W tym pliku jest za dużo wierszy. Twój plan mieści ${LIMIT_INFO[limit].limit} ${LIMIT_INFO[limit].many}.` : SAVE_ERROR };
    }
    for (const row of data) insertedIds.push(row.id);
  }
  return { ok: true, fieldIds: newIds, rowIds: insertedIds, count: toInsert.length };
}


// Other keys of content.settings (old footers and cards) stay
export async function saveTableSettings(blockId: string, settings: StoredSettings): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const idOk = idSchema.safeParse(blockId);
  const parsed = storedSettingsSchema.safeParse(settings);
  if (!idOk.success) return { ok: false, message: SAVE_ERROR };
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const { data: block, error: readError } = await supabase.from("page_blocks").select("type, content").eq("id", blockId).eq("user_id", user.id).maybeSingle();
  if (readError) return { ok: false, message: SAVE_ERROR };
  if (block?.type !== "table") return { ok: false, message: BLOCK_NOT_FOUND };
  const content = (block.content ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("page_blocks")
    .update({ content: { ...content, settings: { ...((content.settings ?? {}) as object), ...parsed.data } } as Json })
    .eq("id", blockId)
    .eq("user_id", user.id);
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}


type Client = Awaited<ReturnType<typeof createClient>>;

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, user };
}

async function blockFields(supabase: Client, blockId: string): Promise<PageField[] | null> {
  const { data, error } = await supabase
    .from("page_fields")
    .select("id, name, type, config, position, is_title")
    .eq("block_id", blockId)
    .order("position", { ascending: true });
  if (error || !data?.length) return null;
  return data.map((p) => ({ id: p.id, name: p.name, type: p.type as FieldType, config: p.config as FieldConfig, position: p.position, isTitle: p.is_title }));
}

// Values of every row of the block, also from the trash: changing or deleting a column clears those too
async function blockValues(supabase: Client, blockId: string): Promise<{ id: string; values: Record<string, unknown> }[] | null> {
  const all: { id: string; values: Record<string, unknown> }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("page_rows")
      .select("id, values")
      .eq("block_id", blockId)
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error || !data) return null;
    all.push(...data.map((row) => ({ id: row.id, values: (row.values ?? {}) as Record<string, unknown> })));
    if (data.length < 1000) return all;
  }
}

// null = the column or option no longer exists, or the value does not fit
function checkValues(fields: PageField[], values: Record<string, unknown>): Record<string, CellValue> | null {
  const checkedRow: Record<string, CellValue> = {};
  for (const [id, raw] of Object.entries(values)) {
    const field = fields.find((p) => p.id === id);
    if (!field || field.type === "secret") return null;
    const v = normalizeValue(field, raw);
    const empty = raw === null || raw === undefined || raw === "";
    if (v === null && !empty) return null;
    checkedRow[id] = v;
  }
  return checkedRow;
}

// Page names in the order of the addresses (Link block); on failure the name is the domain without its suffix
export async function fetchLinkTitles(urls: string[]): Promise<{ ok: true; titles: string[] } | Failure> {
  const { user } = await signedIn();
  const parsedUrls = linksSchema.safeParse(urls);
  if (!parsedUrls.success) return { ok: false, message: parsedUrls.error.issues[0].message };
  const mayFetch = await takeLinkTitles(user.id);
  return { ok: true, titles: mayFetch ? await linkTitles(parsedUrls.data) : parsedUrls.data.map(linkName) };
}

// Cells of many rows at once ({row id: {field id: value | null}}); the other cells stay
export async function setRowValues(blockId: string, values: Record<string, Record<string, unknown>>): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = z.record(idSchema, rowValuesSchema).safeParse(values);
  if (!id.success || !parsed.success) return { ok: false, message: SAVE_ERROR };
  const entries = Object.entries(parsed.data);
  if (entries.length > 500) return { ok: false, message: TOO_MANY_ROWS };

  const fields = await blockFields(supabase, id.data);
  if (!fields) return { ok: false, message: SAVE_ERROR };
  const checkedValues: Record<string, Record<string, CellValue>> = {};
  for (const [rowId, v] of entries) {
    const checked = checkValues(fields, v);
    if (!checked) return STALE;
    checkedValues[rowId] = checked;
  }
  const { error } = await supabase.rpc("set_row_values", { p_block_id: id.data, p_values: checkedValues as Json });
  if (error?.message === "row_missing") return MISSING_ROW;
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// New places, parents, group values and, when the move turns off the sorting, the view settings: all or nothing
export async function movePageRows(
  blockId: string,
  move: { positions: Record<string, number>; parents: Record<string, string | null>; values: Record<string, Record<string, unknown>>; settings: StoredSettings | null },
): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = rowMoveSchema.safeParse(move);
  if (!id.success || !parsed.success) return { ok: false, message: SAVE_ERROR };
  const { positions, parents, values, settings } = parsed.data;
  const checkedValues: Record<string, Record<string, CellValue>> = {};
  if (Object.keys(values).length) {
    const fields = await blockFields(supabase, id.data);
    if (!fields) return { ok: false, message: SAVE_ERROR };
    for (const [rowId, v] of Object.entries(values)) {
      const checked = checkValues(fields, v);
      if (!checked) return STALE;
      checkedValues[rowId] = checked;
    }
  }
  const { error } = await supabase.rpc("move_page_rows", { p_block_id: id.data, p_positions: positions, p_parents: parents, p_values: checkedValues as Json, p_settings: settings as Json | null });
  if (error?.message === "row_missing" || error?.message === "parent_in_trash") return MISSING_ROW;
  // Another tab gave the row children, or the target became a child
  if (error?.message === "Podwiersz nie może mieć podwierszy") return STALE;
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// A new select or Status option, chosen at once in the given rows. The database appends it to the options it has now;
// `option` in the result is the one chosen, so an existing one when the name was already there.
export async function addOption(fieldId: string, option: FieldOption, rowIds: string[]): Promise<{ ok: true; option: FieldOption } | Failure> {
  const { supabase } = await signedIn();
  const parsed = z.object({ fieldId: idSchema, option: columnOptionSchema, rowIds: z.array(idSchema).max(500) }).safeParse({ fieldId, option, rowIds });
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const d = parsed.data;
  const { data, error } = await supabase.rpc("add_field_option", { p_field_id: d.fieldId, p_option: d.option, p_row_ids: d.rowIds });
  if (error?.message === "options_limit") return { ok: false, message: TOO_MANY_OPTIONS, code: "stale" };
  if (error?.message === "field_changed") return STALE;
  if (error?.message === "row_missing") return MISSING_ROW;
  if (error || !data) return { ok: false, message: SAVE_ERROR };
  return { ok: true, option: data as unknown as FieldOption };
}

// The id comes from the browser
export async function insertRow(blockId: string, row: { id: string; parentId: string | null; values: Record<string, unknown> }): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = newRowSchema.safeParse(row);
  if (!id.success || !parsed.success) return { ok: false, message: SAVE_ERROR };
  const fields = await blockFields(supabase, id.data);
  if (!fields) return { ok: false, message: SAVE_ERROR };
  const values = checkValues(fields, parsed.data.values);
  if (!values) return STALE;
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: [{ id: parsed.data.id, parent_id: parsed.data.parentId, values }] as Json });
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// Copies of rows with their body and its databases; values come from the database, and the new name (title) from the
// browser. `bodies`: bodies of the copies whose databases got new ids.
export async function copyRows(
  blockId: string,
  copies: { from: string; id: string; parentId: string | null; position: number; title?: string }[],
): Promise<{ ok: true; bodies: Record<string, DocBlock[]> } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = rowCopiesSchema.safeParse(copies);
  if (!id.success || !parsed.success) return { ok: false, message: SAVE_ERROR };
  const titleColumn = (await blockFields(supabase, id.data))?.find((p) => p.isTitle);
  if (!titleColumn) return { ok: false, message: SAVE_ERROR };

  // In batches of 200, because the id list goes into the request address
  const sources = new Map<string, { values: Json; body: Json; icon: string }>();
  for (let offset = 0; offset < parsed.data.length; offset += 200) {
    const { data, error } = await supabase
      .from("page_rows")
      .select("id, values, body, icon")
      .eq("block_id", id.data)
      .is("deleted_at", null)
      .in("id", parsed.data.slice(offset, offset + 200).map((copy) => copy.from));
    if (error) return { ok: false, message: SAVE_ERROR };
    for (const row of data ?? []) sources.set(row.id, row);
  }
  if (parsed.data.some((copy) => !sources.has(copy.from))) return MISSING_ROW;
  // One large row can be copied many times, and all copies are in memory at once
  const sizes = new Map([...sources].map(([from, source]) => [from, JSON.stringify(source).length]));
  if (parsed.data.reduce((sum, copy) => sum + sizes.get(copy.from)!, 0) > MAX_COPY_CHARS)
    return { ok: false, message: "Za dużo treści naraz. Skopiuj mniej wierszy." };
  // A database in the trash or deleted for good has no copy: its block stays in the body as in the original
  const inBody = [...sources.values()].flatMap((source) => [...docRefs(rowDoc(source.body))]);
  const { data: live, error: databasesError } = inBody.length ? await supabase.from("page_blocks").select("id").in("id", inBody).is("deleted_at", null) : { data: [], error: null };
  if (databasesError) return { ok: false, message: SAVE_ERROR };
  const bodies: Record<string, DocBlock[]> = {};
  const databases: { from: string; id: string; rowId: string }[] = [];
  const newRows = parsed.data.map((copy) => {
    const { values, body: rawBody, icon } = sources.get(copy.from)!;
    let body: Json = rawBody;
    const doc = structuredClone(rowDoc(rawBody));
    for (const b of eachBlock(doc)) {
      if (b.type !== "database" || !live?.some((d) => d.id === b.props?.ref)) continue;
      const id = crypto.randomUUID();
      databases.push({ from: b.props!.ref as string, id, rowId: copy.id });
      b.props!.ref = id;
      bodies[copy.id] = doc;
      body = doc as unknown as Json;
    }
    return { id: copy.id, parent_id: copy.parentId, position: copy.position, body, icon, values: { ...(values as Record<string, Json>), ...(copy.title !== undefined && { [titleColumn.id]: copy.title }) } };
  });
  const { data: block } = databases.length ? await supabase.from("page_blocks").select("page_id").eq("id", id.data).maybeSingle() : { data: null };
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: newRows as Json });
  if (error) return { ok: false, message: SAVE_ERROR };
  for (const b of databases) {
    const { error: copyError } = await supabase.rpc("clone_page_database", { p_from: b.from, p_id: b.id, p_page_id: block?.page_id ?? "", p_row_id: b.rowId });
    if (!copyError) continue;
    // All or nothing: the copied rows go away with the databases that were already created
    await supabase.rpc("purge_page_rows", { p_block_id: id.data, p_ids: newRows.map((r) => r.id), p_field_ids: [] });
    return limitResult(copyError) ?? { ok: false, message: SAVE_ERROR };
  }
  return { ok: true, bodies };
}

// Children go to the trash too
export async function deletePageRows(ids: string[]): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const parsedIds = rowIdsSchema.safeParse(ids);
  if (!parsedIds.success) return { ok: false, message: parsedIds.error.issues[0].message };
  const { error } = await supabase.rpc("delete_page_rows", { p_ids: parsedIds.data });
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// A parent returns with the children deleted together with it
export async function restorePageRows(ids: string[]): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const parsedIds = rowIdsSchema.safeParse(ids);
  if (!parsedIds.success) return { ok: false, message: parsedIds.error.issues[0].message };
  const { error } = await supabase.rpc("restore_page_rows", { p_ids: parsedIds.data });
  return error ? restoreError(error) : { ok: true };
}

// Undo of adding, copying and importing: rows and columns disappear for good, and existing columns lose the options
// from the import
export async function purgePageRows(blockId: string, rowIds: string[], fieldIds: string[] = [], options: Record<string, string[]> = {}): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const parsed = z
    .object({ blockId: idSchema, rowIds: z.array(idSchema).max(5000), fieldIds: z.array(idSchema).max(100), options: z.record(idSchema, z.array(z.string().max(64)).max(100)) })
    .safeParse({ blockId, rowIds, fieldIds, options });
  if (!parsed.success) return { ok: false, message: SAVE_ERROR };
  const d = parsed.data;
  const { error } = await supabase.rpc("purge_page_rows", { p_block_id: d.blockId, p_ids: d.rowIds, p_field_ids: d.fieldIds });
  if (error) return { ok: false, message: SAVE_ERROR };
  if (Object.keys(d.options).length === 0) return { ok: true };
  for (const p of (await blockFields(supabase, d.blockId)) ?? []) {
    if (!d.options[p.id]) continue;
    const config = { ...p.config, options: p.config.options?.filter((o) => !d.options[p.id].includes(o.id)) };
    const { error: optionsError } = await supabase.from("page_fields").update({ config: config as Json }).eq("id", p.id).eq("user_id", user.id);
    if (optionsError) return { ok: false, message: SAVE_ERROR };
  }
  return { ok: true };
}

// A save with an old version returns the code conflict. removed / restored: databases and subpages that left the body
// or returned to it (to the trash and back).
export async function saveRowBody(rowId: string, body: DocBlock[], version: number, removed: string[], restored: string[]): Promise<{ ok: true; version: number } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(rowId);
  const content = rowBodySchema.safeParse(body);
  const refs = z.tuple([refsSchema, refsSchema]).safeParse([removed, restored]);
  if (!id.success || !refs.success || !Number.isInteger(version)) return { ok: false, message: SAVE_ERROR };
  if (!content.success) return { ok: false, message: content.error.issues[0].message };
  const { data, error } = await supabase.rpc("save_row_body", {
    p_row_id: id.data,
    p_body: content.data as unknown as Json,
    p_version: version,
    p_removed: refs.data[0],
    p_restored: refs.data[1],
  });
  if (error?.message === "body_conflict") return { ok: false, message: BODY_CHANGED, code: "conflict" };
  if (error?.code === "P0002") return MISSING_ROW;
  if (error || typeof data !== "number") return limitResult(error) ?? { ok: false, message: SAVE_ERROR };
  return { ok: true, version: data };
}

// The column before the change: values (also of trashed rows) and table settings, null = the settings did not change
export type ColumnUndo = {
  field: Pick<PageField, "id" | "name" | "type" | "config" | "position">;
  values: Record<string, unknown>;
  settings: Record<string, unknown> | null;
};
const fieldRecord = ({ id, name, type, config, position }: PageField) => ({ id, name, type, config, position });

// A Status column sets its first option in every row at once
export async function addColumn(blockId: string, fieldId: string, draft: ColumnDraft, position: number): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const ids = z.object({ blockId: idSchema, fieldId: idSchema, position: z.number().int().min(0).max(100_000) }).safeParse({ blockId, fieldId, position });
  const d = columnDraftSchema.safeParse(draft);
  if (!ids.success) return { ok: false, message: SAVE_ERROR };
  if (!d.success) return { ok: false, message: d.error.issues[0].message };
  const field = fieldFromDraft(d.data, fieldId, position);
  const values: Record<string, CellValue> = {};
  const firstOption = field.type === "status" ? field.config.options?.[0]?.id : undefined;
  if (firstOption) {
    const rows = await blockValues(supabase, blockId);
    if (!rows) return { ok: false, message: SAVE_ERROR };
    for (const row of rows) values[row.id] = firstOption;
  }
  const { error } = await supabase.rpc("restore_field", { p_block_id: blockId, p_field: fieldRecord(field) as Json, p_values: values as Json, p_settings: null });
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

async function columnState(supabase: Client, blockId: string, fieldId: string) {
  if (!idSchema.safeParse(blockId).success || !idSchema.safeParse(fieldId).success) return { ok: false as const, message: SAVE_ERROR };
  const [fields, rows, { data: block }] = await Promise.all([
    blockFields(supabase, blockId),
    blockValues(supabase, blockId),
    supabase.from("page_blocks").select("content").eq("id", blockId).maybeSingle(),
  ]);
  if (!fields || !rows || !block) return { ok: false as const, message: SAVE_ERROR };
  const field = fields.find((p) => p.id === fieldId);
  if (!field) return { ok: false as const, message: "Tej kolumny już nie ma. Odśwież stronę.", code: "stale" as const };
  if (field.type === "secret") return { ok: false as const, message: SECRET_TYPE };
  const settings = ((block.content as Record<string, unknown> | null)?.settings ?? {}) as Record<string, unknown>;
  return { ok: true as const, field, fields, rows, settings };
}

// The name, type, settings and values change in one database command
export async function saveColumn(blockId: string, fieldId: string, draft: ColumnDraft): Promise<{ ok: true; undo: ColumnUndo } | Failure> {
  const { supabase } = await signedIn();
  const d = columnDraftSchema.safeParse(draft);
  if (!d.success) return { ok: false, message: d.error.issues[0].message };
  const state = await columnState(supabase, blockId, fieldId);
  if (!state.ok) return state;
  // An option added in another tab after the popover opened would disappear together with its values
  const { known, options } = d.data;
  if (known && state.field.config.options?.some((o) => !known.includes(o.id) && !options.some((x) => x.id === o.id))) return STALE;

  const plan = planColumnChange(state.field, d.data, state.rows);
  const before = readSettings(state.settings, state.fields);
  const changedSettings = settingsAfterChange(before, state.field, plan.field);
  const { error } = await supabase.rpc("restore_field", {
    p_block_id: blockId,
    p_field: fieldRecord(plan.field) as Json,
    p_values: plan.values as Json,
    p_settings: changedSettings && ({ ...state.settings, ...storedSettings(changedSettings) } as unknown as Json),
  });
  if (error) return { ok: false, message: SAVE_ERROR };
  const changed = state.rows.filter((row) => row.id in plan.values);
  return {
    ok: true,
    undo: { field: fieldRecord(state.field), values: Object.fromEntries(changed.map((row) => [row.id, row.values[fieldId] ?? null])), settings: changedSettings && state.settings },
  };
}

// undo holds the values of every row, also from the trash
export async function deleteColumn(blockId: string, fieldId: string): Promise<{ ok: true; undo: ColumnUndo } | Failure> {
  const { supabase } = await signedIn();
  const state = await columnState(supabase, blockId, fieldId);
  if (!state.ok) return state;
  if (state.field.isTitle) return { ok: false, message: "Kolumny z nazwą wiersza nie da się usunąć." };
  const { error } = await supabase.rpc("delete_field", { p_field_id: fieldId });
  if (error) return { ok: false, message: SAVE_ERROR };
  const filled = state.rows.filter((row) => fieldId in row.values);
  return { ok: true, undo: { field: fieldRecord(state.field), values: Object.fromEntries(filled.map((row) => [row.id, row.values[fieldId]])), settings: state.settings } };
}

// Undo of changing or deleting a column. shortcut: the column values travel through the browser, so a column with over
// 4 MB of text cannot be undone (action limit); keep them in the database when that happens
export async function restoreColumn(blockId: string, undo: ColumnUndo): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = columnUndoSchema.safeParse(undo);
  if (!id.success || !parsed.success) return { ok: false, message: SAVE_ERROR };
  const { field, values, settings } = parsed.data;
  const { error } = await supabase.rpc("restore_field", { p_block_id: id.data, p_field: field as Json, p_values: values, p_settings: settings as Json | null });
  return error ? { ok: false, message: SAVE_ERROR } : { ok: true };
}

// CSV import from a ready plan (importPlan): new columns, new options, rows. Cleans up after itself on an error.
export async function importRows(
  blockId: string,
  input: {
    fields: Omit<PageField, "isTitle">[];
    options: Record<string, FieldOption[]>;
    columns: string[];
    rows: { id: string; parentId: string | null; position: number; cells: unknown[] }[];
  },
): Promise<{ ok: true } | Failure> {
  const { supabase, user } = await signedIn();
  const id = idSchema.safeParse(blockId);
  const parsed = importSchema.safeParse(input);
  if (!id.success) return { ok: false, message: SAVE_ERROR };
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { fields, options, columns, rows } = parsed.data;

  const [current, { data: saved, error: rowsError }] = await Promise.all([
    blockFields(supabase, id.data),
    supabase.from("page_rows").select("id").eq("block_id", id.data).eq("id", rows[0].id),
  ]);
  if (!current || rowsError) return { ok: false, message: SAVE_ERROR };
  // Retry after a lost response: the rows go in last and all at once, so the first one means the whole import is there
  if (saved?.some((row) => row.id === rows[0].id)) return { ok: true };
  for (const p of current) options[p.id] &&= options[p.id].filter((o) => !p.config.options?.some((x) => x.id === o.id));
  const allFields: PageField[] = [
    ...current.map((p) => (options[p.id] ? { ...p, config: { ...p.config, options: [...(p.config.options ?? []), ...options[p.id]].slice(0, 100) } } : p)),
    ...fields.filter((f) => !current.some((p) => p.id === f.id)).map((f) => ({ ...f, isTitle: false })),
  ];
  const orderedFields = columns.flatMap((c) => allFields.find((p) => p.id === c && p.type !== "secret") ?? []);
  if (orderedFields.length !== columns.length) return STALE;
  const titleColumn = current.find((p) => p.isTitle);
  const records = rows.map((r) => {
    const values: Record<string, CellValue> = {};
    orderedFields.forEach((p, i) => {
      const v = normalizeValue(p, r.cells[i]);
      if (v !== null) values[p.id] = v;
    });
    if (titleColumn) values[titleColumn.id] ??= titleColumn.config.empty_label ?? UNTITLED;
    return { id: r.id, parent_id: r.parentId, position: r.position, values };
  });

  const toChange = current.filter((p) => options[p.id]);
  const rollBack = async (): Promise<Failure> => {
    if (fields.length) await supabase.rpc("purge_page_rows", { p_block_id: id.data, p_ids: [], p_field_ids: fields.map((f) => f.id) });
    for (const p of toChange) await supabase.from("page_fields").update({ config: p.config as Json }).eq("id", p.id).eq("user_id", user.id);
    return { ok: false, message: SAVE_ERROR };
  };
  if (fields.length) {
    const { error } = await supabase
      .from("page_fields")
      .upsert(
        fields.map((f) => ({ id: f.id, block_id: id.data, user_id: user.id, name: f.name, type: f.type, config: f.config as Json, position: f.position, is_title: false })),
        { onConflict: "id", ignoreDuplicates: true },
      );
    if (error) return { ok: false, message: SAVE_ERROR };
  }
  for (const p of toChange) {
    const config = allFields.find((x) => x.id === p.id)!.config;
    const { error } = await supabase.from("page_fields").update({ config: config as Json }).eq("id", p.id).eq("user_id", user.id);
    if (error) return rollBack();
  }
  const { error } = await supabase.rpc("insert_page_rows", { p_block_id: id.data, p_rows: records as Json });
  return error ? rollBack() : { ok: true };
}


export type TrashData = {
  // subpages: deleted together with the page (no entries of their own)
  pages: { id: string; title: string; subpages: number; deletedAt: string }[];
  databases: { id: string; title: string; pageTitle: string; rows: number; deletedAt: string }[];
  // children: deleted together with the row (no entries of their own); module: a module row (password, subscription)
  // instead of a regular database
  rows: { id: string; title: string; pageTitle: string; children: number; module?: string | null; deletedAt: string }[];
  learn: { kind: "book" | "course"; id: string; title: string; detail: string; deletedAt: string }[];
  // inside: entries that will go away with this one
  projects: { kind: "project" | "task"; id: string; title: string; detail: string; inside?: number; deletedAt: string }[];
  travel: { kind: "trip" | "point" | "booking"; id: string; title: string; detail: string; inside?: number; deletedAt: string }[];
  food: { kind: "recipe" | "product"; id: string; title: string; detail: string; deletedAt: string }[];
  habits: { id: string; title: string; inside: number; deletedAt: string }[];
  // start "YYYY-MM-DDTHH:MM:SS"; series: a recurring block
  blocks: { id: string; title: string; category: string; inside: number; start: string; durationMin: number; series: boolean; deletedAt: string }[];
  // amount is signed, in zloty; category: the expense category or the kind
  transactions: { id: string; title: string; amount: number; category: string; deletedAt: string }[];
};

// Newest first. Without the old Books and Projects pages and their rows: the new modules have the same data.
export async function loadTrash(): Promise<({ ok: true } & TrashData) | Failure> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const [pagesRes, databasesRes, rowsRes, booksRes, coursesRes, projectsRes, tasksRes, recipesRes, productsRes, tripsRes, pointsRes, bookingsRes, snapshotsRes, transactionsRes] = await Promise.all([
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
    // Tasks of a deleted project return with it, and ones deleted on their own show up after it is restored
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
    // Habits and blocks sit in the trash as a snapshot (trash_items); a block needs only its time
    supabase
      .from("trash_items")
      .select("id, kind, title, detail, inside, deleted_at, start:payload->block->>start_local, duration:payload->block->>duration_min, recurrence:payload->block->recurrence")
      .eq("user_id", user.id)
      .order("deleted_at", { ascending: false })
      .limit(500),
    // Without renewals (a deleted one must not be erased, because the sync would save it again)
    supabase
      .from("money_transactions")
      .select("id, kind, description, amount, deleted_at, money_categories(name), trips(deleted_at), trip_bookings(deleted_at)")
      .eq("user_id", user.id)
      .not("deleted_at", "is", null)
      .is("renewal_date", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
  ]);
  if (pagesRes.error || databasesRes.error || rowsRes.error || booksRes.error || coursesRes.error) return { ok: false, message: SAVE_ERROR };
  // An error in the other modules hides only their entries
  for (const res of [projectsRes, tasksRes]) if (res.error) console.error("Kosz: nie udało się wczytać Projektów", res.error);
  for (const res of [recipesRes, productsRes]) if (res.error) console.error("Kosz: nie udało się wczytać Odżywiania", res.error);
  for (const res of [tripsRes, pointsRes, bookingsRes]) if (res.error) console.error("Kosz: nie udało się wczytać Podróży", res.error);
  if (snapshotsRes.error) console.error("Kosz: nie udało się wczytać nawyków i bloków", snapshotsRes.error);
  if (transactionsRes.error) console.error("Kosz: nie udało się wczytać transakcji", transactionsRes.error);
  const snapshots = (snapshotsRes.data ?? []) as unknown as {
    id: string; kind: string; title: string; detail: string; inside: number; deleted_at: string; start: string | null; duration: string | null; recurrence: unknown;
  }[];

  // A subpage deleted with its parent (the same deleted_at) has no entry of its own and is counted at the top one
  const deleted = (pagesRes.data ?? []).filter((s) => !MOVED_PAGES[s.template_key ?? ""]);
  // A subpage from the body of a deleted row returns with that row, so it has no entry either. The same goes for a
  // subpage in a row of a deleted database: the row itself is live then. shortcut: the first 200 such subpages, because
  // the ids go into the request address; the rest get their own entry in the trash
  const rowIds = deleted.flatMap((s) => s.row_id ?? []).slice(0, 200);
  const { data: parentRows } = rowIds.length ? await supabase.from("page_rows").select("id, page_blocks!inner(deleted_at)").eq("user_id", user.id).in("id", rowIds) : { data: [] };
  const returnsWithRow = (s: (typeof deleted)[number]) =>
    rowsRes.data.some((w) => w.id === s.row_id && w.deleted_at === s.deleted_at) || !!parentRows?.some((w) => w.id === s.row_id && w.page_blocks.deleted_at === s.deleted_at);
  const subpageCounts = new Map<string, number>();
  const topLevel = deleted.filter((s) => {
    let top = s;
    for (;;) {
      const parent = deleted.find((n) => n.id === top.parent_id && n.deleted_at === s.deleted_at);
      if (!parent) break;
      top = parent;
    }
    if (top !== s) subpageCounts.set(top.id, (subpageCounts.get(top.id) ?? 0) + 1);
    return top === s && !returnsWithRow(s);
  });

  return {
    ok: true,
    pages: topLevel.map((s) => ({ id: s.id, title: s.title, subpages: subpageCounts.get(s.id) ?? 0, deletedAt: s.deleted_at ?? "" })),
    databases: (databasesRes.data ?? []).map((database) => ({ id: database.id, title: database.title ?? "", pageTitle: database.page_title, rows: database.rows, deletedAt: database.deleted_at })),
    rows: (rowsRes.data ?? []).map((r) => ({ id: r.id, title: r.title?.trim() ? r.title : "Bez nazwy", pageTitle: r.page_title, children: r.children, module: r.module, deletedAt: r.deleted_at })),
    learn: [
      ...(booksRes.data ?? []).map((b) => ({
        kind: "book" as const,
        id: b.id,
        title: b.title,
        detail: ["Książka", b.author, b.status === "drop" ? "porzucona" : ""].filter(Boolean).join(" · "),
        deletedAt: b.deleted_at ?? "",
      })),
      ...(coursesRes.data ?? []).map((c) => ({
        kind: "course" as const,
        id: c.id,
        title: c.title,
        detail: `Kurs · ${c.platform}`,
        deletedAt: c.deleted_at ?? "",
      })),
    ],
    projects: [
      ...(projectsRes.data ?? []).map((p) => ({
        kind: "project" as const,
        id: p.id,
        title: p.title,
        detail: `Projekt · ${p.project_areas.name}`,
        inside: p.project_tasks?.[0]?.count ?? 0,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(tasksRes.data ?? []).map((t) => ({
        kind: "task" as const,
        id: t.id,
        title: t.title,
        detail: `Zadanie · Projekt · ${t.projects.title}`,
        deletedAt: t.deleted_at ?? "",
      })),
    ],
    travel: [
      ...(tripsRes.data ?? []).map((t) => ({
        kind: "trip" as const,
        id: t.id,
        title: t.title,
        detail: `Wyjazd · ${rangeText(t.start_date, t.end_date, true)}`,
        inside: (t.trip_points?.[0]?.count ?? 0) + (t.trip_bookings?.[0]?.count ?? 0),
        deletedAt: t.deleted_at ?? "",
      })),
      ...(pointsRes.data ?? []).map((p) => ({
        kind: "point" as const,
        id: p.id,
        title: p.title,
        detail: `Punkt planu · Podróż · ${p.trips.title}, dzień ${p.day}`,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(bookingsRes.data ?? []).map((r) => ({
        kind: "booking" as const,
        id: r.id,
        title: r.title,
        detail: ["Rezerwacja", "Podróż", r.trips.title, r.code].filter(Boolean).join(" · "),
        deletedAt: r.deleted_at ?? "",
      })),
    ],
    food: [
      ...(recipesRes.data ?? []).map((p) => ({
        kind: "recipe" as const,
        id: p.id,
        title: p.name,
        detail: `Przepis · ${p.time_min} min · ${plPlural(p.servings, "porcja", "porcje", "porcji")}`,
        deletedAt: p.deleted_at ?? "",
      })),
      ...(productsRes.data ?? []).map((p) => ({
        kind: "product" as const,
        id: p.id,
        title: p.name,
        detail: `Produkt · ${Math.round(p.kcal)} kcal na 100 ${p.unit}`,
        deletedAt: p.deleted_at ?? "",
      })),
    ],
    habits: snapshots.filter((m) => m.kind === "habit").map((m) => ({ id: m.id, title: m.title, inside: m.inside, deletedAt: m.deleted_at })),
    blocks: snapshots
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
    // A payment deleted with a trip or booking returns with it, so it has no entry of its own
    transactions: (transactionsRes.data ?? [])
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
