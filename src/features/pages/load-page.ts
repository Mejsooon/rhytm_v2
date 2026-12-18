import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { MOVED_PAGES } from "./catalog";
import { pageDoc, rowDoc, type DocBlock } from "./doc-model";
import type { FieldConfig, FieldType, PageField } from "./fields";
import { idSchema } from "./schemas";
import type { PageRow } from "./table-model";

export type LoadedDatabase = {
  id: string;
  title: string;
  fresh: boolean;
  // content.settings as stored; read by readSettings
  settings: unknown;
  fields: PageField[];
  rows: PageRow[];
};

export type SubpageInfo = { id: string; title: string; icon: string; color: string };

export type LoadedPage = {
  page: {
    id: string;
    title: string;
    icon: string;
    // The page color from before 16.12.2026: only for icons stored without a color
    color: string;
    favorite: boolean;
    // Cover number 1–5
    cover: number | null;
    narrow: boolean;
    parent: { id: string; title: string } | null;
    // The row of the parent page whose body holds this subpage
    rowId: string | null;
  };
  doc: DocBlock[];
  version: number;
  databases: LoadedDatabase[];
  // Live pages that page blocks lead to
  subpages: SubpageInfo[];
  today: IsoDate;
};

type Client = Awaited<ReturnType<typeof createClient>>;
const BATCH = 1000;

// The module address: for a system page (Passwords, Subscriptions) and for an old Books or Projects page, also a hidden
// or trashed one; null for any other
export async function movedPageHref(id: string): Promise<string | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("pages").select("template_key, is_system").eq("id", id).maybeSingle();
  if (data?.is_system) return data.template_key === "subscriptions" ? "/pieniadze/subskrypcje" : "/hasla";
  return MOVED_PAGES[data?.template_key ?? ""] ?? null;
}

// Live databases of the page (rowId null) or of one row body, in order. null = a read error.
async function loadDatabases(supabase: Client, pageId: string, rowId: string | null): Promise<LoadedDatabase[] | null> {
  const query = supabase.from("page_blocks").select("id, content").eq("page_id", pageId).eq("type", "table").is("deleted_at", null).order("position").order("created_at");
  const { data: blocks, error } = await (rowId ? query.eq("row_id", rowId) : query.is("row_id", null));
  if (error) return null;
  if (!blocks.length) return [];
  const ids = blocks.map((b) => b.id);

  const fields = new Map<string, PageField[]>(ids.map((id) => [id, []]));
  const rowsByBlock = new Map<string, PageRow[]>(ids.map((id) => [id, []]));
  const { data: columns, error: fieldsError } = await supabase.from("page_fields").select("id, block_id, name, type, config, position, is_title").in("block_id", ids).order("position");
  if (fieldsError) return null;
  for (const p of columns) {
    fields.get(p.block_id)!.push({ id: p.id, name: p.name, type: p.type as FieldType, config: p.config as FieldConfig, position: p.position, isTitle: p.is_title });
  }
  // In batches, because PostgREST cuts a result to 1000 by default
  for (let offset = 0; ; offset += BATCH) {
    const { data, error: rowsError } = await supabase
      .from("page_rows")
      .select("id, block_id, values, position, deleted_at, updated_at, parent_id, body, body_version, icon")
      .in("block_id", ids)
      .is("deleted_at", null)
      .order("position")
      .order("id")
      .range(offset, offset + BATCH - 1);
    if (rowsError) return null;
    for (const row of data) {
      rowsByBlock.get(row.block_id)!.push({
        id: row.id,
        values: (row.values ?? {}) as Record<string, unknown>,
        position: row.position,
        deletedAt: row.deleted_at,
        updatedAt: row.updated_at,
        parentId: row.parent_id,
        body: rowDoc(row.body),
        bodyVersion: row.body_version,
        icon: row.icon,
      });
    }
    if (data.length < BATCH) break;
  }

  return blocks.map((b) => {
    const content = (b.content ?? {}) as { title?: unknown; fresh?: unknown; settings?: unknown };
    return { id: b.id, title: typeof content.title === "string" ? content.title : "", fresh: content.fresh === true, settings: content.settings, fields: fields.get(b.id)!, rows: rowsByBlock.get(b.id)! };
  });
}

// null for a foreign, deleted, system or missing page
export async function loadPage(id: string): Promise<LoadedPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [pageRes, profileRes, databases, subpagesRes] = await Promise.all([
    supabase
      .from("pages")
      .select("id, title, icon, favorite, color, description, cover, narrow, body, body_version, parent_id, row_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("is_system", false)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle(),
    loadDatabases(supabase, id, null),
    supabase.from("pages").select("id, title, icon, color, parent_id, row_id, deleted_at").eq("user_id", user.id).eq("is_system", false).is("deleted_at", null).order("created_at"),
  ]);
  const page = pageRes.data;
  if (pageRes.error || !page || !databases || subpagesRes.error) return null;
  const pages = subpagesRes.data;
  const ownPages = pages.filter((s) => s.parent_id === id && s.row_id === null);
  const parentPage = pages.find((s) => s.id === page.parent_id);

  return {
    page: {
      id: page.id,
      title: page.title,
      icon: page.icon,
      color: page.color,
      favorite: page.favorite,
      cover: page.cover,
      narrow: page.narrow,
      parent: parentPage ? { id: parentPage.id, title: parentPage.title } : null,
      rowId: page.row_id,
    },
    doc: pageDoc(page.body, page.description, databases.map((d) => d.id), ownPages.map((s) => s.id)),
    version: page.body_version,
    databases,
    subpages: pages.map(({ id: subpageId, title, icon, color }) => ({ id: subpageId, title, icon, color })),
    today: todayIso(safeTimezone(profileRes.data?.timezone)),
  };
}

// The path to the row from the `?wiersz=` address: the rows whose bodies hold its database, outermost first. [] = it is not on this
// page.
export async function rowPath(pageId: string, rowId: string): Promise<{ databaseId: string; rowId: string }[]> {
  const supabase = await createClient();
  const path: { databaseId: string; rowId: string }[] = [];
  let wanted: string | null = rowId;
  while (wanted && path.length < 20) {
    if (!idSchema.safeParse(wanted).success) return [];
    const { data } = await supabase
      .from("page_rows")
      .select("block_id, page_blocks!inner(page_id, row_id, deleted_at)")
      .eq("id", wanted)
      .is("deleted_at", null)
      .maybeSingle();
    const block = data?.page_blocks as { page_id: string; row_id: string | null; deleted_at: string | null } | undefined;
    if (!data || !block || block.deleted_at || block.page_id !== pageId) return [];
    path.unshift({ databaseId: data.block_id, rowId: wanted });
    wanted = block.row_id;
  }
  return path;
}

// Read when the row is opened. null = an error or no such row.
export async function loadRowContent(rowId: string): Promise<{ databases: LoadedDatabase[]; pages: string[] } | null> {
  if (!idSchema.safeParse(rowId).success) return null;
  const supabase = await createClient();
  const { data: row } = await supabase.from("page_rows").select("page_blocks!inner(page_id)").eq("id", rowId).maybeSingle();
  if (!row) return null;
  const [databases, pages] = await Promise.all([
    loadDatabases(supabase, row.page_blocks.page_id, rowId),
    supabase.from("pages").select("id").eq("row_id", rowId).is("deleted_at", null).order("created_at"),
  ]);
  return databases && !pages.error ? { databases, pages: pages.data.map((s) => s.id) } : null;
}
