"use client";

// Okno książki (CMLearnBooks, D): dodanie, edycja i „Skończone!” z oceną, datą i notatką.
import { useRef, useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { addBook, deleteBook, finishBook, undoBook, updateBook, type BookInput } from "./book-actions";
import { BookCover } from "./book-cover";
import { CHIP_OKNA, ETYKIETA, GenreChip, GenreForm } from "./genres-dialog";
import { BEZ_AUTORA, BOOK_STATUS, challenge, type Book, type BookStatus, type Genre, type LearnData } from "./model";
import { MAKS_AUTOR, MAKS_TYTUL } from "./schemas";
import { Stars } from "./stars";

const OCENY = ["", "słaba", "taka sobie", "dobra", "bardzo dobra", "wybitna"];
const BEZ_GATUNKU: Genre = { id: "bez", name: "Bez gatunku", color: "#d4d4d8" };
const cyfry = (s: string) => s.replace(/\D/g, "").slice(0, 6);

export function BookDialog({
  data,
  mode,
  onClose,
  onAdded,
}: {
  data: LearnData;
  mode: { kind: "add" } | { kind: "edit" | "finish"; book: Book };
  onClose: () => void;
  // Id nowej książki do podświetlenia w bibliotece
  onAdded?: (id: string) => void;
}) {
  const koniec = mode.kind === "finish";
  const book = mode.kind === "add" ? null : mode.book;
  const [tytul, setTytul] = useState(book?.title ?? "");
  const [autor, setAutor] = useState(book?.author ?? "");
  const [status, setStatus] = useState<BookStatus>(koniec ? "read" : (book?.status ?? "want"));
  const [strony, setStrony] = useState(book?.pages ? String(book.pages) : "");
  // Przejęta z procentem zamiast strony: pole puste, a podpowiedzią jest strona policzona z procentu
  const [strona, setStrona] = useState(book && book.pct === null ? String(book.page) : "");
  const [gatunekId, setGatunekId] = useState(book?.genreId ?? null);
  const [ocena, setOcena] = useState(book?.rating ?? 0);
  const [data_, setData] = useState<IsoDate | null>(koniec ? data.today : (book?.finishedOn ?? null));
  const [notatka, setNotatka] = useState(book?.note ?? "");
  const [nowyGatunek, setNowyGatunek] = useState(false);
  const nowyPrzycisk = useRef<HTMLButtonElement>(null);
  // Gatunek dodany w tym oknie, zanim przyjdzie z serwera
  const [dodane, setDodane] = useState<Genre[]>([]);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const gatunki = [...data.genres, ...dodane.filter((d) => !data.genres.some((g) => g.id === d.id))];
  const przeczytana = status === "read";
  const n = strony === "" ? null : Number(strony);
  const bezStron = book !== null && book.pages === null;
  const zProcentu = book?.pct && n ? Math.round((book.pct * n) / 100) : 0;
  const naStronie = strona === "" ? zProcentu : Number(strona);
  const rok = data.today.slice(0, 4);
  const { read, goal } = challenge(data);
  // Przeczytana w innym roku nie wchodzi do tegorocznego wyzwania
  const wyzwanie = data_?.slice(0, 4) === rok ? `${read.length + 1} z ${goal}` : null;

  function zamknijGatunek() {
    setNowyGatunek(false);
    nowyPrzycisk.current?.focus();
  }

  const bledy = {
    tytul: tytul.trim() === "",
    strony: n === null ? !bezStron : n < 1 || (n > 4999 && n !== book?.pages),
    strona: status === "now" && n !== null && naStronie > n,
    // Przejęta bez daty może jej dalej nie mieć
    data: przeczytana && data_ === null && !(book?.status === "read" && book.finishedOn === null),
  };
  const zle = (pole: keyof typeof bledy) => proba && bledy[pole];

  async function zapisz() {
    setProba(true);
    const pole = koniec ? undefined : (["tytul", "strony", "strona", "data"] as const).find((p) => bledy[p]);
    if (pole) {
      const el = document.getElementById(`ks-${pole}`);
      return (pole === "data" ? el?.querySelector("button") : el)?.focus();
    }
    setBlad("");

    if (koniec && book && data_) {
      const w = await wyslij(() => finishBook(book.id, { rating: ocena, finishedOn: data_, note: notatka }));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const undo = "undo" in w ? w.undo : undefined;
      undoToast(`Przeczytana: „${book.title}”${wyzwanie ? ` · wyzwanie ${wyzwanie}` : ""}`, undo && (() => undoBook(undo)));
      return onClose();
    }

    const wpis: BookInput = {
      title: tytul.trim(),
      author: autor.trim(),
      status,
      pages: n,
      // Porzucona zostaje na stronie, na której stanęła; przy przejętej z procentem stronę liczy serwer (0)
      page: status === "want" ? 0 : status === "now" ? (n === null ? (book?.page ?? 0) : Number(strona)) : przeczytana && n !== null ? n : Math.min(book?.page ?? 0, n ?? Infinity),
      genreId: gatunekId,
      // Pól niewidocznych przy tym statusie okno nie zmienia
      rating: przeczytana ? ocena : (book?.rating ?? 0),
      finishedOn: przeczytana ? data_ : (book?.finishedOn ?? null),
      note: przeczytana ? notatka : (book?.note ?? ""),
    };
    if (book) {
      const w = await wyslij(() => updateBook(book.id, wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const undo = "undo" in w ? w.undo : undefined;
      undoToast(`Zapisano „${wpis.title}”`, undo && (() => undoBook(undo)));
    } else {
      const w = await wyslij(() => addBook(wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const id = "id" in w ? w.id : undefined;
      undoToast(`Dodano „${wpis.title}” · ${BOOK_STATUS[status].label}`, id === undefined ? undefined : () => deleteBook(id));
      if (id !== undefined) onAdded?.(id);
    }
    onClose();
  }

  const poEnterze = (e: KeyboardEvent) => {
    if (e.key === "Enter") void zapisz();
  };
  const stopka = koniec
    ? wyzwanie && `Wyzwanie: ${wyzwanie}`
    : status === "now" && n !== null && !bledy.strony && !bledy.strona
      ? `Postęp ${Math.round((naStronie / n) * 100)}%`
      : "";

  return (
    <SportDialog
      title={koniec ? "Skończone!" : book ? "Edytuj książkę" : "Dodaj książkę"}
      description={
        koniec ? `Oceń książkę. Trafi do przeczytanych i wyzwania ${rok}.` : "Trafi do biblioteki; „Czytam” pokaże ją też na górze ekranu."
      }
      pending={pending}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (!nowyGatunek) return;
        e.preventDefault();
        zamknijGatunek();
      }}
      info={
        blad ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {blad}
          </p>
        ) : (
          <span className="mr-auto text-xs leading-4 text-[#52525b]">{stopka}</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {koniec ? "Zapisz jako przeczytaną" : book ? "Zapisz zmiany" : "Dodaj"}
        </Button>
      }
    >
      {koniec && book ? (
        <div className="flex flex-none items-center gap-[18px] pt-1 pb-1.5">
          <BookCover book={book} size="lg" />
          <div className="min-w-0">
            <b className="block font-semibold break-words">{book.title}</b>
            <span className="block text-[13px] leading-[18px] text-[#52525b]">{book.author || BEZ_AUTORA}</span>
            {book.pages !== null && (
              <span className="mt-2 inline-flex h-6 items-center gap-1.5 rounded-md bg-[#ecf5ee] px-[9px] text-xs font-medium text-[#2f5239]">
                <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                {plPlural(book.pages, "strona", "strony", "stron")}
              </span>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-none items-start gap-4">
            <span className="mt-1 flex">
              <BookCover book={{ id: book?.id ?? "", title: tytul.trim() || "Tytuł", author: autor.trim() || "Autor" }} size="md" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className={FLD}>
                <label htmlFor="ks-tytul" className={ETYKIETA}>
                  Tytuł
                </label>
                <Input
                  id="ks-tytul"
                  autoComplete="off"
                  maxLength={Math.max(MAKS_TYTUL, book?.title.length ?? 0)}
                  placeholder="np. Atomic Habits"
                  value={tytul}
                  aria-invalid={zle("tytul")}
                  aria-describedby={zle("tytul") ? "ks-tytul-blad" : undefined}
                  onChange={(e) => setTytul(e.target.value)}
                  onKeyDown={poEnterze}
                  className={cn(POLE, "font-sans")}
                />
                {zle("tytul") && (
                  <span id="ks-tytul-blad" role="alert" className={FERR}>
                    Podaj tytuł książki.
                  </span>
                )}
              </div>
              <div className={FLD}>
                <label htmlFor="ks-autor" className={ETYKIETA}>
                  Autor
                </label>
                <Input
                  id="ks-autor"
                  autoComplete="off"
                  maxLength={Math.max(MAKS_AUTOR, book?.author.length ?? 0)}
                  placeholder="np. James Clear"
                  value={autor}
                  onChange={(e) => setAutor(e.target.value)}
                  onKeyDown={poEnterze}
                  className={cn(POLE, "font-sans")}
                />
              </div>
            </div>
          </div>

          <div className={cn(FLD, "flex-none")}>
            <span className={ETYKIETA}>Status</span>
            <ToggleGroup type="single" variant="outline" aria-label="Status" value={status} onValueChange={(v) => v && setStatus(v as BookStatus)}>
              {Object.entries(BOOK_STATUS).map(([k, { label }]) => (
                <ToggleGroupItem key={k} value={k} className={SEG}>
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="grid flex-none grid-cols-2 items-start gap-4">
            <div className={FLD}>
              <label htmlFor="ks-strony" className={ETYKIETA}>
                Liczba stron
                {bezStron && <span className="text-[#18181b]"> opcjonalnie</span>}
              </label>
              <Input
                id="ks-strony"
                inputMode="numeric"
                autoComplete="off"
                placeholder="np. 320"
                value={strony}
                aria-invalid={zle("strony")}
                aria-describedby={zle("strony") ? "ks-strony-blad" : undefined}
                onChange={(e) => setStrony(cyfry(e.target.value))}
                onKeyDown={poEnterze}
                className={cn(POLE, "font-sans")}
              />
              {zle("strony") && (
                <span id="ks-strony-blad" role="alert" className={FERR}>
                  {n !== null && n > 4999 ? "Liczba stron od 1 do 4999." : "Podaj liczbę stron, np. 320."}
                </span>
              )}
            </div>
            {/* Bez liczby stron nie ma czego liczyć: przejęta zostaje przy procencie */}
            {status === "now" && !(bezStron && n === null) && (
              <div className={FLD}>
                <label htmlFor="ks-strona" className={ETYKIETA}>
                  Jestem na stronie
                </label>
                <Input
                  id="ks-strona"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={String(zProcentu)}
                  value={strona}
                  aria-invalid={zle("strona")}
                  aria-describedby={zle("strona") ? "ks-strona-blad" : undefined}
                  onChange={(e) => setStrona(cyfry(e.target.value))}
                  onKeyDown={poEnterze}
                  className={cn(POLE, "font-sans")}
                />
                {zle("strona") && (
                  <span id="ks-strona-blad" role="alert" className={FERR}>
                    Strona nie może być większa niż liczba stron.
                  </span>
                )}
              </div>
            )}
          </div>

          <div className={cn(FLD, "flex-none")}>
            <span className={ETYKIETA}>Gatunek</span>
            <div className="flex flex-wrap gap-1.5">
              <ToggleGroup
                type="single"
                aria-label="Gatunek"
                // Ponowny klik w wybrany wraca do „Bez gatunku”
                value={gatunki.some((g) => g.id === gatunekId) ? gatunekId! : BEZ_GATUNKU.id}
                onValueChange={(v) => setGatunekId(v === "" || v === BEZ_GATUNKU.id ? null : v)}
                spacing={1.5}
                // contents: „+ Nowy” zawija się razem z gatunkami
                className="contents"
              >
                {[BEZ_GATUNKU, ...gatunki].map((g) => (
                  <GenreChip key={g.id} genre={g} />
                ))}
              </ToggleGroup>
              <Button
                ref={nowyPrzycisk}
                type="button"
                variant="outline"
                aria-expanded={nowyGatunek}
                className={cn(CHIP_OKNA, "border-dashed text-[#52525b] shadow-none")}
                onClick={() => setNowyGatunek(true)}
              >
                + Nowy
              </Button>
            </div>
          </div>
          {nowyGatunek && (
            <GenreForm
              genres={gatunki}
              genre={null}
              onSaved={(g) => {
                setDodane((d) => [...d, g]);
                setGatunekId(g.id);
                zamknijGatunek();
              }}
              onCancel={zamknijGatunek}
            />
          )}
        </>
      )}

      {przeczytana && (
        <>
          <div className={cn(FLD, "flex-none")}>
            <span className={ETYKIETA}>Ocena</span>
            <span className="flex items-center gap-2">
              <Stars size="lg" value={ocena} onChange={setOcena} label="Ocena" />
              <span className="text-[13px] leading-[18px] text-[#52525b]">{ocena ? `${ocena} z 5 · ${OCENY[ocena]}` : "kliknij gwiazdkę"}</span>
            </span>
          </div>
          <div id="ks-data" className={cn(FLD, "flex-none items-start")}>
            <span className={ETYKIETA}>Data skończenia</span>
            <DateField
              value={data_}
              onChange={setData}
              today={data.today}
              weekStart={data.weekStart}
              min="2000-01-01"
              max={data.today}
              shortcuts={[
                { label: "Dziś", date: data.today },
                { label: "Wczoraj", date: addDays(data.today, -1) },
              ]}
              invalid={zle("data")}
              describedBy={zle("data") ? "ks-data-blad" : undefined}
            />
            {zle("data") && (
              <span id="ks-data-blad" role="alert" className={FERR}>
                Wybierz datę skończenia.
              </span>
            )}
          </div>
          <div className={cn(FLD, "flex-none")}>
            <label htmlFor="ks-notatka" className={ETYKIETA}>
              Notatka
              <span className="text-[#18181b]"> opcjonalnie</span>
            </label>
            <Textarea
              id="ks-notatka"
              rows={3}
              maxLength={5000}
              placeholder="Co z niej zostanie na dłużej?"
              value={notatka}
              onChange={(e) => setNotatka(e.target.value)}
              className="max-h-60 min-h-[76px] resize-none rounded-[6px] border-black/10 px-3 py-2 text-sm leading-[18px]"
            />
          </div>
        </>
      )}
    </SportDialog>
  );
}
