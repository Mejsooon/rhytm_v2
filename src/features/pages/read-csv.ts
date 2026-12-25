import { decodeStatement } from "@/features/money/statement";
import { CSV_MAX_BYTES, parseCsv } from "./csv";
import type { Csv } from "./page-model";

export type CsvFile = { name: string; csv: Csv };

// The checked file, or a message why it does not fit
export async function readCsv(name: string, size: number, read: () => Promise<ArrayBuffer>): Promise<CsvFile | string> {
  if (size > CSV_MAX_BYTES) return "Plik jest większy niż 1 MB.";
  const bytes = await read().catch(() => null);
  if (!bytes) return "Nie udało się odczytać pliku.";
  // UTF-8, or windows-1250 from an older Excel when that fails
  const text = decodeStatement(bytes);
  if (text.includes("\0")) return "To nie jest plik CSV. W arkuszu wybierz zapis jako CSV.";
  const { header, rows } = parseCsv(text);
  if (header.length === 0) return "Plik jest pusty.";
  if (header.every((h) => !h.trim())) return "Pierwszy wiersz pliku musi mieć nazwy kolumn.";
  const filled = rows.filter((row) => row.some((cell) => cell.trim()));
  if (filled.length === 0) return "Plik nie ma wierszy z danymi.";
  if (filled.length > 5000) return "Plik ma więcej niż 5 000 wierszy. Podziel go na mniejsze.";
  // Spreadsheets leave empty columns at the end
  const usedColumns = header.flatMap((h, i) => (h.trim() || filled.some((row) => row[i]?.trim()) ? [i] : []));
  if (usedColumns.length > 100) return "Plik ma więcej niż 100 kolumn.";
  return { name, csv: { header: usedColumns.map((i) => header[i]), rows: filled.map((row) => usedColumns.map((i) => row[i] ?? "")) } };
}
