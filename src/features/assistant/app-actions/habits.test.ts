import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { changedThings, planAction } from ".";
import { NOW, TODAY, uid, USER, WED } from "../changes/test-plan";
import { refOf } from "./core";
import { habits } from "./habits";
import { CHILDREN, withHabits, YESTERDAY } from "./test-habits";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";

type Row = Record<string, unknown>;
let db: Account;
const TABLES = ["habits", "habit_schedules", "habit_blocks", "habit_checks", "habit_progress", "habit_notes", "sleep_logs", "trash_items"];
const [MEDITATION, READING] = [refOf(uid("Medytacja")), refOf(uid("Czytanie"))];
const habit = (name: string) => db.all("habits").find((h) => h.name === name)!;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  withHabits(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

// Changes, looks, undoes, and everything is as it was
async function thereAndBack(name: string, input: object, look: () => void) {
  const before = tables(db, ...TABLES);
  const { planned, undo } = await carryOut(db, name, input);
  look();
  expect(tables(db, ...TABLES)).not.toEqual(before);
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...TABLES)).toEqual(before);
  return planned;
}

describe("habits for the agent", () => {
  it("adds a habit with everything the form has", async () => {
    const input = { name: "Woda", days: [1, 3, 5], goal: { amount: 2, unit: "l" }, remind: "08:30", icon: "water", color: "lupek", block: refOf(uid("Nauka")), pinned: true };
    const planned = await thereAndBack("save_habit", input, () => {
      expect(habit("Woda")).toMatchObject({ goal_qty: 2, goal_unit: "l", remind_at: "08:30", icon: "water", color: "lupek", show_on_today: true, pinned: true });
      expect(db.all("habit_schedules").at(-1)).toMatchObject({ habit_id: habit("Woda").id, valid_from: TODAY, schedule_type: "weekdays", weekdays: [1, 3, 5] });
      expect(db.all("habit_blocks").at(-1)).toMatchObject({ habit_id: habit("Woda").id, block_id: uid("Nauka") });
    });
    expect(planned.card.rows).toEqual([["Woda", "", "pn, śr, pt · cel 2 l · przypomnienie 08:30 · widać na Dziś · w bloku „Nauka”"]]);
  });

  it("does not tell the name of a block when Calendar may not be read", async () => {
    const input = { name: "Woda", block: refOf(uid("Nauka")) };
    const { card } = await planAction("save_habit", input, ["habits"], { ...envOf(db), mayUse: () => false });
    expect(card.rows[0][2]).toContain("w bloku z Kalendarza");
    expect(JSON.stringify(card)).not.toContain("Nauka");
  });

  it("edits only the given fields", async () => {
    const planned = await thereAndBack("save_habit", { id: READING, timesPerWeek: 4, countsReading: true, block: "none" }, () => {
      expect(habit("Czytanie")).toMatchObject({ goal_qty: 30, goal_unit: "min", counts_reading: true, icon: "book" });
      expect(db.all("habit_schedules").filter((s) => s.habit_id === uid("Czytanie"))).toMatchObject([{ schedule_type: "daily" }, { valid_from: TODAY, schedule_type: "times_per_week", times_per_week: 4 }]);
      expect(db.all("habit_blocks").find((b) => b.habit_id === uid("Czytanie"))).toMatchObject({ valid_to: YESTERDAY });
    });
    expect(planned.card.rows[0]).toEqual(["Czytanie", "codziennie · nie liczy się do czytania", "4× w tygodniu · liczy się do czytania · bez bloku"]);
    await thereAndBack("save_habit", { id: READING, name: "Lektura", goal: "none", today: false }, () => expect(habit("Lektura")).toMatchObject({ goal_qty: null, goal_unit: null, show_on_today: false }));
  });

  it("archives, resumes and deletes a habit", async () => {
    const versions = () => db.all("habit_schedules").filter((s) => s.habit_id === uid("Medytacja")).map((s) => s.schedule_type);
    await thereAndBack("archive_habit", { id: MEDITATION }, () => expect(versions()).toEqual(["daily", "paused"]));
    Object.assign(db.all("habit_schedules").find((s) => s.habit_id === uid("Medytacja"))!, { valid_from: "2026-01-01" });
    db.all("habit_schedules").push({ habit_id: uid("Medytacja"), user_id: USER, valid_from: "2026-11-10", schedule_type: "paused", weekdays: [], times_per_week: null });
    await thereAndBack("archive_habit", { id: MEDITATION, archived: false }, () => expect(versions()).toEqual(["daily", "paused", "daily"]));
    expect(await plan(db, "delete_habit", { id: READING })).toMatchObject({ needsClick: true });
    await thereAndBack("delete_habit", { id: READING }, () => {
      expect(db.all("trash_items")).toHaveLength(1);
      expect(db.all("habit_checks")).toEqual([]);
    });
  });

  it("checks, unchecks and sets the amount of any day", async () => {
    const day = (date: string) => [db.all("habit_checks").find((c) => c.habit_id === uid("Czytanie") && c.date === date)?.minutes, db.all("habit_progress").find((c) => c.habit_id === uid("Czytanie") && c.date === date)?.qty];
    await thereAndBack("set_habit_day", { id: MEDITATION, date: "2026-11-12" }, () => expect(db.all("habit_checks").at(-1)).toMatchObject({ habit_id: uid("Medytacja"), date: "2026-11-12" }));
    await thereAndBack("set_habit_day", { id: READING, date: YESTERDAY, done: false }, () => expect(day(YESTERDAY)).toEqual([undefined, undefined]));
    await thereAndBack("set_habit_day", { id: READING, date: YESTERDAY, amount: 20 }, () => expect(day(YESTERDAY)).toEqual([undefined, 20]));
    const planned = await thereAndBack("set_habit_day", { id: READING, amount: 35 }, () => expect(day(TODAY)).toEqual([35, undefined]));
    expect(planned.card.rows[0]).toEqual(["Czytanie, dziś", "10 z 30 min", "35 z 30 min, odhaczone"]);
  });

  it("undoing a new habit never takes the days ticked later along", async () => {
    const { undo } = await carryOut(db, "save_habit", { name: "Spacer" });
    db.all("habit_checks").push({ habit_id: habit("Spacer").id, user_id: USER, date: TODAY, minutes: null });
    expect(await undo({ force: true })).toMatchObject({ ok: false, message: expect.stringContaining("doszło później") });
    expect(habit("Spacer")).toBeDefined();
    db.tables.habit_checks = db.all("habit_checks").filter((c) => c.habit_id !== habit("Spacer").id);
    expect(await undo()).toMatchObject({ ok: true });
  });

  it("several days of one habit are different things", async () => {
    const days = await Promise.all(["2026-11-12", "2026-11-13"].map((date) => plan(db, "set_habit_day", { id: MEDITATION, date })));
    expect(new Set(days.map((x) => changedThings(x.op)[0])).size).toBe(2);
    const nights = await Promise.all(["2026-11-15", "2026-11-16"].map((date) => plan(db, "save_night", { date, slept: "23:00", woke: "07:00" })));
    expect(new Set(nights.map((x) => changedThings(x.op)[0])).size).toBe(2);
  });

  it("adds and deletes a note", async () => {
    await thereAndBack("add_habit_note", { habit: MEDITATION, text: "Spokojnie" }, () => expect(db.all("habit_notes").at(-1)).toMatchObject({ habit_id: uid("Medytacja"), date: TODAY, text: "Spokojnie" }));
    await thereAndBack("delete_habit_note", { id: refOf(uid("note")) }, () => expect(db.all("habit_notes")).toEqual([]));
  });

  it("adds, corrects and deletes a night", async () => {
    await thereAndBack("save_night", { date: YESTERDAY, slept: "23:40", woke: "06:50", feeling: 4, wakeups: 1, tags: ["Stres"], note: "Upał" }, () => expect(db.all("sleep_logs").find((n) => n.date === YESTERDAY)).toMatchObject({ slept_at: "23:40", woke_at: "06:50", feeling: 4, wakeups: 1, tags: ["Stres"], note: "Upał" }));
    db.all("sleep_logs").find((n) => n.date === TODAY)!.feeling = 5;
    await thereAndBack("save_night", { woke: "08:15" }, () => expect(db.all("sleep_logs").find((n) => n.date === TODAY)).toMatchObject({ slept_at: "23:00", woke_at: "08:15", feeling: 5 }));
    expect(await plan(db, "delete_night", { date: TODAY })).toMatchObject({ needsClick: true });
    await thereAndBack("delete_night", { date: TODAY }, () => expect(db.all("sleep_logs")).toHaveLength(4));
  });

  it("says what is wrong", async () => {
    const refused = (name: string, input: object, text: RegExp) => expect(plan(db, name, input)).rejects.toThrow(text);
    await refused("save_habit", { days: [1] }, /potrzebuje name/);
    await refused("save_habit", { id: MEDITATION, name: "Medytacja" }, /już tak wygląda/);
    await refused("save_habit", { id: MEDITATION, countsReading: true }, /minutach/);
    await refused("save_habit", { id: MEDITATION, block: refOf(uid("Fryzjer")) }, /powtarzalnym/);
    await refused("set_habit_day", { id: "#00000000" }, /Nie ma takiego nawyku/);
    await refused("set_habit_day", { id: MEDITATION, date: WED }, /jeszcze nie było/);
    await refused("set_habit_day", { id: MEDITATION, amount: 5 }, /nie ma celu/);
    await refused("set_habit_day", { id: READING, date: YESTERDAY, done: true }, /już w tym stanie/);
    await refused("archive_habit", { id: MEDITATION, archived: false }, /nie jest w archiwum/);
    await refused("save_night", { date: YESTERDAY, feeling: 3 }, /Podaj slept i woke/);
    await refused("save_night", { slept: "07:00" }, /muszą się różnić/);
    for (let i = 0; i < 1000; i++) db.all("habit_notes").push({ id: `${i}`, habit_id: uid("Medytacja"), user_id: USER, date: TODAY, text: "x" });
    await refused("delete_habit", { id: MEDITATION }, /za długą historię/);
  });

  it("hides a new habit from today when it is full there", async () => {
    for (const name of ["A", "B", "C"]) {
      db.all("habits").push({ ...habit("Medytacja"), id: uid(name), name });
      db.all("habit_schedules").push({ habit_id: uid(name), user_id: USER, valid_from: "2026-01-01", schedule_type: "daily", weekdays: [], times_per_week: null });
    }
    await expect(plan(db, "save_habit", { name: "D", today: true })).rejects.toThrow(/jest już 5 nawyków/);
    await thereAndBack("save_habit", { name: "D" }, () => expect(habit("D").show_on_today).toBe(false));
  });

  it("lists habits, notes and nights", async () => {
    const lines = await habits.list(envOf(db), {});
    expect(lines).toEqual(expect.arrayContaining([
      expect.stringMatching(`^${READING} nawyk „Czytanie”, codziennie, cel 30 min, widać na Dziś, w bloku ${refOf(uid("Nauka"))}, odhaczone 4.11–17.11: 16.11 \\(45\\), zaczęte: 17.11 \\(10\\)$`),
      `${refOf(uid("note"))} notatka z ${YESTERDAY} do nawyku „Czytanie”: Dobra książka`,
      `Noc z pobudką ${TODAY}: 23:00–07:00 (8 h)`,
    ]));
    expect(await habits.list(envOf(db), { name: "książka" })).toHaveLength(1);
  });
});
