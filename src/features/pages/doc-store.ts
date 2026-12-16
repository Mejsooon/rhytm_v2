"use client";

// Stan dokumentu strony: nagłówek i treść. Zapisy idą po kolei; treść 600 ms po ostatniej zmianie, z wersją, więc zmiana
// z drugiej karty jest odrzucana, a nie nadpisywana.
import { toast } from "sonner";

import { setFavorite } from "./actions";
import { savePageBody, updatePage } from "./doc-actions";
import { refTracker, stamp, type DocBlock } from "./doc-model";
import type { LoadedPage } from "./load-page";
import { BLAD_ZAPISU } from "./messages";
import { PAGE_EVENT, type PageEventDetail } from "./page-event";

type Naglowek = LoadedPage["page"];
export type SaveStatus = "saved" | "saving" | "error";
export type DocState = {
  page: Naglowek;
  status: SaveStatus;
  // Dokument do zamontowania edytora; nowy `nr` = treść przyszła z serwera i edytor trzeba założyć od nowa
  start: { nr: number; doc: DocBlock[] };
  // Bieżąca treść z edytora
  doc: DocBlock[];
};

const CZEKAJ = 600;
const PONOW = 5000;

// `przedZapisem`: bazy i podstrony, które dopiero powstają, muszą być w bazie wcześniej niż dokument z ich id
export function createDocStore(data: LoadedPage, przedZapisem: () => Promise<unknown>) {
  const { id } = data.page;
  let zrodlo = data;
  let stan: DocState = { page: data.page, status: "saved", start: { nr: 0, doc: data.doc }, doc: data.doc };
  const sluchacze = new Set<() => void>();
  const ustaw = (patch: Partial<DocState>) => {
    stan = { ...stan, ...patch };
    sluchacze.forEach((f) => f());
  };

  let wersja = data.version;
  let odnosniki = refTracker(data.doc);
  let szkic: DocBlock[] | null = null;
  // Wysłane bez odpowiedzi: mogło się zapisać. Idzie jeszcze raz przed następnym, bo baza rozpozna tę samą treść.
  let niepewny: { doc: DocBlock[]; wersja: number } | null = null;
  // Treść zmieniona w innej karcie: kolejne zapisy też mają przegrać, aż do odświeżenia
  let konflikt = false;
  let naglowek: Partial<Pick<Naglowek, "title" | "icon" | "cover" | "narrow">> = {};
  let zegar: ReturnType<typeof setTimeout> | undefined;
  let kolejka: Promise<unknown> = Promise.resolve();
  let wKolejce = 0;
  let brudne = false;
  // Któryś zapis z bieżącej serii się nie udał, choćby następne przeszły
  let padlo = false;
  // Za długa treść albo limit planu: ponowienie bez zmiany treści nic nie da
  let wstrzymane = false;

  const blad = (message: string) => void toast.error(message, { id: "strona-blad" });
  function zaplanuj(ms = CZEKAJ) {
    clearTimeout(zegar);
    zegar = setTimeout(flush, ms);
  }
  // Zwraca false, gdy trzeba spróbować jeszcze raz za chwilę
  function wKolejke(praca: () => Promise<boolean>) {
    wKolejce += 1;
    ustaw({ status: "saving" });
    kolejka = kolejka.then(async () => {
      if (!(await praca().catch(() => false))) padlo = true;
      wKolejce -= 1;
      if (wKolejce > 0) return;
      const ok = !padlo;
      padlo = false;
      const czeka = szkic !== null || Object.keys(naglowek).length > 0;
      ustaw({ status: !ok || konflikt || wstrzymane ? "error" : czeka ? "saving" : "saved" });
      if (!ok) zaplanuj(PONOW);
    });
  }

  function flush() {
    clearTimeout(zegar);
    if (Object.keys(naglowek).length) {
      const patch = naglowek;
      naglowek = {};
      wKolejke(async () => {
        const w = await updatePage(id, patch).catch(() => null);
        if (w?.ok) return (brudne = true);
        blad(w?.message ?? BLAD_ZAPISU);
        // Nowsza zmiana tego samego pola wygrywa
        naglowek = { ...patch, ...naglowek };
        return false;
      });
    }
    if (!szkic || konflikt || wstrzymane) return;
    const doc = szkic;
    szkic = null;
    const { removed, restored } = odnosniki(doc);
    wKolejke(async () => {
      await przedZapisem();
      if (konflikt) return true;
      const oddaj = () => (szkic ??= doc);
      if (niepewny) {
        const p = await savePageBody(id, niepewny.doc, niepewny.wersja, [], []).catch(() => null);
        if (p?.ok) wersja = p.version;
        else if (!p?.code) {
          oddaj();
          blad(BLAD_ZAPISU);
          return false;
        }
        niepewny = null;
      }
      const wyslana = wersja;
      niepewny = { doc, wersja: wyslana };
      const w = await savePageBody(id, doc, wyslana, removed, restored).catch(() => null);
      if (w?.ok) {
        niepewny = null;
        wersja = w.version;
        return (brudne = true);
      }
      oddaj();
      blad(w?.message ?? BLAD_ZAPISU);
      // Ogólny błąd nie mówi, czy baza zdążyła zapisać: próbujemy jeszcze raz
      if (!w || w.message === BLAD_ZAPISU) return false;
      niepewny = null;
      if (w.code) konflikt = true;
      else wstrzymane = true;
      return true;
    });
  }

  return {
    get: () => stan,
    subscribe(f: () => void) {
      sluchacze.add(f);
      return () => void sluchacze.delete(f);
    },
    setDoc(doc: DocBlock[]) {
      if (stamp(doc) === stamp(stan.doc)) return;
      szkic = doc;
      // Przy każdej zmianie, nie dopiero przy zapisie: baza wstawiona i cofnięta w międzyczasie też ma trafić do Kosza
      odnosniki(doc);
      wstrzymane = false;
      ustaw({ doc, status: konflikt ? "error" : "saving" });
      zaplanuj();
    },
    // Tytuł zapisuje się razem z treścią, reszta od razu
    setPage(patch: Partial<Pick<Naglowek, "title" | "icon" | "cover" | "narrow">>) {
      naglowek = { ...naglowek, ...patch };
      ustaw({ page: { ...stan.page, ...patch }, status: "saving" });
      const { title, icon } = patch;
      if (title !== undefined || icon !== undefined) {
        const detail: PageEventDetail = { id, ...(title !== undefined && { title }), ...(icon !== undefined && { icon }) };
        window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail }));
      }
      zaplanuj("title" in patch ? CZEKAJ : 0);
    },
    setFavorite(favorite: boolean) {
      ustaw({ page: { ...stan.page, favorite } });
      window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail: { id, favorite } satisfies PageEventDetail }));
      wKolejke(async () => {
        const w = await setFavorite(id, favorite).catch(() => null);
        if (w?.ok) return true;
        ustaw({ page: { ...stan.page, favorite: !favorite } });
        window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail: { id, favorite: !favorite } satisfies PageEventDetail }));
        blad(w?.message ?? BLAD_ZAPISU);
        return true;
      });
    },
    flush,
    idle: () => kolejka,
    // Nowe dane z serwera. Edytor zakłada się od nowa tylko wtedy, gdy nic nie czeka na zapis, a treść jest inna.
    adopt(nowe: LoadedPage) {
      if (nowe === zrodlo) return;
      zrodlo = nowe;
      if (wKolejce > 0 || szkic || Object.keys(naglowek).length) {
        // Inna karta zapisała coś pod naszym niezapisanym tekstem: wersja zostaje stara, więc zapis zostanie odrzucony
        return;
      }
      // Odpowiedź mogła wyjść z bazy przed naszym ostatnim zapisem
      if (nowe.version < wersja) return;
      konflikt = false;
      niepewny = null;
      wersja = nowe.version;
      const inna = stamp(nowe.doc) !== stamp(stan.doc);
      if (inna) odnosniki = refTracker(nowe.doc);
      ustaw({ page: nowe.page, status: "saved", ...(inna && { doc: nowe.doc, start: { nr: stan.start.nr + 1, doc: nowe.doc } }) });
    },
    unsaved: () => wKolejce > 0 || szkic !== null || Object.keys(naglowek).length > 0,
    async leave(): Promise<boolean> {
      flush();
      await kolejka;
      const zmienione = brudne;
      brudne = false;
      return zmienione;
    },
  };
}
export type DocStore = ReturnType<typeof createDocStore>;
