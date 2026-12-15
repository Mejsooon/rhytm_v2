// Kształt wierszy i ustawień tabeli stron (jak w bazie)

// Blok treści wiersza: tekst, nagłówek, zadanie (on = odhaczone), zdjęcie (path w buckecie page-images, v = podpis), link (v = adres, title = nazwa karty)
export type RowBlock = {
  id: string;
  t: "text" | "h" | "todo" | "img" | "link";
  v: string;
  on?: boolean;
  path?: string;
  title?: string;
};

// Wiersz tabeli; tyle wystarcza Subskrypcjom i CSV
export type TableRow = {
  id: string;
  values: Record<string, unknown>;
  position: number;
  deletedAt: string | null;
  // Ostatnia zmiana wiersza (page_rows.updated_at); brak w wierszach tworzonych po stronie klienta
  updatedAt?: string | null;
};

// Wiersz strony użytkownika
export type PageRow = TableRow & {
  // Wiersz nadrzędny; null = wiersz główny
  parentId: string | null;
  // Treść i jej wersja (save_row_body odrzuca zapis ze starą)
  body: RowBlock[];
  bodyVersion: number;
};

export type SortKey = { field_id: string; dir: "asc" | "desc" };

export type FilterCond = {
  field_id: string;
  op:
    | "checked"
    | "unchecked"
    | "in"
    | "gte"
    | "lte"
    | "contains"
    | "not_contains"
    // Liczba równa value
    | "equals"
    | "before"
    | "after"
    | "empty"
    | "not_empty"
    // Data od dziś do dziś+N dni (value: liczba dni)
    | "within_days"
    // Rok daty równy rokowi dziś
    | "this_year"
    // Wybór spoza listy value
    | "not_in"
    // Tekst różny od value (bez wielkości liter); puste odrzucone
    | "not_equals";
  value?: unknown;
};

export type TableSettings = {
  sort: SortKey[];
  filters: FilterCond[];
  hidden_field_ids: string[];
  // Dawne stopki i karty podsumowań: zostają w bazie, ekran ich nie czyta
  column_summaries: Record<string, unknown>;
  pinned_cards: unknown[];
  // Szerokości kolumn w px (id pola → szerokość, min. 80); brak wpisu = domyślna
  column_widths: Record<string, number>;
  // Zapisane widoki poza „Wszystkie”
  views: TableView[];
  // null = „Wszystkie”
  active_view_id: string | null;
  // Grupowanie i układ „Wszystkich”
  group_by: string | null;
  layout: "table" | "board" | "cards";
  // Sortowanie i ukryte kolumny „Wszystkich”, gdy otwarty jest zapisany widok; null = otwarte są „Wszystkie”
  all_view?: { sort: SortKey[]; hidden_field_ids: string[] } | null;
  // id widoku albo "all" → klucze zwiniętych grup
  collapsed_groups: Record<string, string[]>;
  // Roczny cel (Książki); null = domyślne 12
  year_goal: number | null;
};

// Widok zapisany w ustawieniach tabeli (poza „Wszystkie”)
export type TableView = {
  id: string;
  name: string;
  filters: FilterCond[];
  sort: SortKey[];
  group_by: string | null;
  layout: "table" | "board";
  hidden_field_ids: string[];
};

// Ustawienia w takiej postaci, w jakiej budują je szablony: bez kluczy widoków i grup
// (brakujące klucze czytamy z domyślnymi wartościami)
export type StoredTableSettings = Omit<
  TableSettings,
  "views" | "active_view_id" | "group_by" | "layout" | "all_view" | "collapsed_groups" | "year_goal"
>;

// Tekst do porównań: małe litery bez polskich znaków diakrytycznych (ł nie rozkłada się w NFD)
export function bezOgonkow(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
}
