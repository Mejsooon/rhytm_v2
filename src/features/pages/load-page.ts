// Strona z dokumentem, bazami danych (kolumny i wiersze) i podstronami. Tak samo treść wiersza: jego bazy i podstrony.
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
  // Pusty = bez tytułu
  title: string;
  // Nowa baza, która pyta „Od czego zacząć?” (r. 15)
  fresh: boolean;
  // content.settings tak, jak leży w bazie; czyta readSettings
  settings: unknown;
  fields: PageField[];
  rows: PageRow[];
};

export type SubpageInfo = { id: string; title: string; icon: string; color: string };

export type LoadedPage = {
  page: {
    id: string;
    title: string;
    // Zapis z icons.ts
    icon: string;
    // Kolor strony sprzed 16.12: tylko dla ikon zapisanych bez koloru
    color: string;
    favorite: boolean;
    // Numer okładki 1–5
    cover: number | null;
    narrow: boolean;
    parent: { id: string; title: string } | null;
    // Wiersz nadrzędnej strony, w którego treści jest ta podstrona
    rowId: string | null;
  };
  doc: DocBlock[];
  version: number;
  databases: LoadedDatabase[];
  // Żywe strony, do których prowadzą bloki „Strona”
  subpages: SubpageInfo[];
  today: IsoDate;
};

type Klient = Awaited<ReturnType<typeof createClient>>;
const PACZKA = 1000;

// Adres modułu: dla strony systemowej (Hasła, Subskrypcje) i dla dawnej strony Książek albo Projektów, także ukrytej i w Koszu;
// null dla każdej innej
export async function movedPageHref(id: string): Promise<string | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("pages").select("template_key, is_system").eq("id", id).maybeSingle();
  if (data?.is_system) return data.template_key === "subscriptions" ? "/pieniadze/subskrypcje" : "/hasla";
  return MOVED_PAGES[data?.template_key ?? ""] ?? null;
}

// Żywe bazy strony (rowId null) albo treści jednego wiersza, po kolei. null = błąd odczytu.
async function loadDatabases(supabase: Klient, pageId: string, rowId: string | null): Promise<LoadedDatabase[] | null> {
  const zapytanie = supabase.from("page_blocks").select("id, content").eq("page_id", pageId).eq("type", "table").is("deleted_at", null).order("position").order("created_at");
  const { data: bloki, error } = await (rowId ? zapytanie.eq("row_id", rowId) : zapytanie.is("row_id", null));
  if (error) return null;
  if (!bloki.length) return [];
  const ids = bloki.map((b) => b.id);

  const pola = new Map<string, PageField[]>(ids.map((id) => [id, []]));
  const wiersze = new Map<string, PageRow[]>(ids.map((id) => [id, []]));
  const { data: kolumny, error: bladPol } = await supabase.from("page_fields").select("id, block_id, name, type, config, position, is_title").in("block_id", ids).order("position");
  if (bladPol) return null;
  for (const p of kolumny) {
    pola.get(p.block_id)!.push({ id: p.id, name: p.name, type: p.type as FieldType, config: p.config as FieldConfig, position: p.position, isTitle: p.is_title });
  }
  // Paczkami, bo PostgREST domyślnie tnie wynik do 1000
  for (let od = 0; ; od += PACZKA) {
    const { data, error: bladWierszy } = await supabase
      .from("page_rows")
      .select("id, block_id, values, position, deleted_at, updated_at, parent_id, body, body_version, icon")
      .in("block_id", ids)
      .is("deleted_at", null)
      .order("position")
      .order("id")
      .range(od, od + PACZKA - 1);
    if (bladWierszy) return null;
    for (const w of data) {
      wiersze.get(w.block_id)!.push({
        id: w.id,
        values: (w.values ?? {}) as Record<string, unknown>,
        position: w.position,
        deletedAt: w.deleted_at,
        updatedAt: w.updated_at,
        parentId: w.parent_id,
        body: rowDoc(w.body),
        bodyVersion: w.body_version,
        icon: w.icon,
      });
    }
    if (data.length < PACZKA) break;
  }

  return bloki.map((b) => {
    const content = (b.content ?? {}) as { title?: unknown; fresh?: unknown; settings?: unknown };
    return { id: b.id, title: typeof content.title === "string" ? content.title : "", fresh: content.fresh === true, settings: content.settings, fields: pola.get(b.id)!, rows: wiersze.get(b.id)! };
  });
}

// null dla cudzej, usuniętej, systemowej albo nieistniejącej strony
export async function loadPage(id: string): Promise<LoadedPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [stronaRes, profilRes, databases, podstronyRes] = await Promise.all([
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
  const strona = stronaRes.data;
  if (stronaRes.error || !strona || !databases || podstronyRes.error) return null;
  const strony = podstronyRes.data;
  const wlasne = strony.filter((s) => s.parent_id === id && s.row_id === null);
  const nadrzedna = strony.find((s) => s.id === strona.parent_id);

  return {
    page: {
      id: strona.id,
      title: strona.title,
      icon: strona.icon,
      color: strona.color,
      favorite: strona.favorite,
      cover: strona.cover,
      narrow: strona.narrow,
      parent: nadrzedna ? { id: nadrzedna.id, title: nadrzedna.title } : null,
      rowId: strona.row_id,
    },
    doc: pageDoc(strona.body, strona.description, databases.map((d) => d.id), wlasne.map((s) => s.id)),
    version: strona.body_version,
    databases,
    subpages: strony.map(({ id: ids, title, icon, color }) => ({ id: ids, title, icon, color })),
    today: todayIso(safeTimezone(profilRes.data?.timezone)),
  };
}

// Droga do wiersza z ?wiersz=: wiersze, w których leży jego baza, od zewnętrznego. [] = nie ma go na tej stronie.
export async function rowPath(pageId: string, rowId: string): Promise<{ databaseId: string; rowId: string }[]> {
  const supabase = await createClient();
  const droga: { databaseId: string; rowId: string }[] = [];
  let szukany: string | null = rowId;
  while (szukany && droga.length < 20) {
    if (!idSchema.safeParse(szukany).success) return [];
    const { data } = await supabase
      .from("page_rows")
      .select("block_id, page_blocks!inner(page_id, row_id, deleted_at)")
      .eq("id", szukany)
      .is("deleted_at", null)
      .maybeSingle();
    const blok = data?.page_blocks as { page_id: string; row_id: string | null; deleted_at: string | null } | undefined;
    if (!data || !blok || blok.deleted_at || blok.page_id !== pageId) return [];
    droga.unshift({ databaseId: data.block_id, rowId: szukany });
    szukany = blok.row_id;
  }
  return droga;
}

// Bazy i własne podstrony z treści wiersza; czytane przy otwarciu wiersza. null = błąd albo nie ma wiersza.
export async function loadRowContent(rowId: string): Promise<{ databases: LoadedDatabase[]; pages: string[] } | null> {
  if (!idSchema.safeParse(rowId).success) return null;
  const supabase = await createClient();
  const { data: wiersz } = await supabase.from("page_rows").select("page_blocks!inner(page_id)").eq("id", rowId).maybeSingle();
  if (!wiersz) return null;
  const [databases, strony] = await Promise.all([
    loadDatabases(supabase, wiersz.page_blocks.page_id, rowId),
    supabase.from("pages").select("id").eq("row_id", rowId).is("deleted_at", null).order("created_at"),
  ]);
  return databases && !strony.error ? { databases, pages: strony.data.map((s) => s.id) } : null;
}
