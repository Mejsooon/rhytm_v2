// Which return comes on the today screen: a prepared card, then an agreement whose day has come, then data that has gathered
import type { IsoDate } from "@/components/controls/calendar-math";
import { readAllPages } from "@/features/learn/load-learn";
import type { Access } from "../access";
import { isEnough, measureNeeds, NEED_SOURCES, type NeedKey } from "./missing-data";
import { OPEN_STATES } from "./return-dates";
import { isReadable } from "./return-store";
import { toDailyCard, type Db, type ReturnRow } from "./shown-card";

export const MAX_DAYS_SHOWN = 3;

const isExpired = (r: ReturnRow, today: IsoDate) => (r.state === "ready" ? r.days_shown >= MAX_DAYS_SHOWN : r.kind === "data" && r.expires_on !== null && r.expires_on < today);
const isDue = (r: ReturnRow, today: IsoDate) => r.due_on !== null && r.due_on <= today;

// Its state tells what is left to do: "ready" is only shown again, "waiting" has to be prepared. Throws on a database error.
export async function pickReturn(supabase: Db, userId: string, access: Access, today: IsoDate): Promise<ReturnRow | null> {
  const rows = await readAllPages((first, last) => supabase.from("assistant_returns").select("*").eq("user_id", userId).in("state", OPEN_STATES).order("id", { ascending: true }).range(first, last));
  const expired = rows.filter((r) => isExpired(r, today)).map((r) => r.id);
  if (expired.length > 0) {
    const { error } = await supabase.from("assistant_returns").update({ state: "expired" }).eq("user_id", userId).in("id", expired).in("state", OPEN_STATES);
    if (error) throw new Error(`Assistant returns not expired: ${error.code}`);
  }
  const open = rows.filter((r) => !expired.includes(r.id)).sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? "") || a.created_at.localeCompare(b.created_at));
  const ready = open.find((r) => r.state === "ready" && isDue(r, today) && toDailyCard(r, access));
  if (ready || !access.returnsOn) return ready ?? null;
  // Made from a module that is switched off now, it stays and waits for it. Data still ends on its last day.
  const waiting = open.filter((r) => r.state === "waiting" && isReadable(r, access.sources));
  const agreement = waiting.find((r) => r.kind === "agreement" && isDue(r, today));
  if (agreement) return agreement;
  // There are only two of them, and many returns can wait for the same one
  const measured = new Map<NeedKey, Promise<boolean>>();
  const hasEnough = (key: NeedKey) => {
    if (!measured.has(key)) measured.set(key, measureNeeds(supabase, userId, [key], today).then(isEnough));
    return measured.get(key)!;
  };
  for (const row of waiting.filter((r) => r.kind === "data" && r.needs.length > 0)) {
    const needs = row.needs as NeedKey[];
    if (needs.every((key) => access.sources.includes(NEED_SOURCES[key])) && (await Promise.all(needs.map(hasEnough))).every(Boolean)) return row;
  }
  return null;
}
