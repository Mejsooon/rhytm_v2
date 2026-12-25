"use client";

import { useId, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";

import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { type CsvFile, readCsv } from "../read-csv";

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
    const parsed = await readCsv(file.name, file.size, () => file.arrayBuffer());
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
