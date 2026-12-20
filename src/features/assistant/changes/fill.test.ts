import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hook } from "@/test-utils/memory-supabase";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { setHabitArchived, setHabitCheck } from "@/features/habits/actions";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { loadCalendar } from "@/features/calendar/load-calendar";
import { loadProjects } from "@/features/projects/load-projects";
import { setBlockStatus } from "@/features/today/status-actions";
import { applyChange, applyFill, chooseChange, declineChange, listChanges, redoChange, refreshChange, undoChange } from "./change-actions";
import { loadConversationChanges, loadLastCardKeys, loadRow, type Db } from "./change-store";
import { storeFill } from "./execute";
import { dateText, type FilledRow, type GapKind } from "./fill";
import { buildGaps } from "./gaps";
import { NOW, planDb, SAT, TODAY, uid, USER } from "./test-plan";

let db: ReturnType<typeof planDb>;
let before: Hook | undefined;
const supabase = () => db.client as unknown as Db;
const YESTERDAY = "2026-11-16";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  before = undefined;
  db = planDb({ before: (query) => before?.(query) });
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const clock = { today: TODAY, nowMin: 960 };
async function gapOf(kind: GapKind) {
  const [calendar, projects, habits] = [{ ...(await loadCalendar(supabase(), USER, { from: "2026-11-04", to: "2026-11-24" }, undefined, TODAY, { withStatuses: true })), asksToConfirm: true }, await loadProjects(supabase(), USER), await loadHabitsPage(supabase(), USER)];
  return buildGaps({ clock, question: "", calendar, projects, habits, sleepLogs: habits.sleepLogs }).find((g) => g.kind === kind)!;
}
let cards = 0;
async function store(kind: GapKind) {
  const { form } = await gapOf(kind);
  const { id } = await storeFill(supabase(), USER, form, { id: uid(`card${++cards}`), conversationId: "c1", messageId: "m1" });
  const at = (text: string) => {
    const row = form.card.rows.findIndex((r) => `${r.label} ${r.date ? dateText(r.date, TODAY) : ""} ${r.detail}`.includes(text));
    if (row < 0) throw new Error(`No row: ${text} in ${JSON.stringify(form.card.rows)}`);
    return row;
  };
  return { id, at };
}
const undated = (name: string) => db.all("project_tasks").find((t) => t.title === name)!;

describe("filling in", () => {
  it("saves only the rows with a value, with their own values, and goes back as one change", async () => {
    Object.assign(undated("Makieta"), { due_on: null });
    const start = db.plan();
    const { id, at } = await store("due");
    expect((await loadConversationChanges(supabase(), USER, "c1"))[0]).toMatchObject({ state: "open", kind: "proposal", canUndo: false, card: { type: "fill", title: "Uzupełnij terminy" } });
    expect(await applyFill(id, [{ row: at("Umowa"), value: SAT }])).toMatchObject({
      ok: true,
      change: { state: "applied", canUndo: true, card: { type: "change", title: "Terminy zapisane", rows: [["Umowa", "bez terminu", "sob. 21.11"]] } },
    });
    expect([undated("Umowa").due_on, undated("Makieta").due_on]).toEqual([SAT, null]);
    expect(await listChanges()).toMatchObject({ ok: true, changes: [{ id }] });
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone", card: { type: "change" } } });
    expect(db.plan()).toEqual(start);
    expect(await redoChange(id)).toMatchObject({ ok: true });
    expect(undated("Umowa").due_on).toBe(SAT);
  });

  it.each<[GapKind, string, FilledRow["value"], () => unknown]>([
    ["blocks", "Praca pon. 16.11", "partial", () => db.all("block_statuses").find((s) => s.block_id === uid("Praca") && s.occurrence_date === YESTERDAY)?.status === "partial"],
    ["habits", "Medytacja pon. 16.11", true, () => db.all("habit_checks").some((c) => c.habit_id === uid("Medytacja") && c.date === YESTERDAY)],
    ["nights", "15/16.11", { sleptAt: "23:30", wokeAt: "07:00" }, () => db.all("sleep_logs").some((l) => l.date === YESTERDAY && l.slept_at === "23:30")],
  ])("%s: saved, undone", async (kind, name, value, isSaved) => {
    const start = db.plan();
    const { id, at } = await store(kind);
    expect(await applyFill(id, [{ row: at(name), value }])).toMatchObject({ ok: true, change: { state: "applied" } });
    if (kind === "nights") expect((await loadConversationChanges(supabase(), USER, "c1"))[0].card).toMatchObject({ rows: [["Noc 15/16.11", "", "23:30–7:00 (7:30 h)"]] });
    expect(isSaved()).toBe(true);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(isSaved()).toBe(false);
    expect(db.plan()).toEqual(start);
  });

  it("ten rows are one card", async () => {
    db.all("project_tasks").push(...Array.from({ length: 12 }, (_, i) => ({ ...undated("Umowa"), id: uid(`t${i}`), title: `Zadanie ${i}` })));
    const start = db.plan();
    const { id } = await store("due");
    expect(await applyFill(id, Array.from({ length: 10 }, (_, row) => ({ row, value: SAT })))).toMatchObject({ ok: true });
    expect(db.all("project_tasks").filter((t) => t.due_on === SAT)).toHaveLength(10);
    expect(await undoChange(id)).toMatchObject({ ok: true });
    expect(db.plan()).toEqual(start);
  });

  it("a double click saves once, also with other values", async () => {
    const { id, at } = await store("due");
    const results = await Promise.all([applyFill(id, [{ row: at("Umowa"), value: SAT }]), applyFill(id, [{ row: at("Umowa"), value: "2026-11-25" }])]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const { due_on } = undated("Umowa");
    expect(await applyFill(id, [{ row: at("Umowa"), value: "2026-11-27" }])).toMatchObject({ ok: true, change: { state: "applied" } });
    expect(undated("Umowa").due_on).toBe(due_on);
  });

  it.each<[string, GapKind, unknown]>([
    ["no rows", "due", []],
    ["not a list", "due", "x"],
    ["a row that is not there", "due", [{ row: 9, value: SAT }]],
    ["a row twice", "due", [{ row: 0, value: SAT }, { row: 0, value: "2026-11-25" }]],
    ["a past date", "due", [{ row: 0, value: YESTERDAY }]],
    ["a date too far", "due", [{ row: 0, value: "2028-11-18" }]],
    ["not a date", "due", [{ row: 0, value: "2026-02-31" }]],
    ["a decision that does not exist", "blocks", [{ row: 0, value: "planned" }]],
    ["a date for a block", "blocks", [{ row: 0, value: SAT }]],
    ["an unticked habit", "habits", [{ row: 0, value: false }]],
    ["one hour", "nights", [{ row: 0, value: { sleptAt: "23:00" } }]],
    ["equal hours", "nights", [{ row: 0, value: { sleptAt: "23:00", wokeAt: "23:00" } }]],
    ["one good and one bad row", "habits", [{ row: 0, value: true }, { row: 1, value: "done" }]],
  ])("%s: nothing is saved", async (_, kind, values) => {
    const { id } = await store(kind);
    const start = db.plan();
    expect(await applyFill(id, values as FilledRow[])).toMatchObject({ ok: false, message: expect.stringContaining("Nic się nie zmieniło"), change: { state: "open", card: { type: "fill" } } });
    expect(db.plan()).toEqual(start);
  });

  it("forged operations and ids in a row are ignored", async () => {
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT, op: { taskId: uid("Makieta") }, taskId: uid("Makieta") } as never]);
    expect([undated("Umowa").due_on, undated("Makieta").due_on]).toEqual([SAT, "2026-11-20"]);
  });

  it("a card of another account, a missing one and a wrong id change nothing", async () => {
    const { id, at } = await store("due");
    const values = [{ row: at("Umowa"), value: SAT }];
    db.all("assistant_changes")[0].user_id = uid("stranger");
    for (const wrong of [id, uid("nobody"), "x"]) expect(await applyFill(wrong, values)).toMatchObject({ ok: false, change: null });
    expect(undated("Umowa").due_on).toBeNull();
  });

  it("cannot be applied without values through the other actions", async () => {
    const { id } = await store("habits");
    const start = db.plan();
    for (const call of [() => applyChange(id), () => redoChange(id), () => chooseChange(id, 0), () => undoChange(id)]) expect(await call()).toMatchObject({ ok: false });
    expect(db.plan()).toEqual(start);
    expect(JSON.stringify(await loadConversationChanges(supabase(), USER, "c1"))).not.toContain(uid("Medytacja"));
  });

  it("needs the permission at the moment of the click", async () => {
    const { id, at } = await store("nights");
    db.all("assistant_settings")[0].change_modules = ["projects"];
    expect(await applyFill(id, [{ row: at("15/16.11"), value: { sleptAt: "23:00", wokeAt: "07:00" } }])).toMatchObject({ ok: false, message: expect.stringContaining("wyłączone") });
    expect(db.all("sleep_logs")).toHaveLength(5);
  });
});

describe("what has changed since the card was made", () => {
  it("is left out and named, and the rest is saved", async () => {
    const { id, at } = await store("habits");
    await setHabitCheck(uid("Medytacja"), YESTERDAY, true);
    const result = await applyFill(id, [{ row: at("Medytacja wt. 17.11"), value: true }, { row: at("Medytacja pon. 16.11"), value: true }]);
    expect(result).toMatchObject({ ok: true, change: { state: "applied", card: { rows: [["Medytacja · wt. 17.11", "", "odhaczone"]] }, note: expect.stringMatching(/Bez zmian.*„Medytacja”: ten dzień jest już odhaczony/) } });
    // Only what the card has saved goes back
    await undoChange(id);
    expect(db.all("habit_checks").filter((c) => c.habit_id === uid("Medytacja")).map((c) => c.date)).toEqual([YESTERDAY]);
  });

  it("when it is everything, the card stays to fill in and says why", async () => {
    const [dates, blocks, habits] = [await store("due"), await store("blocks"), await store("habits")];
    Object.assign(undated("Umowa"), { due_on: "2026-11-28" });
    await setBlockStatus({ blockId: uid("Praca"), date: YESTERDAY, status: "missed", reason: "tired" });
    await setHabitArchived(uid("Medytacja"), true);
    const start = db.plan();
    expect(await applyFill(dates.id, [{ row: dates.at("Umowa"), value: SAT }])).toMatchObject({ ok: false, message: expect.stringContaining("ma już inny termin"), change: { state: "open", card: { type: "fill" } } });
    expect(await applyFill(blocks.id, [{ row: blocks.at("Praca pon. 16.11"), value: "done" }])).toMatchObject({ ok: false, message: expect.stringContaining("czy się udało") });
    expect(await applyFill(habits.id, [{ row: habits.at("Medytacja wt. 17.11"), value: true }])).toMatchObject({ ok: false, message: expect.stringContaining("nie ma już w planie") });
    expect(db.plan()).toEqual(start);
  });

  it("another thing under the same id is not touched", async () => {
    const { id, at } = await store("due");
    Object.assign(undated("Umowa"), { title: "Inne" });
    expect(await applyFill(id, [{ row: at("Umowa"), value: SAT }])).toMatchObject({ ok: false, message: expect.stringContaining("inną nazwę") });
    expect(undated("Inne").due_on).toBeNull();
  });

  it("a later edit is not undone without a question", async () => {
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT }]);
    Object.assign(undated("Umowa"), { due_on: "2026-11-28", updated_at: "x" });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("termin") });
    expect(undated("Umowa").due_on).toBe("2026-11-28");
  });

  it("an older card still says the days by date, and habits from before yesterday are left out", async () => {
    const [nights, habits] = [await store("nights"), await store("habits")];
    vi.setSystemTime(NOW.getTime() + 2 * 86_400_000);
    expect(await applyFill(nights.id, [{ row: nights.at("15/16.11"), value: { sleptAt: "23:00", wokeAt: "07:00" } }])).toMatchObject({ ok: true });
    expect(await applyFill(habits.id, [{ row: habits.at("Medytacja pon. 16.11"), value: true }])).toMatchObject({ ok: false, message: expect.stringContaining("„Medytacja”: Odhaczenie") });
  });
});

describe("undoing when one thing can no longer go back", () => {
  it("a deleted task is named first, and then the rest goes back", async () => {
    db.all("project_tasks").push({ ...undated("Umowa"), id: uid("Extra"), title: "Extra" });
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT }, { row: at("Extra"), value: SAT }]);
    undated("Extra").deleted_at = "2026-11-17T16:00:00Z";
    const changed = db.plan();
    const question = "„Extra”: tego już nie ma. Reszta wróci.";
    expect(await undoChange(id)).toMatchObject({ ok: false, message: question, conflict: question, change: { state: "applied" } });
    expect(db.plan()).toEqual(changed);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone", note: expect.stringContaining("„Extra”") } });
    expect([undated("Umowa").due_on, undated("Extra").due_on]).toEqual([null, SAT]);
  });

  it("a deleted block", async () => {
    const { id, at } = await store("blocks");
    const [gone, kept] = [at("Praca pon. 16.11"), at("Nauka niedz. 15.11")];
    await applyFill(id, [{ row: gone, value: "done" }, { row: kept, value: "done" }]);
    db.trashBlock(uid("Praca"));
    const decided = () => db.all("block_statuses").find((s) => s.block_id === uid("Nauka") && s.occurrence_date === "2026-11-15")?.status;
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringContaining("„Praca”: tego już nie ma") });
    expect(decided()).toBe("done");
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(decided()).toBeNull();
    expect(db.all("trash_items")).toHaveLength(1);
  });

  it("a project saved again whose old date has passed keeps its date", async () => {
    const project = db.all("projects")[0];
    Object.assign(project, { due_on: "2026-11-10" });
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT }, { row: at("cały projekt"), value: "2026-12-01" }]);
    Object.assign(project, { description: "Nowy", updated_at: "2026-11-17T16:00:00+00:00" });
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringMatching(/Poprzedni termin projektu „Fanaberia” już minął.*Reszta wróci\.$/) });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true });
    expect([undated("Umowa").due_on, project.due_on]).toEqual([null, "2026-12-01"]);
  });

  it("when nothing can go back, nothing is called undone", async () => {
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT }]);
    undated("Umowa").deleted_at = "2026-11-17T16:00:00Z";
    for (const force of [false, true]) expect(await undoChange(id, { force })).toMatchObject({ ok: false, message: expect.stringContaining("Nie da się cofnąć"), change: { state: "applied" } });
  });

  it("an undo cut in the middle ends as undone, without the gone thing", async () => {
    db.all("project_tasks").push({ ...undated("Umowa"), id: uid("Extra"), title: "Extra" });
    const { id, at } = await store("due");
    await applyFill(id, [{ row: at("Umowa"), value: SAT }, { row: at("Extra"), value: SAT }]);
    undated("Extra").deleted_at = "2026-11-17T16:00:00Z";
    await undoChange(id, { force: true });
    Object.assign(db.all("assistant_changes")[0], { state: "undoing", state_at: new Date(NOW.getTime() - 370_000).toISOString() });
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
  });
});

describe("when saving fails", () => {
  it("what was saved goes back and the fields return, with the next try possible", async () => {
    const { id, at } = await store("habits");
    const start = db.plan();
    let writes = 0;
    before = ({ table, op }) => (table === "habit_checks" && op === "insert" && ++writes === 2 ? "57014" : undefined);
    const values = [{ row: at("Medytacja wt. 17.11"), value: true as const }, { row: at("Medytacja pon. 16.11"), value: true as const }];
    expect(await applyFill(id, values)).toMatchObject({ ok: false, change: { state: "failed", canUndo: false, card: { type: "fill" } } });
    expect(db.plan()).toEqual(start);
    before = undefined;
    expect(await applyFill(id, values)).toMatchObject({ ok: true, change: { state: "applied", card: { type: "change" } } });
  });

  it("a killed function that saved nothing leaves the fields", async () => {
    const { id, at } = await store("nights");
    const row = db.all("assistant_changes")[0];
    const values = [{ row: at("15/16.11"), value: { sleptAt: "23:00", wokeAt: "07:00" } }];
    await applyFill(id, values);
    await undoChange(id);
    Object.assign(row, { state: "applying", undo: null, applied_at: null, state_at: new Date(NOW.getTime() - 370_000).toISOString() });
    expect(await refreshChange(id)).toMatchObject({ ok: true, change: { state: "failed", card: { type: "fill" } } });
    expect(await applyFill(id, values)).toMatchObject({ ok: true });
  });
});

it("putting it off saves nothing, and the fields can still be filled in later", async () => {
  const { id, at } = await store("due");
  expect(await declineChange(id)).toMatchObject({ ok: true, change: { state: "declined", card: { type: "fill", gap: "due" } } });
  expect(await applyFill(id, [{ row: at("Umowa"), value: SAT }])).toMatchObject({ ok: true });
});

it("an unfilled card is not what a short follow-up is about", async () => {
  db.all("assistant_messages").push({ id: "m1", conversation_id: "c1", user_id: USER, role: "assistant", status: "done", seq: 1 });
  const { id, at } = await store("due");
  expect(await loadLastCardKeys(supabase(), USER, "c1", "m2")).toEqual([]);
  await applyFill(id, [{ row: at("Umowa"), value: SAT }]);
  expect(await loadLastCardKeys(supabase(), USER, "c1", "m2")).toEqual([`task:${uid("Umowa")}`]);
  expect((await loadRow(supabase(), USER, id))!.ops).toHaveLength(1);
});
