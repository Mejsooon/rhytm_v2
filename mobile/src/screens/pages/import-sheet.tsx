import { useMemo, useState } from "react";

import { suggestMapping } from "@/features/pages/csv";
import type { DatabaseStore } from "@/features/pages/database-engine";
import { type CsvMapping, importPlan, importPreview, parentColumn } from "@/features/pages/page-model";
import { type CsvFile, readCsv } from "@/features/pages/read-csv";
import { rowsLabel } from "@/features/pages/rows-label";
import { plPlural } from "@/features/sport/model";

import { Card, CardList } from "~/components/card";
import { FilePicker, FileRow, SelectRow } from "~/components/import-parts";
import { Toggle } from "~/components/toggle";
import { Form } from "~/screens/learn/look";

import { GroupTitle } from "./look";
import { type PagesSheet, useDatabase, usePages } from "./provider";

export const importSheet = (databaseId: string): PagesSheet => ({
  title: "Import z CSV",
  subtitle: "Wiersze z pliku dojdą na koniec. Te, które już są, się nie zmienią.",
  databaseId,
  isTall: "fit",
  body: <ImportForm databaseId={databaseId} />,
});

export function CsvPicker({ disabled, onFile }: { disabled?: boolean; onFile: (file: CsvFile) => void }) {
  const [error, setError] = useState("");
  return (
    <FilePicker
      height={112}
      title="Wybierz plik CSV"
      limits="pierwszy wiersz to nazwy kolumn, do 1 MB"
      error={error}
      disabled={disabled}
      onPick={async ({ name, size, read }) => {
        const file = await readCsv(name, size, read);
        setError(typeof file === "string" ? file : "");
        if (typeof file !== "string") onFile(file);
      }}
    />
  );
}

function ImportForm({ databaseId }: { databaseId: string }) {
  const store = useDatabase(databaseId);
  const [file, setFile] = useState<CsvFile | null>(null);
  if (!store) return null;
  if (!file)
    return (
      <Form problem="Wybierz plik" label="" onSave={() => {}}>
        <CsvPicker onFile={setFile} />
      </Form>
    );
  return <Mapping store={store} file={file} onChange={() => setFile(null)} />;
}

function Mapping({ store, file: { name, csv }, onChange }: { store: DatabaseStore; file: CsvFile; onChange: () => void }) {
  const { close } = usePages();
  const { fields, rows } = store;
  const [mapping, setMapping] = useState<CsvMapping>(() => suggestMapping(csv.header, fields));
  const [skip, setSkip] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const newColumns = useMemo(() => suggestMapping(csv.header, []), [csv]);
  const { error, duplicates, count, warnings } = useMemo(() => importPreview(csv, mapping, fields, rows, skip), [csv, mapping, fields, rows, skip]);
  const parent = parentColumn(csv.header);
  const options = [...fields.map(({ id, name: label }) => ({ value: id, label })), { value: "new", label: "Nowa kolumna" }, { value: "skip", label: "Pomiń" }];

  return (
    <Form
      problem={error ? error.replace(/\.$/, "") : count ? "" : "Wszystkie już są w bazie"}
      label={`Dodaj ${rowsLabel(count)}`}
      onSave={() => {
        close();
        // The plan gives ids to rows and columns, so it is made once
        void store.importRows(importPlan(csv, mapping, fields, rows, skip));
      }}
    >
      <FileRow name={name} detail={`${rowsLabel(csv.rows.length)}, ${plPlural(csv.header.length - (parent < 0 ? 0 : 1), "kolumna", "kolumny", "kolumn")}`} onChange={onChange} />
      <GroupTitle>Kolumna w pliku i w bazie</GroupTitle>
      <CardList>
        {mapping
          .filter(({ column }) => column !== parent)
          .map(({ column, target }) => {
            const own = newColumns[column].target;
            const title = own.kind === "new" ? own.name : csv.header[column];
            const examples = [...new Set(csv.rows.flatMap((row) => row[column].trim() || []))].slice(0, 2);
            return (
              <SelectRow
                key={column}
                title={title}
                detail={examples.length ? `np. ${examples.join(", ")}` : "pusta kolumna"}
                warning={warnings[column]}
                label={`Kolumna dla: ${title}`}
                width={158}
                options={options}
                value={target.kind === "field" ? target.field_id : target.kind}
                isOpen={open === column}
                onToggle={() => setOpen(open === column ? null : column)}
                onPick={(value) => {
                  setOpen(null);
                  setMapping((now) => now.map((one) => (one.column !== column ? one : { column, target: value === "new" ? own : value === "skip" ? { kind: "skip" } : { kind: "field", field_id: value } })));
                }}
              />
            );
          })}
      </CardList>
      <Card>
        <Toggle inCard label="Pomiń powtórzone" detail={duplicates.length ? `już są: ${duplicates.length}` : undefined} isOn={skip} onChange={setSkip} />
      </Card>
    </Form>
  );
}
