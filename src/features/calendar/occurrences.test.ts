import { describe, expect, it } from "vitest";
import {
  expandOccurrences,
  type BlockRow,
  type ExceptionRow,
} from "./occurrences";

// A full block row with sensible defaults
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

function exception(overrides: Partial<ExceptionRow>): ExceptionRow {
  return {
    block_id: "b1",
    user_id: "u1",
    occurrence_date: "2026-11-10",
    kind: "cancelled",
    new_start_local: null,
    new_duration_min: null,
    new_title: null,
    trip_id: null,
    ...overrides,
  };
}

const datesOf = (o: { date: string }[]) => o.map((x) => x.date);

describe("expandOccurrences", () => {
  it("weekly: 4 Tuesdays in November", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "weekly" } })],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual([
      "2026-11-03",
      "2026-11-10",
      "2026-11-17",
      "2026-11-24",
    ]);
    expect(results[0]).toMatchObject({
      key: "b1:2026-11-03",
      startMin: 480,
      durationMin: 60,
      recurring: true,
      modified: false,
    });
  });

  it("weekly with until inclusive", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "weekly", until: "2026-11-17" } })],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual(["2026-11-03", "2026-11-10", "2026-11-17"]);
  });

  it("weekdays: Mon–Fri in the week of 16–22 Nov", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "weekdays" } })],
      [],
      "2026-11-16",
      "2026-11-22",
    );
    expect(datesOf(results)).toEqual([
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
    ]);
  });

  it("custom [1,3]: Mondays and Wednesdays", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "custom", byWeekday: [1, 3] } })],
      [],
      "2026-11-16",
      "2026-11-22",
    );
    expect(datesOf(results)).toEqual(["2026-11-16", "2026-11-18"]);
  });

  it("daily with until before the start gives 0 occurrences", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "daily", until: "2026-10-01" } })],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(results).toHaveLength(0);
  });

  it("daily does not go before start_local", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "daily" } })],
      [],
      "2026-11-01",
      "2026-11-05",
    );
    expect(datesOf(results)).toEqual(["2026-11-03", "2026-11-04", "2026-11-05"]);
  });

  it("a cancelled exception removes the occurrence", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "weekly" } })],
      [exception({ occurrence_date: "2026-11-10" })],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual(["2026-11-03", "2026-11-17", "2026-11-24"]);
  });

  it("a modified exception overrides the start, duration and title", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "weekly" } })],
      [
        exception({
          occurrence_date: "2026-11-17",
          kind: "modified",
          new_start_local: "2026-11-17T09:30:00",
          new_duration_min: 30,
          new_title: "Inny",
        }),
      ],
      "2026-11-17",
      "2026-11-17",
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      date: "2026-11-17",
      startMin: 570,
      durationMin: 30,
      title: "Inny",
      modified: true,
    });
  });

  it("a one-off block outside the range is not included", () => {
    expect(
      expandOccurrences([block({})], [], "2026-11-10", "2026-11-30"),
    ).toHaveLength(0);
    expect(
      expandOccurrences([block({})], [], "2026-11-01", "2026-11-30"),
    ).toHaveLength(1);
  });

  it("a one-off block is not recurring", () => {
    const [o] = expandOccurrences([block({})], [], "2026-11-01", "2026-11-30");
    expect(o.recurring).toBe(false);
    expect(o.recurrence).toBeNull();
  });

  it("a series that started before the range gives occurrences in the range", () => {
    const results = expandOccurrences(
      [
        block({
          start_local: "2026-01-06T08:00:00",
          recurrence: { freq: "weekly" },
        }),
      ],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual([
      "2026-11-03",
      "2026-11-10",
      "2026-11-17",
      "2026-11-24",
    ]);
  });

  it("DST: 08:00 does not shift when the clocks change", () => {
    const spring = expandOccurrences(
      [
        block({
          start_local: "2026-03-24T08:00:00",
          recurrence: { freq: "weekly" },
        }),
      ],
      [],
      "2026-03-22",
      "2026-04-05",
    );
    expect(datesOf(spring)).toEqual(["2026-03-24", "2026-03-31"]);
    expect(spring.map((o) => o.startMin)).toEqual([480, 480]);

    const autumn = expandOccurrences(
      [
        block({
          start_local: "2026-10-20T08:00:00",
          recurrence: { freq: "weekly" },
        }),
      ],
      [],
      "2026-10-18",
      "2026-11-01",
    );
    expect(datesOf(autumn)).toContain("2026-10-27");
    expect(autumn.every((o) => o.startMin === 480)).toBe(true);
  });

  it("sorts by date and time", () => {
    const results = expandOccurrences(
      [
        block({ id: "a", start_local: "2026-11-03T10:00:00" }),
        block({ id: "b", start_local: "2026-11-03T08:00:00" }),
        block({ id: "c", start_local: "2026-11-02T20:00:00" }),
      ],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(results.map((o) => o.blockId)).toEqual(["c", "b", "a"]);
  });
});

describe("expandOccurrences — moves and edge cases", () => {
  const series = block({ recurrence: { freq: "weekly" } });
  const moved = exception({
    occurrence_date: "2026-11-17",
    kind: "modified",
    new_start_local: "2026-11-19T09:30:00",
  });

  it("one moved to another day is on the new date with the key of the original one", () => {
    const results = expandOccurrences(
      [series],
      [moved],
      "2026-11-16",
      "2026-11-22",
    );
    const o = results.find((x) => x.date === "2026-11-19");
    expect(o).toMatchObject({
      key: "b1:2026-11-17",
      startMin: 570,
      modified: true,
    });
    expect(results.some((x) => x.date === "2026-11-17")).toBe(false);
  });

  it("the range 18–20 Nov includes the moved one although the original (17 Nov) is outside", () => {
    const results = expandOccurrences(
      [series],
      [moved],
      "2026-11-18",
      "2026-11-20",
    );
    expect(results.map((x) => x.key)).toEqual(["b1:2026-11-17"]);
    expect(results[0].date).toBe("2026-11-19");
  });

  it("the range 16–17 Nov does not include the one moved out of it", () => {
    const results = expandOccurrences(
      [series],
      [moved],
      "2026-11-16",
      "2026-11-17",
    );
    expect(results).toHaveLength(0);
  });

  it("an exception for a day without an occurrence of the series is ignored", () => {
    const unrelated = exception({
      occurrence_date: "2026-11-18",
      kind: "modified",
      new_start_local: "2026-11-19T09:30:00",
    });
    expect(
      expandOccurrences([series], [unrelated], "2026-11-18", "2026-11-20"),
    ).toHaveLength(0);
  });

  it("an unknown freq gives no occurrences", () => {
    const invalid = block({ recurrence: { freq: "yearly" } as never });
    expect(
      expandOccurrences([invalid], [], "2026-11-01", "2026-11-30"),
    ).toHaveLength(0);
  });

  it("custom without byWeekday or with an empty list gives no occurrences", () => {
    expect(
      expandOccurrences(
        [block({ recurrence: { freq: "custom" } })],
        [],
        "2026-11-01",
        "2026-11-30",
      ),
    ).toHaveLength(0);
    expect(
      expandOccurrences(
        [block({ recurrence: { freq: "custom", byWeekday: [] } })],
        [],
        "2026-11-01",
        "2026-11-30",
      ),
    ).toHaveLength(0);
  });

  it("modified with empty new_* fields keeps the block values", () => {
    const [o] = expandOccurrences(
      [series],
      [exception({ occurrence_date: "2026-11-17", kind: "modified" })],
      "2026-11-17",
      "2026-11-17",
    );
    expect(o).toMatchObject({
      date: "2026-11-17",
      startMin: 480,
      durationMin: 60,
      title: "Blok",
      modified: true,
    });
  });

  it("modified on a one-off block", () => {
    const [o] = expandOccurrences(
      [block({})],
      [
        exception({
          occurrence_date: "2026-11-03",
          kind: "modified",
          new_title: "Nowy",
          new_duration_min: 90,
        }),
      ],
      "2026-11-01",
      "2026-11-30",
    );
    expect(o).toMatchObject({
      title: "Nowy",
      durationMin: 90,
      recurring: false,
      modified: true,
    });
  });

  it("weekly starting on a Sunday", () => {
    const results = expandOccurrences(
      [
        block({
          start_local: "2026-11-01T08:00:00",
          recurrence: { freq: "weekly" },
        }),
      ],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual([
      "2026-11-01",
      "2026-11-08",
      "2026-11-15",
      "2026-11-22",
      "2026-11-29",
    ]);
  });

  it("until equal to the start date gives one occurrence", () => {
    const results = expandOccurrences(
      [block({ recurrence: { freq: "daily", until: "2026-11-03" } })],
      [],
      "2026-11-01",
      "2026-11-30",
    );
    expect(datesOf(results)).toEqual(["2026-11-03"]);
  });
});

it("days outside the years of the app do not start an endless walk", () => {
  const daily = block({ start_local: "1000-01-01T08:00:00", recurrence: { freq: "daily" } });
  expect(expandOccurrences([daily], [], "9999-12-31", "9999-12-31")).toEqual([]);
  expect(expandOccurrences([daily], [], "2099-12-30", "9999-12-31").map((o) => o.date)).toEqual(["2099-12-30", "2099-12-31"]);
  expect(expandOccurrences([daily], [], "0001-01-01", "2000-01-01").map((o) => o.date)).toEqual(["2000-01-01"]);
});
