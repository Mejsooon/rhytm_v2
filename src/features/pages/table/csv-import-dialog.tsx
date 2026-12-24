"use client";

import * as React from "react";
import { Check, ChevronDown, Layers } from "lucide-react";

import { Button, FIELD, FormDialog, Switch } from "@/components/controls";
import { cn } from "@/lib/utils";
import { importCsvRows } from "../actions";
import { csvToValues, CSV_MAX_BYTES, parseCsv, suggestMapping, type CsvMapping } from "../csv";
import { FIELD_TYPE_META } from "../field-type-meta";
import type { FieldType, PageField } from "../fields";
import { rowsForm, rowsLabel } from "../rows-label";
import type { TableRow } from "../table-model";

// Without Secret and computed fields
const NEW_FIELD_TYPES: FieldType[] = ["text", "number", "date", "checkbox", "url", "select", "status", "rating"];

// Same as in the server action
const MAX_ROWS = 5000;
// The estimated size of one import (rows + new fields + new options) above which a Server Action would reject the
// request
const MAX_IMPORT_BYTES = 3.8 * 1024 * 1024;

function columnsLabel(n: number) {
  const form = rowsForm(n);
  if (form === "one") return `${n} kolumna`;
  if (form === "few") return `${n} kolumny`;
  return `${n} kolumn`;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  blockId,
  tableName,
  fields,
  rows,
  allowNewFields = true,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  blockId: string;
  tableName: string;
  fields: PageField[];
  rows: TableRow[];
  // false: file columns without a match are left out and new fields cannot be created (Money)
  allowNewFields?: boolean;
  onImported: () => void;
}) {
  const [fileName, setFileName] = React.useState("");
  const [header, setHeader] = React.useState<string[]>([]);
  const [fileRows, setFileRows] = React.useState<string[][]>([]);
  const [mapping, setMapping] = React.useState<CsvMapping>([]);
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [importResult, setImportResult] = React.useState<{ count: number; skipped: number; skippedColumns: string[] } | null>(null);
  const [skipDuplicates, setSkipDuplicates] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  // A synchronous lock against a double save (the `saving` state changes only after a rerender)
  const savingRef = React.useRef(false);

  async function load(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > CSV_MAX_BYTES) {
      setError("Plik jest większy niż 1 MB.");
      return;
    }
    const outcome = parseCsv(await file.text());
    if (outcome.rows.length === 0) {
      setError("Plik nie ma wierszy z danymi.");
      return;
    }
    if (outcome.rows.length > MAX_ROWS) {
      setError("Plik ma więcej niż 5 000 wierszy.");
      return;
    }
    setFileName(file.name);
    setHeader(outcome.header);
    setFileRows(outcome.rows);
    setMapping(
      suggestMapping(outcome.header, fields).map((m) => (!allowNewFields && m.target.kind === "new" ? { ...m, target: { kind: "skip" } } : m)),
    );
    setStep(2);
  }

  // Duplicates are skipped by title, only when a file column goes to the title field of the table: the isTitle field or
  // the first text field
  const conversion = React.useMemo(
    () => (step === 2 ? csvToValues(fileRows, mapping, fields) : null),
    [step, fileRows, mapping, fields],
  );
  const titleColumn = fields.find((f) => f.isTitle) ?? (fields[0]?.type === "text" ? fields[0] : undefined);
  const titleMapped = !!titleColumn && mapping.some((m) => m.target.kind === "field" && m.target.field_id === titleColumn.id);
  const existingTitles = React.useMemo(
    () =>
      new Set(
        rows
          .map((row) => row.values[titleColumn?.id ?? ""])
          .filter((v): v is string => typeof v === "string" && v.trim() !== "")
          .map((v) => v.trim().toLowerCase()),
      ),
    [rows, titleColumn],
  );
  const toSave = (conversion?.rows ?? []).filter((row) => {
    const title = titleColumn ? row[titleColumn.id] : null;
    if (!skipDuplicates || !titleMapped || typeof title !== "string") return true;
    return !existingTitles.has(title.trim().toLowerCase());
  });
  const skipped = (conversion?.rows.length ?? 0) - toSave.length;
  const importedColumnCount = mapping.filter((m) => m.target.kind !== "skip").length;

  async function runImport() {
    if (!conversion || toSave.length === 0 || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const newFields: { name: string; type: FieldType }[] = [];
    for (const m of mapping) if (m.target.kind === "new") newFields.push({ name: m.target.name, type: m.target.type });
    // A Server Action has a request body limit (about 4 MB): too large an import gets a clear message instead of the
    // general error
    const size = new TextEncoder().encode(JSON.stringify([toSave, newFields, conversion.newOptions])).length;
    if (size > MAX_IMPORT_BYTES) {
      setError("Plik jest za duży do zaimportowania naraz — podziel go na mniejsze części.");
      savingRef.current = false;
      setSaving(false);
      return;
    }
    try {
      const outcome = await importCsvRows(blockId, newFields, toSave, conversion.newOptions);
      if (!outcome.ok) {
        setError(outcome.message);
        return;
      }
      setImportResult({
        count: outcome.count,
        skipped,
        skippedColumns: mapping.filter((m) => m.target.kind === "skip").map((m) => header[m.column]?.trim() || `Kolumna ${m.column + 1}`),
      });
      setStep(3);
      onImported();
    } catch {
      setError("Nie udało się zaimportować pliku.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const steps = [
    { no: 1, t: "Plik" },
    { no: 2, t: "Kolumny" },
    { no: 3, t: "Gotowe" },
  ];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Importuj z CSV"
      description={step === 3 ? "Gotowe." : step === 1 ? `Dodaj wiersze do tabeli ${tableName} z pliku CSV.` : "Sprawdź, które kolumny trafią do których pól."}
      contentClassName="w-[min(640px,calc(100%-32px))]"
      footerClassName="justify-between"
      footer={
        <>
          <span className="text-xs text-muted-foreground">
            {step === 2 ? `${rowsLabel(fileRows.length)} · ${importedColumnCount} z ${columnsLabel(header.length)}` : ""}
          </span>
          <span className="flex items-center gap-2">
            {step < 3 && (
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Anuluj
              </Button>
            )}
            <Button
              variant="primary"
              aria-disabled={step === 1 || saving || (step === 2 && toSave.length === 0)}
              onClick={() => {
                if (step === 2) void runImport();
                if (step === 3) onOpenChange(false);
              }}
            >
              {step === 1 ? "Dalej" : step === 2 ? `Importuj ${rowsLabel(fileRows.length)}` : "Gotowe"}
            </Button>
          </span>
        </>
      }
    >
      <ol className="m-0 flex list-none items-center gap-2 p-0 text-xs">
        {steps.map((k) => (
          <li
            key={k.no}
            aria-current={k.no === step ? "step" : undefined}
            className={cn("inline-flex items-center gap-1.5 font-medium", k.no <= step ? "text-foreground" : "text-[#a3a3a3]", k.no === step && "font-semibold")}
          >
            <span
              className={cn(
                "inline-flex size-[18px] items-center justify-center rounded-full text-xs",
                k.no < step ? "bg-[#15803d] text-white" : k.no === step ? "bg-foreground text-white" : "bg-black/[.06]",
              )}
            >
              {k.no}
            </span>
            {k.t}
          </li>
        ))}
      </ol>

      {error && (
        <p role="alert" className="m-0 text-sm text-destructive-foreground">
          {error}
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        aria-label="Plik CSV"
        className="hidden"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {step === 1 && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void load(e.dataTransfer.files?.[0]);
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed border-black/[.18] bg-[#fafafa] px-4 py-9 font-[inherit] text-inherit"
        >
          <span className="inline-flex size-8 items-center justify-center rounded-[9px] bg-white">
            <Layers size={16} aria-hidden="true" />
          </span>
          <b className="font-medium">Przeciągnij plik CSV albo kliknij, żeby wybrać</b>
          <span className="text-xs text-muted-foreground">Pierwszy wiersz to nazwy kolumn · UTF-8 · do 5 000 wierszy</span>
        </button>
      )}

      {step === 3 && importResult && (
        <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-[9px] bg-[#f0fdf4] text-[#15803d]">
            <Check size={20} aria-hidden="true" />
          </span>
          <b className="text-base font-semibold">Zaimportowano {rowsLabel(importResult.count)}</b>
          {(importResult.skipped > 0 || importResult.skippedColumns.length > 0) && (
            <span className="text-xs text-muted-foreground">
              {[
                importResult.skipped > 0 ? `${importResult.skipped} pominięte jako duplikaty` : null,
                importResult.skippedColumns.length > 0
                  ? `${importResult.skippedColumns.length === 1 ? "1 kolumna nie została zaimportowana" : `${importResult.skippedColumns.length} ${rowsForm(importResult.skippedColumns.length) === "few" ? "kolumny nie zostały zaimportowane" : "kolumn nie zostało zaimportowanych"}`} (${importResult.skippedColumns.map((k) => `„${k}”`).join(", ")})`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>
      )}

      {step === 2 && (
        <>
          <div className="flex items-center gap-2.5 rounded-md bg-black/[.035] px-3 py-2.5">
            <span className="inline-flex size-[30px] flex-none items-center justify-center rounded-[9px] bg-white">
              <Layers size={14} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate font-medium">{fileName}</b>
              <span className="text-xs text-muted-foreground tabular-nums">
                {rowsLabel(fileRows.length)} · {columnsLabel(header.length)}
              </span>
            </span>
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => setStep(1)}>
              Zmień plik
            </Button>
          </div>
          <span className="text-xs font-medium text-muted-foreground">Dopasuj kolumny z pliku do pól tabeli {tableName}</span>
          <div className="overflow-hidden rounded-xl border border-border">
            {mapping.map((m, i) => {
              const example = fileRows.find((row) => (row[i] ?? "").trim() !== "")?.[i] ?? "";
              const value = m.target.kind === "field" ? `field:${m.target.field_id}` : m.target.kind === "new" ? `new:${m.target.type}` : "skip";
              const columnName = header[i]?.trim() || `Kolumna ${i + 1}`;
              return (
                <div key={i} className="flex items-center gap-2.5 border-t border-black/[.06] px-3 py-2 first:border-t-0">
                  <span className="min-w-0 flex-1 truncate font-medium tabular-nums">{columnName}</span>
                  <span className="text-xs text-muted-foreground" aria-hidden="true">
                    →
                  </span>
                  <div className="relative w-[200px] flex-none">
                    <select
                      aria-label={`Pole dla kolumny ${columnName}`}
                      value={value}
                      onChange={(e) => {
                        const v = e.target.value;
                        const nextMapping = mapping.slice();
                        if (v === "skip") nextMapping[i] = { column: i, target: { kind: "skip" } };
                        else if (v.startsWith("field:")) nextMapping[i] = { column: i, target: { kind: "field", field_id: v.slice(6) } };
                        else {
                          const name = columnName.replace(/^'+(?=[=+\-@])/, "").slice(0, 60);
                          nextMapping[i] = { column: i, target: { kind: "new", name, type: v.slice(4) as FieldType } };
                        }
                        setMapping(nextMapping);
                      }}
                      className={cn(FIELD, "w-full appearance-none pr-8")}
                    >
                      <optgroup label="Pola tabeli">
                        {fields
                          .filter((f) => f.type !== "secret")
                          .map((f) => (
                            <option key={f.id} value={`field:${f.id}`}>
                              {f.name}
                            </option>
                          ))}
                      </optgroup>
                      {allowNewFields && (
                        <optgroup label="Nowe pole">
                          {NEW_FIELD_TYPES.map((t) => (
                            <option key={t} value={`new:${t}`}>
                              Nowe pole · {FIELD_TYPE_META[t].label}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <option value="skip">Nie importuj</option>
                    </select>
                    <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2" />
                  </div>
                  <span className="w-[150px] flex-none truncate text-xs text-muted-foreground tabular-nums">{example}</span>
                </div>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <Switch checked={skipDuplicates && titleMapped} onChange={setSkipDuplicates} ariaLabel="Pomiń duplikaty" disabled={saving || !titleMapped} />
            Pomiń wiersze, które już są w tabeli (po tytule)
          </label>
        </>
      )}
    </FormDialog>
  );
}
