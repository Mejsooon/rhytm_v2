import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const actions = vi.hoisted(() => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn(), toggleTask: vi.fn(), setBlockStatus: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: actions.setHabitCheck, setHabitProgress: actions.setHabitProgress }));
vi.mock("@/features/tasks/actions", () => ({ toggleTask: actions.toggleTask }));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus: actions.setBlockStatus }));

import type { BlockState, HabitState, PhoneChange } from "./changes";
import { changeSchema, saveChange } from "./save-change";

const ID = "b1000000-0000-4000-8000-000000000001";
const date = "2026-12-23";
const at = "2026-12-23T18:00:00.000Z";
type Row = { data?: unknown; error?: unknown };
const db = (rows: Record<string, Row>) => ({ from: (name: string) => fakeTable(rows[name] ?? {}) }) as never;

const task = (seen: boolean, done: boolean): PhoneChange => ({ kind: "task", id: ID, seen: [{ done: seen }], target: { done }, at });
const block = (seen: BlockState["status"], target: BlockState): PhoneChange => ({ kind: "block", blockId: ID, date, seen: [{ status: seen, reason: null }], target, at });
const habit = (seen: HabitState, target: HabitState): PhoneChange => ({ kind: "habit", habitId: ID, date, seen: [seen], target, at });
const open: HabitState = { done: false, amount: null };

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset().mockResolvedValue({ ok: true });
});

describe("tasks", () => {
  it("saves with the moment of the decision when nothing changed since", async () => {
    expect(await saveChange(db({ tasks: { data: { done: false } } }), task(false, true))).toEqual({ outcome: "saved" });
    expect(actions.toggleTask).toHaveBeenCalledWith({ id: ID, done: true, at });
  });

  it("a repeated sending changes nothing", async () => {
    expect(await saveChange(db({ tasks: { data: { done: true } } }), task(false, true))).toEqual({ outcome: "saved" });
    expect(actions.toggleTask).not.toHaveBeenCalled();
  });

  it("a deleted task is gone, a failed reading is not", async () => {
    expect(await saveChange(db({ tasks: { data: null } }), task(false, true))).toEqual({ outcome: "gone" });
    expect(await saveChange(db({ tasks: { data: null, error: { message: "timeout" } } }), task(false, true))).toEqual({ outcome: "failed" });
  });

  it("tells a refusal from a failure that is worth repeating", async () => {
    actions.toggleTask.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    expect(await saveChange(db({ tasks: { data: { done: false } } }), task(false, true))).toEqual({ outcome: "failed" });
    actions.toggleTask.mockResolvedValueOnce({ ok: false, message: "Nie wolno." });
    expect(await saveChange(db({ tasks: { data: { done: false } } }), task(false, true))).toEqual({ outcome: "refused", message: "Nie wolno." });
  });
});

describe("blocks", () => {
  const rows = (status: string | null, reason: string | null = null) => db({ blocks: { data: { id: ID } }, block_statuses: { data: status && { status, reason } } });

  it("another status set elsewhere stays, and the phone gets both", async () => {
    expect(await saveChange(rows("partial"), block(null, { status: "done", reason: null }))).toEqual({ outcome: "conflict", current: { status: "partial", reason: null } });
    expect(actions.setBlockStatus).not.toHaveBeenCalled();
  });

  it("the choice of the user saves over the state from the conflict", async () => {
    expect(await saveChange(rows("partial"), block("partial", { status: "done", reason: null }))).toEqual({ outcome: "saved" });
    expect(actions.setBlockStatus).toHaveBeenCalledWith({ blockId: ID, date, status: "done", reason: null, at });
  });

  it("the same status on both sides is no conflict, and a reason is not lost", async () => {
    expect(await saveChange(rows("missed", "tired"), block(null, { status: "missed", reason: null }))).toEqual({ outcome: "saved" });
    expect(actions.setBlockStatus).not.toHaveBeenCalled();
    expect(await saveChange(rows("missed"), block(null, { status: "missed", reason: "tired" }))).toEqual({ outcome: "saved" });
    expect(actions.setBlockStatus).toHaveBeenCalledOnce();
  });

  it("an undo after a lost answer is saved, not taken for a conflict", async () => {
    const undo: PhoneChange = { kind: "block", blockId: ID, date, seen: [{ status: null, reason: null }, { status: "done", reason: null }], target: { status: null, reason: null }, at };
    expect(await saveChange(rows("done"), undo)).toEqual({ outcome: "saved" });
    expect(actions.setBlockStatus).toHaveBeenCalledWith(expect.objectContaining({ status: null }));
  });
});

describe("habits", () => {
  const rows = (goal: [number, string] | null, check: { minutes: number | null } | null, qty: number | null = null) =>
    db({ habits: { data: { goal_qty: goal?.[0] ?? null, goal_unit: goal?.[1] ?? null } }, habit_checks: { data: check }, habit_progress: { data: qty === null ? null : { qty } } });

  it("checks, unchecks and saves progress with the function of the web", async () => {
    await saveChange(rows(null, null), habit(open, { done: true, amount: null }));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith(ID, date, true, undefined);
    await saveChange(rows([30, "min"], { minutes: null }), habit({ done: true, amount: 30 }, open));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith(ID, date, false, undefined);
    await saveChange(rows([30, "min"], null), habit(open, { done: true, amount: 45 }));
    expect(actions.setHabitCheck).toHaveBeenLastCalledWith(ID, date, true, 45);
    await saveChange(rows([8, "szkl."], null, 5), habit({ done: false, amount: 5 }, { done: false, amount: 6 }));
    expect(actions.setHabitProgress).toHaveBeenLastCalledWith(ID, date, 6);
  });

  it("checking off without knowing the progress is no conflict", async () => {
    expect(await saveChange(rows([8, "szkl."], null, 3), habit(open, { done: true, amount: null }))).toEqual({ outcome: "saved" });
    expect(actions.setHabitCheck).toHaveBeenCalledOnce();
  });

  it("different progress on both sides is a conflict", async () => {
    expect(await saveChange(rows([8, "szkl."], null, 7), habit({ done: false, amount: 5 }, { done: false, amount: 6 }))).toEqual({ outcome: "conflict", current: { done: false, amount: 7 } });
  });
});

it("accepts only whole changes with a moment", () => {
  expect(changeSchema.safeParse(task(false, true)).success).toBe(true);
  expect(changeSchema.safeParse({ ...task(false, true), at: "yesterday" }).success).toBe(false);
  expect(changeSchema.safeParse({ ...task(false, true), seen: [] }).success).toBe(false);
  expect(changeSchema.safeParse(block(null, { status: "done", reason: "tired" })).success).toBe(false);
});
