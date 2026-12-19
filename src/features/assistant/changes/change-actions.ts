"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { idSchema } from "@/features/calendar/schemas";
import { createClient } from "@/lib/supabase/server";
import { loadAccess, type Access } from "../access";
import { advance, isOverLimit, loadRecentRows, loadRow, MAX_APPLIED_PER_DAY, toView, type ChangeRow, type ChangeState, type ChangeView, type Db } from "./change-store";
import { runApply, runChoice, runUndo, settle, type Outcome } from "./execute";

// change: the card as it is now, so that the screen need not reload it; null = there is no such change.
// conflict: what was changed later; undoChange with force undoes it anyway. made: of chooseChange, the change it made.
export type ChangeResult = { ok: true; change: ChangeView; made?: ChangeView } | { ok: false; message: string; conflict?: string; change: ChangeView | null };

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const NO_CHANGE = "Nie znaleziono tej zmiany.";
const CHANGES_OFF = "Zmiany w tym module są wyłączone. Włączysz je w Ustawieniach. Nic się nie zmieniło.";
const LIMIT = `Dziś jest już ${MAX_APPLIED_PER_DAY} zmian, więcej zrobisz jutro. Nic się nie zmieniło.`;
const PROGRESS = "Ta zmiana właśnie się zapisuje. Poczekaj chwilę.";

type Ready = { supabase: Db; userId: string; access: Access; row: ChangeRow };
const refused = (message: string, row: ChangeRow | null = null): ChangeResult => ({ ok: false, message, change: row && toView(row) });
const toResult = ({ ok, row, message, conflict }: Outcome): ChangeResult =>
  ok ? { ok: true, change: toView(row) } : { ok: false, message: message ?? SAVE_ERROR, ...(conflict !== undefined && { conflict }), change: toView(row) };

async function session(): Promise<{ supabase: Db; userId: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  return { supabase, userId: user.id };
}

// from: the states the action works from. done: the state it leads to; being there already is a success, because a
// second click and a second window want the same.
async function withRow(id: string, from: ChangeState[], done: ChangeState, run: (ready: Ready) => Promise<ChangeResult>): Promise<ChangeResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return refused(NO_CHANGE);
  try {
    const access = await loadAccess(supabase, userId);
    const stored = access.enabled ? await loadRow(supabase, userId, id) : null;
    if (!stored) return refused(NO_CHANGE);
    const row = await settle(supabase, userId, stored);
    if (row.state === done) return { ok: true, change: toView(row) };
    if (row.state === "applying" || row.state === "undoing") return refused(PROGRESS, row);
    if (!from.includes(row.state)) return refused("Ta karta wygląda już inaczej.", row);
    return await run({ supabase, userId, access, row });
  } catch (error) {
    console.error("Assistant change action", (error as { code?: string } | null)?.code ?? (error as Error)?.name);
    return refused(SAVE_ERROR);
  }
}

// The consent that counts is the one at the click, not the one at the question
const isAllowed = ({ access, row }: Ready, modules = row.card.modules) => modules.every((module) => access.changeModules.includes(module));

async function apply(ready: Ready): Promise<ChangeResult> {
  const { supabase, userId, access, row } = ready;
  if (row.kind === "choice") return refused("Wybierz jedną z odpowiedzi.", row);
  if (!isAllowed(ready)) return refused(CHANGES_OFF, row);
  if (await isOverLimit(supabase, userId)) return refused(LIMIT, row);
  return toResult(await runApply(supabase, userId, row, access.sources));
}

// "Zastosuj", also after "Nie teraz"
export async function applyChange(id: string): Promise<ChangeResult> {
  return withRow(id, ["open", "declined"], "applied", apply);
}

// "Przywróć zmianę"
export async function redoChange(id: string): Promise<ChangeResult> {
  return withRow(id, ["undone"], "applied", apply);
}

// "Nie teraz"
export async function declineChange(id: string): Promise<ChangeResult> {
  return withRow(id, ["open"], "declined", async ({ supabase, userId, row }) => {
    const declined = await advance(supabase, userId, row, { state: "declined", card: { ...row.card, note: null } });
    return declined ? { ok: true, change: toView(declined) } : refused(PROGRESS, row);
  });
}

// A button of a choice card
export async function chooseChange(id: string, optionIndex: number): Promise<ChangeResult> {
  return withRow(id, ["open", "declined"], "applied", async (ready) => {
    const { supabase, userId, access, row } = ready;
    if (row.kind !== "choice" || !z.number().int().min(0).max(9).safeParse(optionIndex).success) return refused("Nie ma takiej odpowiedzi.", row);
    const isChange = row.card.type === "choice" && row.card.options[optionIndex]?.card;
    if (isChange && !isAllowed(ready)) return refused(CHANGES_OFF, row);
    if (isChange && (await isOverLimit(supabase, userId))) return refused(LIMIT, row);
    const { outcome, child } = await runChoice(supabase, userId, row, optionIndex, access.sources);
    const result = toResult(outcome);
    return result.ok && child ? { ...result, made: toView(child) } : result;
  });
}

// Also without a consent: whoever withdraws it must still be able to take the changes back
export async function undoChange(id: string, options: { force?: boolean } = {}): Promise<ChangeResult> {
  return withRow(id, ["applied"], "undone", async ({ supabase, userId, row }) =>
    row.kind === "choice" ? refused("Cofnij zmianę, która z tego wyszła.", row) : toResult(await runUndo(supabase, userId, row, options?.force === true)),
  );
}

// For a card that shows "applying" or "undoing": finishes what a killed function left behind, at the earliest after two
// minutes
export async function refreshChange(id: string): Promise<ChangeResult> {
  const { supabase, userId } = await session();
  if (!idSchema.safeParse(id).success) return refused(NO_CHANGE);
  try {
    const row = await loadRow(supabase, userId, id);
    return row ? { ok: true, change: toView(await settle(supabase, userId, row)) } : refused(NO_CHANGE);
  } catch (error) {
    console.error("Assistant change refresh", (error as { code?: string } | null)?.code ?? (error as Error)?.name);
    return refused(SAVE_ERROR);
  }
}

// "Ostatnie zmiany" in Settings, 30 days, also without a consent
export async function listChanges(): Promise<{ ok: true; changes: ChangeView[] } | { ok: false; message: string }> {
  const { supabase, userId } = await session();
  try {
    return { ok: true, changes: (await loadRecentRows(supabase, userId)).map(toView) };
  } catch (error) {
    console.error("Assistant changes", (error as Error)?.message);
    return { ok: false, message: "Nie udało się wczytać zmian. Spróbuj ponownie." };
  }
}
