// Dane modułu Hasła: strona systemowa użytkownika (tworzona przy pierwszym wejściu) z blokiem tabeli.
import { todayIso } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldConfig, type PageField } from "@/features/pages/fields";
import { loadPage, type LoadedPage } from "@/features/pages/load-page";
import { isSecretValue, type SecretValue } from "@/features/vault/crypto";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { effectiveCategory, type Category, type Entry, type FieldIds, type PasswordsData } from "./model";

// null, gdy nie ma sesji albo nie udało się utworzyć lub wczytać strony
export async function loadPasswordsModule(): Promise<LoadedPage | null> {
  const supabase = await createClient();
  // Funkcja zwraca id strony systemowej (tworzy ją i jej kolumny, jeśli jeszcze nie istnieje)
  const { data: id, error } = await supabase.rpc("ensure_passwords_page");
  if (error || !id) return null;
  return loadPage(id);
}

const ROZMIAR_STRONY = 1000;
// Osiem stałych kolumn: nazwa i typ, jak w ensure_passwords_page
const KOLUMNY = [
  ["service", "Serwis", "text"],
  ["login", "Login", "text"],
  ["password", "Hasło", "secret"],
  ["url", "URL", "url"],
  ["category", "Kategoria", "select"],
  ["note", "Notatka", "secret"],
  ["changed", "Zmienione", "date"],
  ["tfa", "2FA", "checkbox"],
] as const;

// Dane ekranu Haseł; null przy braku sesji, błędzie odczytu albo gdy brakuje którejś ze stałych kolumn
export async function loadPasswords(): Promise<PasswordsData | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: pageId, error } = await supabase.rpc("ensure_passwords_page");
  if (error || !pageId) return null;

  const [blokRes, profilRes] = await Promise.all([
    supabase.from("page_blocks").select("id").eq("page_id", pageId).eq("type", "table").is("deleted_at", null).order("position", { ascending: true }).limit(1).maybeSingle(),
    supabase.from("profiles").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  if (blokRes.error || !blokRes.data) return null;
  const blockId = blokRes.data.id;
  const timezone = safeTimezone(profilRes.data?.timezone);
  const today = todayIso(timezone);

  const { data: pola, error: bladPol } = await supabase.from("page_fields").select("id, name, type, config, position, is_title").eq("block_id", blockId).order("position", { ascending: true });
  if (bladPol) return null;
  const fields = {} as FieldIds;
  const pole = {} as Record<keyof FieldIds, PageField>;
  for (const [klucz, nazwa, typ] of KOLUMNY) {
    const p = (pola ?? []).find((f) => f.name === nazwa && f.type === typ);
    if (!p) return null;
    fields[klucz] = p.id;
    pole[klucz] = { id: p.id, name: p.name, type: typ, config: p.config as FieldConfig, position: p.position, isTitle: p.is_title };
  }
  const categories: Category[] = (pole.category.config.options ?? []).map((o) => ({ id: o.id, name: o.label }));
  const defaultCategoryId = effectiveCategory(undefined, categories, pole.category.config.default_option);

  const entries: Entry[] = [];
  let lastAddedCategoryId: string | null = null;
  let najnowszy = -Infinity;
  // Wiersze stronami, bo PostgREST domyślnie tnie wynik do 1000
  for (let od = 0; ; od += ROZMIAR_STRONY) {
    const { data: wiersze, error: bladWierszy } = await supabase
      .from("page_rows")
      .select("id, values, created_at, updated_at")
      .eq("block_id", blockId)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(od, od + ROZMIAR_STRONY - 1);
    if (bladWierszy) return null;
    for (const w of wiersze ?? []) {
      const v = (w.values ?? {}) as Record<string, unknown>;
      const utworzony = w.created_at ? new Date(w.created_at) : null;
      const dzien = utworzony && !Number.isNaN(utworzony.getTime()) ? todayIso(timezone, utworzony) : today;
      // Sekret: brak, szyfrogram o dobrym kształcie albo „broken” (w bazie leży coś innego)
      const sekret = (id: string) => (v[id] == null ? null : isSecretValue(v[id]) ? (v[id] as SecretValue) : "broken");
      const entry: Entry = {
        id: w.id,
        version: w.updated_at ?? "",
        service: (normalizeValue(pole.service, v[fields.service]) as string | null) ?? "",
        login: (normalizeValue(pole.login, v[fields.login]) as string | null) ?? "",
        url: (normalizeValue(pole.url, v[fields.url]) as string | null) ?? "",
        categoryId: effectiveCategory(v[fields.category], categories, pole.category.config.default_option),
        password: sekret(fields.password),
        note: sekret(fields.note),
        changed: (normalizeValue(pole.changed, v[fields.changed]) as string | null) ?? dzien,
        tfa: normalizeValue(pole.tfa, v[fields.tfa]) === true,
      };
      entries.push(entry);
      const t = utworzony?.getTime() ?? NaN;
      if (t >= najnowszy) {
        najnowszy = t;
        lastAddedCategoryId = entry.categoryId;
      }
    }
    if ((wiersze ?? []).length < ROZMIAR_STRONY) break;
  }

  return { blockId, fields, categories, defaultCategoryId, entries, lastAddedCategoryId, today, timezone };
}
