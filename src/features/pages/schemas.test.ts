import { describe, expect, it } from "vitest";

import { importOptionsSchema, storedSettingsSchema } from "./schemas";

it("ustawienia bazy: ukryte kolumny do 200 pozycji, widoków do 30", () => {
  const widok = { id: "w1", name: "Widok", layout: "table", filters: [], sort: [], hidden_field_ids: [] as string[], group_by: null, date_field: null, hide_title: false };
  const ok = (views: object[]) => storedSettingsSchema.safeParse({ version: 2, views, active_view_id: "w1", column_widths: {} }).success;
  expect(ok([{ ...widok, hidden_field_ids: ["a".repeat(64)] }])).toBe(true);
  expect(ok([{ ...widok, hidden_field_ids: ["a".repeat(65)] }])).toBe(false);
  expect(ok([{ ...widok, hidden_field_ids: Array(201).fill("a") }])).toBe(false);
  expect(ok(Array(31).fill(widok))).toBe(false);
  // Bez `icon` i `grouping` wysyła karta otwarta przed wdrożeniem
  expect(storedSettingsSchema.parse({ version: 2, views: [widok], active_view_id: "w1", column_widths: {} }).views[0]).toMatchObject({ icon: "", grouping: null });
  expect(ok([{ ...widok, icon: "lucide:star#0" }])).toBe(true);
  expect(ok([{ ...widok, icon: "https://x.test/a.png" }])).toBe(false);
});

describe("importOptionsSchema", () => {
  it("odrzuca opcję z pustą etykietą", () => {
    expect(importOptionsSchema.safeParse({ "new:0": [{ id: "o", label: "", color: "#15803d" }] }).success).toBe(false);
    expect(importOptionsSchema.safeParse({ "new:0": [{ id: "o", label: "A", color: "#15803d" }] }).success).toBe(true);
  });
});

