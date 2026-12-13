// Jednorazowe przejęcie książek z dawnej tabeli (strona z szablonu Książki). Każda wartość jest czyszczona osobno:
// zła daje pustą, żeby jeden wiersz nie zablokował reszty.
import type { IsoDate } from "@/components/controls/calendar-math";
import { normalizeValue, type FieldType, type PageField } from "@/features/pages/fields";
import type { BookStatus } from "./model";

// Klucze = kolumny learn_books; resztę uzupełnia ensure_learn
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

const STATUSY = new Map<string, BookStatus>([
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
  const poNazwie = (name: string, type: FieldType) => fields.find((f) => !f.isTitle && f.type === type && f.name.trim() === name);
  const jedyne = (pola: PageField[]) => (pola.length === 1 ? pola[0] : undefined);
  const tytul = fields.find((f) => f.isTitle);
  const autor = poNazwie("Autor", "text");
  const data = poNazwie("Przeczytana", "date");
  const status = poNazwie("Status", "status") ?? jedyne(fields.filter((f) => f.type === "status"));
  const ocena = poNazwie("Ocena", "rating") ?? jedyne(fields.filter((f) => f.type === "rating"));
  // Postęp poznajemy po procentach, żeby „Liczba stron” nie weszła jako procent
  const procenty = fields.filter((f) => f.type === "number" && f.config.number_format === "percent");
  const postep = procenty.find((f) => f.name.trim() === "Postęp") ?? jedyne(procenty);

  return rows.map((r) => {
    const wartosc = (f: PageField | undefined) => (f ? normalizeValue(f, r.values[f.id]) : null);
    const tekst = (f: PageField | undefined) => String(wartosc(f) ?? "").trim();
    // Ocena jako zwykła liczba, bo normalizeValue odrzuca oceny niecałkowite
    const calkowita = (f: PageField | undefined, max: number) => {
      const n = wartosc(f && { ...f, type: "number" });
      return typeof n === "number" && n >= 0 && n <= max ? Math.round(n) : null;
    };
    const finished_on = wartosc(data) as IsoDate | null;
    const progress_pct = calkowita(postep, 100);
    const etykieta = status?.config.options?.find((o) => o.id === wartosc(status))?.label.trim() ?? "";
    return {
      title: tekst(tytul) || "Bez tytułu",
      author: tekst(autor),
      status: STATUSY.get(etykieta) ?? (finished_on ? "read" : progress_pct ? "now" : "want"),
      progress_pct,
      rating: calkowita(ocena, 5) ?? 0,
      finished_on,
      source_row_id: r.id,
      created_at: r.createdAt,
      deleted_at: r.deletedAt ?? pageDeletedAt,
    };
  });
}
