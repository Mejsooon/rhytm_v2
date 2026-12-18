import { describe, expect, it } from "vitest";
import { planScopeChange } from "./scope";
import { expandOccurrences, type BlockRow } from "./occurrences";

function block(overrides: Partial<BlockRow>): BlockRow {
  return {
    id: "b1",
    user_id: "u1",
    title: "Blok",
    category_id: null,
    note: null,
    start_local: "2026-11-03T08:00:00",
    duration_min: 60,
    timezone: "Europe/Warsaw",
    recurrence: null,
    remind: false,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

// An occurrence of a block on the given day (really expanded)
function occurrence(b: BlockRow, date: string) {
  const found = expandOccurrences([b], [], date, date)[0];
  if (!found) throw new Error("brak wystąpienia " + date);
  return found;
}

describe("planScopeChange", () => {
  it("a one-off block + this + patch -> updateBlock", () => {
    const b = block({});
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-03"),
      scope: "this",
      patch: { title: "Nowy" },
    });
    expect(plan).toEqual({ kind: "updateBlock", patch: { title: "Nowy" } });
  });

  it("a one-off block + delete -> deleteBlock", () => {
    const b = block({});
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-03"),
      scope: "following",
      delete: true,
    });
    expect(plan).toEqual({ kind: "deleteBlock" });
  });

  it("recurring + this + a move to 09:00 -> a modified exception", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "this",
      patch: { startMin: 540 },
    });
    expect(plan).toEqual({
      kind: "upsertException",
      row: {
        block_id: "b1",
        user_id: "u1",
        occurrence_date: "2026-11-17",
        kind: "modified",
        new_start_local: "2026-11-17T09:00:00",
        new_duration_min: 60,
        new_title: "Blok",
      },
    });
  });

  it("recurring + this with values equal to the series (for example an undo) -> deleteException", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    // An occurrence changed earlier by an exception; the patch returns to the series title, time and duration
    const changed = { ...occurrence(b, "2026-11-17"), title: "Inny", startMin: 600, durationMin: 30 };
    const plan = planScopeChange({
      block: b,
      occurrence: changed,
      scope: "this",
      patch: { title: "Blok", startMin: 480, durationMin: 60 },
    });
    expect(plan).toEqual({ kind: "deleteException", date: "2026-11-17" });
  });

  it("recurring + this with a real change still saves an exception", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "this",
      patch: { title: "Blok", startMin: 480, durationMin: 45 },
    });
    expect(plan.kind).toBe("upsertException");
  });

  it("the exception uses the ORIGINAL date from the key when the occurrence was moved", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const moved = {
      ...occurrence(b, "2026-11-17"),
      date: "2026-11-18",
    };
    const plan = planScopeChange({
      block: b,
      occurrence: moved,
      scope: "this",
      patch: { title: "X" },
    });
    expect(plan.kind).toBe("upsertException");
    if (plan.kind === "upsertException") {
      expect(plan.row.occurrence_date).toBe("2026-11-17");
      expect(plan.row.new_start_local).toBe("2026-11-18T08:00:00");
    }
  });

  it("recurring + this + delete -> deleteTasksAndCancel", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "this",
      delete: true,
    });
    expect(plan).toEqual({ kind: "deleteTasksAndCancel", date: "2026-11-17" });
  });

  it("following on the first occurrence -> updateBlock / deleteBlock", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const o = occurrence(b, "2026-11-03");
    expect(
      planScopeChange({
        block: b,
        occurrence: o,
        scope: "following",
        patch: { title: "Nowy" },
      }),
    ).toEqual({ kind: "updateBlock", patch: { title: "Nowy" } });
    expect(
      planScopeChange({
        block: b,
        occurrence: o,
        scope: "following",
        delete: true,
      }),
    ).toEqual({ kind: "deleteBlock" });
  });

  it("the first occurrence is computed when the start date does not match the series (weekdays)", () => {
    // 2026-11-01 is a Sunday, the first weekdays occurrence is Monday 2026-11-02
    const b = block({
      start_local: "2026-11-01T08:00:00",
      recurrence: { freq: "weekdays" },
    });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-02"),
      scope: "following",
      delete: true,
    });
    expect(plan).toEqual({ kind: "deleteBlock" });
  });

  it("following on a middle one -> split with from and SQL keys", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "following",
      patch: {
        title: "Nowy",
        startMin: 570,
        categoryId: "c1",
        durationMin: 30,
      },
    });
    expect(plan).toEqual({
      kind: "split",
      from: "2026-11-17",
      patch: {
        title: "Nowy",
        start_time: "09:30",
        category_id: "c1",
        duration_min: 30,
      },
      delete: false,
    });
  });

  it("following + delete on a middle one -> split with delete", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "following",
      delete: true,
    });
    expect(plan).toEqual({
      kind: "split",
      from: "2026-11-17",
      patch: {},
      delete: true,
    });
  });

  it("all with a time change -> updateBlock with the new time", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "all",
      patch: { startMin: 600 },
    });
    expect(plan).toEqual({ kind: "updateBlock", patch: { startMin: 600 } });
  });

  it("all + delete -> deleteBlock", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "all",
      delete: true,
    });
    expect(plan).toEqual({ kind: "deleteBlock" });
  });

  it("all with a day change of +1 -> updateBlock with the series start moved by +1 day", () => {
    const b = block({ recurrence: { freq: "weekly" } }); // starts on 2026-11-03 (Tue)
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "all",
      patch: { date: "2026-11-18", title: "X" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: { date: "2026-11-04", title: "X" },
    });
  });

  it("all without a day change adds no date to the patch", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "all",
      patch: { date: "2026-11-17", title: "X" },
    });
    expect(plan).toEqual({ kind: "updateBlock", patch: { title: "X" } });
  });

  it("following on the first occurrence with a day change moves the series start", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-03"),
      scope: "following",
      patch: { date: "2026-11-05" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: { date: "2026-11-05" },
    });
  });

  it("a one-off block keeps the date from the patch", () => {
    const b = block({});
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-03"),
      scope: "all",
      patch: { date: "2026-11-09" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: { date: "2026-11-09" },
    });
  });
  it("all with a day change in a daily series -> rejected", () => {
    const b = block({ recurrence: { freq: "daily" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "all",
      patch: { date: "2026-11-18" },
    });
    expect(plan).toEqual({
      kind: "reject",
      message:
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
    });
  });

  it("following on the first weekdays occurrence with a day change -> rejected", () => {
    const b = block({
      start_local: "2026-11-02T08:00:00",
      recurrence: { freq: "weekdays" },
    });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-02"),
      scope: "following",
      patch: { date: "2026-11-03" },
    });
    expect(plan.kind).toBe("reject");
  });

  it("all with a day change in a custom series rotates the weekdays (with wrapping)", () => {
    // Mon + Sun, starts Mon 2026-11-02; a shift of +1: Tue + Mon
    const b = block({
      start_local: "2026-11-02T08:00:00",
      recurrence: { freq: "custom", byWeekday: [1, 7], until: "2026-12-31" },
    });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-09"),
      scope: "all",
      patch: { date: "2026-11-10" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: {
        date: "2026-11-03",
        recurrence: { freq: "custom", byWeekday: [1, 2], until: "2026-12-31" },
      },
    });
  });

  it("all with a day change of -1 in a custom series wraps Mon to Sun", () => {
    const b = block({
      start_local: "2026-11-02T08:00:00",
      recurrence: { freq: "custom", byWeekday: [1, 3] },
    });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-04"),
      scope: "all",
      patch: { date: "2026-11-03" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: {
        date: "2026-11-01",
        recurrence: { freq: "custom", byWeekday: [2, 7] },
      },
    });
  });

  it("all with a day change in a weekly series moves only the start (no recurrence)", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-10"),
      scope: "all",
      patch: { date: "2026-11-12" },
    });
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: { date: "2026-11-05" },
    });
  });

  it("all on a moved occurrence counts the shift from the visible date", () => {
    // The occurrence of Tue 17 Nov moved to Wed 18 Nov; the user moves it to Thu 19 Nov
    const b = block({ recurrence: { freq: "weekly" } }); // starts on Tue 2026-11-03
    const moved = {
      ...occurrence(b, "2026-11-17"),
      date: "2026-11-18",
    };
    const plan = planScopeChange({
      block: b,
      occurrence: moved,
      scope: "all",
      patch: { date: "2026-11-19" },
    });
    // +1 day from the visible date (not +2 from the original one)
    expect(plan).toEqual({
      kind: "updateBlock",
      patch: { date: "2026-11-04" },
    });
  });

  it("all on a moved occurrence with the date equal to the visible one does not move the series", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const moved = {
      ...occurrence(b, "2026-11-17"),
      date: "2026-11-18",
    };
    const plan = planScopeChange({
      block: b,
      occurrence: moved,
      scope: "all",
      patch: { date: "2026-11-18", title: "X" },
    });
    expect(plan).toEqual({ kind: "updateBlock", patch: { title: "X" } });
  });

  it("following with a day change on a middle occurrence -> rejected (instead of silently skipped)", () => {
    const b = block({ recurrence: { freq: "weekly" } });
    const plan = planScopeChange({
      block: b,
      occurrence: occurrence(b, "2026-11-17"),
      scope: "following",
      patch: { date: "2026-11-18", title: "X" },
    });
    expect(plan).toEqual({
      kind: "reject",
      message: "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.",
    });
  });
});
