// Carries out an action of the app on the account in memory, the way an answer does, and undoes it
import { vi } from "vitest";

import { redoChange, undoChange, type ChangeResult } from "../changes/change-actions";
import { runDecision } from "../changes/execute";
import { planDb, TODAY, USER } from "../changes/test-plan";
import { planAction, type PlannedAction } from ".";
import { changeableModules, type ChangeModule, type ReadModule } from "../sources";
import type { Env } from "./core";

export type Account = ReturnType<typeof planDb>;
const ALL = changeableModules(["calendar", "projects", "sport", "habits", "money", "learn", "travel", "food"] as ReadModule[]);

export function openAccount(): Account {
  const db = planDb();
  db.tables.profiles[0].modules = ["projekty", "pieniadze", "nauka", "podroze", "odzywianie"];
  Object.assign(db.tables.assistant_settings[0], { read_modules: ALL, change_modules: ALL });
  // Like in the real table: every row has all the columns
  db.tables.runs = db.tables.runs.map((r) => ({ difficulty: null, feeling: null, kcal: null, weight_kg_snapshot: null, ...r }));
  return db;
}
export const envOf = (db: Account): Env => ({ supabase: db.client as never, userId: USER, clock: { today: TODAY as Env["clock"]["today"], nowMin: 960 }, mayUse: () => true });
export const plan = (db: Account, name: string, input: object, modules: readonly ChangeModule[] = ALL): Promise<PlannedAction> => planAction(name, input, modules, envOf(db));

// The rows that count for a comparison, without what the database sets by itself
export const tables = (db: Account, ...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, db.all(name).map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => key !== "updated_at").sort()))).sort()]));

export async function carryOut(db: Account, name: string, input: object): Promise<{ undo: (o?: { force?: boolean }) => Promise<ChangeResult>; redo: () => Promise<ChangeResult>; planned: PlannedAction }> {
  const planned = await plan(db, name, input);
  const outcome = await runDecision(db.client as never, USER, { outcome: "done", text: "", card: planned.card, ops: [planned.op] }, { conversationId: "c", messageId: "m", busy: [], sources: [] });
  if (!outcome?.ok) throw new Error(`Not carried out: ${outcome?.message}`);
  return { planned, undo: (o) => undoChange(outcome.row.id, o), redo: () => redoChange(outcome.row.id) };
}

export const quiet = () => void vi.spyOn(console, "error").mockImplementation(() => {});
