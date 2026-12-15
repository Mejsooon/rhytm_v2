"use client";

// Okno „Importuj z CSV” (CMPageImport): plik, a potem dopasowanie jego kolumn do kolumn tabeli
import { useEffectEvent, useLayoutEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LINK } from "@/features/learn/courses-side";
import { plPlural } from "@/features/sport/model";
import { FERR, SportDialog, SwitchRow } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { suggestMapping } from "../csv";
import { canNest, importPlan, importPreview, parentColumn, rowsLabel, type CsvMapping } from "../page-model";
import type { PageStore } from "../use-page-store";
import { CsvDrop, type CsvFile } from "./csv-drop";

export function ImportDialog({ store, open, onOpenChange }: { store: PageStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  // <Activity> trzyma opuszczony ekran: okno nie może czekać na powrót
  const zamknij = useEffectEvent(() => onOpenChange(false));
  useLayoutEffect(() => () => zamknij(), []);
  return open && <Okno store={store} onClose={() => onOpenChange(false)} />;
}

function Okno({ store, onClose }: { store: PageStore; onClose: () => void }) {
  const { fields, rows } = store;
  const zPodwierszami = canNest(store.page);
  const [plik, setPlik] = useState<CsvFile | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>([]);
  const [pomin, setPomin] = useState(true);

  const podglad = useMemo(
    () => (plik ? importPreview(plik.csv, mapping, fields, rows, pomin, zPodwierszami) : null),
    [plik, mapping, fields, rows, pomin, zPodwierszami],
  );
  // Każda kolumna pliku jako nowa kolumna tabeli
  const nowe = plik ? suggestMapping(plik.csv.header, []) : [];
  const nadrzedny = plik ? parentColumn(plik.csv.header) : -1;

  function dodaj() {
    if (!plik || !podglad?.count) return;
    // Plan nadaje id wierszom i kolumnom, więc powstaje raz, dopiero tutaj
    void store.importRows(importPlan(plik.csv, mapping, fields, rows, pomin, zPodwierszami));
    onClose();
  }

  return (
    <SportDialog
      wide
      kk={`:: Strony · ${store.page.title || "Bez tytułu"}`}
      title="Importuj z CSV"
      description="Wiersze z pliku dojdą na koniec tabeli. Te, które już w niej są, się nie zmienią."
      pending={false}
      onClose={onClose}
      actions={
        podglad && (
          <Button
            className="px-4 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-primary"
            aria-disabled={!podglad.count}
            aria-describedby={podglad.error ? "import-blad" : undefined}
            onClick={dodaj}
          >
            {podglad.error ? "Dodaj wiersze" : podglad.count ? `Dodaj ${rowsLabel(podglad.count)}` : "Nie ma czego dodać"}
          </Button>
        )
      }
    >
      {!plik || !podglad ? (
        <CsvDrop
          autoFocus
          icon={Upload}
          title="Przeciągnij plik CSV albo kliknij, żeby wybrać"
          hint="Pierwszy wiersz to nazwy kolumn · do 1 MB"
          onFile={(p) => {
            setPlik(p);
            if (p) setMapping(suggestMapping(p.csv.header, fields));
          }}
        />
      ) : (
        <>
          <div className="flex flex-none items-center gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafafa] px-3 py-2.5 text-[13.5px] leading-5">
            <Check aria-hidden="true" className="size-3.5 flex-none" />
            <span role="status" className="min-w-0 truncate">
              <b className="font-medium">{plik.name}</b>
              {` · ${rowsLabel(plik.csv.rows.length)}, ${plPlural(plik.csv.header.length - (nadrzedny < 0 ? 0 : 1), "kolumna", "kolumny", "kolumn")}`}
            </span>
            <button type="button" className={cn(LINK, "ml-auto flex-none")} onClick={() => setPlik(null)}>
              Zmień plik
            </button>
          </div>
          <span className="kk mt-2 flex-none leading-5 text-[#6b6b73]">Kolumna w pliku → kolumna w tabeli</span>
          <ul aria-label="Dopasowanie kolumn" className="m-0 flex-none list-none p-0">
            {mapping.map(({ column, target }, i) => {
              if (column === nadrzedny) return null;
              const nowa = nowe[column].target;
              const nazwa = nowa.kind === "new" ? nowa.name : "";
              const przyklady = plik.csv.rows.flatMap((w) => w[column].trim() || []).slice(0, 2);
              return (
                <li key={column} className="grid min-h-[52px] grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)] items-center gap-x-3 border-t border-black/[.07] py-[7px] first:border-t-0">
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-sm leading-5 font-medium">{nazwa}</b>
                    <small className="truncate text-[12.5px] leading-[18px] text-[#6b6b73]">{przyklady.length ? `np. ${przyklady.join(", ")}` : "pusta kolumna"}</small>
                  </span>
                  <ArrowRight aria-hidden="true" className="size-3.5 text-[#6b6b73]" />
                  <Select
                    value={target.kind === "field" ? target.field_id : target.kind}
                    onValueChange={(v) =>
                      setMapping((m) => m.map((x) => (x.column !== column ? x : { column, target: v === "new" ? nowa : v === "skip" ? { kind: "skip" } : { kind: "field", field_id: v } })))
                    }
                  >
                    <SelectTrigger autoFocus={i === 0} aria-label={`Kolumna dla „${nazwa}”`} aria-describedby={podglad.warnings[column] && `import-ostrzezenie-${column}`} className="w-full min-w-0 rounded-[6px] border-black/10 bg-white px-2.5 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper" className="max-h-[260px] w-(--radix-select-trigger-width) rounded-[10px] border-black/[.07]">
                      {fields.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="new">{`+ Nowa kolumna „${nazwa}”`}</SelectItem>
                      <SelectItem value="skip">Nie importuj</SelectItem>
                    </SelectContent>
                  </Select>
                  {podglad.warnings[column] && (
                    <span id={`import-ostrzezenie-${column}`} role="status" className="col-start-3 mt-1.5 rounded-[6px] bg-[#fdf6dc] px-2.5 py-1.5 text-xs leading-4 text-[#7a5a06]">
                      {podglad.warnings[column]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {podglad.duplicates.length > 0 && (
            <div className="flex-none [&_span_span]:text-[#52525b]">
              <SwitchRow
                label="Pomiń wiersze, które już są w tabeli"
                hint={`W pliku: ${podglad.duplicates.slice(0, 5).join(", ")}${podglad.duplicates.length > 5 ? ` i jeszcze ${podglad.duplicates.length - 5}` : ""}`}
                checked={pomin}
                onChange={setPomin}
              />
            </div>
          )}
          {podglad.error && (
            <p id="import-blad" role="alert" className={FERR}>
              {podglad.error}
            </p>
          )}
        </>
      )}
    </SportDialog>
  );
}
