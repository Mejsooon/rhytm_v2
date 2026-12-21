// The card of the day as it is stored, and the message that says the same in the conversation
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Database } from "@/types/database";
import type { Access } from "../access";
import type { AnswerDetails } from "../load-conversations";
import type { SourceKey } from "../sources";
import type { ReturnKind } from "./return-store";

export type Db = SupabaseClient<Database>;
export type ReturnRow = Database["public"]["Tables"]["assistant_returns"]["Row"];
// since: the day of the agreement; of a review and a paused habit the day it was prepared
export type DailyCard = { id: string; conversationId: string; kind: ReturnKind; since: IsoDate; lead: string; body: string; question: string };

// sources: what the text says something about
const contentSchema = z.object({ since: z.iso.date(), lead: z.string(), body: z.string(), question: z.string(), sources: z.array(z.string()) });
export type CardContent = z.infer<typeof contentSchema> & { sources: SourceKey[] };
type Switches = Pick<Access, "returnsOn" | "habitReviewOn" | "sources">;

export const isSwitchedOn = (kind: string, { returnsOn, habitReviewOn }: Pick<Access, "returnsOn" | "habitReviewOn">) => (kind === "review" ? habitReviewOn : kind === "resume" ? returnsOn || habitReviewOn : returnsOn);

// null = not prepared, or something in it may not be read any more
export function toDailyCard({ id, conversation_id, kind, card }: Pick<ReturnRow, "id" | "conversation_id" | "kind" | "card">, access: Switches): DailyCard | null {
  const parsed = contentSchema.safeParse(card);
  if (!parsed.success || !isSwitchedOn(kind, access)) return null;
  const { sources, ...content } = parsed.data;
  return sources.every((s) => (access.sources as string[]).includes(s)) ? { id, conversationId: conversation_id, kind: kind as ReturnKind, ...content } : null;
}

// A finished message that the assistant started by itself
export function insertOwnMessage(supabase: Db, userId: string, { id, conversationId, text, sources, counts }: { id: string; conversationId: string; text: string; sources: SourceKey[]; counts: AnswerDetails["counts"] }) {
  const details: AnswerDetails = { citations: {}, counts, suggestions: [], unverified: [], self: true };
  return supabase.from("assistant_messages").insert({ id, conversation_id: conversationId, user_id: userId, role: "assistant", status: "done", text, sources, details });
}
