"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { plPlural } from "@/features/sport/model";
import { StepDialog } from "@/components/step-dialog";
import { DateField, FERR, FLD, INPUT, LBL_12 as LABEL_12, SEG, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { addBook, deleteBook, finishBook, undoBook, updateBook, type BookInput } from "./book-actions";
import { BookCover } from "./book-cover";
import { DIALOG_CHIP, GenreChip, GenreForm } from "./genres-dialog";
import { NO_AUTHOR, BOOK_STATUS, challenge, type Book, type BookStatus, type Genre, type LearnData } from "./model";
import { MAX_AUTHOR, MAX_TITLE } from "./schemas";
import { Stars } from "./stars";

const RATING_LABELS = ["", "słaba", "taka sobie", "dobra", "bardzo dobra", "wybitna"];
const NO_GENRE: Genre = { id: "none", name: "Bez gatunku", color: "#d4d4d8" };
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 6);

export function BookDialog({
  data,
  mode,
  onClose,
  onAdded,
}: {
  data: LearnData;
  mode: { kind: "add" } | { kind: "edit" | "finish"; book: Book };
  onClose: () => void;
  onAdded?: (id: string) => void;
}) {
  const finishing = mode.kind === "finish";
  const book = mode.kind === "add" ? null : mode.book;
  const [title, setTitle] = useState(book?.title ?? "");
  const [author, setAuthor] = useState(book?.author ?? "");
  const [status, setStatus] = useState<BookStatus>(finishing ? "read" : (book?.status ?? "want"));
  const [pages, setPages] = useState(book?.pages ? String(book.pages) : "");
  // Imported with a percentage instead of a page: the field is empty and its placeholder is the page counted from the
  // percentage
  const [page, setPage] = useState(book && book.pct === null ? String(book.page) : "");
  const [genreId, setGenreId] = useState(book?.genreId ?? null);
  const [rating, setRating] = useState(book?.rating ?? 0);
  const [date, setDate] = useState<IsoDate | null>(finishing ? data.today : (book?.finishedOn ?? null));
  const [note, setNote] = useState(book?.note ?? "");
  const [addingGenre, setAddingGenre] = useState(false);
  const newGenreButton = useRef<HTMLButtonElement>(null);
  // Genres added in this dialog, before they arrive from the server
  const [added, setAdded] = useState<Genre[]>([]);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const genres = [...data.genres, ...added.filter((d) => !data.genres.some((g) => g.id === d.id))];
  const isRead = status === "read";
  const n = pages === "" ? null : Number(pages);
  const withoutPages = book !== null && book.pages === null;
  const fromPercent = book?.pct && n ? Math.round((book.pct * n) / 100) : 0;
  const currentPage = page === "" ? fromPercent : Number(page);
  const year = data.today.slice(0, 4);
  const { read, goal } = challenge(data);
  // A book read in another year does not count towards this year's challenge
  const challengeText = date?.slice(0, 4) === year ? `${read.length + 1} z ${goal}` : null;

  function closeGenre() {
    setAddingGenre(false);
    newGenreButton.current?.focus();
  }

  const errors = {
    title: title.trim() === "",
    pages: n === null ? !withoutPages : n < 1 || (n > 4999 && n !== book?.pages),
    page: status === "now" && n !== null && currentPage > n,
    // An imported one may stay without a date
    date: isRead && date === null && !(book?.status === "read" && book.finishedOn === null),
  };
  const invalid = (field: keyof typeof errors) => tried && errors[field];

  async function save() {
    setTried(true);
    const field = finishing ? undefined : (["title", "pages", "page", "date"] as const).find((p) => errors[p]);
    if (field) {
      const el = document.getElementById(`ks-${field}`);
      return (field === "date" ? el?.querySelector("button") : el)?.focus();
    }
    setError("");

    if (finishing && book && date) {
      const result = await send(() => finishBook(book.id, { rating, finishedOn: date, note }));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const undo = "undo" in result ? result.undo : undefined;
      undoToast(`Przeczytana: „${book.title}”${challengeText ? ` · wyzwanie ${challengeText}` : ""}`, undo && (() => undoBook(undo)));
      return onClose();
    }

    const input: BookInput = {
      title: title.trim(),
      author: author.trim(),
      status,
      pages: n,
      // An abandoned book stays at the page it stopped at; for an imported one with a percentage the server counts the
      // page (0)
      page: status === "want" ? 0 : status === "now" ? (n === null ? (book?.page ?? 0) : Number(page)) : isRead && n !== null ? n : Math.min(book?.page ?? 0, n ?? Infinity),
      genreId,
      // The dialog does not change fields that are hidden for this status
      rating: isRead ? rating : (book?.rating ?? 0),
      finishedOn: isRead ? date : (book?.finishedOn ?? null),
      note: isRead ? note : (book?.note ?? ""),
    };
    if (book) {
      const result = await send(() => updateBook(book.id, input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const undo = "undo" in result ? result.undo : undefined;
      undoToast(`Zapisano „${input.title}”`, undo && (() => undoBook(undo)));
    } else {
      const result = await send(() => addBook(input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const id = "id" in result ? result.id : undefined;
      undoToast(`Dodano „${input.title}” · ${BOOK_STATUS[status].label}`, id === undefined ? undefined : () => deleteBook(id));
      if (id !== undefined) onAdded?.(id);
    }
    onClose();
  }

  // Adding goes in two steps; only the step on the screen is checked
  const [step, setStep] = useState(1);
  const adding = mode.kind === "add";
  function next() {
    setTried(errors.title);
    if (errors.title) return document.getElementById("ks-title")?.focus();
    // The genre form belongs to the first step; left open it would swallow Escape on the second
    setAddingGenre(false);
    setStep(2);
  }
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (adding && step === 1) next();
    else void save();
  };
  const footer = finishing
    ? challengeText && `Wyzwanie: ${challengeText}`
    : status === "now" && n !== null && !errors.pages && !errors.page
      ? `Postęp ${Math.round((currentPage / n) * 100)}%`
      : "";
  const escape = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
    if (!addingGenre) return;
    e.preventDefault();
    closeGenre();
  };

  const whatFields = (
    <>
      <div className="flex flex-none items-start gap-4">
        <span className="mt-1 flex">
          <BookCover book={{ id: book?.id ?? "", title: title.trim() || "Tytuł", author: author.trim() || "Autor" }} size="md" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className={FLD}>
            <label htmlFor="ks-title" className={LABEL_12}>
              Tytuł
            </label>
            <Input
              id="ks-title"
              autoComplete="off"
              maxLength={Math.max(MAX_TITLE, book?.title.length ?? 0)}
              placeholder="np. Atomic Habits"
              value={title}
              aria-invalid={invalid("title")}
              aria-describedby={invalid("title") ? "ks-title-error" : undefined}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={onEnter}
              className={cn(INPUT, "font-sans")}
            />
            {invalid("title") && (
              <span id="ks-title-error" role="alert" className={FERR}>
                Podaj tytuł książki.
              </span>
            )}
          </div>
          <div className={FLD}>
            <label htmlFor="ks-author" className={LABEL_12}>
              Autor
            </label>
            <Input
              id="ks-author"
              autoComplete="off"
              maxLength={Math.max(MAX_AUTHOR, book?.author.length ?? 0)}
              placeholder="np. James Clear"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              onKeyDown={onEnter}
              className={cn(INPUT, "font-sans")}
            />
          </div>
        </div>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL_12}>Gatunek</span>
        <div className="flex flex-wrap gap-1.5">
          <ToggleGroup
            type="single"
            aria-label="Gatunek"
            // Clicking the selected one again returns to "Bez gatunku"
            value={genres.some((g) => g.id === genreId) ? genreId! : NO_GENRE.id}
            onValueChange={(v) => setGenreId(v === "" || v === NO_GENRE.id ? null : v)}
            spacing={1.5}
            // contents: "+ Nowy" wraps together with the genres
            className="contents"
          >
            {[NO_GENRE, ...genres].map((g) => (
              <GenreChip key={g.id} genre={g} />
            ))}
          </ToggleGroup>
          <Button
            ref={newGenreButton}
            type="button"
            variant="outline"
            aria-expanded={addingGenre}
            className={cn(DIALOG_CHIP, "border-dashed text-[#52525b] shadow-none")}
            onClick={() => setAddingGenre(true)}
          >
            + Nowy
          </Button>
        </div>
      </div>
      {addingGenre && (
        <GenreForm
          genres={genres}
          genre={null}
          onSaved={(g) => {
            setAdded((d) => [...d, g]);
            setGenreId(g.id);
            closeGenre();
          }}
          onCancel={closeGenre}
        />
      )}
    </>
  );

  const stageFields = (
    <>
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL_12}>Status</span>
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
          <label htmlFor="ks-pages" className={LABEL_12}>
            Liczba stron
            {withoutPages && <span className="text-[#18181b]"> opcjonalnie</span>}
          </label>
          <Input
            id="ks-pages"
            inputMode="numeric"
            autoComplete="off"
            placeholder="np. 320"
            value={pages}
            aria-invalid={invalid("pages")}
            aria-describedby={invalid("pages") ? "ks-pages-error" : undefined}
            onChange={(e) => setPages(digits(e.target.value))}
            onKeyDown={onEnter}
            className={cn(INPUT, "font-sans")}
          />
          {invalid("pages") && (
            <span id="ks-pages-error" role="alert" className={FERR}>
              {n !== null && n > 4999 ? "Liczba stron od 1 do 4999." : "Podaj liczbę stron, np. 320."}
            </span>
          )}
        </div>
        {/* Nothing to count without a number of pages: an imported book keeps its percentage */}
        {status === "now" && !(withoutPages && n === null) && (
          <div className={FLD}>
            <label htmlFor="ks-page" className={LABEL_12}>
              Jestem na stronie
            </label>
            <Input
              id="ks-page"
              inputMode="numeric"
              autoComplete="off"
              placeholder={String(fromPercent)}
              value={page}
              aria-invalid={invalid("page")}
              aria-describedby={invalid("page") ? "ks-page-error" : undefined}
              onChange={(e) => setPage(digits(e.target.value))}
              onKeyDown={onEnter}
              className={cn(INPUT, "font-sans")}
            />
            {invalid("page") && (
              <span id="ks-page-error" role="alert" className={FERR}>
                Strona nie może być większa niż liczba stron.
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );

  const readFields = isRead && (
    <>
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL_12}>Ocena</span>
        <span className="flex items-center gap-2">
          <Stars size="lg" value={rating} onChange={setRating} label="Ocena" />
          <span className="text-[13px] leading-[18px] text-[#52525b]">{rating ? `${rating} z 5 · ${RATING_LABELS[rating]}` : "kliknij gwiazdkę"}</span>
        </span>
      </div>
      <div id="ks-date" className={cn(FLD, "flex-none items-start")}>
        <span className={LABEL_12}>Data skończenia</span>
        <DateField
          value={date}
          onChange={setDate}
          today={data.today}
          weekStart={data.weekStart}
          min="2000-01-01"
          max={data.today}
          shortcuts={[
            { label: "Dziś", date: data.today },
            { label: "Wczoraj", date: addDays(data.today, -1) },
          ]}
          invalid={invalid("date")}
          describedBy={invalid("date") ? "ks-date-error" : undefined}
        />
        {invalid("date") && (
          <span id="ks-date-error" role="alert" className={FERR}>
            Wybierz datę skończenia.
          </span>
        )}
      </div>
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="ks-note" className={LABEL_12}>
          Notatka
          <span className="text-[#18181b]"> opcjonalnie</span>
        </label>
        <Textarea
          id="ks-note"
          rows={3}
          maxLength={5000}
          placeholder="Co z niej zostanie na dłużej?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="max-h-60 min-h-[76px] resize-none rounded-[6px] border-black/10 px-3 py-2 text-sm leading-[18px]"
        />
      </div>
    </>
  );

  if (adding)
    return (
      <StepDialog
        kick="nowa książka"
        step={step}
        of={2}
        title={step === 1 ? "Jaka to książka?" : "Na jakim jest etapie?"}
        crumbs={step > 1 ? [title.trim()] : []}
        error={error || undefined}
        pending={pending}
        onStep={(s) => {
          setTried(false);
          setError("");
          setStep(s);
        }}
        onClose={onClose}
        onEscapeKeyDown={escape}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step === 1 ? next() : void save())}>
            {step === 1 ? "Dalej" : "Dodaj"}
          </Button>
        }
      >
        {step === 1 ? (
          whatFields
        ) : (
          <>
            {stageFields}
            {readFields}
            {footer && <span className="text-xs leading-4 text-[#52525b]">{footer}</span>}
          </>
        )}
      </StepDialog>
    );

  return (
    <SportDialog
      title={finishing ? "Skończone!" : "Edytuj książkę"}
      description={finishing ? `Oceń książkę. Trafi do przeczytanych i wyzwania ${year}.` : "Trafi do biblioteki; „Czytam” pokaże ją też na górze ekranu."}
      pending={pending}
      onClose={onClose}
      onEscapeKeyDown={escape}
      info={
        error ? (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {error}
          </p>
        ) : (
          <span className="mr-auto text-xs leading-4 text-[#52525b]">{footer}</span>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          {finishing ? "Zapisz jako przeczytaną" : "Zapisz zmiany"}
        </Button>
      }
    >
      {finishing && book ? (
        <div className="flex flex-none items-center gap-[18px] pt-1 pb-1.5">
          <BookCover book={book} size="lg" />
          <div className="min-w-0">
            <b className="block font-semibold break-words">{book.title}</b>
            <span className="block text-[13px] leading-[18px] text-[#52525b]">{book.author || NO_AUTHOR}</span>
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
          {whatFields}
          {stageFields}
        </>
      )}
      {readFields}
    </SportDialog>
  );
}
