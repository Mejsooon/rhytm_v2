"use client";

// Wybór albo upuszczenie pliku CSV, wspólne dla okien „Nowa strona” i „Importuj z CSV” (.drop)
import { useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";

import { decodeStatement } from "@/features/money/statement";
import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { CSV_MAX_BYTES, parseCsv } from "../csv";
import type { Csv } from "../page-model";

export type CsvFile = { name: string; csv: Csv };

// Plik po sprawdzeniu albo komunikat, dlaczego się nie nadaje
async function readCsv(plik: File): Promise<CsvFile | string> {
  if (plik.size > CSV_MAX_BYTES) return "Plik jest większy niż 1 MB.";
  const bajty = await plik.arrayBuffer().catch(() => null);
  if (!bajty) return "Nie udało się odczytać pliku.";
  // UTF-8 albo, gdy się nie da, windows-1250 ze starszego Excela
  const tekst = decodeStatement(bajty);
  if (tekst.includes("\0")) return "To nie jest plik CSV. W arkuszu wybierz zapis jako CSV.";
  const { header, rows } = parseCsv(tekst);
  if (header.length === 0) return "Plik jest pusty.";
  if (header.every((h) => !h.trim())) return "Pierwszy wiersz pliku musi mieć nazwy kolumn.";
  const wiersze = rows.filter((w) => w.some((k) => k.trim()));
  if (wiersze.length === 0) return "Plik nie ma wierszy z danymi.";
  if (wiersze.length > 5000) return "Plik ma więcej niż 5 000 wierszy. Podziel go na mniejsze.";
  // Arkusze zostawiają na końcu puste kolumny
  const pelne = header.flatMap((h, i) => (h.trim() || wiersze.some((w) => w[i]?.trim()) ? [i] : []));
  if (pelne.length > 100) return "Plik ma więcej niż 100 kolumn.";
  return { name: plik.name, csv: { header: pelne.map((i) => header[i]), rows: wiersze.map((w) => pelne.map((i) => w[i] ?? "")) } };
}

export function CsvDrop({
  icon: Ikona,
  title,
  hint,
  error = "",
  autoFocus = false,
  onFile,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  // Błąd okna, np. „Wybierz plik CSV.”; błąd samego pliku pokazuje się przed nim
  error?: string;
  autoFocus?: boolean;
  // null = wybrany plik się nie nadaje
  onFile: (plik: CsvFile | null) => void;
}) {
  const pole = useRef<HTMLInputElement>(null);
  const [bladPliku, setBladPliku] = useState("");
  const blad = bladPliku || error;

  async function wczytaj(plik: File | undefined) {
    if (!plik) return;
    const wynik = await readCsv(plik);
    setBladPliku(typeof wynik === "string" ? wynik : "");
    onFile(typeof wynik === "string" ? null : wynik);
  }

  return (
    <>
      <input
        ref={pole}
        type="file"
        accept=".csv,text/csv"
        aria-label="Plik CSV"
        className="hidden"
        onChange={(e) => {
          void wczytaj(e.target.files?.[0]);
          // Ten sam plik po poprawce da się wybrać jeszcze raz
          e.target.value = "";
        }}
      />
      <button
        type="button"
        autoFocus={autoFocus}
        onClick={() => pole.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void wczytaj(e.dataTransfer.files[0]);
        }}
        aria-describedby={blad ? "csv-blad" : undefined}
        className={cn(
          "flex flex-none cursor-pointer flex-col items-center gap-1 rounded-[8px] border border-dashed border-black/10 bg-[#fcfcfb] p-[22px] text-[#18181b] hover:border-[#a1a1aa] focus-visible:shadow-focus focus-visible:outline-none",
          blad && "border-[#d92d20]",
        )}
      >
        <Ikona aria-hidden="true" className="mb-1 size-[22px] text-[#6b6b73]" />
        <b className="max-w-full truncate text-[13px] leading-[18px] font-semibold">{title}</b>
        <span className="text-xs leading-4 text-[#52525b]">{hint}</span>
      </button>
      {blad && (
        <p id="csv-blad" role="alert" className={FERR}>
          {blad}
        </p>
      )}
    </>
  );
}
