import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { MOVED_PAGES } from "@/features/pages/catalog";
import { eachBlock, docText, IMG, pageDoc, type DocBlock } from "@/features/pages/doc-model";
import { parseIcon } from "@/features/pages/icons";
import { loadPage, loadRowContent, type LoadedDatabase } from "@/features/pages/load-page";
import { loadPages } from "@/features/pages/load-pages";
import { loadPlan } from "@/features/plan/load-plan";
import type { Database } from "@/types/database";
import type { PhotoType, PhoneFiles, PhonePage, PhonePages, PhonePageView, PhoneRowContent } from "./contract";

type Db = SupabaseClient<Database>;
const BATCH = 1000;
// shortcut: the search on the phone knows this many rows of the whole account, enough until someone imports more
const MOST_ROWS = 5000;
const TEXT_LENGTH = 2000;
const SIGNED_SECONDS = 3600;

// The files are private, so each gets an address for an hour
async function sign(supabase: Db, bucket: "page-images" | "page-icons", paths: string[]): Promise<[string, string][]> {
  const wanted = [...new Set(paths)];
  if (!wanted.length) return [];
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(wanted, SIGNED_SECONDS);
  // The page works without its pictures
  if (error) return [];
  return data.flatMap(({ path, signedUrl }) => (path && signedUrl ? [[path, signedUrl] as [string, string]] : []));
}

async function filesOf(supabase: Db, docs: DocBlock[][], icons: string[]): Promise<PhoneFiles> {
  const images: string[] = [];
  const all = [...icons];
  for (const doc of docs) {
    for (const { type, props } of eachBlock(doc)) {
      if (type === "image" && typeof props?.url === "string" && props.url.startsWith(IMG)) images.push(props.url.slice(IMG.length));
      if (type === "callout" && typeof props?.icon === "string") all.push(props.icon);
    }
  }
  const own = all.flatMap((icon) => {
    const parsed = parseIcon(icon);
    return parsed?.kind === "own" ? [parsed.path] : [];
  });
  return Object.fromEntries((await Promise.all([sign(supabase, "page-images", images), sign(supabase, "page-icons", own)])).flat());
}

export async function loadPhoneIcons(supabase: Db, userId: string): Promise<{ path: string; url: string }[]> {
  // shortcut: the 200 newest icons, as on the web
  const { data, error } = await supabase.storage.from("page-icons").list(userId, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new Error(error.message);
  const signed = await sign(supabase, "page-icons", data.filter(({ name }) => name.endsWith(".png")).map(({ name }) => `${userId}/${name}`));
  return signed.map(([path, url]) => ({ path, url }));
}

const PHOTO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" } as const;
export const PHOTO_TYPE = z.enum(Object.keys(PHOTO_TYPES) as [PhotoType]);
const NO_PHOTO = { ok: false as const, message: "Nie udało się wgrać zdjęcia. Spróbuj ponownie." };
// A photo is larger than what a function may get, so the phone sends it straight to this address. The storage checks
// its size and type.
export async function photoPlace(supabase: Db, userId: string, type: PhotoType): Promise<{ ok: true; path: string; address: string } | { ok: false; message: string }> {
  const path = `${userId}/${crypto.randomUUID()}.${PHOTO_TYPES[type]}`;
  const { data, error } = await supabase.storage.from("page-images").createSignedUploadUrl(path);
  return error ? NO_PHOTO : { ok: true, path, address: data.signedUrl };
}
export async function photoUrl(supabase: Db, path: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const [signed] = await sign(supabase, "page-images", [path]);
  return signed ? { ok: true, url: signed[1] } : NO_PHOTO;
}

const rowsOf = (databases: LoadedDatabase[]) => databases.flatMap(({ rows }) => rows);

async function loadRowNames(supabase: Db, userId: string): Promise<Map<string, string[]>> {
  const names = new Map<string, string[]>();
  const { data: fields, error } = await supabase
    .from("page_fields")
    .select("id, block_id, page_blocks!inner(page_id, deleted_at, pages!inner(is_system, deleted_at))")
    .eq("user_id", userId)
    .eq("is_title", true)
    .is("page_blocks.deleted_at", null)
    .is("page_blocks.pages.deleted_at", null)
    .eq("page_blocks.pages.is_system", false);
  if (error) throw new Error(error.message);
  const byBlock = new Map(fields.map((field) => [field.block_id, field]));
  if (!byBlock.size) return names;
  for (let offset = 0; offset < MOST_ROWS; offset += BATCH) {
    const { data, error: rowsError } = await supabase
      .from("page_rows")
      .select("block_id, values")
      .in("block_id", [...byBlock.keys()])
      .is("deleted_at", null)
      .order("id")
      .range(offset, offset + BATCH - 1);
    if (rowsError) throw new Error(rowsError.message);
    for (const { block_id, values } of data) {
      const field = byBlock.get(block_id)!;
      const name = (values as Record<string, unknown> | null)?.[field.id];
      if (typeof name !== "string" || !name.trim()) continue;
      const pageId = field.page_blocks.page_id;
      names.set(pageId, [...(names.get(pageId) ?? []), name]);
    }
    if (data.length < BATCH) break;
  }
  return names;
}

// Subpages are here too, for the search
export async function loadPhonePages(supabase: Db, userId: string): Promise<PhonePages> {
  // It also creates the pages picked in onboarding, so it goes first
  const top = await loadPages();
  const [found, names, plan = null] = await Promise.all([
    supabase
      .from("pages")
      .select("id, title, icon, color, favorite, description, body, template_key, page_blocks(id, page_rows(count))")
      .eq("user_id", userId)
      .eq("is_system", false)
      .is("deleted_at", null)
      .eq("page_blocks.type", "table")
      .is("page_blocks.deleted_at", null)
      .is("page_blocks.page_rows.deleted_at", null)
      .is("page_blocks.page_rows.parent_id", null)
      .order("position"),
    loadRowNames(supabase, userId),
    loadPlan(supabase, userId),
  ]);
  if (found.error) throw new Error(found.error.message);
  const own = found.data.filter(({ template_key }) => !MOVED_PAGES[template_key ?? ""]);
  const topIds = new Set(top.map(({ id }) => id));
  const pages = own.map(({ id, title, icon, color, favorite, description, body, page_blocks }): PhonePage => {
    const doc = pageDoc(body, description, [], []);
    return {
      id,
      title,
      icon,
      color,
      favorite,
      isTop: topIds.has(id),
      databases: page_blocks.length,
      rows: page_blocks.reduce((sum, block) => sum + block.page_rows.reduce((n, { count }) => n + count, 0), 0),
      tasks: [...eachBlock(doc)].filter(({ type, props }) => type === "checkListItem" && props?.checked !== true).length,
      text: docText(doc, TEXT_LENGTH),
      names: names.get(id) ?? [],
    };
  });
  return { pages, databases: pages.reduce((sum, page) => sum + page.databases, 0), plan, files: await filesOf(supabase, [], pages.map(({ icon }) => icon)) };
}

export async function loadPhonePage(supabase: Db, id: string): Promise<PhonePageView | null> {
  const loaded = await loadPage(id);
  if (!loaded) {
    // loadPage() says the same about an error, and the phone would replace its good copy with "missing"
    const { data, error } = await supabase.from("pages").select("id").eq("id", id).eq("is_system", false).is("deleted_at", null).maybeSingle();
    if (error || data) throw new Error("Page not read");
    return null;
  }
  const rows = rowsOf(loaded.databases);
  return { ...loaded, files: await filesOf(supabase, [loaded.doc, ...rows.map(({ body }) => body)], [loaded.page.icon, ...loaded.subpages.map(({ icon }) => icon), ...rows.map(({ icon }) => icon)]) };
}

export async function loadPhoneRow(supabase: Db, rowId: string): Promise<PhoneRowContent | null> {
  const content = await loadRowContent(rowId);
  if (!content) {
    const { data, error } = await supabase.from("page_rows").select("id").eq("id", rowId).maybeSingle();
    if (error || data) throw new Error("Row not read");
    return null;
  }
  const rows = rowsOf(content.databases);
  return { ...content, files: await filesOf(supabase, rows.map(({ body }) => body), rows.map(({ icon }) => icon)) };
}
