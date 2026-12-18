"use client";

import { useId, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";

import { decodeStatement } from "@/features/money/statement";
import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { CSV_MAX_BYTES, parseCsv } from "../csv";
import type { Csv } from "../page-model";

export type CsvFile = { name: string; csv: Csv };

// The checked file, or a message why it does not fit
export async function readCsv(file: File): Promise<CsvFile | string> {
  if (file.size > CSV_MAX_BYTES) return "Plik jest większy niż 1 MB.";
  const bytes = await file.arrayBuffer().catch(() => null);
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
  return { name: file.name, csv: { header: usedColumns.map((i) => header[i]), rows: filled.map((row) => usedColumns.map((i) => row[i] ?? "")) } };
}

export function CsvDrop({
  icon: Icon,
  title,
  hint,
  autoFocus = false,
  onFile,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  autoFocus?: boolean;
  // null = the chosen file does not fit
  onFile: (file: CsvFile | null) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const errorId = useId();

  async function load(file: File | undefined) {
    if (!file) return;
    const parsed = await readCsv(file);
    setError(typeof parsed === "string" ? parsed : "");
    onFile(typeof parsed === "string" ? null : parsed);
  }

  return (
    <>
      <input
        ref={field}
        type="file"
        accept=".csv,text/csv"
        aria-label="Plik CSV"
        className="hidden"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          // The same file can be chosen again after a fix
          e.target.value = "";
        }}
      />
      <button
        type="button"
        autoFocus={autoFocus}
        onClick={() => field.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void load(e.dataTransfer.files[0]);
        }}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          "flex flex-none cursor-pointer flex-col items-center gap-1 rounded-[8px] border border-dashed border-black/10 bg-[#fcfcfb] p-[22px] text-[#18181b] hover:border-[#a1a1aa] focus-visible:shadow-focus focus-visible:outline-none",
          error && "border-[#d92d20]",
        )}
      >
        <Icon aria-hidden="true" className="mb-1 size-[22px] text-[#6b6b73]" />
        <b className="max-w-full truncate text-[13px] leading-[18px] font-semibold">{title}</b>
        <span className="text-xs leading-4 text-[#52525b]">{hint}</span>
      </button>
      {error && (
        <p id={errorId} role="alert" className={FERR}>
          {error}
        </p>
      )}
    </>
  );
}
