"use client";

// Ekran „Nauka / książki” (CMLearnBooks): nagłówek, odczyt, wyzwanie, „Czytam teraz”, biblioteka, prawa kolumna i okna.
// Strony i oceny książek oraz cel roku zmieniają się od razu, a zapisy każdej z tych liczb idą po kolei.
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { patchBook, setBookGoal, undoBook, type BookUndo } from "./book-actions";
import { BookDialog } from "./book-dialog";
import { BooksSide } from "./books-side";
import { Challenge } from "./challenge";
import { FillGenresDialog, GenresDialog } from "./genres-dialog";
import { Library } from "./library";
import { booksReadout, challenge, hmLong, weekLabel, type Book, type LearnData } from "./model";
import { ReadingNow } from "./reading-now";
import { LearnReadouts, LearnSwitch } from "./readouts";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const CEL = "cel";
const OCENA = "ocena:";

export type BooksDialog = { kind: "add" } | { kind: "edit" | "finish"; book: Book } | { kind: "genres" } | { kind: "fill" };

export function BooksView({ data: zSerwera }: { data: LearnData }) {
  // Klucz: id książki (strona), OCENA + id albo CEL. `chce` = wybór w trakcie zapisu, `zapisane` = potwierdzone, zanim przyjdą nowe dane
  const [liczby, setLiczby] = useState<{ zrodlo: LearnData; chce: Record<string, number>; zapisane: Record<string, number> }>({
    zrodlo: zSerwera,
    chce: {},
    zapisane: {},
  });
  let biezace = liczby;
  if (liczby.zrodlo !== zSerwera) {
    biezace = { zrodlo: zSerwera, chce: liczby.chce, zapisane: {} };
    setLiczby(biezace);
  }
  const widoczne = { ...biezace.zapisane, ...biezace.chce };
  const data: LearnData = {
    ...zSerwera,
    bookGoal: widoczne[CEL] ?? zSerwera.bookGoal,
    books: zSerwera.books.map((b) =>
      b.status === "now" && b.id in widoczne
        ? { ...b, page: widoczne[b.id] }
        : b.status === "read" && OCENA + b.id in widoczne
          ? { ...b, rating: widoczne[OCENA + b.id] }
          : b,
    ),
  };

  // Obecność klucza = zapis trwa, wartość = najnowszy wybór, który na niego czeka
  const kolejka = useRef(new Map<string, number | null>());

  // Zapisy jednej liczby idą po kolei, a z czekających wysyła się tylko najnowszy; błąd oddaje ostatnią potwierdzoną wartość
  // `poZapisie` raz na serię: wartość końcowa i stan sprzed pierwszego zapisu
  async function zapisz(
    klucz: string,
    n: number,
    akcja: (n: number) => Promise<ActionResult & { undo?: BookUndo }>,
    poZapisie?: (n: number, undo: BookUndo | undefined) => void,
  ) {
    setLiczby((s) => ({ ...s, chce: { ...s.chce, [klucz]: n } }));
    if (kolejka.current.has(klucz)) {
      kolejka.current.set(klucz, n);
      return;
    }
    let nastepna: number | null = n;
    let undo: BookUndo | undefined;
    while (nastepna !== null) {
      const wysylana: number = nastepna;
      kolejka.current.set(klucz, null);
      const w = await akcja(wysylana).catch(() => null);
      if (w?.ok) undo ??= w.undo;
      nastepna = kolejka.current.get(klucz) ?? null;
      const ostatnia = nastepna === null;
      if (ostatnia) kolejka.current.delete(klucz);
      setLiczby((s) => ({
        ...s,
        chce: ostatnia ? Object.fromEntries(Object.entries(s.chce).filter(([k]) => k !== klucz)) : s.chce,
        zapisane: w?.ok ? { ...s.zapisane, [klucz]: wysylana } : s.zapisane,
      }));
      if (ostatnia && !w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
      if (ostatnia && w?.ok) poZapisie?.(wysylana, undo);
    }
  }

  function zmienStrone(b: Book, page: number) {
    const strona = Math.max(0, Math.min(b.pages ?? 0, page));
    if (strona !== b.page) void zapisz(b.id, strona, (n) => patchBook(b.id, { page: n }));
  }

  const undoToast = useUndoToast();
  const ocen = (b: Book, n: number) =>
    void zapisz(
      OCENA + b.id,
      n,
      (rating) => patchBook(b.id, { rating }),
      (rating, undo) => undoToast(`„${b.title}”: ${rating} z 5`, undo && (() => undoBook(undo))),
    );

  const [okno, setOkno] = useState<BooksDialog | null>(null);
  const zamknij = () => setOkno(null);
  // Książka dodana przed chwilą, do podświetlenia w bibliotece
  const [dodana, setDodana] = useState<string | null>(null);

  const rok = data.today.slice(0, 4);
  const { read, goal } = challenge(data);
  const teraz = data.books.filter((b) => b.status === "now").length;
  const nauka = hmLong(data.week.reduce((a, d) => a + d.courses + d.reading, 0)).replace(/\s00\smin$/, "");

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Książki"
        webParent="Nauka"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setOkno({ kind: "add" })}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj książkę
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">{`:: 01 · Nauka · książki · wyzwanie ${rok}`}</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Nauka<span className="text-[#8a8a86]"> / książki</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${read.length} z ${goal} ${goal === 1 ? "książki" : "książek"} w ${rok} · ${plPlural(teraz, "czytana", "czytane", "czytanych")} teraz · nauka ${weekLabel(data.week)}: ${nauka} z ${data.goalHours} h`}
            </p>
          </div>
          <LearnSwitch active="ksiazki" />
        </div>

        <div className={cn("[animation-delay:40ms]", WEJSCIE)}>
          <LearnReadouts items={booksReadout(data)} label="Odczyt nauki" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:80ms]", WEJSCIE)}>
              <Challenge data={data} onGoal={(n) => void zapisz(CEL, n, setBookGoal)} />
            </div>
            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <ReadingNow
                data={data}
                onPage={zmienStrone}
                onEdit={(book) => setOkno({ kind: "edit", book })}
                onFinish={(book) => setOkno({ kind: "finish", book })}
                onAdd={() => setOkno({ kind: "add" })}
              />
            </div>
            <div className={cn("[animation-delay:160ms]", WEJSCIE)}>
              <Library
                data={data}
                addedId={dodana}
                onHighlighted={() => setDodana(null)}
                onAdd={() => setOkno({ kind: "add" })}
                onEdit={(book) => setOkno({ kind: "edit", book })}
                onFinish={(book) => setOkno({ kind: "finish", book })}
                onRate={ocen}
              />
            </div>
          </div>
          <BooksSide data={data} onEditGenres={() => setOkno({ kind: "genres" })} onFillGenres={() => setOkno({ kind: "fill" })} />
        </div>
      </div>
      {okno?.kind === "genres" ? (
        <GenresDialog data={data} onClose={zamknij} />
      ) : okno?.kind === "fill" ? (
        <FillGenresDialog data={data} onClose={zamknij} />
      ) : (
        okno && <BookDialog data={data} mode={okno} onClose={zamknij} onAdded={setDodana} />
      )}
    </div>
  );
}
