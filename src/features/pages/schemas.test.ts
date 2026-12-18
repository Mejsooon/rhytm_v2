import { describe, expect, it } from "vitest";

import { importOptionsSchema, storedSettingsSchema } from "./schemas";

it("database settings: up to 200 hidden columns and 30 views", () => {
  const view = { id: "w1", name: "Widok", layout: "table", filters: [], sort: [], hidden_field_ids: [] as string[], group_by: null, date_field: null, hide_title: false };
  const ok = (views: object[]) => storedSettingsSchema.safeParse({ version: 2, views, active_view_id: "w1", column_widths: {} }).success;
  expect(ok([{ ...view, hidden_field_ids: ["a".repeat(64)] }])).toBe(true);
  expect(ok([{ ...view, hidden_field_ids: ["a".repeat(65)] }])).toBe(false);
  expect(ok([{ ...view, hidden_field_ids: Array(201).fill("a") }])).toBe(false);
  expect(ok(Array(31).fill(view))).toBe(false);
  // A tab opened before the deployment sends no `icon` or `grouping`
  expect(storedSettingsSchema.parse({ version: 2, views: [view], active_view_id: "w1", column_widths: {} }).views[0]).toMatchObject({ icon: "", grouping: null });
  expect(ok([{ ...view, icon: "lucide:star#0" }])).toBe(true);
  expect(ok([{ ...view, icon: "https://x.test/a.png" }])).toBe(false);
});

describe("importOptionsSchema", () => {
  it("rejects an option with an empty label", () => {
    expect(importOptionsSchema.safeParse({ "new:0": [{ id: "o", label: "", color: "#15803d" }] }).success).toBe(false);
    expect(importOptionsSchema.safeParse({ "new:0": [{ id: "o", label: "A", color: "#15803d" }] }).success).toBe(true);
  });
});

