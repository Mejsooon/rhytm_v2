"use client";

// Stan jednej bazy danych. Każda zmiana widać od razu, zapisy idą po kolei, a toast ma „Cofnij” (jeden naraz).
// Na ekranie jest to, co potwierdziła baza (`baza`), z nałożonymi zmianami czekającymi w kolejce (`zmiany`): nieudany zapis
// zdejmuje tylko swoją zmianę, a nowe dane z serwera nie gubią niezapisanych.
import { toast } from "sonner";

import {
  addColumn,
  addOption,
  copyRows,
  deleteColumn,
  deletePageRows,
  importRows,
  insertRow,
  purgePageRows,
  reorderFields,
  restoreColumn,
  restorePageRows,
  saveColumn,
  saveRowBody,
  saveTableSettings,
  setRowValues,
} from "./actions";
import { fillDatabase, setDatabase, setRowIcon } from "./doc-actions";
import { refTracker, stamp, type DocBlock } from "./doc-model";
import type { LoadedDatabase } from "./load-page";
import { BLAD_ZAPISU, ZA_DUZO_OPCJI, ZA_DUZO_WIERSZY } from "./messages";
import {
  applySettings,
  byPosition,
  childrenLabel,
  childrenOf,
  endSeason,
  fieldFromDraft,
  mapViews,
  MAX_OPTIONS,
  MAX_WIDTH,
  MIN_WIDTH,
  movedOrder,
  newRowValues,
  nextEpisode,
  optionColor,
  planColumnChange,
  readSettings,
  rowsLabel,
  rowTitle,
  settingsAfterChange,
  storedSettings,
  titleField,
  topRows,
  typeLabel,
  type CellValue,
  type ColumnDraft,
  type FieldOption,
  type ImportPlan,
  type PageField,
  type PageRow,
  type StoredSettings,
  type TableSettings,
} from "./page-model";

type Stan = Pick<LoadedDatabase, "title" | "fresh"> & { fields: PageField[]; rows: PageRow[]; settings: TableSettings };

// Szablon albo plik CSV dla pustej bazy (r. 15)
export type DatabaseStart = { title: string; settings: StoredSettings; fields: PageField[]; rows: { id: string; parentId: string | null; position: number; values: Record<string, CellValue> }[]; toast: string };

// Funkcje zwracające Promise<boolean>: true = zapisane, false = nie (komunikat już był). Nie trzeba na nie czekać.
export type DatabaseStore = Stan & {
  id: string;
  // `fields` są po kolei, razem z ukrytymi; `rows` to żywe wiersze i podwiersze po kolei
  today: string;

  // Tytuł bazy i ramka „Od czego zacząć?”
  setDatabase(patch: Partial<Pick<Stan, "title" | "fresh">>): Promise<boolean>;
  // Kolumny i wiersze z szablonu albo z pliku; tylko dla bazy bez wierszy
  start(dane: DatabaseStart): Promise<boolean>;
  // Jedna komórka, bez toastu; null czyści. Tekst z pola przepuść wcześniej przez parseCell.
  setCell(rowId: string, fieldId: string, value: CellValue): Promise<boolean>;
  // Ta sama wartość w wielu wierszach, np. toast „Status „Kupione” · 3 wiersze”
  setCells(ids: string[], fieldId: string, value: CellValue, toast: string): Promise<boolean>;
  // Nowa opcja Wyboru albo Statusu utworzona z komórki; od razu wybrana w podanych wierszach
  createOption(fieldId: string, label: string, rowIds: string[]): Promise<boolean>;
  // Ikona wiersza (zapis z icons.ts); pusta = usunięcie z „Cofnij”
  setIcon(rowId: string, icon: string): Promise<boolean>;
  // Nowy wiersz albo podwiersz na końcu. Nazwa może być pusta; `values` wygrywają z wartościami domyślnymi. id działa od razu.
  // saved = false po nieudanym zapisie: wiersz zniknął, więc pole może oddać wpisaną nazwę
  addRow(nowy?: { name?: string; parentId?: string | null; values?: Record<string, CellValue> }): { id: string; saved: Promise<boolean> };
  // Do Kosza razem z podwierszami
  deleteRows(ids: string[]): Promise<boolean>;
  // Kopia pod oryginałem: „X (kopia)”, razem z treścią i podwierszami
  duplicate(ids: string[]): Promise<boolean>;
  // Nowa kolumna na końcu; najpierw sprawdź draftErrors. `tekst`: inny komunikat, wtedy bez „Cofnij”.
  addField(draft: ColumnDraft, tekst?: string): Promise<boolean>;
  // Zapis okienka kolumny, razem ze zmianą typu i wartości; najpierw sprawdź draftErrors
  saveField(id: string, draft: ColumnDraft): Promise<boolean>;
  // Usunięcie kolumny z wartościami; kolumny nazwy nie da się usunąć
  deleteField(id: string): Promise<boolean>;
  // Przeniesienie kolumny na miejsce `to` wśród widocznych (0 = pierwsza)
  moveField(id: string, to: number): Promise<boolean>;
  // Szerokość kolumny w px (72–640); null = domyślna
  setWidth(id: string, px: number | null): void;
  // Filtry, sortowanie, ukryte kolumny, układ i widoki (patrz applySettings, addView… w page-model). Z `undoToast` pokazuje
  // toast z „Cofnij”. Bez niego zapisuje chwilę po ostatniej zmianie, więc można wołać przy każdym znaku.
  setSettings(patch: Partial<TableSettings>, undoToast?: string): void;
  // Cała treść wiersza; zapis 600 ms po ostatniej zmianie
  setBody(rowId: string, doc: DocBlock[]): void;
  // Zapis treści teraz: przy zamknięciu panelu i zmianie wiersza. Przy ukryciu karty i wyjściu ze strony woła się samo.
  flushBody(): void;
  // Import z planu policzonego raz, przy kliknięciu „Dodaj” (importPlan)
  importRows(plan: ImportPlan): Promise<boolean>;
  // „+1 odcinek” i „Koniec sezonu”
  episode(rowId: string, which: "next" | "season"): Promise<boolean>;
};
type Czynnosci = Omit<DatabaseStore, keyof Stan | "today" | "id">;

type Wynik = { ok: true } | { ok: false; message: string; code?: string };
type Zmiana = (s: Stan) => Stan;
// Co zmienia zapis: „Cofnij” znika, gdy późniejsza zmiana dotknęła tego samego
type Rodzaj = "title" | "cells" | "rows" | "fields" | "settings" | "body";

const CZEKAJ_NA_TRESC = 600;
const CZEKAJ_NA_USTAWIENIA = 400;
// Dane z serwera mogły wyjść z bazy tuż przed naszym zapisem, a przyjść po nim: świeżo potwierdzone zmiany nakładamy jeszcze raz
const SWIEZE_MS = 5000;

// Jeden komunikat naraz. Id jest za każdym razem inne, bo sonner gubi komunikat pokazany pod właśnie chowanym.
let nrToastu = 0;
let aktywny: { id: string; kolizje: Rodzaj[]; ids?: string[] } | null = null;
// Późniejsza zmiana dotknęła tego, co miałoby się cofnąć. Bez id wierszy po którejś stronie liczy się sam rodzaj.
function wygas(rodzaj: Rodzaj, ids?: string[]) {
  if (!aktywny?.kolizje.includes(rodzaj)) return;
  if (aktywny.ids && ids && !ids.some((id) => aktywny!.ids!.includes(id))) return;
  toast.dismiss(aktywny.id);
  aktywny = null;
}

// Odświeżenie bez sieci Next zamienia na przeładowanie karty, a z nim przepadłby niezapisany tekst: najpierw czekamy na odpowiedź
async function siec() {
  while (!(await fetch("/favicon.ico", { method: "HEAD", cache: "no-store" }).catch(() => null))) await new Promise((ok) => setTimeout(ok, 5000));
}

const poKolei = (fields: PageField[]) => [...fields].sort((a, b) => a.position - b.position);
const zWartosciami = (r: PageRow, values: Record<string, CellValue | undefined>): PageRow => {
  const nowe = { ...r.values };
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) delete nowe[k];
    else nowe[k] = v;
  }
  return { ...r, values: nowe };
};
// Zmiany nakładają się czasem dwa razy (na dane, które już je mają), więc każda musi to znosić
const wpisz =
  (wartosci: Record<string, Record<string, CellValue | undefined>>): Zmiana =>
  (s) => ({ ...s, rows: s.rows.map((r) => (wartosci[r.id] ? zWartosciami(r, wartosci[r.id]) : r)) });
// Nowe wiersze na podanych miejscach; stare od tego miejsca przesuwają się tak samo jak w insert_page_rows
const wstaw =
  (nowe: PageRow[], przesun = false): Zmiana =>
  (s) => {
    const sa = new Set(s.rows.map((r) => r.id));
    const brakujace = nowe.filter((r) => !sa.has(r.id));
    if (!brakujace.length) return s;
    const miejsca = przesun ? nowe.map((r) => r.position).sort((a, b) => a - b).map((p, i) => p - i) : [];
    const stare = miejsca.length ? s.rows.map((r) => ({ ...r, position: r.position + miejsca.filter((m) => m <= r.position).length })) : s.rows;
    return { ...s, rows: [...stare, ...brakujace].sort(byPosition) };
  };
const zabierz =
  (ids: Iterable<string>): Zmiana =>
  (s) => {
    const zbior = new Set(ids);
    return { ...s, rows: s.rows.filter((r) => !zbior.has(r.id) && !(r.parentId && zbior.has(r.parentId))) };
  };
// Kolumna znika z tabeli, wierszy i bieżących ustawień (jak delete_field)
const bezKolumny =
  (id: string): Zmiana =>
  (s) => ({
    ...s,
    fields: s.fields.filter((f) => f.id !== id),
    rows: s.rows.map((r) => (id in r.values ? zWartosciami(r, { [id]: null }) : r)),
    settings: mapViews(s.settings, (v) => ({
      ...v,
      sort: v.sort.filter((k) => k.field_id !== id),
      filters: v.filters.filter((c) => c.field_id !== id),
      hidden_field_ids: v.hidden_field_ids.filter((x) => x !== id),
      group_by: v.group_by === id ? null : v.group_by,
      date_field: v.date_field === id ? null : v.date_field,
      grouping: v.grouping?.field_id === id ? null : v.grouping,
    })),
  });
// Kolumna, jej wartości i ustawienia wracają do stanu `przed`
const zKolumna =
  (id: string, przed: Stan): Zmiana =>
  (s) => {
    const dawne = new Map(przed.rows.map((r) => [r.id, r.values[id] as CellValue | undefined]));
    return {
      ...s,
      fields: poKolei([...s.fields.filter((f) => f.id !== id), ...przed.fields.filter((f) => f.id === id)]),
      rows: s.rows.map((r) => (dawne.has(r.id) ? zWartosciami(r, { [id]: dawne.get(r.id) }) : r)),
      settings: przed.settings,
    };
  };

function zDanych(data: LoadedDatabase): Stan {
  const fields = poKolei(data.fields);
  return { title: data.title, fresh: data.fresh, fields, rows: [...data.rows].sort(byPosition), settings: readSettings(data.settings, fields) };
}

// Odcisk importu bez nadanych id: ten sam plik dodany drugi raz ma ten sam
function odciskImportu(plan: ImportPlan): string {
  const nadane = [...plan.rows, ...plan.newFields, ...plan.newFields.flatMap((f) => f.config.options ?? []), ...Object.values(plan.newOptions).flat()];
  const numery = new Map(nadane.map((x, i) => [x.id, i]));
  return JSON.stringify(plan).replace(/[0-9a-f-]{36}/g, (id) => (numery.has(id) ? `#${numery.get(id)}` : id));
}

// Sam stan i zapisy, bez Reacta. `odswiez` pobiera dane z serwera. `gotowa`: baza, która dopiero powstaje, zapisuje zmiany po tym,
// gdy jest już w bazie (false = nie powstała).
export function createDatabaseStore(data: LoadedDatabase, today: string, odswiez: () => void, gotowa: Promise<boolean> = Promise.resolve(true)) {
  const blockId = data.id;

  let zrodlo = data;
  let baza = zDanych(data);
  let zmiany: Zmiana[] = [];
  let potwierdzone: { at: number; zmiana: Zmiana }[] = [];
  let stan: Stan = baza;
  const sluchacze = new Set<() => void>();

  let kolejka: Promise<unknown> = gotowa;
  let wKolejce = 0;
  // Zapisano coś, czego nie wiedzą inne ekrany: odświeżą się po wyjściu. `pilne` = od razu (nazwa strony, niezgodność z bazą).
  let brudne = false;
  let pilne = false;
  // Ostatni zapis nie dostał odpowiedzi
  let bezSieci = false;
  let czekaNaSiec = false;

  // Treść jeszcze niewysłana i wersja, z którą przegrała z inną kartą: kolejne zapisy też muszą przegrać, aż do odświeżenia
  const szkice = new Map<string, DocBlock[]>();
  let wysylane: { id: string; blocks: DocBlock[] }[] = [];
  // Bazy i podstrony, które zniknęły z treści wiersza albo do niej wróciły
  const odnosniki = new Map<string, ReturnType<typeof refTracker>>();
  const staraWersja = new Map<string, number>();
  // Wysłane bez odpowiedzi: mogły się zapisać. Treść idzie jeszcze raz przed następną (baza rozpozna tę samą), a wiersz
  // i import dodane ponownie dostają te same id. Świeże dane z serwera pokazują, jak było, więc dodania się wtedy zerują.
  const niepewnaTresc = new Map<string, { blocks: DocBlock[]; wersja: number }>();
  const niepewneWiersze = new Map<string, string>();
  let niepewnyImport: { odcisk: string; plan: ImportPlan } | null = null;
  let zegarTresci: ReturnType<typeof setTimeout> | undefined;
  let szkicUstawien: StoredSettings | null = null;
  let zegarUstawien: ReturnType<typeof setTimeout> | undefined;

  function przelicz() {
    let s = zmiany.reduce((a, z) => z(a), baza);
    if (szkicUstawien) s = ustaw(szkicUstawien)(s);
    if (szkice.size) s = { ...s, rows: s.rows.map((r) => (szkice.has(r.id) ? { ...r, body: szkice.get(r.id)! } : r)) };
    stan = s;
    sluchacze.forEach((f) => f());
  }

  function zatwierdz(zmiana: Zmiana) {
    baza = zmiana(baza);
    potwierdzone = [...potwierdzone.filter((p) => p.at > Date.now() - SWIEZE_MS), { at: Date.now(), zmiana }];
    brudne = true;
  }
  function odswiezDane() {
    brudne = pilne = false;
    if (!bezSieci) odswiez();
    else if (!czekaNaSiec) {
      czekaNaSiec = true;
      void siec().then(() => {
        czekaNaSiec = false;
        odswiez();
      });
    }
  }

  function wykonaj<W extends Wynik>(o: {
    rodzaj: Rodzaj;
    // Wiersze, których dotyczy zmiana i jej „Cofnij”; brak = wszystkie
    ids?: string[];
    zmiana: Zmiana;
    akcja: () => Promise<W>;
    tekst?: string;
    // Cofnięcie: dostaje wynik zapisu i stan tuż przed nim. Kolizje: późniejsze zmiany, po których „Cofnij” znika.
    cofnij?: (wynik: W & { ok: true }, przed: Stan) => void;
    kolizje?: Rodzaj[];
    // Zmiana, która zastępuje `zmiana` po udanym zapisie
    poZapisie?: (wynik: W & { ok: true }) => Zmiana;
    poBledzie?: (wynik: { message: string; code?: string }, niepewne: boolean) => void;
    pilne?: boolean;
  }): Promise<boolean> {
    if (szkicUstawien) zapiszUstawienia();
    const komunikat = o.tekst === undefined ? null : { id: `baza-${++nrToastu}`, kolizje: o.kolizje ?? [], ids: o.ids };
    if (komunikat) {
      if (aktywny) toast.dismiss(aktywny.id);
      aktywny = komunikat;
    } else wygas(o.rodzaj, o.ids);

    zmiany = [...zmiany, o.zmiana];
    przelicz();
    wKolejce += 1;
    const zapis = kolejka.then(async () => {
      const w = await o.akcja().catch(() => null);
      wKolejce -= 1;
      bezSieci = w === null;
      const przed = baza;
      zmiany = zmiany.filter((z) => z !== o.zmiana);
      if (w?.ok) {
        const udany = w as W & { ok: true };
        zatwierdz(o.poZapisie?.(udany) ?? o.zmiana);
        pilne ||= o.pilne === true;
        // Gdy ruszyła już następna czynność, komunikat pokaże ona
        if (komunikat && aktywny === komunikat) {
          const { cofnij } = o;
          const onClick = () => {
            if (aktywny !== komunikat) return;
            aktywny = null;
            cofnij?.(udany, przed);
          };
          toast(o.tekst!, { id: komunikat.id, ...(cofnij && { action: { label: "Cofnij", onClick } }) });
        }
      } else {
        const blad = (w ?? { message: BLAD_ZAPISU }) as { message: string; code?: string };
        if (aktywny === komunikat) aktywny = null;
        // Bez odpowiedzi serwera albo z ogólnym błędem (serwer mógł nie dostać odpowiedzi bazy) nie wiadomo, czy to się zapisało
        const niepewne = blad.message === BLAD_ZAPISU;
        pilne ||= niepewne || blad.code === "stale";
        o.poBledzie?.(blad, niepewne);
        toast.error(blad.message, { id: "strony-blad" });
      }
      przelicz();
      if (wKolejce === 0 && pilne) odswiezDane();
      return w?.ok === true;
    });
    kolejka = zapis;
    return zapis;
  }

  function zapiszUstawienia() {
    clearTimeout(zegarUstawien);
    const szkic = szkicUstawien;
    szkicUstawien = null;
    if (szkic) void wykonaj({ rodzaj: "settings", zmiana: ustaw(szkic), akcja: () => saveTableSettings(blockId, szkic) });
  }
  function ustaw({ views, active_view_id, column_widths }: StoredSettings): Zmiana {
    return (s) => ({ ...s, settings: applySettings(s.settings, { views, active_view_id, column_widths }) });
  }

  // Zapis wartości wielu komórek i jego cofnięcie. Cofają się tylko komórki, których nikt od tamtej pory nie zmienił.
  function komorki(wartosci: Record<string, Record<string, CellValue>>, tekst?: string): Promise<boolean> {
    return wykonaj({
      rodzaj: "cells",
      ids: Object.keys(wartosci),
      zmiana: wpisz(wartosci),
      akcja: () => setRowValues(blockId, wartosci),
      tekst,
      kolizje: ["fields"],
      cofnij: (_, przed) => {
        const dawne: Record<string, Record<string, CellValue>> = {};
        for (const r of przed.rows) {
          const teraz = stan.rows.find((x) => x.id === r.id);
          const zmienione = Object.entries(wartosci[r.id] ?? {}).filter(([f, v]) => teraz && (teraz.values[f] ?? null) === v);
          if (zmienione.length) dawne[r.id] = Object.fromEntries(zmienione.map(([f]) => [f, (r.values[f] ?? null) as CellValue]));
        }
        if (Object.keys(dawne).length) void komorki(dawne);
      },
    });
  }

  function flushBody() {
    clearTimeout(zegarTresci);
    if (szkicUstawien) zapiszUstawienia();
    for (const [id, blocks] of [...szkice]) {
      szkice.delete(id);
      if (!stan.rows.some((r) => r.id === id)) continue;
      const wysylka = { id, blocks };
      wysylane = [...wysylane, wysylka];
      let wersja = 0;
      const zTrescia = (wiersz: Partial<PageRow>, gdy: (r: PageRow) => boolean): Zmiana => (s) => ({ ...s, rows: s.rows.map((r) => (r.id === id && gdy(r) ? { ...r, ...wiersz } : r)) });
      const { removed, restored } = odnosniki.get(id)!(blocks);
      const zapisana = (body: DocBlock[], bodyVersion: number) => zTrescia({ body, bodyVersion }, (r) => r.bodyVersion <= bodyVersion);
      void wykonaj({
        rodzaj: "body",
        ids: [id],
        zmiana: zTrescia({ body: blocks }, () => true),
        akcja: async () => {
          const niepewna = niepewnaTresc.get(id);
          if (niepewna) {
            wersja = niepewna.wersja;
            const p = await saveRowBody(id, niepewna.blocks, wersja, [], []);
            niepewnaTresc.delete(id);
            if (p.ok) zatwierdz(zapisana(niepewna.blocks, p.version));
            else if (p.code) return p;
          }
          // Wersja dopiero teraz: poprzedni zapis z kolejki mógł ją podnieść
          wersja = staraWersja.get(id) ?? baza.rows.find((r) => r.id === id)?.bodyVersion ?? 0;
          niepewnaTresc.set(id, { blocks, wersja });
          const w = await saveRowBody(id, blocks, wersja, removed, restored);
          // Błąd bez kodu też nie mówi, czy baza zdążyła zapisać
          if (w.ok || w.code) niepewnaTresc.delete(id);
          return w;
        },
        poZapisie: (w) => {
          wysylane = wysylane.filter((x) => x !== wysylka);
          return zapisana(blocks, w.version);
        },
        poBledzie: ({ code }) => {
          wysylane = wysylane.filter((x) => x !== wysylka);
          if (code === "conflict") staraWersja.set(id, wersja);
          // Tekst zostaje na ekranie; spróbuje się zapisać przy następnej zmianie albo wyjściu
          if (!szkice.has(id) && !wysylane.some((x) => x.id === id)) szkice.set(id, blocks);
        },
      });
    }
  }

  const czynnosci: Czynnosci = {
    setDatabase: (patch) => wykonaj({ rodzaj: "title", zmiana: (s) => ({ ...s, ...patch }), akcja: () => setDatabase(blockId, patch) }),
    start({ title, settings, fields, rows, toast: tekst }) {
      const wiersze = rows.map((r): PageRow => ({ ...r, deletedAt: null, body: [], bodyVersion: 0, icon: "" }));
      return wykonaj({
        rodzaj: "fields",
        zmiana: () => ({ title, fresh: false, fields: poKolei(fields), rows: [...wiersze].sort(byPosition), settings: readSettings(settings, fields) }),
        akcja: () => {
          const columns = fields.map((f) => f.id);
          return fillDatabase(blockId, {
            title,
            settings,
            fields,
            columns,
            rows: rows.map(({ id, parentId, position, values }) => ({ id, parentId, position, cells: columns.map((c) => values[c] ?? null) })),
          });
        },
        tekst,
      });
    },

    setCell(rowId, fieldId, value) {
      const r = stan.rows.find((x) => x.id === rowId);
      if (!r || (r.values[fieldId] ?? null) === value) return Promise.resolve(true);
      return komorki({ [rowId]: { [fieldId]: value } });
    },
    setCells(ids, fieldId, value, tekst) {
      if (ids.length > 500) return zaDuzo();
      return ids.length ? komorki(Object.fromEntries(ids.map((id) => [id, { [fieldId]: value }])), tekst) : Promise.resolve(true);
    },
    createOption(fieldId, label, rowIds) {
      const pole = stan.fields.find((f) => f.id === fieldId);
      const nazwa = label.trim().slice(0, 60);
      const opcje = pole?.config.options ?? [];
      if (!pole || !nazwa) return Promise.resolve(false);
      if (opcje.length >= MAX_OPTIONS) {
        toast.error(ZA_DUZO_OPCJI, { id: "strony-blad" });
        return Promise.resolve(false);
      }
      const status = pole.type === "status";
      const nowa: FieldOption = { id: crypto.randomUUID(), label: nazwa, color: optionColor(status ? "status" : "select", opcje.length) };
      const zOpcja = (opcja: FieldOption): Zmiana => (s) =>
        wpisz(Object.fromEntries(rowIds.map((id) => [id, { [fieldId]: opcja.id }])))({
          ...s,
          fields: s.fields.map((f) => (f.id === fieldId && !f.config.options?.some((o) => o.id === opcja.id) ? { ...f, config: { ...f.config, options: [...(f.config.options ?? []), opcja] } } : f)),
        });
      return wykonaj({
        rodzaj: "fields",
        zmiana: zOpcja(nowa),
        akcja: () => addOption(fieldId, nowa, rowIds),
        // Opcja o tej nazwie mogła już powstać w innej karcie: wtedy wiersze mają tamtą
        poZapisie: (w) => zOpcja(w.option),
        tekst: `Dodano ${status ? "status" : "opcję"} „${nazwa}” do kolumny „${pole.name}”`,
      });
    },

    setIcon(rowId, icon) {
      const przed = stan.rows.find((r) => r.id === rowId);
      if (!przed || przed.icon === icon) return Promise.resolve(true);
      const zIkona = (i: string): Zmiana => (s) => ({ ...s, rows: s.rows.map((r) => (r.id === rowId ? { ...r, icon: i } : r)) });
      return wykonaj({
        rodzaj: "cells",
        ids: [rowId],
        zmiana: zIkona(icon),
        akcja: () => setRowIcon(rowId, icon),
        ...(!icon && {
          tekst: `Usunięto ikonę: ${rowTitle(przed, stan.fields)}`,
          cofnij: () => void wykonaj({ rodzaj: "cells", ids: [rowId], zmiana: zIkona(przed.icon), akcja: () => setRowIcon(rowId, przed.icon) }),
        }),
      });
    },

    addRow({ name = "", parentId = null, values: podane = {} } = {}) {
      const tytul = titleField(stan.fields);
      const nazwa = name.trim();
      // Ponowienie po zerwanej odpowiedzi ma to samo id; wiersz bez nazwy jest za każdym razem nowy
      const klucz = nazwa && `${parentId ?? ""}|${nazwa.toLowerCase()}`;
      const id = (klucz && niepewneWiersze.get(klucz)) || crypto.randomUUID();
      niepewneWiersze.delete(klucz);
      const values = { ...newRowValues(stan.fields, today), ...podane, ...(tytul && nazwa && { [tytul.id]: nazwa }) };
      const position = stan.rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
      const saved = wykonaj({
        rodzaj: "rows",
        zmiana: wstaw([{ id, parentId, values, position, deletedAt: null, body: [], bodyVersion: 0, icon: "" }]),
        ids: parentId ? [id, parentId] : [id],
        akcja: () => insertRow(blockId, { id, parentId, values }),
        poBledzie: (_, niepewne) => void (niepewne && klucz && niepewneWiersze.set(klucz, id)),
      });
      if (stan.fresh) void czynnosci.setDatabase({ fresh: false });
      return { id, saved };
    },
    deleteRows(ids) {
      if (ids.length > 500) return zaDuzo();
      flushBody();
      // Podwiersz zaznaczony razem z nadrzędnym idzie w jego grupie
      const glowne = stan.rows.filter((r) => ids.includes(r.id) && !(r.parentId && ids.includes(r.parentId)));
      if (!glowne.length) return Promise.resolve(true);
      const lista = glowne.map((r) => r.id);
      const podwiersze = glowne.reduce((n, r) => n + childrenOf(r.id, stan.rows).length, 0);
      const jeden = glowne.length === 1 ? `Usunięto „${rowTitle(glowne[0], stan.fields)}”${podwiersze ? ` i ${childrenLabel(podwiersze)}` : ""}, jest w Koszu` : null;
      return wykonaj({
        rodzaj: "rows",
        zmiana: zabierz(lista),
        akcja: () => deletePageRows(lista),
        tekst: jeden ?? `Usunięto ${rowsLabel(glowne.length + podwiersze)}, znajdziesz w Koszu`,
        cofnij: (_, przed) => {
          const usuniete = przed.rows.filter((r) => lista.includes(r.id) || (r.parentId && lista.includes(r.parentId)));
          void wykonaj({ rodzaj: "rows", zmiana: wstaw(usuniete), akcja: () => restorePageRows(lista) });
        },
      });
    },
    duplicate(ids) {
      if (ids.length > 500) return zaDuzo();
      flushBody();
      const { rows, fields } = stan;
      const tytul = titleField(fields);
      const zrodla = rows.filter((r) => ids.includes(r.id) && !(r.parentId && ids.includes(r.parentId)));
      if (!tytul || !zrodla.length) return Promise.resolve(true);
      const kopie: { z: PageRow; kopia: PageRow; title?: string }[] = [];
      for (const z of zrodla) {
        const dodaj = (r: PageRow, parentId: string | null, title?: string) => {
          const id = crypto.randomUUID();
          const values = title === undefined ? r.values : { ...r.values, [tytul.id]: title };
          kopie.push({ z: r, title, kopia: { ...r, id, parentId, values, position: z.position + 1 + kopie.length, bodyVersion: 0 } });
          return id;
        };
        const id = dodaj(z, z.parentId, z.values[tytul.id] ? `${rowTitle(z, fields)} (kopia)` : undefined);
        for (const k of childrenOf(z.id, rows)) dodaj(k, id);
      }
      const nowe = kopie.map((k) => k.kopia);
      return wykonaj({
        rodzaj: "rows",
        ids: nowe.map((r) => r.id),
        kolizje: ["cells", "body", "rows"],
        zmiana: wstaw(nowe, true),
        akcja: () => copyRows(blockId, kopie.map(({ z, kopia, title }) => ({ from: z.id, id: kopia.id, parentId: kopia.parentId, position: kopia.position, title }))),
        // Bazy z treści dostały w kopii nowe id
        poZapisie: ({ bodies }) => (s) => ({ ...wstaw(nowe, true)(s), rows: wstaw(nowe, true)(s).rows.map((r) => (bodies[r.id] ? { ...r, body: bodies[r.id] } : r)) }),
        tekst: `Zduplikowano ${rowsLabel(nowe.length)}`,
        cofnij: () => {
          const lista = nowe.map((r) => r.id);
          void wykonaj({ rodzaj: "rows", zmiana: zabierz(lista), akcja: () => purgePageRows(blockId, lista) });
        },
      });
    },

    addField(draft, tekst) {
      const pole = fieldFromDraft(draft, crypto.randomUUID(), stan.fields.reduce((m, f) => Math.max(m, f.position), -1) + 1);
      const pierwsza = pole.type === "status" ? pole.config.options?.[0]?.id : undefined;
      const dopisek = pole.config.show_in_calendar ? " · daty widać w Kalendarzu" : "";
      return wykonaj({
        rodzaj: "fields",
        zmiana: (s) =>
          s.fields.some((f) => f.id === pole.id) ? s : { ...s, fields: poKolei([...s.fields, pole]), rows: pierwsza ? s.rows.map((r) => zWartosciami(r, { [pole.id]: pierwsza })) : s.rows },
        akcja: () => addColumn(blockId, pole.id, draft, pole.position),
        tekst: tekst ?? `Dodano kolumnę „${pole.name}” (${typeLabel(pole.type).toLowerCase()})${dopisek}`,
        // Wpisane w nią wartości zniknęłyby razem z kolumną
        kolizje: ["fields", "cells"],
        ...(!tekst && { cofnij: () => void wykonaj({ rodzaj: "fields", zmiana: bezKolumny(pole.id), akcja: () => deleteColumn(blockId, pole.id) }) }),
      });
    },
    saveField(id, draft) {
      const stare = stan.fields.find((f) => f.id === id);
      if (!stare) return Promise.resolve(false);
      const kalendarz = [stare, planColumnChange(stare, draft, []).field].map((f) => f.type === "date" && f.config.show_in_calendar === true);
      const dopisek = kalendarz[0] === kalendarz[1] ? "" : kalendarz[1] ? " · daty widać w Kalendarzu" : " · daty zniknęły z Kalendarza";
      return wykonaj({
        rodzaj: "fields",
        zmiana: (s) => {
          const f = s.fields.find((x) => x.id === id);
          if (!f) return s;
          const plan = planColumnChange(f, draft, s.rows);
          return {
            ...s,
            fields: s.fields.map((x) => (x.id === id ? plan.field : x)),
            rows: s.rows.map((r) => (r.id in plan.values ? zWartosciami(r, { [id]: plan.values[r.id] }) : r)),
            settings: settingsAfterChange(s.settings, f, plan.field) ?? s.settings,
          };
        },
        akcja: () => saveColumn(blockId, id, draft),
        tekst: `Zapisano kolumnę „${draft.name.trim()}”${dopisek}`,
        kolizje: ["cells", "fields", "settings", "rows"],
        cofnij: ({ undo }, przed) => void wykonaj({ rodzaj: "fields", zmiana: zKolumna(id, przed), akcja: () => restoreColumn(blockId, undo) }),
      });
    },
    deleteField(id) {
      const pole = stan.fields.find((f) => f.id === id);
      if (!pole || pole.isTitle) return Promise.resolve(false);
      return wykonaj({
        rodzaj: "fields",
        zmiana: bezKolumny(id),
        akcja: () => deleteColumn(blockId, id),
        tekst: `Usunięto kolumnę „${pole.name}”`,
        kolizje: ["fields", "settings"],
        cofnij: ({ undo }, przed) => void wykonaj({ rodzaj: "fields", zmiana: zKolumna(id, przed), akcja: () => restoreColumn(blockId, undo) }),
      });
    },
    moveField(id, to) {
      const kolejnosc = movedOrder(stan.fields, stan.settings, id, to);
      if (kolejnosc.every((x, i) => x === stan.fields[i].id)) return Promise.resolve(true);
      return wykonaj({
        rodzaj: "fields",
        zmiana: (s) => ({ ...s, fields: poKolei(s.fields.map((f) => (kolejnosc.includes(f.id) ? { ...f, position: kolejnosc.indexOf(f.id) } : f))) }),
        akcja: () => reorderFields(blockId, kolejnosc),
      });
    },
    setWidth(id, px) {
      const reszta = { ...stan.settings.column_widths };
      delete reszta[id];
      czynnosci.setSettings({ column_widths: px === null ? reszta : { ...reszta, [id]: Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, px))) } });
    },
    setSettings(patch, undoToast) {
      const dawne = storedSettings(stan.settings);
      const nowe = storedSettings(applySettings(stan.settings, patch));
      if (undoToast === undefined) {
        wygas("settings");
        szkicUstawien = nowe;
        przelicz();
        clearTimeout(zegarUstawien);
        zegarUstawien = setTimeout(zapiszUstawienia, CZEKAJ_NA_USTAWIENIA);
        return;
      }
      if (szkicUstawien) zapiszUstawienia();
      void wykonaj({
        rodzaj: "settings",
        zmiana: ustaw(nowe),
        akcja: () => saveTableSettings(blockId, nowe),
        tekst: undoToast,
        kolizje: ["fields", "settings"],
        cofnij: () => void wykonaj({ rodzaj: "settings", zmiana: ustaw(dawne), akcja: () => saveTableSettings(blockId, dawne) }),
      });
    },

    setBody(rowId, blocks) {
      const wiersz = stan.rows.find((r) => r.id === rowId);
      if (!wiersz) return;
      wygas("body", [rowId]);
      if (!odnosniki.has(rowId)) odnosniki.set(rowId, refTracker(wiersz.body));
      // Przy każdej zmianie, nie dopiero przy zapisie: baza wstawiona i cofnięta w międzyczasie też ma trafić do Kosza
      odnosniki.get(rowId)!(blocks);
      szkice.set(rowId, blocks);
      przelicz();
      clearTimeout(zegarTresci);
      zegarTresci = setTimeout(flushBody, CZEKAJ_NA_TRESC);
    },
    flushBody,

    importRows(nowyPlan) {
      if (nowyPlan.error || !nowyPlan.rows.length) return Promise.resolve(false);
      const odcisk = odciskImportu(nowyPlan);
      const plan = niepewnyImport?.odcisk === odcisk ? niepewnyImport.plan : nowyPlan;
      niepewnyImport = null;
      const wiersze = plan.rows.map((r): PageRow => ({ ...r, deletedAt: null, body: [], bodyVersion: 0, icon: "" }));
      const ids = wiersze.map((r) => r.id);
      const noweOpcje = Object.fromEntries(Object.entries(plan.newOptions).map(([k, o]) => [k, o.map((x) => x.id)]));
      const noweKolumny = plan.newFields.map((f) => f.id);
      const columns = [...stan.fields.map((f) => f.id), ...noweKolumny].filter((id) => plan.rows.some((r) => id in r.values));
      const zOpcjami = (f: PageField, opcje = plan.newOptions[f.id]): PageField => {
        const obecne = f.config.options ?? [];
        return opcje ? { ...f, config: { ...f.config, options: [...obecne, ...opcje.filter((o) => !obecne.some((x) => x.id === o.id))] } } : f;
      };
      return wykonaj({
        rodzaj: "rows",
        zmiana: (s) => wstaw(wiersze)({ ...s, fields: poKolei([...s.fields.map((f) => zOpcjami(f)), ...plan.newFields.filter((n) => !s.fields.some((f) => f.id === n.id))]) }),
        akcja: () =>
          importRows(blockId, {
            fields: plan.newFields.map(({ id, name, type, config, position }) => ({ id, name, type, config, position })),
            options: plan.newOptions,
            columns,
            rows: plan.rows.map(({ id, parentId, position, values }) => ({ id, parentId, position, cells: columns.map((c) => values[c] ?? null) })),
          }),
        poBledzie: (_, niepewne) => void (niepewne && (niepewnyImport = { odcisk, plan })),
        tekst: `Dodano ${rowsLabel(wiersze.length)} z pliku`,
        // Nowe kolumny i opcje dotyczą wszystkich wierszy
        ids: noweKolumny.length || Object.keys(noweOpcje).length ? undefined : ids,
        kolizje: ["fields", "cells", "body", "rows"],
        cofnij: () =>
          void wykonaj({
            rodzaj: "fields",
            zmiana: (s) => {
              const bez = noweKolumny.reduce((a, id) => bezKolumny(id)(a), zabierz(ids)(s));
              return { ...bez, fields: bez.fields.map((f) => (noweOpcje[f.id] ? { ...f, config: { ...f.config, options: f.config.options?.filter((o) => !noweOpcje[f.id].includes(o.id)) } } : f)) };
            },
            akcja: () => purgePageRows(blockId, ids, noweKolumny, noweOpcje),
          }),
      });
    },

    episode(rowId, which) {
      const r = topRows(stan.rows).find((x) => x.id === rowId);
      const z = r && (which === "next" ? nextEpisode(r, stan.fields) : endSeason(r, stan.fields));
      return z ? komorki({ [rowId]: z.values }, z.toast) : Promise.resolve(false);
    },
  };
  function zaDuzo(): Promise<boolean> {
    toast.error(ZA_DUZO_WIERSZY, { id: "strony-blad" });
    return Promise.resolve(false);
  }

  // Jeden obiekt na stan: useSyncExternalStore porównuje go przez ===
  let widok: { stan: Stan; store: DatabaseStore } | null = null;
  return {
    id: blockId,
    actions: czynnosci,
    get(): DatabaseStore {
      if (widok?.stan !== stan) widok = { stan, store: { ...stan, ...czynnosci, id: blockId, today } };
      return widok.store;
    },
    subscribe(f: () => void) {
      sluchacze.add(f);
      return () => void sluchacze.delete(f);
    },
    // Nowe dane z serwera zastępują bazę, a zmiany z kolejki i niewysłana treść zostają na wierzchu
    adopt(nowe: LoadedDatabase) {
      if (nowe === zrodlo) return;
      zrodlo = nowe;
      niepewneWiersze.clear();
      niepewnyImport = null;
      const stara = new Map(baza.rows.map((r) => [r.id, r]));
      const swieza = zDanych(nowe);
      // Treść zmieniona w innej karcie pod naszym niezapisanym tekstem: zapis ma zostać odrzucony, a nie ją nadpisać
      for (const r of swieza.rows) {
        const niepewna = niepewnaTresc.get(r.id);
        const moje = [...wysylane.filter((x) => x.id === r.id), ...(niepewna ? [niepewna] : [])];
        const bylo = stara.get(r.id);
        if (!bylo || (!moje.length && !szkice.has(r.id)) || staraWersja.has(r.id) || r.bodyVersion <= bylo.bodyVersion) continue;
        if (!moje.some((x) => stamp(x.blocks) === stamp(r.body))) staraWersja.set(r.id, bylo.bodyVersion);
      }
      potwierdzone = potwierdzone.filter((p) => p.at > Date.now() - SWIEZE_MS);
      baza = potwierdzone.reduce((s, p) => p.zmiana(s), swieza);
      przelicz();
    },
    unsaved: () => wKolejce > 0 || szkice.size > 0 || szkicUstawien !== null,
    // Wszystko, co czeka na zapis
    idle: () => kolejka,
    // Wyjście ze strony: ostatnie znaki do zapisu, a potem inne ekrany mają pobrać nowe dane. Zwraca, czy było co zapisywać.
    async leave(): Promise<boolean> {
      flushBody();
      await kolejka;
      const zmienione = brudne;
      brudne = pilne = false;
      return zmienione;
    },
  };
}
export type DatabaseEngine = ReturnType<typeof createDatabaseStore>;
