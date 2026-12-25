"use client";

import { useEffectEvent, useLayoutEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LINK } from "@/features/learn/courses-side";
import { plPlural } from "@/features/sport/model";
import { FERR, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { suggestMapping } from "../csv";
import { importPlan, importPreview, parentColumn, rowsLabel, type CsvMapping } from "../page-model";
import type { DatabaseStore } from "../database-store";
import type { CsvFile } from "../read-csv";
import { CsvDrop } from "./csv-drop";

export function ImportDialog({ store, open, onOpenChange }: { store: DatabaseStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  // <Activity> keeps a left screen: the dialog must not wait for the return
  const close = useEffectEvent(() => onOpenChange(false));
  useLayoutEffect(() => () => close(), []);
  return open && <ImportForm store={store} onClose={() => onOpenChange(false)} />;
}

function ImportForm({ store, onClose }: { store: DatabaseStore; onClose: () => void }) {
  const { fields, rows } = store;
  const [file, setFile] = useState<CsvFile | null>(null);
  const [changingFile, setChangingFile] = useState(false);
  const [mapping, setMapping] = useState<CsvMapping>([]);
  const [skip, setSkip] = useState(true);

  const preview = useMemo(() => (file ? importPreview(file.csv, mapping, fields, rows, skip) : null), [file, mapping, fields, rows, skip]);
  const newColumns = file ? suggestMapping(file.csv.header, []) : [];
  const parentIndex = file ? parentColumn(file.csv.header) : -1;

  function add() {
    if (!file || !preview?.count) return;
    // The plan assigns ids to rows and columns, so it is made once, only here
    void store.importRows(importPlan(file.csv, mapping, fields, rows, skip));
    onClose();
  }

  return (
    <SportDialog
      wide
      kk={`:: ${store.title || "Baza danych"}`}
      title="Importuj z CSV"
      description="Wiersze z pliku dojdą na koniec bazy. Te, które już w niej są, się nie zmienią."
      pending={false}
      onClose={onClose}
      actions={
        preview && (
          <Button
            className="px-4 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-primary"
            aria-disabled={!preview.count}
            aria-describedby={preview.error ? "import-error" : undefined}
            onClick={add}
          >
            {preview.error ? "Dodaj wiersze" : preview.count ? `Dodaj ${rowsLabel(preview.count)}` : "Nie ma czego dodać"}
          </Button>
        )
      }
    >
      {!file || !preview ? (
        <CsvDrop
          // Only after "Zmień plik": on opening the dialog focuses it and remembers where to return
          autoFocus={changingFile}
          icon={Upload}
          title="Przeciągnij plik CSV albo kliknij, żeby wybrać"
          hint="Pierwszy wiersz to nazwy kolumn · do 1 MB"
          onFile={(p) => {
            setFile(p);
            if (p) setMapping(suggestMapping(p.csv.header, fields));
          }}
        />
      ) : (
        <>
          <div className="flex flex-none items-center gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafafa] px-3 py-2.5 text-[13.5px] leading-5">
            <Check aria-hidden="true" className="size-3.5 flex-none" />
            <span role="status" className="min-w-0 truncate">
              <b className="font-medium">{file.name}</b>
              {` · ${rowsLabel(file.csv.rows.length)}, ${plPlural(file.csv.header.length - (parentIndex < 0 ? 0 : 1), "kolumna", "kolumny", "kolumn")}`}
            </span>
            <button type="button" className={cn(LINK, "ml-auto flex-none")} onClick={() => {
              setChangingFile(true);
              setFile(null);
            }}>
              Zmień plik
            </button>
          </div>
          <span className="kk-12 mt-2 flex-none leading-5 text-[#6b6b73]">Kolumna w pliku → kolumna w bazie</span>
          <ul aria-label="Dopasowanie kolumn" className="m-0 flex-none list-none p-0">
            {mapping.map(({ column, target }, i) => {
              if (column === parentIndex) return null;
              const newTarget = newColumns[column].target;
              const name = newTarget.kind === "new" ? newTarget.name : "";
              const examples = file.csv.rows.flatMap((row) => row[column].trim() || []).slice(0, 2);
              return (
                <li key={column} className="grid min-h-[52px] grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)] items-center gap-x-3 border-t border-black/[.07] py-[7px] first:border-t-0">
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-sm leading-5 font-medium">{name}</b>
                    <small className="truncate text-[12.5px] leading-[18px] text-[#6b6b73]">{examples.length ? `np. ${examples.join(", ")}` : "pusta kolumna"}</small>
                  </span>
                  <ArrowRight aria-hidden="true" className="size-3.5 text-[#6b6b73]" />
                  <Select
                    value={target.kind === "field" ? target.field_id : target.kind}
                    onValueChange={(v) =>
                      setMapping((m) => m.map((x) => (x.column !== column ? x : { column, target: v === "new" ? newTarget : v === "skip" ? { kind: "skip" } : { kind: "field", field_id: v } })))
                    }
                  >
                    <SelectTrigger autoFocus={i === 0} aria-label={`Kolumna dla „${name}”`} aria-describedby={preview.warnings[column] && `import-warning-${column}`} className="w-full min-w-0 rounded-[6px] border-black/10 bg-white px-2.5 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper" className="max-h-[260px] w-(--radix-select-trigger-width) rounded-[10px] border-black/[.07]">
                      {fields.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="new">{`+ Nowa kolumna „${name}”`}</SelectItem>
                      <SelectItem value="skip">Nie importuj</SelectItem>
                    </SelectContent>
                  </Select>
                  {preview.warnings[column] && (
                    <span id={`import-warning-${column}`} role="status" className="col-start-3 mt-1.5 rounded-[6px] bg-[#fdf6dc] px-2.5 py-1.5 text-xs leading-4 text-[#7a5a06]">
                      {preview.warnings[column]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {preview.duplicates.length > 0 && (
            <div className="flex-none [&_span_span]:text-[#52525b]">
              <SwitchRow
                label="Pomiń wiersze, które już są w bazie"
                hint={`W pliku: ${preview.duplicates.slice(0, 5).join(", ")}${preview.duplicates.length > 5 ? ` i jeszcze ${preview.duplicates.length - 5}` : ""}`}
                checked={skip}
                onChange={setSkip}
              />
            </div>
          )}
          {preview.error && (
            <p id="import-error" role="alert" className={FERR}>
              {preview.error}
            </p>
          )}
        </>
      )}
    </SportDialog>
  );
}
