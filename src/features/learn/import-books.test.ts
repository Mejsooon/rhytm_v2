import { describe, expect, it } from "vitest";

import type { PageField } from "@/features/pages/fields";
import { TEMPLATES } from "@/features/pages/templates";
import { booksFromTable } from "./import-books";

// Pola szablonu Książki; id pola i opcji = klucz szablonu
const POLA: PageField[] = TEMPLATES.books.fields.map((f, position) => ({
  id: f.key,
  name: f.name,
  type: f.type,
  position,
  isTitle: f.is_title ?? false,
  config: { ...f.config, options: f.config?.options?.map(({ key, label, color }) => ({ id: key, label, color })) },
}));
const zmien = (id: string, o: Partial<PageField>) => POLA.map((f) => (f.id === id ? { ...f, ...o } : f));
const dodaj = (o: Partial<PageField> & Pick<PageField, "id" | "name" | "type">): PageField => ({ position: 9, isTitle: false, config: {}, ...o });
const wiersz = (values: Record<string, unknown>, deletedAt: string | null = null) => ({ id: "r1", values, createdAt: "2026-09-01T10:00:00+00:00", deletedAt });
const jedna = (values: Record<string, unknown>, pola = POLA) => booksFromTable(pola, [wiersz(values)], null)[0];

const opcje = (...labels: string[]) => ({ options: labels.map((label) => ({ id: label, label, color: "" })) });

describe("booksFromTable", () => {
  it("komplet pól", () => {
    expect(jedna({ title: " Diuna ", author: "Frank Herbert", status: "read", progress: 100, rating: 5, date: "2026-06-15" })).toEqual({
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

  it("statusy: z szablonu, „Porzucone” i nieznane", () => {
    const pola = zmien("status", { config: opcje("Czytam", "Przeczytane", "Chcę przeczytać", "Porzucone", "Pożyczone") });
    const status = (s: unknown, o: Record<string, unknown> = {}) => jedna({ title: "x", status: s, ...o }, pola).status;
    expect(["Czytam", "Przeczytane", "Chcę przeczytać", "Porzucone"].map((s) => status(s))).toEqual(["now", "read", "want", "drop"]);
    expect(status("Pożyczone", { date: "2026-01-02", progress: 40 })).toBe("read");
    expect(status("Pożyczone", { progress: 40 })).toBe("now");
    expect(status("Pożyczone", { progress: 0 })).toBe("want");
    expect(status(undefined)).toBe("want");
    expect(status("skasowana opcja", { date: "2026-01-02" })).toBe("read");
  });

  it("postęp, ocena i data zostają przy każdym statusie", () => {
    expect(jedna({ title: "x", status: "want", progress: 30, rating: 4, date: "2025-01-02" })).toMatchObject({ status: "want", progress_pct: 30, rating: 4, finished_on: "2025-01-02" });
  });

  it("kolumny Status i Ocena o zmienionej nazwie działają, gdy są jedyne tego typu", () => {
    const pola = zmien("status", { name: "Stan" }).map((f) => (f.id === "rating" ? { ...f, name: "Gwiazdki" } : f));
    expect(jedna({ title: "x", status: "reading", rating: 3 }, pola)).toMatchObject({ status: "now", rating: 3 });
    const dwie = [...pola, dodaj({ id: "s2", name: "Forma", type: "status", config: opcje("Czytam") })];
    expect(jedna({ title: "x", status: "read", s2: "Czytam" }, dwie).status).toBe("want");
  });

  it("„Liczba stron” i „Data zakupu” nie wchodzą", () => {
    const pola = [
      dodaj({ id: "str", name: "Liczba stron", type: "number", config: { number_format: "plain" } }),
      dodaj({ id: "zakup", name: "Data zakupu", type: "date" }),
      ...POLA.filter((f) => f.id !== "progress" && f.id !== "date"),
    ];
    expect(jedna({ title: "x", str: 45, zakup: "2026-02-03" }, pola)).toMatchObject({ progress_pct: null, finished_on: null, status: "want" });
    // „Postęp” przerobiony na zwykłą liczbę to już nie procenty
    expect(jedna({ title: "x", progress: 45 }, zmien("progress", { config: { number_format: "plain" } })).progress_pct).toBeNull();
  });

  it("śmieciowe wartości są puste, jedna nie psuje reszty", () => {
    const pct = (progress: unknown) => jedna({ title: "x", progress }).progress_pct;
    expect([-5, 250, "abc", null, {}].map(pct)).toEqual([null, null, null, null, null]);
    expect([45.5, "45", 0].map(pct)).toEqual([46, 45, 0]);
    const ocena = (rating: unknown) => jedna({ title: "x", rating }).rating;
    expect([4.6, 5, 0, 9, -1, "abc", [], undefined].map(ocena)).toEqual([5, 5, 0, 0, 0, 0, 0, 0]);
    expect(jedna({ title: "x", author: 7, rating: 4, date: "2026-02-31" })).toMatchObject({ title: "x", author: "", rating: 4, finished_on: null });
  });

  it("pusty tytuł to „Bez tytułu”, długi zostaje cały", () => {
    expect([undefined, "", "   ", 12].map((title) => jedna({ title }).title)).toEqual(["Bez tytułu", "Bez tytułu", "Bez tytułu", "Bez tytułu"]);
    expect(jedna({ title: "x".repeat(400) }).title).toHaveLength(400);
    // tytuł to kolumna tytułowa, jakkolwiek się nazywa
    expect(jedna({ title: "Diuna" }, zmien("title", { name: "Nazwa" })).title).toBe("Diuna");
  });

  it("Kosz: data strony dla każdej książki, wcześniejsze usunięcie wiersza zostaje", () => {
    const strona = "2026-11-10T08:00:00+00:00";
    const r = booksFromTable(POLA, [wiersz({ title: "a" }), wiersz({ title: "b" }, "2026-11-01T08:00:00+00:00")], strona);
    expect(r.map((b) => b.deleted_at)).toEqual([strona, "2026-11-01T08:00:00+00:00"]);
    expect(booksFromTable(POLA, [wiersz({ title: "b" }, "2026-11-01T08:00:00+00:00")], null)[0].deleted_at).toBe("2026-11-01T08:00:00+00:00");
  });
});
