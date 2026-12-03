"use client";

import * as React from "react";
import { Dialog } from "radix-ui";
import { ChevronDown, ChevronLeft, List, TriangleAlert, Upload, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { csvExample, csvImportPayload, csvTitleField, csvToValues, readCsvImport, suggestMapping, type CsvMapping } from "../../csv";
import { columnsLabel, rowsForm, rowsLabel } from "../../rows-label";
import type { PhoneTableApi } from "../page-table";

// Limit pliku na telefonie (makieta: „do 5 MB”); za duży ładunek i tak zatrzyma csvImportPayload
const MAX_BAJTOW = 5 * 1024 * 1024;

const ZA_DUZY = "Plik jest za duży do zaimportowania naraz — podziel go na mniejsze części.";

// .mn-bp: przycisk 50 px; aria-disabled zostawia go w kolejności fokusu
const PRZYCISK =
  "inline-flex h-[50px] w-full flex-none cursor-pointer items-center justify-center rounded-[14px] border-0 bg-[#18181b] px-[18px] font-[inherit] text-base font-semibold whitespace-nowrap text-white aria-disabled:cursor-not-allowed aria-disabled:bg-[#e4e4e7] aria-disabled:text-[#a1a1aa]";
const IKONA_NAWIGACJI =
  "grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-transparent p-0 text-foreground outline-none focus-visible:shadow-focus disabled:opacity-50";

type Plik = { name: string; size: number; header: string[]; rows: string[][] };

// Import z CSV na telefonie (MNImportCSV, MNImportCSVMap): pełny ekran z „Wstecz” i paskiem dwóch kroków.
// Krok 1 wybiera plik (CSV albo TSV, do 5 MB), krok 2 dopasowuje kolumny pliku do pól modułu (chip otwiera
// natywny wybór: pole albo „Pomiń”). Nowych pól telefon nie tworzy: kolumna bez pasującego pola startuje jako
// „Pomiń”. Wiersze bez tytułu odpadają. Parsowanie, limity, dopasowanie i konwersja jak na webie (csv.ts),
// zapis przez `api.importCsv` (importCsvRows, toast i odświeżenie robi tabela).
export function MImportCsv({
  open,
  api,
  title,
  noun,
  onClose,
}: {
  open: boolean;
  api: Pick<PhoneTableApi, "fields" | "importCsv">;
  title: string;
  // Biernik do „Importuj N …”: 1 / 2–4 / 5+ („książkę”, „książki”, „książek”)
  noun: readonly [string, string, string];
  onClose: () => void;
}) {
  const [krok, setKrok] = React.useState<1 | 2>(1);
  const [plik, setPlik] = React.useState<Plik | null>(null);
  const [mapowanie, setMapowanie] = React.useState<CsvMapping>([]);
  const [dopasowane, setDopasowane] = React.useState(0);
  const [blad, setBlad] = React.useState<string | null>(null);
  const [zapisuje, setZapisuje] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  // Synchroniczna blokada podwójnego zapisu (stan „zapisuje” zmienia się dopiero po rerenderze)
  const zapisRef = React.useRef(false);
  // Zamknięcie (też po udanym imporcie) zwalnia plik: zamknięty ekran nie trzyma wierszy ani nie konwertuje ich
  // przy każdym renderze modułu; ponowne otwarcie zaczyna od kroku 1
  const [byloOtwarte, setByloOtwarte] = React.useState(open);
  if (byloOtwarte !== open) {
    setByloOtwarte(open);
    setKrok(1);
    setPlik(null);
    setMapowanie([]);
    setBlad(null);
  }

  async function wczytaj(f: File | undefined) {
    if (!f) return;
    setBlad(null);
    if (f.size > MAX_BAJTOW) return setBlad("Plik jest większy niż 5 MB.");
    const wynik = readCsvImport(await f.text());
    if (!wynik.ok) return setBlad(wynik.message);
    // Kolumna bez pasującego pola: „Pomiń” (web proponuje nowe pole, telefon go nie tworzy)
    const propozycja: CsvMapping = suggestMapping(wynik.header, api.fields).map((m) =>
      m.target.kind === "field" ? m : { column: m.column, target: { kind: "skip" } },
    );
    setPlik({ name: f.name, size: f.size, header: wynik.header, rows: wynik.rows });
    setMapowanie(propozycja);
    setDopasowane(propozycja.filter((m) => m.target.kind === "field").length);
  }

  const konwersja = React.useMemo(
    () => (open && krok === 2 && plik ? csvToValues(plik.rows, mapowanie, api.fields) : null),
    [open, krok, plik, mapowanie, api.fields],
  );
  const poleTytulu = csvTitleField(api.fields);
  const doZapisu = (konwersja?.rows ?? []).filter((w) => !poleTytulu || String(w[poleTytulu.id] ?? "").trim() !== "");
  const bezTytulu = (konwersja?.rows.length ?? 0) - doZapisu.length;

  async function importuj() {
    if (!konwersja || doZapisu.length === 0 || zapisRef.current) return;
    const { newFields, tooBig } = csvImportPayload(mapowanie, doZapisu, konwersja.newOptions);
    if (tooBig) return setBlad(ZA_DUZY);
    zapisRef.current = true;
    setZapisuje(true);
    setBlad(null);
    try {
      if (await api.importCsv(newFields, doZapisu, konwersja.newOptions)) onClose();
    } finally {
      zapisRef.current = false;
      setZapisuje(false);
    }
  }

  // „Dalej”: rozmiar ładunku liczony od razu (wszystkie wiersze, mapowanie z dopasowania), żeby za duży plik
  // zatrzymał się w kroku 1, a nie dopiero przy „Importuj”
  function dalej() {
    if (!plik) return;
    const wartosci = csvToValues(plik.rows, mapowanie, api.fields);
    if (csvImportPayload(mapowanie, wartosci.rows, wartosci.newOptions).tooBig) return setBlad(ZA_DUZY);
    setBlad(null);
    setKrok(2);
  }

  function wstecz() {
    if (zapisuje) return;
    setBlad(null);
    if (krok === 2) setKrok(1);
    else onClose();
  }

  const formaPominietych = rowsForm(bezTytulu);
  const formaImportu = rowsForm(doZapisu.length);

  return (
    // W trakcie zapisu ekran się nie zamyka (Esc)
    <Dialog.Root open={open} onOpenChange={(o) => !o && !zapisuje && onClose()}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-white text-[15px] text-foreground outline-none">
          <div className="relative flex h-[52px] flex-none items-center px-2">
            <button type="button" aria-label="Wstecz" disabled={zapisuje} onClick={wstecz} className={IKONA_NAWIGACJI}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <Dialog.Title className="pointer-events-none absolute inset-x-[72px] m-0 truncate text-center text-base font-semibold">Import z CSV</Dialog.Title>
          </div>
          {/* .mn-ob: pasek kroków */}
          <div aria-hidden="true" className="flex flex-none gap-1.5 px-4 pt-1.5">
            <i className="h-1 flex-1 rounded-sm bg-[#18181b]" />
            <i className={cn("h-1 flex-1 rounded-sm", krok === 2 ? "bg-[#18181b]" : "bg-[#e4e4e7]")} />
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            aria-label="Plik CSV"
            className="hidden"
            onChange={(e) => {
              void wczytaj(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-5 [&>*]:flex-none", krok === 1 ? "gap-[18px] pb-10" : "gap-4 pb-[130px]")}>
            <div>
              <span className="text-xs font-semibold tracking-[.05em] text-[#6b6b73] uppercase">{`Krok ${krok} z 2`}</span>
              <h1 className="mt-1 mb-0 text-[26px] font-bold tracking-[-.02em]">{krok === 1 ? "Wybierz plik" : "Dopasuj kolumny"}</h1>
              <p className="mt-1.5 mb-0 text-[15px] text-[#6b6b73]">
                {krok === 1
                  ? `Do modułu ${title}. Pierwszy wiersz to nagłówki kolumn.`
                  : `Dopasowaliśmy ${dopasowane} z ${plik?.header.length ?? 0} automatycznie.`}
              </p>
            </div>

            {blad && krok === 1 && (
              <p role="alert" className="m-0 text-[13px] text-[#b91c1c]">
                {blad}
              </p>
            )}

            {krok === 1 && (
              <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center gap-1.5 rounded-[18px] border-[1.5px] border-dashed border-black/20 bg-[#fafafa] p-7 font-[inherit] text-[#18181b]"
                >
                  <Upload size={28} aria-hidden="true" />
                  <b>Wybierz z Plików</b>
                  <span className="text-xs text-[#6b6b73]">CSV lub TSV · do 5 MB</span>
                </button>
                {plik && (
                  <div className="flex items-center gap-3 rounded-2xl border border-black/8 bg-white py-1.5 pr-1.5 pl-4">
                    <span aria-hidden="true" className="grid size-[30px] flex-none place-items-center rounded-[9px] bg-[#f1f6f2] text-[#3f7350]">
                      <List size={16} />
                    </span>
                    <span className="min-w-0 flex-1 py-2">
                      <b className="block truncate font-semibold">{plik.name}</b>
                      <span className="text-xs text-[#6b6b73] tabular-nums">
                        {`${rowsLabel(plik.rows.length)} · ${columnsLabel(plik.header.length)} · ${Math.max(1, Math.round(plik.size / 1024))} KB`}
                      </span>
                    </span>
                    <button type="button" aria-label="Usuń plik" onClick={() => setPlik(null)} className={IKONA_NAWIGACJI}>
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  aria-disabled={!plik}
                  onClick={dalej}
                  className={PRZYCISK}
                >
                  Dalej
                </button>
              </>
            )}

            {krok === 2 && plik && (
              <>
                <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
                  {mapowanie.map((m, i) => {
                    const nazwa = plik.header[i]?.trim() || `Kolumna ${i + 1}`;
                    const przyklad = csvExample(plik.rows, i);
                    const pole = m.target.kind === "field" ? m.target.field_id : "skip";
                    const etykieta = api.fields.find((f) => f.id === pole)?.name ?? "Pomiń";
                    return (
                      <div key={i} className="flex min-h-14 items-start gap-3 border-b border-black/[.06] px-3.5 py-3 last:border-b-0">
                        <span className="flex min-w-0 flex-1 flex-col gap-px">
                          <b className="truncate font-mono text-sm font-medium">{nazwa}</b>
                          {przyklad !== "" && <span className="truncate text-[13px] text-[#6b6b73]">{`np. ${przyklad}`}</span>}
                        </span>
                        {/* Chip .mn-ch 34 px; natywny select na wierzchu daje wybór pola i pole dotyku 44 px */}
                        <span className="relative flex-none">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "inline-flex h-[34px] items-center gap-1.5 rounded-full border border-black/12 bg-white px-3.5 text-sm font-medium whitespace-nowrap",
                              pole === "skip" ? "text-[#a1a1aa]" : "text-[#27272a]",
                            )}
                          >
                            {etykieta}
                            <ChevronDown size={14} />
                          </span>
                          <select
                            aria-label={`Pole dla kolumny ${nazwa}`}
                            value={pole}
                            disabled={zapisuje}
                            onChange={(e) => {
                              const v = e.target.value;
                              const nowe = mapowanie.slice();
                              nowe[i] = { column: i, target: v === "skip" ? { kind: "skip" } : { kind: "field", field_id: v } };
                              setMapowanie(nowe);
                            }}
                            className="absolute inset-x-0 -inset-y-[5px] w-full cursor-pointer appearance-none opacity-0"
                          >
                            {api.fields
                              .filter((f) => f.type !== "secret")
                              .map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name}
                                </option>
                              ))}
                            <option value="skip">Pomiń</option>
                          </select>
                        </span>
                      </div>
                    );
                  })}
                </div>
                {bezTytulu > 0 && (
                  <div className="flex gap-2.5 rounded-2xl border border-[#fde68a] bg-[#fefbea] px-4 py-3.5 text-sm text-[#713f12]">
                    <TriangleAlert size={18} aria-hidden="true" className="mt-px flex-none" />
                    <span>
                      {formaPominietych === "one"
                        ? "1 wiersz bez tytułu zostanie pominięty."
                        : formaPominietych === "few"
                          ? `${bezTytulu} wiersze bez tytułu zostaną pominięte.`
                          : `${bezTytulu} wierszy bez tytułu zostanie pominiętych.`}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {krok === 2 && (
            <div className="absolute inset-x-0 bottom-0 z-[15] flex flex-col gap-2.5 bg-[linear-gradient(rgba(255,255,255,0),#fff_22%)] px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
              {/* W kroku 2 błąd stoi nad przyciskiem, żeby nie zginął u góry przewiniętej listy */}
              {blad && (
                <p role="alert" className="m-0 text-[13px] text-[#b91c1c]">
                  {blad}
                </p>
              )}
              <button
                type="button"
                aria-disabled={doZapisu.length === 0 || zapisuje}
                onClick={() => void importuj()}
                className={PRZYCISK}
              >
                {`Importuj ${doZapisu.length} ${noun[formaImportu === "one" ? 0 : formaImportu === "few" ? 1 : 2]}`}
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
