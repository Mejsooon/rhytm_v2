// The only definition of a subscription for Money, the sidebar, Today and Ctrl K. Amounts in cents.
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
import type { TableRow } from "@/features/pages/table-model";
import { buildTemplateBlocks } from "@/features/pages/templates";
import { addDays } from "@/features/calendar/view-range";
import type { Database, Json } from "@/types/database";

export type Subscription = {
  rowId: string;
  name: string;
  initials: string;
  kind: { id: string | null; label: string };
  // null for a price of 0 too
  price: number | null;
  cycle: "month" | "year";
  anchor: IsoDate | null;
  next: IsoDate | null;
  days: number | null;
  active: boolean;
  // active and 0–7 days to the renewal
  soon: boolean;
  // reminders: the calendar, a notification and a card on Today
  remind: boolean;
  // null = the default account
  accountId: string | null;
  createdOn: IsoDate;
};

export type SubscriptionRow = TableRow & { createdAt: string; remind: boolean; accountId: string | null };

export type SubscriptionsData = {
  pageId: string;
  blockId: string;
  hidden: boolean;
  fields: PageField[];
  rows: TableRow[];
  subs: Subscription[];
};

// CAT from the CMMoneySubs mockup; a kind outside the list has the gray of "Inne"
export const SUB_KINDS: Record<string, { dot: string; bg: string; fg: string }> = {
  Rozrywka: { dot: "#f6e7a6", bg: "#fdf6dc", fg: "#7a5a06" },
  Praca: { dot: "#93bb9e", bg: "#ecf5ee", fg: "#2f5239" },
  Chmura: { dot: "#8ea3e0", bg: "#eef2fd", fg: "#2643a8" },
  Zdrowie: { dot: "#5b8c69", bg: "#e3ede5", fg: "#1d3527" },
  Sport: { dot: "#e9a46b", bg: "#fff1e8", fg: "#9a3412" },
  Nauka: { dot: "#c9b3e6", bg: "#f4effb", fg: "#5b3b8c" },
  Inne: { dot: "#a1a1aa", bg: "#f4f4f5", fg: "#52525b" },
};

// Blocks from the template are passed in case the module has to be created from scratch
export function ensureSubscriptionsPage(supabase: SupabaseClient<Database>) {
  return supabase.rpc("ensure_subscriptions_page", {
    p_blocks: buildTemplateBlocks("subscriptions", () => crypto.randomUUID()) as unknown as Json,
  });
}

// null = the module was never opened (no system page); a read error throws
export async function loadSubscriptions(
  supabase: SupabaseClient<Database>,
  userId: string,
  today: IsoDate,
  timezone: string,
  // The id of a page created a moment ago. React memoizes identical GETs in one render (the sidebar reads the same), so
  // without the id filter a second read would get the earlier missing page.
  pageId?: string,
): Promise<SubscriptionsData | null> {
  let query = supabase
    .from("pages")
    .select("id, hidden, page_blocks(id, page_fields(id, name, type, config, position, is_title))")
    .eq("user_id", userId)
    .eq("template_key", "subscriptions")
    .eq("is_system", true)
    .is("deleted_at", null)
    .eq("page_blocks.type", "table")
    .is("page_blocks.deleted_at", null)
    .order("position", { referencedTable: "page_blocks", ascending: true });
  if (pageId !== undefined) query = query.eq("id", pageId);
  const { data: page, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  const block = page?.page_blocks[0];
  if (!page || !block) return null;

  const fields: PageField[] = block.page_fields
    .map((f) => ({
      id: f.id,
      name: f.name,
      type: f.type as FieldType,
      config: (f.config ?? {}) as FieldConfig,
      position: f.position,
      isTitle: f.is_title,
    }))
    .sort((a, b) => a.position - b.position);

  // PostgREST cuts a response at 1000 rows, so this reads in pages
  const rows: SubscriptionRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("page_rows")
      .select("id, values, position, deleted_at, updated_at, created_at, remind, money_subscriptions(account_id)")
      .eq("block_id", block.id)
      .is("deleted_at", null)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      rows.push({
        id: row.id,
        values: (row.values ?? {}) as Record<string, unknown>,
        position: row.position,
        deletedAt: row.deleted_at,
        updatedAt: row.updated_at,
        createdAt: row.created_at ?? "",
        remind: row.remind,
        accountId: row.money_subscriptions?.account_id ?? null,
      });
    }
    if ((data ?? []).length < 1000) break;
  }

  return { pageId: page.id, blockId: block.id, hidden: page.hidden, fields, rows, subs: readSubscriptions(fields, rows, today, timezone) };
}

export function subscriptionFields(fields: PageField[]) {
  // The module's columns have config.system; the user's own columns of the same type must not replace them
  const moduleField = (type: FieldType) =>
    fields.find((f) => f.type === type && f.config.system) ?? fields.find((f) => f.type === type);
  const renewalField = moduleField("renewal");
  return {
    titleField: fields.find((f) => f.isTitle),
    amountField: moduleField("recurring"),
    renewalField,
    // The category is not a fixed column: it is recognized by name, and after a rename it is the first select
    categoryField: fields.find((f) => f.type === "select" && f.name === "Kategoria") ?? moduleField("select"),
    activeField: fields.find((f) => f.type === "checkbox" && f.id === renewalField?.config.active_field_id),
  };
}

export const initials = (name: string) =>
  name
    .replace(/[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase() || "?";

export function readSubscriptions(fields: PageField[], rows: SubscriptionRow[], today: IsoDate, timezone: string): Subscription[] {
  const { titleField, amountField, renewalField, categoryField } = subscriptionFields(fields);

  return rows
    .filter((r) => r.deletedAt === null)
    .map((r) => {
      const titleValue = titleField ? normalizeValue(titleField, r.values[titleField.id]) : null;
      const name = typeof titleValue === "string" ? titleValue.trim() : (titleField?.config.empty_label ?? "Bez nazwy");
      const priceValue = amountField ? normalizeValue(amountField, r.values[amountField.id]) : null;
      const cents = isRecurringValue(priceValue) ? Math.round(priceValue.amount * 100) : 0;
      const cycle = isRecurringValue(priceValue) ? priceValue.cycle : renewalField ? rowCycle(renewalField, fields, r.values) : "month";
      const anchorValue = renewalField ? normalizeValue(renewalField, r.values[renewalField.id]) : null;
      const anchor = typeof anchorValue === "string" ? anchorValue : null;
      const next = anchor ? nextRenewal(anchor, cycle, today) : null;
      const days = next ? Math.round((Date.parse(next) - Date.parse(today)) / 86_400_000) : null;
      const active = renewalField ? rowActive(renewalField, fields, r.values) : true;
      const option = categoryField?.config.options?.find((o) => o.id === r.values[categoryField.id]);
      return {
        rowId: r.id,
        name,
        initials: initials(name),
        kind: { id: option?.id ?? null, label: option?.label ?? "Inne" },
        price: cents > 0 ? cents : null,
        cycle,
        anchor,
        next,
        days,
        active,
        soon: active && days !== null && days <= 7,
        remind: r.remind,
        accountId: r.accountId,
        // the day in the profile's time zone
        createdOn: r.createdAt ? todayIso(timezone, new Date(r.createdAt)) : "",
      };
    });
}

// Yearly / 12 is rounded only on the sum; next = the nearest one with a date and a price
export function subsTotals(subs: Subscription[]): { monthly: number; yearly: number; active: number; next: Subscription | null } {
  const active = subs.filter((s) => s.active);
  const yearly = active.reduce((sum, s) => sum + (s.price ?? 0) * (s.cycle === "year" ? 1 : 12), 0);
  let next: Subscription | null = null;
  for (const s of active) {
    if (s.next !== null && s.price !== null && (next?.next == null || s.next < next.next)) next = s;
  }
  return { monthly: Math.round(yearly / 12), yearly, active: active.length, next };
}

// From today inclusive; days = in how many days
export function upcomingRenewals(subs: Subscription[], today: IsoDate): { sub: Subscription; date: IsoDate; days: number }[] {
  return renewalsBetween(subs, today, addDays(today, 30)).map((o) => ({
    ...o,
    days: Math.round((Date.parse(o.date) - Date.parse(today)) / 86_400_000),
  }));
}

export function renewalsBetween(subs: Subscription[], from: IsoDate, to: IsoDate): { sub: Subscription; date: IsoDate }[] {
  return subs
    .flatMap((sub) =>
      sub.active && sub.price !== null && sub.anchor !== null
        ? renewalDates(sub.anchor, sub.cycle, from, to).map((date) => ({ sub, date }))
        : [],
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
