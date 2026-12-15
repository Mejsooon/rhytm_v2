"use client";

// Stan strony użytkownika. Każda zmiana widać od razu, zapisy idą po kolei, a toast ma „Cofnij” (jeden naraz).
// Na ekranie jest to, co potwierdziła baza (`baza`), z nałożonymi zmianami czekającymi w kolejce (`zmiany`): nieudany zapis
// zdejmuje tylko swoją zmianę, a nowe dane z serwera nie gubią niezapisanych.
import { startTransition, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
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
  updatePage,
} from "./actions";
import type { LoadedPage } from "./load-page";
import { BLAD_ZAPISU, ZA_DUZO_OPCJI, ZA_DUZO_WIERSZY } from "./messages";
import {
  boardField,
  byPosition,
  childrenLabel,
  childrenOf,
  endSeason,
  fieldFromDraft,
  linkField,
  MAX_OPTIONS,
  MAX_WIDTH,
  MIN_WIDTH,
  movedOrder,
  newRowValues,
  nextEpisode,
  optionColor,
  planColumnChange,
  readSettings,
  rowNameError,
  rowsLabel,
  rowTitle,
  settingsAfterChange,
  titleField,
  topRows,
  typeLabel,
  type CellValue,
  type ColumnDraft,
  type FieldOption,
  type ImportPlan,
  type PageField,
  type PageRow,
  type RowBlock,
  type TableSettings,
} from "./page-model";
import { ROW_COUNT_EVENT, type RowCountDetail } from "./rows-label";

type Strona = LoadedPage["page"];
type Stan = { page: Strona; fields: PageField[]; rows: PageRow[]; settings: TableSettings };

// Funkcje zwracające Promise<boolean>: true = zapisane, false = nie (komunikat już był). Nie trzeba na nie czekać.
export type PageStore = Stan & {
  // `fields` są po kolei, razem z ukrytymi; `rows` to żywe wiersze i podwiersze po kolei
  today: string;
  // Strona bez tabeli: nic się nie zapisuje
  readOnly: boolean;

  // Nazwa, opis, kolor i ikona strony
  setPage(patch: Partial<Pick<Strona, "title" | "description" | "color" | "icon">>): Promise<boolean>;
  // Jedna komórka, bez toastu; null czyści. Tekst z pola przepuść wcześniej przez parseCell.
  setCell(rowId: string, fieldId: string, value: CellValue): Promise<boolean>;
  // Ta sama wartość w wielu wierszach, np. toast „Status „Kupione” · 3 wiersze”
  setCells(ids: string[], fieldId: string, value: CellValue, toast: string): Promise<boolean>;
  // Nowa opcja Wyboru albo Statusu utworzona z komórki; od razu wybrana w podanych wierszach
  createOption(fieldId: string, label: string, rowIds: string[]): Promise<boolean>;
  // Nowy wiersz na końcu (z toastem) albo podwiersz (bez toastu); message pokaż przy polu. id działa od razu.
  // saved = false po nieudanym zapisie: wiersz zniknął, więc pole może oddać wpisaną nazwę
  addRow(name: string, parentId?: string | null): { ok: true; id: string; saved: Promise<boolean> } | { ok: false; message: string };
  // Do Kosza razem z podwierszami
  deleteRows(ids: string[]): Promise<boolean>;
  // Kopia pod oryginałem: „X (kopia)”, razem z treścią i podwierszami
  duplicate(ids: string[]): Promise<boolean>;
  // Nowa kolumna na końcu; najpierw sprawdź draftErrors
  addField(draft: ColumnDraft): Promise<boolean>;
  // Zapis okienka kolumny, razem ze zmianą typu i wartości; najpierw sprawdź draftErrors
  saveField(id: string, draft: ColumnDraft): Promise<boolean>;
  // Usunięcie kolumny z wartościami; kolumny nazwy nie da się usunąć
  deleteField(id: string): Promise<boolean>;
  // Przeniesienie kolumny na miejsce `to` wśród widocznych (0 = pierwsza)
  moveField(id: string, to: number): Promise<boolean>;
  // Szerokość kolumny w px (72–640); null = domyślna
  setWidth(id: string, px: number | null): void;
  // Filtry, sortowanie, ukryte kolumny, widoki, układ (patrz openView, addView… w page-model). Z `undoToast` pokazuje
  // toast z „Cofnij”. Bez niego zapisuje chwilę po ostatniej zmianie, więc można wołać przy każdym znaku.
  setSettings(patch: Partial<TableSettings>, undoToast?: string): void;
  // Cała treść wiersza; zapis 600 ms po ostatniej zmianie. Funkcja dostaje bieżącą treść: dla zmian, które kończą się
  // później (zdjęcie, nazwa linku), także po zamknięciu panelu.
  setBody(rowId: string, blocks: RowBlock[] | ((body: RowBlock[]) => RowBlock[])): void;
  // Zapis treści teraz: przy zamknięciu panelu i zmianie wiersza. Przy ukryciu karty i wyjściu ze strony woła się samo.
  flushBody(): void;
  // Import z planu policzonego raz, przy kliknięciu „Dodaj” (importPlan)
  importRows(plan: ImportPlan): Promise<boolean>;
  // „+1 odcinek” i „Koniec sezonu”
  episode(rowId: string, which: "next" | "season"): Promise<boolean>;
};
type Czynnosci = Omit<PageStore, keyof Stan | "today" | "readOnly">;

type Wynik = { ok: true } | { ok: false; message: string; code?: string };
type Zmiana = (s: Stan) => Stan;
// Co zmienia zapis: „Cofnij” znika, gdy późniejsza zmiana dotknęła tego samego
type Rodzaj = "page" | "cells" | "rows" | "fields" | "settings" | "body";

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

// Baza oddaje klucze bloku w innej kolejności, niż je wysłaliśmy
const odcisk = (body: RowBlock[]) => JSON.stringify(body.map((b) => [b.id, b.t, b.v, b.on ?? false, b.path ?? "", b.title ?? ""]));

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
    settings: {
      ...s.settings,
      sort: s.settings.sort.filter((k) => k.field_id !== id),
      filters: s.settings.filters.filter((c) => c.field_id !== id),
      hidden_field_ids: s.settings.hidden_field_ids.filter((x) => x !== id),
    },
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

function zDanych(data: LoadedPage): Stan {
  const tabela = data.blocks.find((b) => b.type === "table");
  const fields = poKolei(tabela?.fields ?? []);
  return { page: data.page, fields, rows: [...(tabela?.rows ?? [])].sort(byPosition), settings: readSettings(tabela?.content.settings, fields) };
}

// Odcisk importu bez nadanych id: ten sam plik dodany drugi raz ma ten sam
function odciskImportu(plan: ImportPlan): string {
  const nadane = [...plan.rows, ...plan.newFields, ...plan.newFields.flatMap((f) => f.config.options ?? []), ...Object.values(plan.newOptions).flat()];
  const numery = new Map(nadane.map((x, i) => [x.id, i]));
  return JSON.stringify(plan).replace(/[0-9a-f-]{36}/g, (id) => (numery.has(id) ? `#${numery.get(id)}` : id));
}

// Sam stan i zapisy, bez Reacta. `odswiez` pobiera stronę z serwera razem z paskiem i czyści pozostałe ekrany.
export function createPageStore(data: LoadedPage, odswiez: () => void) {
  const { today } = data;
  const blockId = data.blocks.find((b) => b.type === "table")?.id ?? "";
  const readOnly = blockId === "";

  let zrodlo = data;
  let baza = zDanych(data);
  let zmiany: Zmiana[] = [];
  let potwierdzone: { at: number; zmiana: Zmiana }[] = [];
  let stan: Stan = baza;
  const sluchacze = new Set<() => void>();

  let kolejka: Promise<unknown> = Promise.resolve();
  let wKolejce = 0;
  // Zapisano coś, czego nie wiedzą inne ekrany: odświeżą się po wyjściu. `pilne` = od razu (nazwa strony, niezgodność z bazą).
  let brudne = false;
  let pilne = false;
  // Zmieniła się liczba wierszy: pasek dostaje samą liczbę, bez pobierania całej strony z treściami
  let nowyLicznik = false;
  // Ostatni zapis nie dostał odpowiedzi
  let bezSieci = false;
  let czekaNaSiec = false;

  // Treść jeszcze niewysłana i wersja, z którą przegrała z inną kartą: kolejne zapisy też muszą przegrać, aż do odświeżenia
  const szkice = new Map<string, RowBlock[]>();
  let wysylane: { id: string; blocks: RowBlock[] }[] = [];
  const staraWersja = new Map<string, number>();
  // Wysłane bez odpowiedzi: mogły się zapisać. Treść idzie jeszcze raz przed następną (baza rozpozna tę samą), a wiersz
  // i import dodane ponownie dostają te same id. Świeże dane z serwera pokazują, jak było, więc dodania się wtedy zerują.
  const niepewnaTresc = new Map<string, { blocks: RowBlock[]; wersja: number }>();
  const niepewneWiersze = new Map<string, string>();
  let niepewnyImport: { odcisk: string; plan: ImportPlan } | null = null;
  let zegarTresci: ReturnType<typeof setTimeout> | undefined;
  let szkicUstawien: Partial<TableSettings> | null = null;
  let zegarUstawien: ReturnType<typeof setTimeout> | undefined;

  function przelicz() {
    let s = zmiany.reduce((a, z) => z(a), baza);
    if (szkicUstawien) s = { ...s, settings: { ...s.settings, ...szkicUstawien } };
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
    licznik?: boolean;
    pilne?: boolean;
  }): Promise<boolean> {
    if (readOnly) return Promise.resolve(false);
    if (szkicUstawien) zapiszUstawienia();
    const komunikat = o.tekst === undefined ? null : { id: `strony-${++nrToastu}`, kolizje: o.kolizje ?? [], ids: o.ids };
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
        nowyLicznik ||= o.licznik === true;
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
      if (wKolejce === 0 && nowyLicznik) {
        nowyLicznik = false;
        const detail: RowCountDetail = { pageId: data.page.id, rowCount: topRows(baza.rows).length };
        window.dispatchEvent(new CustomEvent(ROW_COUNT_EVENT, { detail }));
      }
      if (wKolejce === 0 && pilne) odswiezDane();
      return w?.ok === true;
    });
    kolejka = zapis;
    return zapis;
  }

  function zapiszUstawienia() {
    clearTimeout(zegarUstawien);
    const patch = szkicUstawien;
    szkicUstawien = null;
    if (patch) void wykonaj({ rodzaj: "settings", zmiana: ustaw(patch), akcja: () => saveTableSettings(blockId, doZapisu(patch)) });
  }
  const ustaw =
    (patch: Partial<TableSettings>): Zmiana =>
    (s) => ({ ...s, settings: { ...s.settings, ...patch } });
  // Zapisują się tylko zmienione klucze, żeby druga karta nie straciła swoich. Wyjątek: dawny zapis z otwartym widokiem,
  // bez all_view, znaczył co innego, więc filtr, sortowanie, ukryte kolumny i widok idą wtedy razem.
  function doZapisu(patch: Partial<TableSettings>): Partial<TableSettings> {
    const zapisane = zrodlo.blocks.find((b) => b.id === blockId)?.content.settings as Partial<TableSettings> | undefined;
    if (!zapisane?.active_view_id || zapisane.all_view || Object.keys(patch).every((k) => k === "column_widths" || k === "layout")) return patch;
    const { filters, sort, hidden_field_ids, active_view_id, all_view } = { ...stan.settings, ...patch };
    return { ...patch, filters, sort, hidden_field_ids, active_view_id, all_view };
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
      const zapisana = (body: RowBlock[], bodyVersion: number) => zTrescia({ body, bodyVersion }, (r) => r.bodyVersion <= bodyVersion);
      void wykonaj({
        rodzaj: "body",
        ids: [id],
        zmiana: zTrescia({ body: blocks }, () => true),
        akcja: async () => {
          const niepewna = niepewnaTresc.get(id);
          if (niepewna) {
            wersja = niepewna.wersja;
            const p = await saveRowBody(id, niepewna.blocks, wersja);
            niepewnaTresc.delete(id);
            if (p.ok) zatwierdz(zapisana(niepewna.blocks, p.version));
            else if (p.code) return p;
          }
          // Wersja dopiero teraz: poprzedni zapis z kolejki mógł ją podnieść
          wersja = staraWersja.get(id) ?? baza.rows.find((r) => r.id === id)?.bodyVersion ?? 0;
          niepewnaTresc.set(id, { blocks, wersja });
          const w = await saveRowBody(id, blocks, wersja);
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
    setPage: (patch) => wykonaj({ rodzaj: "page", zmiana: (s) => ({ ...s, page: { ...s.page, ...patch } }), akcja: () => updatePage(data.page.id, patch), pilne: true }),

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

    addRow(name, parentId = null) {
      const tytul = titleField(stan.fields);
      const nazwa = name.trim();
      const message = parentId ? (nazwa ? null : "Wpisz nazwę wiersza.") : rowNameError(nazwa, stan.rows, stan.fields);
      if (message) return { ok: false, message };
      if (!tytul || readOnly) return { ok: false, message: BLAD_ZAPISU };
      const klucz = `${parentId ?? ""}|${nazwa.toLowerCase()}`;
      const id = niepewneWiersze.get(klucz) ?? crypto.randomUUID();
      niepewneWiersze.delete(klucz);
      const values = { ...newRowValues(stan.fields, today), [tytul.id]: nazwa };
      const position = stan.rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
      const saved = wykonaj({
        rodzaj: "rows",
        zmiana: wstaw([{ id, parentId, values, position, deletedAt: null, body: [], bodyVersion: 0 }]),
        ids: parentId ? [id, parentId] : [id],
        akcja: () => insertRow(blockId, { id, parentId, values }),
        poBledzie: (_, niepewne) => void (niepewne && niepewneWiersze.set(klucz, id)),
        licznik: !parentId,
        ...(!parentId && {
          tekst: `Dodano „${nazwa}”`,
          kolizje: ["cells", "body", "rows"],
          cofnij: () => void wykonaj({ rodzaj: "rows", zmiana: zabierz([id]), akcja: () => purgePageRows(blockId, [id]), licznik: true }),
        }),
      });
      return { ok: true, id, saved };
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
        licznik: true,
        tekst: jeden ?? `Usunięto ${rowsLabel(glowne.length + podwiersze)}, znajdziesz w Koszu`,
        cofnij: (_, przed) => {
          const usuniete = przed.rows.filter((r) => lista.includes(r.id) || (r.parentId && lista.includes(r.parentId)));
          void wykonaj({ rodzaj: "rows", zmiana: wstaw(usuniete), akcja: () => restorePageRows(lista), licznik: true });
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
        const id = dodaj(z, z.parentId, `${rowTitle(z, fields)} (kopia)`);
        for (const k of childrenOf(z.id, rows)) dodaj(k, id);
      }
      const nowe = kopie.map((k) => k.kopia);
      return wykonaj({
        rodzaj: "rows",
        ids: nowe.map((r) => r.id),
        kolizje: ["cells", "body", "rows"],
        zmiana: wstaw(nowe, true),
        akcja: () => copyRows(blockId, kopie.map(({ z, kopia, title }) => ({ from: z.id, id: kopia.id, parentId: kopia.parentId, position: kopia.position, title }))),
        licznik: true,
        tekst: `Zduplikowano ${rowsLabel(nowe.length)}`,
        cofnij: () => {
          const lista = nowe.map((r) => r.id);
          void wykonaj({ rodzaj: "rows", zmiana: zabierz(lista), akcja: () => purgePageRows(blockId, lista), licznik: true });
        },
      });
    },

    addField(draft) {
      const pole = fieldFromDraft(draft, crypto.randomUUID(), stan.fields.reduce((m, f) => Math.max(m, f.position), -1) + 1);
      const pierwsza = pole.type === "status" ? pole.config.options?.[0]?.id : undefined;
      const dopisek =
        pole.type === "url" && !linkField(stan.fields)
          ? " · widok Karty jest już dostępny"
          : (pole.type === "status" || pole.type === "select") && !boardField(stan.fields)
            ? " · widok Tablica jest już dostępny"
            : pole.config.show_in_calendar
              ? " · daty widać w Kalendarzu"
              : "";
      return wykonaj({
        rodzaj: "fields",
        zmiana: (s) =>
          s.fields.some((f) => f.id === pole.id) ? s : { ...s, fields: poKolei([...s.fields, pole]), rows: pierwsza ? s.rows.map((r) => zWartosciami(r, { [pole.id]: pierwsza })) : s.rows },
        akcja: () => addColumn(blockId, pole.id, draft, pole.position),
        tekst: `Dodano kolumnę „${pole.name}” (${typeLabel(pole.type).toLowerCase()})${dopisek}`,
        // Wpisane w nią wartości zniknęłyby razem z kolumną
        kolizje: ["fields", "cells"],
        cofnij: () => void wykonaj({ rodzaj: "fields", zmiana: bezKolumny(pole.id), akcja: () => deleteColumn(blockId, pole.id) }),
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
            settings: { ...s.settings, ...settingsAfterChange(s.settings, f, plan.field) },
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
      if (readOnly) return;
      if (undoToast === undefined) {
        wygas("settings");
        szkicUstawien = { ...szkicUstawien, ...patch };
        przelicz();
        clearTimeout(zegarUstawien);
        zegarUstawien = setTimeout(zapiszUstawienia, CZEKAJ_NA_USTAWIENIA);
        return;
      }
      if (szkicUstawien) zapiszUstawienia();
      const dawne = Object.fromEntries(Object.keys(patch).map((k) => [k, stan.settings[k as keyof TableSettings]])) as Partial<TableSettings>;
      void wykonaj({
        rodzaj: "settings",
        zmiana: ustaw(patch),
        akcja: () => saveTableSettings(blockId, doZapisu(patch)),
        tekst: undoToast,
        kolizje: ["fields", "settings"],
        cofnij: () => void wykonaj({ rodzaj: "settings", zmiana: ustaw(dawne), akcja: () => saveTableSettings(blockId, doZapisu(dawne)) }),
      });
    },

    setBody(rowId, blocks) {
      const wiersz = stan.rows.find((r) => r.id === rowId);
      if (readOnly || !wiersz) return;
      wygas("body", [rowId]);
      szkice.set(rowId, typeof blocks === "function" ? blocks(wiersz.body) : blocks);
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
      const wiersze = plan.rows.map((r): PageRow => ({ ...r, deletedAt: null, body: [], bodyVersion: 0 }));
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
        licznik: true,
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
            licznik: true,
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

  return {
    actions: czynnosci,
    today,
    readOnly,
    get: () => stan,
    subscribe(f: () => void) {
      sluchacze.add(f);
      return () => void sluchacze.delete(f);
    },
    // Nowe dane z serwera zastępują bazę, a zmiany z kolejki i niewysłana treść zostają na wierzchu
    adopt(nowe: LoadedPage) {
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
        if (!moje.some((x) => odcisk(x.blocks) === odcisk(r.body))) staraWersja.set(r.id, bylo.bodyVersion);
      }
      potwierdzone = potwierdzone.filter((p) => p.at > Date.now() - SWIEZE_MS);
      baza = potwierdzone.reduce((s, p) => p.zmiana(s), swieza);
      przelicz();
    },
    unsaved: () => wKolejce > 0 || szkice.size > 0 || szkicUstawien !== null,
    // Wyjście ze strony: ostatnie znaki do zapisu, a potem inne ekrany mają pobrać nowe dane
    leave() {
      flushBody();
      if (!brudne && wKolejce === 0) return;
      void kolejka.then(() => {
        if (brudne) odswiezDane();
      });
    },
  };
}

// Użyj raz, w PageView z key={data.page.id}; niżej podawaj `store`
export function usePageStore(data: LoadedPage): PageStore {
  const router = useRouter();
  const [silnik] = useState(() => createPageStore(data, () => startTransition(() => router.refresh())));
  useLayoutEffect(() => silnik.adopt(data), [silnik, data]);
  const stan = useSyncExternalStore(silnik.subscribe, silnik.get, silnik.get);

  // Ukrycie karty, zamknięcie i wyjście ze strony (także do <Activity>) zapisują ostatnie znaki
  useEffect(() => {
    const ukryta = () => {
      if (document.visibilityState === "hidden") silnik.actions.flushBody();
    };
    document.addEventListener("visibilitychange", ukryta);
    window.addEventListener("pagehide", silnik.actions.flushBody);
    // Zamknięcie karty z czymś niezapisanym: zapis rusza od razu, a przeglądarka pyta, czy na pewno wyjść
    const zamykana = (e: BeforeUnloadEvent) => {
      if (!silnik.unsaved()) return;
      silnik.actions.flushBody();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", zamykana);
    return () => {
      document.removeEventListener("visibilitychange", ukryta);
      window.removeEventListener("pagehide", silnik.actions.flushBody);
      window.removeEventListener("beforeunload", zamykana);
      silnik.leave();
    };
  }, [silnik]);

  return useMemo(() => ({ ...stan, ...silnik.actions, today: silnik.today, readOnly: silnik.readOnly }), [stan, silnik]);
}
