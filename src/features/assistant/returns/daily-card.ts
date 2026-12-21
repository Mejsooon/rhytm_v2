// The card of the day on the today screen, at most one. It is prepared when the person opens that screen, with their own rights.
import type { IsoDate } from "@/components/controls/calendar-math";
import { loadTripProfile } from "@/features/travel/load-travel";
import { loadAccess, type Access } from "../access";
import { pickReturn } from "./pick-return";
import { pickHabitTalk, startHabitTalk } from "./review-card";
import { toDailyCard, type DailyCard, type Db, type ReturnRow } from "./shown-card";
import { writeReturn } from "./write-return";

export type { DailyCard };

// The card that is on the screen today already. Only reads, so also for a page while it renders. Throws on a read error.
export async function loadShownCard(supabase: Db, userId: string, access: Access, today: IsoDate): Promise<DailyCard | null> {
  if (!access.enabled) return null;
  const { data, error } = await supabase.from("assistant_returns").select("id, conversation_id, kind, card").eq("user_id", userId).eq("state", "ready").eq("last_shown_on", today).order("created_at");
  if (error) throw new Error(`Assistant card: ${error.code}`);
  return data.map((row) => toDailyCard(row, access)).find((card) => card !== null) ?? null;
}

// The switches are off without a current consent
export const mayPrepare = ({ enabled, returnsOn, habitReviewOn, lastCardOn }: Pick<Access, "enabled" | "returnsOn" | "habitReviewOn" | "lastCardOn">, today: IsoDate) => enabled && (returnsOn || habitReviewOn) && lastCardOn !== today;

// One update from the day that was read, so of two open windows only one goes on
async function claimDay(supabase: Db, userId: string, { lastCardOn }: Access, today: IsoDate): Promise<boolean> {
  const update = supabase.from("assistant_settings").update({ last_card_on: today }).eq("user_id", userId);
  const { data, error } = await (lastCardOn === null ? update.is("last_card_on", null) : update.eq("last_card_on", lastCardOn)).select("user_id");
  if (error) throw new Error(`Assistant day not claimed: ${error.code}`);
  return data.length > 0;
}

// "Jutro", or nobody has answered it yet
async function showAgain(supabase: Db, userId: string, row: ReturnRow, access: Access, today: IsoDate): Promise<DailyCard | null> {
  const { data, error } = await supabase.from("assistant_returns").update({ days_shown: row.days_shown + 1, last_shown_on: today }).eq("id", row.id).eq("user_id", userId).eq("state", "ready").select("*");
  if (error) throw new Error(`Assistant card not shown: ${error.code}`);
  return data[0] ? toDailyCard(data[0], access) : null;
}

// null = nothing for today, or another window is preparing it. Throws on a database error.
export async function makeDailyCard(supabase: Db, userId: string): Promise<DailyCard | null> {
  const now = new Date();
  const [access, { today, nowMin, timezone }] = await Promise.all([loadAccess(supabase, userId), loadTripProfile(supabase, userId, now)]);
  if (!mayPrepare(access, today)) return null;
  const row = await pickReturn(supabase, userId, access, today);
  const talk = row ? null : await pickHabitTalk(supabase, userId, access, today);
  // A day without anything to show is not used up
  if ((!row && !talk) || !(await claimDay(supabase, userId, access, today))) return null;
  if (talk) return startHabitTalk(supabase, userId, talk, access, { today, nowMin });
  return row!.state === "ready" ? showAgain(supabase, userId, row!, access, today) : writeReturn(supabase, userId, row!, { now, timezone, today, nowMin });
}
