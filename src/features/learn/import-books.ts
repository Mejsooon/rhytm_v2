// A one-time import of books from the old table (a page made from the "Książki" template). Every value is cleaned on its
// own: a bad one becomes empty, so that one row does not block the rest.
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldType, type PageField } from "@/features/pages/fields";
import type { BookStatus } from "./model";

// Keys = learn_books columns; ensure_learn fills in the rest
export type NewBook = {
  title: string;
  author: string;
  status: BookStatus;
  progress_pct: number | null;
  rating: number;
  finished_on: IsoDate | null;
  source_row_id: string;
  created_at: string;
  deleted_at: string | null;
};

const STATUSES = new Map<string, BookStatus>([
  ["Czytam", "now"],
  ["Przeczytane", "read"],
  ["Chcę przeczytać", "want"],
  ["Porzucone", "drop"],
]);

export function booksFromTable(
  fields: PageField[],
  rows: { id: string; values: Record<string, unknown>; createdAt: string; deletedAt: string | null }[],
  pageDeletedAt: string | null,
): NewBook[] {
  const byName = (name: string, type: FieldType) => fields.find((f) => !f.isTitle && f.type === type && f.name.trim() === name);
  const single = (fields: PageField[]) => (fields.length === 1 ? fields[0] : undefined);
  const title = fields.find((f) => f.isTitle);
  const author = byName("Autor", "text");
  const date = byName("Przeczytana", "date");
  const status = byName("Status", "status") ?? single(fields.filter((f) => f.type === "status"));
  const rating = byName("Ocena", "rating") ?? single(fields.filter((f) => f.type === "rating"));
  // Progress is recognized by percentages, so that "Liczba stron" does not come in as one
  const percents = fields.filter((f) => f.type === "number" && f.config.number_format === "percent");
  const progress = percents.find((f) => f.name.trim() === "Postęp") ?? single(percents);

  return rows.map((r) => {
    const value = (f: PageField | undefined) => (f ? normalizeValue(f, r.values[f.id]) : null);
    const text = (f: PageField | undefined) => String(value(f) ?? "").trim();
    // The rating as a plain number, because normalizeValue rejects fractional ratings
    const integer = (f: PageField | undefined, max: number) => {
      const n = value(f && { ...f, type: "number" });
      return typeof n === "number" && n >= 0 && n <= max ? Math.round(n) : null;
    };
    const finished_on = value(date) as IsoDate | null;
    const progress_pct = integer(progress, 100);
    const label = status?.config.options?.find((o) => o.id === value(status))?.label.trim() ?? "";
    return {
      title: text(title) || "Bez tytułu",
      author: text(author),
      status: STATUSES.get(label) ?? (finished_on ? "read" : progress_pct ? "now" : "want"),
      progress_pct,
      rating: integer(rating, 5) ?? 0,
      finished_on,
      source_row_id: r.id,
      created_at: r.createdAt,
      deleted_at: r.deletedAt ?? pageDeletedAt,
    };
  });
}
