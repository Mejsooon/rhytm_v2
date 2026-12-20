import { uid, USER } from "../changes/test-plan";
import type { Account } from "./test-actions";

type Row = Record<string, unknown>;
export const CHILDREN = ["habit_schedules", "habit_blocks", "habit_checks", "habit_progress", "habit_notes"];
export const YESTERDAY = "2026-11-16";

export function withHabits(db: Account): void {
  db.tables.habit_notes = [{ id: uid("note"), habit_id: uid("Czytanie"), user_id: USER, date: YESTERDAY, text: "Dobra książka", created_at: "2026-11-16T20:00:00Z" }];
  const known = db.client.rpc;
  // A short port of the function from the migration: the cascade and the Trash
  db.client.rpc = (async (name: string, args: { p_id: string }) => {
    if (name !== "trash_habit") return known(name, args);
    const own = db.all("habits").find((h) => h.id === args.p_id)!;
    db.all("trash_items").push({ id: own.id, user_id: USER, kind: "habit", title: own.name, payload: { habit: { ...own } } });
    db.tables.habits = db.all("habits").filter((h) => h !== own);
    for (const table of CHILDREN) db.tables[table] = db.all(table).filter((x: Row) => x.habit_id !== own.id);
    return { data: null, error: null };
  }) as typeof known;
}
