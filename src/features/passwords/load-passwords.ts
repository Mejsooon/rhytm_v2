// Data of the passwords module: the user's system page (created on the first visit) with a table block.
import { todayIso } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldConfig, type PageField } from "@/features/pages/fields";
import { isSecretValue, type SecretValue } from "@/features/vault/crypto";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { effectiveCategory, type Category, type Entry, type FieldIds, type PasswordsData } from "./model";

const PAGE_SIZE = 1000;
// Eight fixed columns: name and type, as in ensure_passwords_page
const COLUMNS = [
  ["service", "Serwis", "text"],
  ["login", "Login", "text"],
  ["password", "Hasło", "secret"],
  ["url", "URL", "url"],
  ["category", "Kategoria", "select"],
  ["note", "Notatka", "secret"],
  ["changed", "Zmienione", "date"],
  ["tfa", "2FA", "checkbox"],
] as const;

// Data of the passwords screen; null without a session, on a read error or when one of the fixed columns is missing
export async function loadPasswords(): Promise<PasswordsData | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: pageId, error } = await supabase.rpc("ensure_passwords_page");
  if (error || !pageId) return null;

  const [blockRes, profileRes] = await Promise.all([
    supabase.from("page_blocks").select("id").eq("page_id", pageId).eq("type", "table").is("deleted_at", null).order("position", { ascending: true }).limit(1).maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  if (blockRes.error || !blockRes.data) return null;
  const blockId = blockRes.data.id;
  const timezone = safeTimezone(profileRes.data?.timezone);
  const today = todayIso(timezone);

  const { data: fieldRows, error: fieldsError } = await supabase.from("page_fields").select("id, name, type, config, position, is_title").eq("block_id", blockId).order("position", { ascending: true });
  if (fieldsError) return null;
  const fields = {} as FieldIds;
  const pageFields = {} as Record<keyof FieldIds, PageField>;
  for (const [key, name, type] of COLUMNS) {
    const row = (fieldRows ?? []).find((f) => f.name === name && f.type === type);
    if (!row) return null;
    fields[key] = row.id;
    pageFields[key] = { id: row.id, name: row.name, type, config: row.config as FieldConfig, position: row.position, isTitle: row.is_title };
  }
  const categories: Category[] = (pageFields.category.config.options ?? []).map((o) => ({ id: o.id, name: o.label }));
  const defaultCategoryId = effectiveCategory(undefined, categories, pageFields.category.config.default_option);

  const entries: Entry[] = [];
  let lastAddedCategoryId: string | null = null;
  let newest = -Infinity;
  // Rows page by page, because PostgREST cuts a result to 1000 by default
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data: rows, error: rowsError } = await supabase
      .from("page_rows")
      .select("id, values, created_at, updated_at")
      .eq("block_id", blockId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (rowsError) return null;
    for (const row of rows ?? []) {
      const v = (row.values ?? {}) as Record<string, unknown>;
      const created = row.created_at ? new Date(row.created_at) : null;
      const day = created && !Number.isNaN(created.getTime()) ? todayIso(timezone, created) : today;
      // A secret: none, a ciphertext of the right shape, or "broken" (the database holds something else)
      const secret = (id: string) => (v[id] == null ? null : isSecretValue(v[id]) ? (v[id] as SecretValue) : "broken");
      const entry: Entry = {
        id: row.id,
        version: row.updated_at ?? "",
        service: (normalizeValue(pageFields.service, v[fields.service]) as string | null) ?? "",
        login: (normalizeValue(pageFields.login, v[fields.login]) as string | null) ?? "",
        url: (normalizeValue(pageFields.url, v[fields.url]) as string | null) ?? "",
        categoryId: effectiveCategory(v[fields.category], categories, pageFields.category.config.default_option),
        password: secret(fields.password),
        note: secret(fields.note),
        changed: (normalizeValue(pageFields.changed, v[fields.changed]) as string | null) ?? day,
        tfa: normalizeValue(pageFields.tfa, v[fields.tfa]) === true,
      };
      entries.push(entry);
      const t = created?.getTime() ?? NaN;
      if (t >= newest) {
        newest = t;
        lastAddedCategoryId = entry.categoryId;
      }
    }
    if ((rows ?? []).length < PAGE_SIZE) break;
  }

  return { blockId, fields, categories, defaultCategoryId, entries, lastAddedCategoryId, today, timezone };
}
