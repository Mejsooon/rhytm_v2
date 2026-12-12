// Jedna definicja subskrypcji dla Pieniędzy, paska bocznego, Dziś i Ctrl K: wiersze strony systemowej
// Subskrypcje, ich sumy i odnowienia. Kwoty w groszach.
import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import {
  isRecurringValue,
  nextRenewal,
  normalizeValue,
  renewalDates,
  rowActive,
  rowCycle,
  type FieldConfig,
  type FieldType,
  type PageField,
} from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";
import { buildTemplateBlocks } from "@/features/pages/templates";
import { addDays } from "@/features/calendar/view-range";
import type { Database, Json } from "@/types/database";

export type Subscription = {
  rowId: string;
  name: string;
  initials: string;
  kind: { id: string | null; label: string };
  // grosze; null też dla ceny 0
  price: number | null;
  cycle: "month" | "year";
  anchor: IsoDate | null;
  next: IsoDate | null;
  days: number | null;
  active: boolean;
  // aktywna i 0–7 dni do odnowienia
  soon: boolean;
  // przypomnienia: Kalendarz, powiadomienie i kartka na Dziś
  remind: boolean;
  // null = konto domyślne
  accountId: string | null;
  createdOn: IsoDate;
};

export type SubscriptionRow = PageRow & { createdAt: string; remind: boolean; accountId: string | null };

export type SubscriptionsData = {
  pageId: string;
  blockId: string;
  hidden: boolean;
  fields: PageField[];
  rows: PageRow[];
  subs: Subscription[];
};

// CAT z makiety CMMoneySubs; rodzaj spoza listy ma szary kolor „Inne”
export const SUB_KINDS: Record<string, { dot: string; bg: string; fg: string }> = {
  Rozrywka: { dot: "#f6e7a6", bg: "#fdf6dc", fg: "#7a5a06" },
  Praca: { dot: "#93bb9e", bg: "#ecf5ee", fg: "#2f5239" },
  Chmura: { dot: "#8ea3e0", bg: "#eef2fd", fg: "#2643a8" },
  Zdrowie: { dot: "#5b8c69", bg: "#e3ede5", fg: "#1d3527" },
  Sport: { dot: "#e9a46b", bg: "#fff1e8", fg: "#9a3412" },
  Nauka: { dot: "#c9b3e6", bg: "#f4effb", fg: "#5b3b8c" },
  Inne: { dot: "#a1a1aa", bg: "#f4f4f5", fg: "#52525b" },
};

// Zwraca id modułu; bloki z szablonu idą na wypadek, gdyby trzeba go było założyć od zera
export function ensureSubscriptionsPage(supabase: SupabaseClient<Database>) {
  return supabase.rpc("ensure_subscriptions_page", {
    p_blocks: buildTemplateBlocks("subscriptions", () => crypto.randomUUID()) as unknown as Json,
  });
}

// null = moduł nigdy nieotwarty (brak strony systemowej); błąd odczytu rzuca
export async function loadSubscriptions(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  timezone: string,
  // Id świeżo założonej strony. React zapamiętuje identyczne GET-y w jednym renderze (pasek boczny czyta to samo),
  // więc bez filtra po id ponowny odczyt dostałby wcześniejszy brak strony.
  pageId?: string,
): Promise<SubscriptionsData | null> {
  let zapytanie = supabase
    .from("pages")
    .select("id, hidden, page_blocks(id, page_fields(id, name, type, config, position, is_title))")
    .eq("user_id", userId)
    .eq("template_key", "subscriptions")
    .eq("is_system", true)
    .is("deleted_at", null)
    .eq("page_blocks.type", "table")
    .is("page_blocks.deleted_at", null)
    .order("position", { referencedTable: "page_blocks", ascending: true });
  if (pageId !== undefined) zapytanie = zapytanie.eq("id", pageId);
  const { data: strona, error } = await zapytanie.maybeSingle();
  if (error) throw new Error(error.message);
  const blok = strona?.page_blocks[0];
  if (!strona || !blok) return null;

  const fields: PageField[] = blok.page_fields
    .map((f) => ({
      id: f.id,
      name: f.name,
      type: f.type as FieldType,
      config: (f.config ?? {}) as FieldConfig,
      position: f.position,
      isTitle: f.is_title,
    }))
    .sort((a, b) => a.position - b.position);

  // PostgREST obcina odpowiedź do 1000 wierszy: czytamy stronami
  const rows: SubscriptionRow[] = [];
  for (let od = 0; ; od += 1000) {
    const { data, error: blad } = await supabase
      .from("page_rows")
      .select("id, values, position, deleted_at, updated_at, created_at, remind, money_subscriptions(account_id)")
      .eq("block_id", blok.id)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(od, od + 999);
    if (blad) throw new Error(blad.message);
    for (const w of data ?? []) {
      rows.push({
        id: w.id,
        values: (w.values ?? {}) as Record<string, unknown>,
        position: w.position,
        deletedAt: w.deleted_at,
        updatedAt: w.updated_at,
        createdAt: w.created_at ?? "",
        remind: w.remind,
        accountId: w.money_subscriptions?.account_id ?? null,
      });
    }
    if ((data ?? []).length < 1000) break;
  }

  return { pageId: strona.id, blockId: blok.id, hidden: strona.hidden, fields, rows, subs: readSubscriptions(fields, rows, today, timezone) };
}

// Pola modułu po roli; szuka ich tak samo odczyt i zapis subskrypcji
export function subscriptionFields(fields: PageField[]) {
  // Kolumny modułu mają config.system; własne kolumny użytkownika tego samego typu nie mogą ich podmienić
  const pole = (type: FieldType) =>
    fields.find((f) => f.type === type && f.config.system) ?? fields.find((f) => f.type === type);
  const odnowienie = pole("renewal");
  return {
    tytul: fields.find((f) => f.isTitle),
    kwota: pole("recurring"),
    odnowienie,
    // Kategoria nie jest kolumną stałą: poznajemy ją po nazwie, a po zmianie nazwy to pierwszy Select
    kategoria: fields.find((f) => f.type === "select" && f.name === "Kategoria") ?? pole("select"),
    aktywna: fields.find((f) => f.type === "checkbox" && f.id === odnowienie?.config.active_field_id),
  };
}

export function readSubscriptions(fields: PageField[], rows: SubscriptionRow[], today: IsoDate, timezone: string): Subscription[] {
  const { tytul, kwota, odnowienie, kategoria } = subscriptionFields(fields);

  return rows
    .filter((r) => r.deletedAt === null)
    .map((r) => {
      const nazwa = tytul ? normalizeValue(tytul, r.values[tytul.id]) : null;
      const name = typeof nazwa === "string" ? nazwa.trim() : (tytul?.config.empty_label ?? "Bez nazwy");
      const cena = kwota ? normalizeValue(kwota, r.values[kwota.id]) : null;
      const grosze = isRecurringValue(cena) ? Math.round(cena.amount * 100) : 0;
      const cycle = isRecurringValue(cena) ? cena.cycle : odnowienie ? rowCycle(odnowienie, fields, r.values) : "month";
      const kotwica = odnowienie ? normalizeValue(odnowienie, r.values[odnowienie.id]) : null;
      const anchor = typeof kotwica === "string" ? kotwica : null;
      const next = anchor ? nextRenewal(anchor, cycle, today) : null;
      const days = next ? Math.round((Date.parse(next) - Date.parse(today)) / 86_400_000) : null;
      const active = odnowienie ? rowActive(odnowienie, fields, r.values) : true;
      const opcja = kategoria?.config.options?.find((o) => o.id === r.values[kategoria.id]);
      return {
        rowId: r.id,
        name,
        initials:
          name
            .replace(/[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9 ]/g, "")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((s) => s[0])
            .join("")
            .toUpperCase() || "?",
        kind: { id: opcja?.id ?? null, label: opcja?.label ?? "Inne" },
        price: grosze > 0 ? grosze : null,
        cycle,
        anchor,
        next,
        days,
        active,
        soon: active && days !== null && days <= 7,
        remind: r.remind,
        accountId: r.accountId,
        // dzień w strefie profilu
        createdOn: r.createdAt ? todayIso(timezone, new Date(r.createdAt)) : "",
      };
    });
}

// Sumy aktywnych w groszach: roczne / 12 zaokrąglane dopiero na sumie; next = najbliższa z datą i ceną
export function subsTotals(subs: Subscription[]): { monthly: number; yearly: number; active: number; next: Subscription | null } {
  const aktywne = subs.filter((s) => s.active);
  const yearly = aktywne.reduce((suma, s) => suma + (s.price ?? 0) * (s.cycle === "year" ? 1 : 12), 0);
  let next: Subscription | null = null;
  for (const s of aktywne) {
    if (s.next !== null && s.price !== null && (next?.next == null || s.next < next.next)) next = s;
  }
  return { monthly: Math.round(yearly / 12), yearly, active: aktywne.length, next };
}

// „Najbliższe 30 dni” obu ekranów Pieniędzy: od dziś włącznie; days = za ile dni
export function upcomingRenewals(subs: Subscription[], today: IsoDate): { sub: Subscription; date: IsoDate; days: number }[] {
  return renewalsBetween(subs, today, addDays(today, 30)).map((o) => ({
    ...o,
    days: Math.round((Date.parse(o.date) - Date.parse(today)) / 86_400_000),
  }));
}

// Odnowienia aktywnych z ceną i datą w zakresie [from, to], rosnąco
export function renewalsBetween(subs: Subscription[], from: IsoDate, to: IsoDate): { sub: Subscription; date: IsoDate }[] {
  return subs
    .flatMap((sub) =>
      sub.active && sub.price !== null && sub.anchor !== null
        ? renewalDates(sub.anchor, sub.cycle, from, to).map((date) => ({ sub, date }))
        : [],
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
