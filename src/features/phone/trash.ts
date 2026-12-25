import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { CURRENCY_SYMBOLS } from "@/features/money/model";
import { loadTrash, type TrashData } from "@/features/pages/actions";
import { forgetRestore, noteRestore } from "@/features/settings/trash-actions";
import { TRASH_ACTIONS, type TrashOutcome } from "@/features/settings/trash-kinds";
import { trashItems, type TrashItem, type TrashKind } from "@/features/settings/trash-model";
import { formatClockTime, safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import type { PhoneTrash } from "./contract";

type Clock = "12" | "24";

// Under the title the phone has room for a few words, so it says less than the table of the web
export function phoneTrashItems(trash: TrashData, how: { symbol: string; clock: Clock }): TrashItem[] {
  const blocks = new Map(trash.blocks.map((block) => [block.id, block]));
  const kinds = new Map(trash.transactions.map(({ id, category }) => [id, category]));
  return trashItems(trash, how).map((item) => {
    const block = item.kind === "block" ? blocks.get(item.id) : undefined;
    if (block) {
      const [month, day, hour, minute] = [block.start.slice(5, 7), block.start.slice(8, 10), block.start.slice(11, 13), block.start.slice(14, 16)];
      const when = block.start && ` o ${formatClockTime(Number(hour), Number(minute), how.clock)}`;
      return { ...item, title: block.title.trim() || "Blok", detail: block.series ? `blok cykliczny${when}` : when ? `blok, ${day}.${month}${when}` : "blok" };
    }
    if (item.kind === "transaction") {
      const [, amount] = item.detail.split(" · ");
      const category = kinds.get(item.id) ?? "";
      // Without a category its place has the kind
      const isKind = ["Przychód", "Przelew", "Korekta"].includes(category);
      const kind = isKind ? category.toLowerCase() : amount.startsWith("−") ? "wydatek" : "przychód";
      return { ...item, detail: `${kind} ${amount.replace("−", "").replace(",00", "")}${isKind ? "" : `, ${category}`}` };
    }
    const detail = item.kind === "habit" ? "nawyk" : item.detail.replace(/^Zadanie · Projekt · /, "zadanie z projektu ").replace(/ · (Strona|Podróż) · /, " · ").replaceAll(" · ", ", ");
    return { ...item, detail: detail.charAt(0).toLowerCase() + detail.slice(1) };
  });
}

export async function loadPhoneTrash(supabase: SupabaseClient<Database>, userId: string): Promise<PhoneTrash> {
  // Before the read, so emptying does not cover what is deleted while it runs
  const loadedAt = new Date().toISOString();
  const [profile, trash] = await Promise.all([supabase.from("profiles").select("timezone, currency, clock").eq("user_id", userId).maybeSingle(), loadTrash()]);
  if (profile.error) throw new Error(profile.error.message);
  if (!trash.ok) throw new Error(trash.message);
  const { timezone, currency, clock } = profile.data ?? {};
  return { loadedAt, timeZone: safeTimezone(timezone), items: phoneTrashItems(trash, { symbol: CURRENCY_SYMBOLS[currency ?? "PLN"] ?? "zł", clock: clock === "12" ? "12" : "24" }) };
}

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// logId: the entry of the restore log, for undoing
export async function restoreFromTrash(kind: TrashKind, id: string, title: string): Promise<{ ok: true; canUndo: boolean; logId: string | null } | { ok: false; message: string }> {
  const { restore, revert } = TRASH_ACTIONS[kind];
  const result = await restore(id);
  if (!result.ok) return { ok: false, message: result.message };
  const log = await noteRestore(title).catch(() => null);
  return { ok: true, canUndo: revert !== undefined, logId: log?.id ?? null };
}

export async function undoRestore(kind: TrashKind, id: string, logId: string | null): Promise<TrashOutcome> {
  const { revert } = TRASH_ACTIONS[kind];
  if (!revert) return { ok: false, message: SAVE_ERROR };
  const result = await revert(id);
  if (!result.ok) return { ok: false, message: result.message };
  if (logId) await forgetRestore(logId).catch(() => undefined);
  return { ok: true };
}

export async function removeForever(kind: TrashKind, id: string): Promise<TrashOutcome> {
  const result = await TRASH_ACTIONS[kind].remove(id);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}
