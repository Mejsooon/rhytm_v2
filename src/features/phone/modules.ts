import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadConversations } from "@/features/assistant/load-conversations";
import { hasAssistant } from "@/features/assistant/load-chat";
import { loadCalendar } from "@/features/calendar/load-calendar";
import { addDays } from "@/features/calendar/view-range";
import { loadFood } from "@/features/food/load-food";
import { dayTarget, dayTotals, foodIndex } from "@/features/food/model";
import { loadLearn } from "@/features/learn/load-learn";
import { loadModules } from "@/features/modules/load-modules";
import type { AccountModule, TileKey } from "@/features/modules/model";
import { loadMoney } from "@/features/money/load-money";
import { CURRENCY_SYMBOLS, monthStats } from "@/features/money/model";
import { loadTrash } from "@/features/pages/actions";
import { ICON_COLORS, parseIcon } from "@/features/pages/icons";
import { loadPages } from "@/features/pages/load-pages";
import { loadPlan } from "@/features/plan/load-plan";
import { loadProjects } from "@/features/projects/load-projects";
import { condition } from "@/features/projects/model";
import { trashItems } from "@/features/settings/trash-model";
import { weekStart } from "@/features/today/model";
import { countPasswords } from "@/features/vault/count-passwords";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { ModuleTiles, PhoneModules } from "./contract";

type Db = SupabaseClient<Database>;
type Profile = { timezone: string; weekStart: "mon" | "sun"; clock: "12" | "24"; currency: string };

async function sportTile(supabase: Db, userId: string, profile: Profile, today: IsoDate): Promise<ModuleTiles["sport"]> {
  const from = weekStart(today, profile.weekStart);
  const [{ sport }, any] = await Promise.all([
    loadCalendar(supabase, userId, { from, to: addDays(from, 6) }, profile, today, { allWorkouts: true }),
    supabase.from("sport_sessions").select("id").eq("user_id", userId).limit(1),
  ]);
  if (any.error) throw new Error(any.error.message);
  return {
    from,
    isEmpty: sport.length === 0 && any.data.length === 0,
    items: sport.map(({ title, date, startMin, durationMin, planned, skippedAt }) => ({ title, date, startMin, durationMin, planned, skippedAt: skippedAt ?? null })),
  };
}

async function moneyTile(supabase: Db, userId: string): Promise<ModuleTiles["pieniadze"]> {
  const data = await loadMoney(supabase, userId);
  const { left, income, spent, paced, limitSum } = monthStats(data);
  return { isEmpty: data.totals.length === 0 && data.txs.length === 0, month: data.today.slice(0, 7), currency: data.currency, left, income, spent, limits: limitSum > 0 ? { spent: paced, sum: limitSum } : null };
}

async function learnTile(supabase: Db, userId: string): Promise<ModuleTiles["nauka"]> {
  const { week, goalHours, books, courses, today } = await loadLearn(supabase, userId);
  return { isEmpty: books.length === 0 && courses.length === 0, date: today, minutes: week.reduce((sum, day) => sum + day.courses + day.reading, 0), goalHours };
}

async function projectsTile(supabase: Db, userId: string): Promise<ModuleTiles["projekty"]> {
  const { projects, today } = await loadProjects(supabase, userId);
  const active = projects
    .filter(({ status }) => status === "wip")
    .map((project) => {
      const { key, done, total } = condition(project, today);
      return { done, total, isAtRisk: key === "late" || key === "risk" };
    });
  return { isEmpty: projects.length === 0, active: active.toSorted((a, b) => Number(b.isAtRisk) - Number(a.isAtRisk)) };
}

async function travelTile(supabase: Db, userId: string, today: IsoDate): Promise<ModuleTiles["podroze"]> {
  const trips = () => supabase.from("trips").select("title, start_date, end_date").eq("user_id", userId).is("deleted_at", null);
  const [next, any] = await Promise.all([trips().gte("end_date", today).order("start_date").order("created_at").limit(1), trips().limit(1)]);
  if (next.error || any.error) throw new Error((next.error ?? any.error)!.message);
  const trip = next.data.at(0);
  return { isEmpty: any.data.length === 0, next: trip ? { title: trip.title, start: trip.start_date, end: trip.end_date } : null };
}

async function foodTile(supabase: Db, userId: string): Promise<ModuleTiles["odzywianie"]> {
  // Meals older than the loaded weeks count too
  const [data, any] = await Promise.all([loadFood(supabase, userId), supabase.from("food_entries").select("id").eq("user_id", userId).limit(1)]);
  if (any.error) throw new Error(any.error.message);
  const { eaten, plan } = dayTotals(data.entries, data.today, data.today, foodIndex(data));
  return { isEmpty: any.data.length === 0, date: data.today, eaten: Math.round(eaten.kcal), planned: Math.round(plan.kcal), target: Math.round(dayTarget(data, data.today).kcal) };
}

async function countTrash(profile: Profile): Promise<number> {
  const trash = await loadTrash();
  if (!trash.ok) throw new Error(trash.message);
  return trashItems(trash, { symbol: profile.currency, clock: profile.clock }).length;
}

const hasNewAnswer = async (supabase: Db, userId: string) => (await loadConversations(supabase, userId)).some(({ isNew }) => isNew);

// One failed number does not hide the rest of the screen
const orNull = <Value>(name: string, value: Promise<Value>): Promise<Value | null> =>
  value.catch((error) => {
    console.error(`Phone modules: ${name}`, error);
    return null;
  });

// shortcut: a tile reads everything its module's screen reads, though it shows one number; give it a query of its own
// when this screen gets slow
export async function loadPhoneModules(supabase: Db, userId: string, now = new Date()): Promise<PhoneModules> {
  const [{ data, error }, order, modules, plan, assistant] = await Promise.all([
    supabase.from("profiles").select("timezone, week_start, clock, currency, health_consent").eq("user_id", userId).single(),
    // On its own: before the migration the column is missing, and the tiles then have the usual order
    supabase.from("profiles").select("module_order").eq("user_id", userId).maybeSingle(),
    loadModules(supabase, userId),
    loadPlan(supabase, userId),
    hasAssistant(supabase, userId).catch(() => false),
  ]);
  if (error) throw new Error(error.message);
  const profile: Profile = {
    timezone: safeTimezone(data.timezone),
    weekStart: data.week_start === "sun" ? "sun" : "mon",
    clock: data.clock === "12" ? "12" : "24",
    currency: CURRENCY_SYMBOLS[data.currency ?? "PLN"] ?? "zł",
  };
  const today = todayIso(profile.timezone, now);
  const hasHealth = data.health_consent !== false;
  const tile = <Value>(key: AccountModule, load: () => Promise<Value>) => (modules.includes(key) ? orNull(key, load()) : null);
  const [sport, pieniadze, nauka, projekty, podroze, odzywianie, passwords, vault, pages, trash, isAnswered] = await Promise.all([
    hasHealth ? orNull("sport", sportTile(supabase, userId, profile, today)) : null,
    tile("pieniadze", () => moneyTile(supabase, userId)),
    tile("nauka", () => learnTile(supabase, userId)),
    tile("projekty", () => projectsTile(supabase, userId)),
    tile("podroze", () => travelTile(supabase, userId, today)),
    hasHealth ? tile("odzywianie", () => foodTile(supabase, userId)) : null,
    countPasswords(supabase, userId),
    supabase.from("vaults").select("status").eq("user_id", userId).maybeSingle(),
    loadPages(),
    orNull("trash", countTrash(profile)),
    assistant ? orNull("conversations", hasNewAnswer(supabase, userId)) : false,
  ]);
  return {
    timezone: profile.timezone,
    clock: profile.clock,
    plan: plan ?? null,
    modules,
    order: (order.data?.module_order ?? []) as TileKey[],
    hasHealth,
    tiles: { sport, pieniadze, nauka, projekty, podroze, odzywianie },
    // null: could not be read
    vault: vault.error ? null : { isSet: vault.data !== null, entries: passwords },
    pages: pages.map(({ id, title, icon, color, rowCount }) => {
      const parsed = parseIcon(icon, color);
      return { id, title, rows: rowCount, emoji: parsed?.kind === "emoji" ? parsed.char : null, color: parsed?.kind === "lucide" ? ICON_COLORS[parsed.color].color : null };
    }),
    trash,
    conversations: assistant ? { hasNew: isAnswered === true } : null,
  };
}
