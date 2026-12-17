import { describe, expect, it } from "vitest";
import { occurrenceProgress, type TaskRow } from "./model";

function task(overrides: Partial<TaskRow>): TaskRow {
  return {
    id: "t",
    user_id: "u1",
    title: "Zadanie",
    done: false,
    done_at: null,
    due_date: null,
    block_id: "b1",
    occurrence_date: "2026-11-17",
    position: 0,
    created_at: null,
    project_task_id: null,
    ...overrides,
  };
}

describe("occurrenceProgress", () => {
  it("counts only the tasks of the given block and date", () => {
    const tasks = [
      task({ block_id: "b1", occurrence_date: "2026-11-17", done: true }),
      task({ block_id: "b1", occurrence_date: "2026-11-17" }),
      task({ block_id: "b1", occurrence_date: "2026-11-24", done: true }),
      task({ block_id: "b2", occurrence_date: "2026-11-17", done: true }),
      task({ block_id: "b3", occurrence_date: "2026-11-17" }),
    ];
    expect(occurrenceProgress(tasks, "b1", "2026-11-17")).toEqual({
      done: 1,
      total: 2,
    });
  });
});
