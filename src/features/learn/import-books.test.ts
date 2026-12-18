import { describe, expect, it } from "vitest";

import type { PageField } from "@/features/pages/fields";
import { TEMPLATES } from "@/features/pages/templates";
import { booksFromTable } from "./import-books";

// Fields of the "Książki" template; the id of a field and an option = the template key
const FIELDS: PageField[] = TEMPLATES.books.fields.map((f, position) => ({
  id: f.key,
  name: f.name,
  type: f.type,
  position,
  isTitle: f.is_title ?? false,
  config: { ...f.config, options: f.config?.options?.map(({ key, label, color }) => ({ id: key, label, color })) },
}));
const change = (id: string, o: Partial<PageField>) => FIELDS.map((f) => (f.id === id ? { ...f, ...o } : f));
const add = (o: Partial<PageField> & Pick<PageField, "id" | "name" | "type">): PageField => ({ position: 9, isTitle: false, config: {}, ...o });
const row = (values: Record<string, unknown>, deletedAt: string | null = null) => ({ id: "r1", values, createdAt: "2026-09-01T10:00:00+00:00", deletedAt });
const one = (values: Record<string, unknown>, fields = FIELDS) => booksFromTable(fields, [row(values)], null)[0];

const options = (...labels: string[]) => ({ options: labels.map((label) => ({ id: label, label, color: "" })) });

describe("booksFromTable", () => {
  it("the full set of fields", () => {
    expect(one({ title: " Diuna ", author: "Frank Herbert", status: "read", progress: 100, rating: 5, date: "2026-06-15" })).toEqual({
      title: "Diuna",
      author: "Frank Herbert",
      status: "read",
      progress_pct: 100,
      rating: 5,
      finished_on: "2026-06-15",
      source_row_id: "r1",
      created_at: "2026-09-01T10:00:00+00:00",
      deleted_at: null,
    });
  });

  it("statuses: from the template, \"Porzucone\" and unknown ones", () => {
    const fields = change("status", { config: options("Czytam", "Przeczytane", "Chcę przeczytać", "Porzucone", "Pożyczone") });
    const status = (s: unknown, o: Record<string, unknown> = {}) => one({ title: "x", status: s, ...o }, fields).status;
    expect(["Czytam", "Przeczytane", "Chcę przeczytać", "Porzucone"].map((s) => status(s))).toEqual(["now", "read", "want", "drop"]);
    expect(status("Pożyczone", { date: "2026-01-02", progress: 40 })).toBe("read");
    expect(status("Pożyczone", { progress: 40 })).toBe("now");
    expect(status("Pożyczone", { progress: 0 })).toBe("want");
    expect(status(undefined)).toBe("want");
    expect(status("skasowana opcja", { date: "2026-01-02" })).toBe("read");
  });

  it("progress, rating and date stay for every status", () => {
    expect(one({ title: "x", status: "want", progress: 30, rating: 4, date: "2025-01-02" })).toMatchObject({ status: "want", progress_pct: 30, rating: 4, finished_on: "2025-01-02" });
  });

  it("renamed \"Status\" and \"Ocena\" columns work when they are the only ones of their type", () => {
    const fields = change("status", { name: "Stan" }).map((f) => (f.id === "rating" ? { ...f, name: "Gwiazdki" } : f));
    expect(one({ title: "x", status: "reading", rating: 3 }, fields)).toMatchObject({ status: "now", rating: 3 });
    const two = [...fields, add({ id: "s2", name: "Forma", type: "status", config: options("Czytam") })];
    expect(one({ title: "x", status: "read", s2: "Czytam" }, two).status).toBe("want");
  });

  it("\"Liczba stron\" and \"Data zakupu\" are left out", () => {
    const fields = [
      add({ id: "str", name: "Liczba stron", type: "number", config: { number_format: "plain" } }),
      add({ id: "purchase", name: "Data zakupu", type: "date" }),
      ...FIELDS.filter((f) => f.id !== "progress" && f.id !== "date"),
    ];
    expect(one({ title: "x", str: 45, purchase: "2026-02-03" }, fields)).toMatchObject({ progress_pct: null, finished_on: null, status: "want" });
    // "Postęp" turned into a plain number is no longer a percentage
    expect(one({ title: "x", progress: 45 }, change("progress", { config: { number_format: "plain" } })).progress_pct).toBeNull();
  });

  it("junk values are empty, one does not spoil the rest", () => {
    const pct = (progress: unknown) => one({ title: "x", progress }).progress_pct;
    expect([-5, 250, "abc", null, {}].map(pct)).toEqual([null, null, null, null, null]);
    expect([45.5, "45", 0].map(pct)).toEqual([46, 45, 0]);
    const rating = (rating: unknown) => one({ title: "x", rating }).rating;
    expect([4.6, 5, 0, 9, -1, "abc", [], undefined].map(rating)).toEqual([5, 5, 0, 0, 0, 0, 0, 0]);
    expect(one({ title: "x", author: 7, rating: 4, date: "2026-02-31" })).toMatchObject({ title: "x", author: "", rating: 4, finished_on: null });
  });

  it("an empty title is \"Bez tytułu\", a long one stays whole", () => {
    expect([undefined, "", "   ", 12].map((title) => one({ title }).title)).toEqual(["Bez tytułu", "Bez tytułu", "Bez tytułu", "Bez tytułu"]);
    expect(one({ title: "x".repeat(400) }).title).toHaveLength(400);
    // The title is the title column, whatever its name
    expect(one({ title: "Diuna" }, change("title", { name: "Nazwa" })).title).toBe("Diuna");
  });

  it("Trash: the page date for every book, an earlier deletion of a row stays", () => {
    const page = "2026-11-10T08:00:00+00:00";
    const r = booksFromTable(FIELDS, [row({ title: "a" }), row({ title: "b" }, "2026-11-01T08:00:00+00:00")], page);
    expect(r.map((b) => b.deleted_at)).toEqual([page, "2026-11-01T08:00:00+00:00"]);
    expect(booksFromTable(FIELDS, [row({ title: "b" }, "2026-11-01T08:00:00+00:00")], null)[0].deleted_at).toBe("2026-11-01T08:00:00+00:00");
  });
});
