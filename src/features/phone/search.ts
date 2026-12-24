import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { isHealthHref } from "@/features/health/consent";
import { loadModules } from "@/features/modules/load-modules";
import { formatMoney } from "@/features/pages/fields";
import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { searchAll } from "@/features/search/actions";
import { dm } from "@/features/travel/model";
import type { Database } from "@/types/database";
import type { PhoneSearch, PhoneSearchGroup } from "./contract";

const LIMIT = 5;
const KIND: Record<string, string> = { expense: "wydatek", income: "przychód", transfer: "przelew" };

async function searchTransactions(supabase: SupabaseClient<Database>, userId: string, query: string): Promise<PhoneSearchGroup["items"]> {
  // As in searchAll: * cannot be escaped and \ % _ are ordinary characters
  const wanted = query.replace(/\*/g, "").trim().replace(/[\\%_]/g, (char) => `\\${char}`);
  const [profile, found] = await Promise.all([
    supabase.from("profiles").select("currency").eq("user_id", userId).maybeSingle(),
    supabase
      .from("money_transactions")
      .select("description, kind, amount, date")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .ilike("description", `%${wanted}%`)
      .order("date", { ascending: false })
      .limit(LIMIT),
  ]);
  if (found.error) throw new Error(found.error.message);
  const symbol = CURRENCY_SYMBOLS[profile.data?.currency ?? "PLN"] ?? "zł";
  return found.data.map((t) => ({ title: t.description, meta: `${KIND[t.kind] ?? "transakcja"}, ${formatMoney(t.amount)} ${symbol}, ${dm(t.date)}`, href: `/pieniadze?miesiac=${t.date.slice(0, 7)}` }));
}

// The search of the web and transactions, which it does not look through. Subscriptions are rows of a page there.
export async function searchPhone(supabase: SupabaseClient<Database>, userId: string, query: string): Promise<PhoneSearch> {
  const [found, modules, profile] = await Promise.all([searchAll(query), loadModules(supabase, userId), supabase.from("profiles").select("health_consent").eq("user_id", userId).single()]);
  if (!found.ok) return found;
  // Recipes and exercises are readable without the consent; the web hides them on the page
  const isHidden = profile.error !== null || profile.data.health_consent === false;
  const result = { ok: true as const, groups: found.groups.map((group) => ({ ...group, items: group.items.filter(({ href }) => !isHidden || !isHealthHref(href)) })).filter(({ items }) => items.length > 0) };
  if (!modules.includes("pieniadze") || query.replace(/\*/g, "").trim().length < 2) return result;
  const transactions = await searchTransactions(supabase, userId, query).catch((error) => {
    console.error("Phone search: transactions", error);
    return [];
  });
  const isSubscription = ({ href }: { href: string }) => href === "/pieniadze/subskrypcje";
  const rows = result.groups.find(({ title }) => title === "Wiersze stron")?.items ?? [];
  const money = [...rows.filter(isSubscription).map((item) => ({ ...item, meta: "subskrypcja" })), ...transactions];
  const others: PhoneSearchGroup[] = result.groups.map((group) => (group.title === "Wiersze stron" ? { ...group, items: rows.filter((item) => !isSubscription(item)) } : group)).filter(({ items }) => items.length > 0);
  return { ok: true, groups: money.length > 0 ? [...others, { title: "Pieniądze", items: money }] : others };
}
