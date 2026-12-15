// Jedna strona z blokami, polami i wierszami (edytor, strona-tabela).
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { FieldConfig, FieldType, PageField } from "./fields";
import type { PageSummary } from "./load-pages";
import { idSchema } from "./schemas";
import type { PageRow, RowBlock } from "./table-model";
import { MOVED_PAGES } from "./catalog";
import { TEMPLATE_KEYS, type TemplateKey } from "./templates";

export type BlockType = "text" | "heading" | "todo" | "divider" | "table";

export type LoadedBlock = {
  id: string;
  type: BlockType;
  position: number;
  content: Record<string, unknown>;
  fields: PageField[];
  rows: PageRow[];
};

export type LoadedPage = {
  page: PageSummary & { createdAt: string; isSystem: boolean; color: string; description: string };
  blocks: LoadedBlock[];
  today: IsoDate;
  // Strefa z profilu (po safeTimezone), z której wyliczono `today`
  timezone: string;
  currency: string;
};

const ROZMIAR_STRONY = 1000;

// Adres nowego modułu dla dawnej strony Książek albo Projektów, także ukrytej i w Koszu; null dla każdej innej
export async function movedPageHref(id: string): Promise<string | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("pages").select("template_key").eq("id", id).maybeSingle();
  return MOVED_PAGES[data?.template_key ?? ""] ?? null;
}

// null dla cudzej, usuniętej albo nieistniejącej strony
export async function loadPage(id: string): Promise<LoadedPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [stronaRes, profilRes, blokiRes] = await Promise.all([
    supabase
      .from("pages")
      .select("id, title, icon, favorite, hidden, template_key, position, created_at, is_system, color, description")
      .eq("id", id)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("timezone, currency")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("page_blocks")
      .select("id, type, position, content")
      .eq("page_id", id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
  ]);
  if (stronaRes.error || !stronaRes.data) return null;
  if (blokiRes.error) return null;
  const strona = stronaRes.data;
  const bloki = blokiRes.data ?? [];
  const idBlokow = bloki.map((b) => b.id);

  const polaWgBloku = new Map<string, PageField[]>();
  const wierszeWgBloku = new Map<string, PageRow[]>();
  if (idBlokow.length > 0) {
    const { data: pola, error: bladPol } = await supabase
      .from("page_fields")
      .select("id, block_id, name, type, config, position, is_title")
      .in("block_id", idBlokow)
      .order("position", { ascending: true });
    if (bladPol) return null;
    for (const p of pola ?? []) {
      const lista = polaWgBloku.get(p.block_id) ?? [];
      lista.push({
        id: p.id,
        name: p.name,
        type: p.type as FieldType,
        config: p.config as FieldConfig,
        position: p.position,
        isTitle: p.is_title,
      });
      polaWgBloku.set(p.block_id, lista);
    }

    // Wiersze stronami, bo PostgREST domyślnie tnie wynik do 1000
    for (let od = 0; ; od += ROZMIAR_STRONY) {
      const { data: wiersze, error: bladWierszy } = await supabase
        .from("page_rows")
        .select("id, block_id, values, position, deleted_at, updated_at, parent_id, body, body_version")
        .in("block_id", idBlokow)
        .is("deleted_at", null)
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(od, od + ROZMIAR_STRONY - 1);
      if (bladWierszy) return null;
      for (const w of wiersze ?? []) {
        const lista = wierszeWgBloku.get(w.block_id) ?? [];
        lista.push({
          id: w.id,
          values: (w.values ?? {}) as Record<string, unknown>,
          position: w.position,
          deletedAt: w.deleted_at,
          updatedAt: w.updated_at,
          parentId: w.parent_id,
          body: (w.body ?? []) as RowBlock[],
          bodyVersion: w.body_version,
        });
        wierszeWgBloku.set(w.block_id, lista);
      }
      if ((wiersze ?? []).length < ROZMIAR_STRONY) break;
    }
  }

  const blocks: LoadedBlock[] = bloki.map((b) => ({
    id: b.id,
    type: b.type as BlockType,
    position: b.position,
    content: (b.content ?? {}) as Record<string, unknown>,
    fields: polaWgBloku.get(b.id) ?? [],
    rows: wierszeWgBloku.get(b.id) ?? [],
  }));

  const timezone = safeTimezone(profilRes.data?.timezone);
  return {
    page: {
      id: strona.id,
      title: strona.title,
      icon: strona.icon,
      favorite: strona.favorite,
      hidden: strona.hidden,
      templateKey: (TEMPLATE_KEYS as readonly string[]).includes(strona.template_key ?? "")
        ? (strona.template_key as TemplateKey)
        : null,
      position: strona.position,
      rowCount: blocks
        .filter((b) => b.type === "table")
        .reduce((n, b) => n + b.rows.filter((r) => r.parentId === null).length, 0),
      createdAt: strona.created_at ?? "",
      isSystem: strona.is_system === true,
      color: strona.color,
      description: strona.description,
    },
    blocks,
    today: todayIso(timezone),
    timezone,
    currency: profilRes.data?.currency || "PLN",
  };
}
