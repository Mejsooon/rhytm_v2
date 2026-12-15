"use client";

// Stan strony użytkownika. Każda zmiana widać od razu, zapisy idą po kolei, a toast ma „Cofnij” (jeden naraz).
// Na ekranie jest to, co potwierdziła baza (`baza`), z nałożonymi zmianami czekającymi w kolejce (`zmiany`): nieudany zapis
// zdejmuje tylko swoją zmianę, a nowe dane z serwera nie gubią niezapisanych.
import { startTransition, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  addColumn,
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
  updateField,
  updatePage,
} from "./actions";
import type { LoadedPage } from "./load-page";
import { BLAD_ZAPISU, ZA_DUZO_WIERSZY } from "./messages";
import {
  byPosition,
  childrenLabel,
  childrenOf,
  endSeason,
  fieldFromDraft,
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
  type ImportPlan,
  type PageField,
  type PageRow,
  type RowBlock,
  type TableSettings,
} from "./page-model";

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
  addRow(name: string, parentId?: string | null): { ok: true; id: string } | { ok: false; message: string };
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
let aktywny: { id: string; kolizje: Rodzaj[] } | null = null;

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

// Sam stan i zapisy, bez Reacta. `odswiez` pobiera stronę z serwera (licznik w pasku, inne ekrany).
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
  // Zapisano coś, czego nie wiedzą inne ekrany; `pilne` = zmienił się licznik wierszy albo nazwa strony
  let brudne = false;
  let pilne = false;

  // Treść jeszcze niewysłana i wersja, z którą przegrała z inną kartą: kolejne zapisy też muszą przegrać, aż do odświeżenia
  const szkice = new Map<string, RowBlock[]>();
  let wysylane: { id: string; blocks: RowBlock[] }[] = [];
  const staraWersja = new Map<string, number>();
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

  function wykonaj<W extends Wynik>(o: {
    rodzaj: Rodzaj;
    zmiana: Zmiana;
    akcja: () => Promise<W>;
    tekst?: string;
    // Cofnięcie: dostaje wynik zapisu i stan tuż przed nim. Kolizje: późniejsze zmiany, po których „Cofnij” znika.
    cofnij?: (wynik: W & { ok: true }, przed: Stan) => void;
    kolizje?: Rodzaj[];
    // Zmiana, która zastępuje `zmiana` po udanym zapisie
    poZapisie?: (wynik: W & { ok: true }) => Zmiana;
    poBledzie?: (wynik: { message: string; code?: string }) => void;
    licznik?: boolean;
  }): Promise<boolean> {
    if (readOnly) return Promise.resolve(false);
    if (szkicUstawien) zapiszUstawienia();
    if (aktywny && (o.tekst !== undefined || aktywny.kolizje.includes(o.rodzaj))) {
      toast.dismiss(aktywny.id);
      aktywny = null;
    }
    const komunikat = o.tekst === undefined ? null : { id: `strony-${++nrToastu}`, kolizje: o.kolizje ?? [] };
    if (komunikat) aktywny = komunikat;

    zmiany = [...zmiany, o.zmiana];
    przelicz();
    wKolejce += 1;
    const zapis = kolejka.then(async () => {
      const w = await o.akcja().catch(() => null);
      wKolejce -= 1;
      const przed = baza;
      zmiany = zmiany.filter((z) => z !== o.zmiana);
      if (w?.ok) {
        const udany = w as W & { ok: true };
        const zmiana = o.poZapisie?.(udany) ?? o.zmiana;
        baza = zmiana(baza);
        potwierdzone = [...potwierdzone.filter((p) => p.at > Date.now() - SWIEZE_MS), { at: Date.now(), zmiana }];
        brudne = true;
        pilne ||= o.licznik === true;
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
        o.poBledzie?.(blad);
        toast.error(blad.message, { id: "strony-blad" });
      }
      przelicz();
      if (wKolejce === 0 && pilne) {
        pilne = brudne = false;
        odswiez();
      }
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
  // Filtr, sortowanie, ukryte kolumny i otwarty widok zapisują się razem: dawny zapis (bez all_view) znaczył co innego
  function doZapisu(patch: Partial<TableSettings>): Partial<TableSettings> {
    if (Object.keys(patch).every((k) => k === "column_widths" || k === "layout")) return patch;
    const { filters, sort, hidden_field_ids, active_view_id, all_view } = { ...stan.settings, ...patch };
    return { ...patch, filters, sort, hidden_field_ids, active_view_id, all_view };
  }

  // Zapis wartości wielu komórek i jego cofnięcie. Cofają się tylko komórki, których nikt od tamtej pory nie zmienił.
  function komorki(wartosci: Record<string, Record<string, CellValue>>, tekst?: string): Promise<boolean> {
    return wykonaj({
      rodzaj: "cells",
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
      void wykonaj({
        rodzaj: "body",
        zmiana: zTrescia({ body: blocks }, () => true),
        akcja: () => {
          // Wersja dopiero teraz: poprzedni zapis z kolejki mógł ją podnieść
          wersja = staraWersja.get(id) ?? baza.rows.find((r) => r.id === id)?.bodyVersion ?? 0;
          return saveRowBody(id, blocks, wersja);
        },
        poZapisie: (w) => {
          wysylane = wysylane.filter((x) => x !== wysylka);
          return zTrescia({ body: blocks, bodyVersion: w.version }, (r) => r.bodyVersion <= w.version);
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
    setPage: (patch) => wykonaj({ rodzaj: "page", zmiana: (s) => ({ ...s, page: { ...s.page, ...patch } }), akcja: () => updatePage(data.page.id, patch), licznik: true }),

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
        toast.error(`Kolumna może mieć najwyżej ${MAX_OPTIONS} opcji.`, { id: "strony-blad" });
        return Promise.resolve(false);
      }
      const status = pole.type === "status";
      const nowa = { id: crypto.randomUUID(), label: nazwa, color: optionColor(status ? "status" : "select", opcje.length) };
      const config = { ...pole.config, options: [...opcje, nowa] };
      const wartosci = Object.fromEntries(rowIds.map((id) => [id, { [fieldId]: nowa.id }]));
      return wykonaj({
        rodzaj: "fields",
        zmiana: (s) => wpisz(wartosci)({ ...s, fields: s.fields.map((f) => (f.id === fieldId && !f.config.options?.some((o) => o.id === nowa.id) ? { ...f, config: { ...f.config, options: [...(f.config.options ?? []), nowa] } } : f)) }),
        akcja: async () => {
          const w = await updateField(fieldId, { config });
          return w.ok && rowIds.length ? setRowValues(blockId, wartosci) : w;
        },
        tekst: `Dodano ${status ? "status" : "opcję"} „${nazwa}” do kolumny „${pole.name}”`,
      });
    },

    addRow(name, parentId = null) {
      const tytul = titleField(stan.fields);
      const nazwa = name.trim();
      const message = parentId ? (nazwa ? null : "Wpisz nazwę wiersza.") : rowNameError(nazwa, stan.rows, stan.fields);
      if (message) return { ok: false, message };
      if (!tytul || readOnly) return { ok: false, message: BLAD_ZAPISU };
      const id = crypto.randomUUID();
      const values = { ...newRowValues(stan.fields, today), [tytul.id]: nazwa };
      const position = stan.rows.reduce((m, r) => Math.max(m, r.position), -1) + 1;
      void wykonaj({
        rodzaj: "rows",
        zmiana: wstaw([{ id, parentId, values, position, deletedAt: null, body: [], bodyVersion: 0 }]),
        akcja: () => insertRow(blockId, { id, parentId, values }),
        licznik: !parentId,
        ...(!parentId && {
          tekst: `Dodano „${nazwa}”`,
          cofnij: () => void wykonaj({ rodzaj: "rows", zmiana: zabierz([id]), akcja: () => purgePageRows(blockId, [id]), licznik: true }),
        }),
      });
      return { ok: true, id };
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
        pole.type === "url"
          ? " · widok Karty jest już dostępny"
          : pole.type === "status" || pole.type === "select"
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
        kolizje: ["fields"],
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
        kolizje: ["cells", "fields", "settings"],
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
        if (aktywny?.kolizje.includes("settings")) {
          toast.dismiss(aktywny.id);
          aktywny = null;
        }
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
      szkice.set(rowId, typeof blocks === "function" ? blocks(wiersz.body) : blocks);
      przelicz();
      clearTimeout(zegarTresci);
      zegarTresci = setTimeout(flushBody, CZEKAJ_NA_TRESC);
    },
    flushBody,

    importRows(plan) {
      if (plan.error || !plan.rows.length) return Promise.resolve(false);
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
        licznik: true,
        tekst: `Dodano ${rowsLabel(wiersze.length)} z pliku`,
        kolizje: ["fields"],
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
      const stara = new Map(baza.rows.map((r) => [r.id, r]));
      const swieza = zDanych(nowe);
      // Treść zmieniona w innej karcie pod naszym niezapisanym tekstem: zapis ma zostać odrzucony, a nie ją nadpisać
      for (const r of swieza.rows) {
        const moje = wysylane.filter((x) => x.id === r.id);
        const bylo = stara.get(r.id);
        if (!bylo || (!moje.length && !szkice.has(r.id)) || staraWersja.has(r.id) || r.bodyVersion <= bylo.bodyVersion) continue;
        if (!moje.some((x) => odcisk(x.blocks) === odcisk(r.body))) staraWersja.set(r.id, bylo.bodyVersion);
      }
      potwierdzone = potwierdzone.filter((p) => p.at > Date.now() - SWIEZE_MS);
      baza = potwierdzone.reduce((s, p) => p.zmiana(s), swieza);
      przelicz();
    },
    // Wyjście ze strony: ostatnie znaki do zapisu, a potem inne ekrany mają pobrać nowe dane
    leave() {
      flushBody();
      if (!brudne && wKolejce === 0) return;
      void kolejka.then(() => {
        if (!brudne) return;
        brudne = pilne = false;
        odswiez();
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
    return () => {
      document.removeEventListener("visibilitychange", ukryta);
      window.removeEventListener("pagehide", silnik.actions.flushBody);
      silnik.leave();
    };
  }, [silnik]);

  return useMemo(() => ({ ...stan, ...silnik.actions, today: silnik.today, readOnly: silnik.readOnly }), [stan, silnik]);
}
