// Kształt wierszy i ustawień baz danych w Stronach (jak w bazie)
import type { DocBlock } from "./doc-model";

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
  body: DocBlock[];
  bodyVersion: number;
  // Zapis z icons.ts; pusty = brak
  icon: string;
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

// Grupowanie tabeli; klucze grup opisuje RowGroup (group-model)
export type Grouping = {
  field_id: string;
  dir: "asc" | "desc";
  // Kolejność ustawiona ręcznie; pusta = według `dir`
  order: string[];
  hidden: string[];
  collapsed: string[];
  hide_empty: boolean;
};

export type ViewLayout = "table" | "board" | "cards" | "list" | "calendar";

// Widok bazy (r. 16): każdy ma własny układ, filtr, sortowanie i ukryte kolumny
export type TableView = {
  id: string;
  name: string;
  // Własna ikona (zapis z icons.ts); pusta = ikona układu
  icon: string;
  layout: ViewLayout;
  filters: FilterCond[];
  sort: SortKey[];
  hidden_field_ids: string[];
  // Kolumna Tablicy i Kalendarza; null = pierwsza pasująca
  group_by: string | null;
  date_field: string | null;
  // Nazwa bazy nad zakładkami schowana w tym widoku; sama nazwa zostaje zapisana
  hide_title: boolean;
  // Tylko w układzie Tabela; Tablica grupuje po `group_by`
  grouping: Grouping | null;
};
export type ViewState = Omit<TableView, "id" | "name" | "icon">;

// Ustawienia bazy na ekranie: stan otwartego widoku rozłożony na wierzchu, a obok wszystkie widoki.
// Zmieniaj je przez applySettings (page-model), bo tylko ona trzyma jedno z drugim w zgodzie.
export type TableSettings = ViewState & {
  views: TableView[];
  active_view_id: string;
  // Szerokości kolumn w px (id pola → szerokość); brak wpisu = domyślna
  column_widths: Record<string, number>;
};
// To, co leży w bazie (content.settings). Bez `version` to zapis sprzed 16.12, czyta go readSettings.
export type StoredSettings = Pick<TableSettings, "views" | "active_view_id" | "column_widths"> & { version: 2 };

// Ustawienia, jakie budują szablony: dawny zapis z jednym widokiem
export type StoredTableSettings = {
  sort: SortKey[];
  filters: FilterCond[];
  hidden_field_ids: string[];
  column_summaries: Record<string, unknown>;
  pinned_cards: unknown[];
  column_widths: Record<string, number>;
};

// Tekst do porównań: małe litery bez polskich znaków diakrytycznych (ł nie rozkłada się w NFD)
export function bezOgonkow(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
}
