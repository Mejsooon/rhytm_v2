"use client";

// Wspólny stan ekranu strony: silniki baz danych (także tych z treści wierszy), podstrony i stos otwartych wierszy.
// Silniki żyją tak długo jak ekran, więc baza przeżywa przesunięcie bloku i zamknięcie panelu z niezapisaną zmianą.
import { createContext, startTransition, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { showLimit, type LimitKind } from "@/features/plan/limits";
import { createDatabaseStore, type DatabaseEngine, type DatabaseStore } from "./database-store";
import { cloneDatabase, createDatabase, createSubpage, openRowContent } from "./doc-actions";
import { createDocStore, type DocStore } from "./doc-store";
import { hasContent, type DocBlock } from "./doc-model";
import type { LoadedDatabase, LoadedPage, SubpageInfo } from "./load-page";
import { BLAD_ZAPISU } from "./messages";
import { DATABASE_FAILED, PAGE_EVENT, type PageEventDetail } from "./page-event";
import { newView, type ViewLayout } from "./page-model";

// Wiersz otwarty w panelu; `focusName`: nowy wiersz, kursor od razu w nazwie
export type OpenRow = { databaseId: string; rowId: string; focusName?: boolean };
// Gdzie leży dokument: rowId null = treść strony
export type Place = { rowId: string | null };

type Kontekst = {
  pageId: string;
  today: string;
  doc: DocStore;
  // Silnik bazy; undefined = bazy nie ma (usunięta albo z innej strony)
  engine(id: string): DatabaseEngine | undefined;
  newDatabase(place: Place, layout: ViewLayout): string;
  copyDatabase(place: Place, from: string): string;
  // Kopia jeszcze powstaje: nie ma własnych wierszy, więc nie ma czego pokazać
  copying(id: string): boolean;
  // Zmiana bloku z pominięciem edytora, którego już nie ma na ekranie (zdjęcie wgrane po zamknięciu panelu)
  patchBlock(place: Place, blockId: string, props: Record<string, unknown>): void;
  newSubpage(place: Place): Promise<string | null>;
  subpage(id: string): SubpageInfo | null;
  // Wczytuje bazy z treści wiersza; zwraca ich id i własne podstrony tego wiersza. null = błąd (komunikat już był).
  loadRow(rowId: string): Promise<{ databases: string[]; pages: string[] } | null>;
  // Zapisuje wszystko, co czeka na tym ekranie: przed kopią strony i przeniesieniem do Kosza
  saveAll(): Promise<void>;
  // Stos: ostatni jest na wierzchu, poprzednie to droga powrotu
  panel: OpenRow[];
  // Wiersz z bazy na stronie zastępuje stos, a z bazy wewnątrz wiersza dokłada się na wierzch
  openRow(row: OpenRow): void;
  // Wejście z adresu: od wiersza na stronie do wiersza w bazie z jego treści
  openPath(rows: OpenRow[]): Promise<void>;
  // Zastępuje wierzch stosu: poprzedni, następny, nadrzędny, podwiersz
  replaceRow(row: OpenRow): void;
  back(): void;
  closePanel(): void;
  // Id widocznych wierszy bazy po kolei, z rozwiniętymi podwierszami: podaje je widok bazy, a czyta panel („2 z 9”, strzałki)
  order(databaseId: string): readonly string[];
  reportOrder(databaseId: string, ids: readonly string[]): void;
};
const PageContext = createContext<Kontekst | null>(null);
export function usePageContext(): Kontekst {
  const k = useContext(PageContext);
  if (!k) throw new Error("usePageContext poza ekranem strony");
  return k;
}

const pokazBlad = (w: { message: string; limit?: LimitKind } | null) => {
  if (!w?.limit || !showLimit({ ok: false, limit: w.limit })) toast.error(w?.message ?? BLAD_ZAPISU, { id: "strona-blad" });
};

export function PageProvider({ data, children }: { data: LoadedPage; children: ReactNode }) {
  const router = useRouter();
  const odswiez = useEffectEvent(() => startTransition(() => router.refresh()));
  const [subpages, setSubpages] = useState(() => new Map(data.subpages.map((s) => [s.id, s])));
  const [panel, setPanel] = useState<OpenRow[]>([]);
  const [kolejnosc, setKolejnosc] = useState<ReadonlyMap<string, readonly string[]>>(new Map());

  const [rejestr] = useState(() => {
    const silniki = new Map<string, DatabaseEngine>();
    // Baza z treści wiersza → id wiersza: po zmianach na serwerze czyta się ją przez ten wiersz
    const wiersze = new Map<string, string>();
    const powstajace = new Set<Promise<unknown>>();
    const kopie = new Set<string>();
    // Numer zestawu silników: jego zmiana odświeża bloki, które na nie czekają
    let nr = 0;
    const sluchacze = new Set<() => void>();
    return {
      silniki,
      wiersze,
      powstajace,
      kopie,
      zmieniony() {
        nr += 1;
        sluchacze.forEach((f) => f());
      },
      numer: () => nr,
      subscribe(f: () => void) {
        sluchacze.add(f);
        return () => void sluchacze.delete(f);
      },
    };
  });
  const zestaw = useSyncExternalStore(rejestr.subscribe, rejestr.numer, rejestr.numer);

  const [staly] = useState(() => {
    const { silniki, wiersze, powstajace, kopie } = rejestr;
    const doc = createDocStore(data, () => Promise.allSettled([...powstajace]));

    function dodaj(db: LoadedDatabase, rowId: string | null, gotowa?: Promise<boolean>) {
      if (rowId) wiersze.set(db.id, rowId);
      const pobierz = rowId ? () => void wczytajWiersz(rowId) : () => odswiezStrone();
      silniki.set(db.id, createDatabaseStore(db, data.today, pobierz, gotowa));
    }
    // Ustawiane po renderze, bo router żyje w komponencie
    let odswiezStrone = () => {};
    for (const db of data.databases) dodaj(db, null);

    async function wczytajWiersz(rowId: string) {
      // Wiersz dopiero powstaje: nie ma jeszcze czego czytać
      await Promise.allSettled([...powstajace, ...[...silniki.values()].map((s) => s.idle())]);
      const w = await openRowContent(rowId).catch(() => ({ ok: false as const, message: "Nie udało się wczytać treści wiersza." }));
      if (!w.ok) {
        pokazBlad(w);
        return null;
      }
      for (const db of w.databases) {
        const jest = silniki.get(db.id);
        if (jest) jest.adopt(db);
        else dodaj(db, rowId);
      }
      rejestr.zmieniony();
      return { databases: w.databases.map((d) => d.id), pages: w.pages };
    }

    // Nowy wiersz, do którego trafia baza albo podstrona, musi być w bazie wcześniej niż ona
    const wierszeZapisane = () => Promise.allSettled([...silniki.values()].map((s) => s.idle()));
    // `db`: pusta baza do pokazania od razu; kopia (samo id) czeka na dane z serwera
    function zaloz(db: LoadedDatabase | string, place: Place, akcja: () => Promise<{ ok: true } | { ok: false; message: string; limit?: LimitKind }>) {
      const id = typeof db === "string" ? db : db.id;
      const gotowa = Promise.allSettled([...powstajace, ...(place.rowId ? [wierszeZapisane()] : [])])
        .then(akcja)
        .catch(() => null)
        .then((w) => {
          powstajace.delete(gotowa);
          if (w?.ok) return true;
          silniki.delete(id);
          kopie.delete(id);
          rejestr.zmieniony();
          window.dispatchEvent(new CustomEvent(DATABASE_FAILED, { detail: id }));
          pokazBlad(w);
          return false;
        });
      powstajace.add(gotowa);
      if (typeof db === "string") kopie.add(id);
      else dodaj(db, place.rowId, gotowa);
      rejestr.zmieniony();
      return gotowa;
    }

    return {
      doc,
      odswiez: () => odswiezStrone(),
      ustawOdswiezanie(f: () => void) {
        odswiezStrone = f;
      },
      loadRow: wczytajWiersz,
      newDatabase(place: Place, layout: ViewLayout): string {
        const id = crypto.randomUUID();
        const fieldId = crypto.randomUUID();
        const fields = [{ id: fieldId, name: "Nazwa", type: "text" as const, config: {}, position: 0, isTitle: true }];
        const widok = newView(layout);
        const settings = { version: 2 as const, views: [widok], active_view_id: widok.id, column_widths: {} };
        void zaloz({ id, title: "", fresh: true, settings, fields, rows: [] }, place, () => createDatabase({ id, pageId: data.page.id, rowId: place.rowId, fieldId, settings }));
        return id;
      },
      copyDatabase(place: Place, from: string): string {
        const id = crypto.randomUUID();
        const gotowa = zaloz(id, place, async () => {
          silniki.get(from)?.actions.flushBody();
          await silniki.get(from)?.idle();
          return cloneDatabase({ from, id, pageId: data.page.id, rowId: place.rowId });
        });
        void gotowa.then((ok) => {
          if (!ok) return;
          if (place.rowId) void wczytajWiersz(place.rowId);
          else odswiezStrone();
        });
        return id;
      },
      patchBlock({ rowId }: Place, blockId: string, props: Record<string, unknown>) {
        const zmien = (b: DocBlock): DocBlock => ({ ...b, ...(b.id === blockId && { props: { ...b.props, ...props } }), ...(b.children && { children: b.children.map(zmien) }) });
        if (!rowId) return doc.setDoc(doc.get().doc.map(zmien));
        for (const s of silniki.values()) {
          const wiersz = s.get().rows.find((r) => r.id === rowId);
          if (wiersz) s.actions.setBody(rowId, wiersz.body.map(zmien));
        }
      },
      rowsSaved: wierszeZapisane,
    };
  });
  useLayoutEffect(() => {
    staly.ustawOdswiezanie(() => odswiez());
  }, [staly]);

  // Nowe dane z serwera po odświeżeniu
  const [zrodlo, setZrodlo] = useState(data);
  if (zrodlo !== data) {
    setZrodlo(data);
    setSubpages(new Map([...subpages, ...data.subpages.map((s) => [s.id, s] as const)].filter(([id]) => data.subpages.some((s) => s.id === id) || subpages.get(id)?.title === "")));
  }
  useLayoutEffect(() => {
    if (data.databases.length || rejestr.silniki.size) {
      let nowe = false;
      for (const db of data.databases) {
        const jest = rejestr.silniki.get(db.id);
        if (jest) jest.adopt(db);
        else {
          rejestr.silniki.set(db.id, createDatabaseStore(db, data.today, staly.odswiez));
          nowe = true;
        }
      }
      if (nowe) rejestr.zmieniony();
    }
    staly.doc.adopt(data);
  }, [data, rejestr, staly]);

  // Nazwa i ikona podstrony zmienione na jej własnym ekranie
  useEffect(() => {
    const zmiana = (e: Event) => {
      const { id, ...patch } = (e as CustomEvent<PageEventDetail>).detail;
      setSubpages((s) => (s.has(id) ? new Map(s).set(id, { ...s.get(id)!, ...patch }) : s));
    };
    window.addEventListener(PAGE_EVENT, zmiana);
    return () => window.removeEventListener(PAGE_EVENT, zmiana);
  }, []);

  // Ukrycie karty, zamknięcie i wyjście ze strony (także do <Activity>) zapisują ostatnie znaki
  const wyjscie = useEffectEvent(() => {
    const zapisy = [staly.doc.leave(), ...[...rejestr.silniki.values()].map((s) => s.leave())];
    // Inne ekrany (Kalendarz, pasek, ⌘K) mają pobrać nowe dane
    void Promise.all(zapisy).then((z) => z.some(Boolean) && odswiez());
  });
  useEffect(() => {
    const zapisz = () => {
      staly.doc.flush();
      rejestr.silniki.forEach((s) => s.actions.flushBody());
    };
    const ukryta = () => document.visibilityState === "hidden" && zapisz();
    // Zamknięcie karty z czymś niezapisanym: zapis rusza od razu, a przeglądarka pyta, czy na pewno wyjść
    const zamykana = (e: BeforeUnloadEvent) => {
      if (!staly.doc.unsaved() && ![...rejestr.silniki.values()].some((s) => s.unsaved())) return;
      zapisz();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", ukryta);
    window.addEventListener("pagehide", zapisz);
    window.addEventListener("beforeunload", zamykana);
    return () => {
      document.removeEventListener("visibilitychange", ukryta);
      window.removeEventListener("pagehide", zapisz);
      window.removeEventListener("beforeunload", zamykana);
      wyjscie();
    };
  }, [rejestr, staly]);
  useLayoutEffect(() => () => setPanel([]), []);

  const pageId = data.page.id;
  const wartosc = useMemo(
    (): Kontekst => ({
      pageId,
      today: data.today,
      doc: staly.doc,
      // `zestaw` w zależnościach: nowa funkcja po każdej zmianie rejestru, żeby bloki zapytały o bazę jeszcze raz
      engine: (id) => (zestaw >= 0 ? rejestr.silniki.get(id) : undefined),
      newDatabase: staly.newDatabase,
      copyDatabase: staly.copyDatabase,
      copying: (id) => zestaw >= 0 && rejestr.kopie.has(id) && !rejestr.silniki.has(id),
      patchBlock: staly.patchBlock,
      async newSubpage({ rowId }) {
        if (rowId) await staly.rowsSaved();
        const w = await createSubpage(pageId, rowId).catch(() => null);
        if (!w?.ok) {
          pokazBlad(w);
          return null;
        }
        setSubpages((s) => new Map(s).set(w.id, { id: w.id, title: "", icon: "", color: "#71717a" }));
        return w.id;
      },
      subpage: (id) => subpages.get(id) ?? null,
      loadRow: staly.loadRow,
      async saveAll() {
        staly.doc.flush();
        for (const s of rejestr.silniki.values()) s.actions.flushBody();
        await Promise.all([staly.doc.idle(), ...[...rejestr.silniki.values()].map((s) => s.idle())]);
      },
      panel,
      openRow: (row) => setPanel((stos) => (rejestr.wiersze.get(row.databaseId) === stos.at(-1)?.rowId && stos.length ? [...stos, row] : [row])),
      async openPath(rows) {
        for (const r of rows.slice(0, -1)) if (!(await staly.loadRow(r.rowId))) return;
        setPanel(rows);
      },
      replaceRow: (row) => setPanel((stos) => [...stos.slice(0, -1), row]),
      back: () => setPanel((stos) => stos.slice(0, -1)),
      closePanel: () => setPanel([]),
      order: (id) => kolejnosc.get(id) ?? [],
      reportOrder: (id, ids) => setKolejnosc((k) => (k.get(id)?.join() === ids.join() ? k : new Map(k).set(id, ids))),
    }),
    [pageId, data.today, staly, rejestr, subpages, panel, kolejnosc, zestaw],
  );
  return <PageContext value={wartosc}>{children}</PageContext>;
}

const nic = () => () => {};
// Stan bazy z jej czynnościami; null = bazy nie ma
export function useDatabase(id: string): DatabaseStore | null {
  const silnik = usePageContext().engine(id);
  return useSyncExternalStore(silnik?.subscribe ?? nic, () => silnik?.get() ?? null, () => silnik?.get() ?? null);
}
export function useDoc() {
  const { doc } = usePageContext();
  return useSyncExternalStore(doc.subscribe, doc.get, doc.get);
}
// Poprzednie wiersze tak długo, jak różnią się tylko treścią: pisanie w panelu nie rysuje wtedy tabeli od nowa
export function useStableRows(store: DatabaseStore): DatabaseStore {
  const [rows, setRows] = useState(store.rows);
  const tylkoTresc =
    rows.length === store.rows.length &&
    rows.every((r, i) => {
      const n = store.rows[i];
      return r === n || (r.id === n.id && r.values === n.values && r.position === n.position && r.parentId === n.parentId && r.icon === n.icon && hasContent(r.body) === hasContent(n.body));
    });
  if (rows !== store.rows && !tylkoTresc) setRows(store.rows);
  return useMemo(() => ({ ...store, rows }), [store, rows]);
}
