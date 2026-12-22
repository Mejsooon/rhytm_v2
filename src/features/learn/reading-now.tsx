"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Progress } from "@/components/ui/progress";
import { plPlural } from "@/features/sport/model";
import { STEP } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { BookCover } from "./book-cover";
import { NO_AUTHOR, bookPct, type Book, type LearnData } from "./model";

// A fixed number, not a measured pace
const PAGES_PER_DAY = 25;
// Constant functions: new ones on every render would restart the counter effects
const PERCENT = (v: number) => `${v}%`;
const PAGE_STEP = cn(STEP, "w-auto min-w-8 rounded-md border-black/10 px-2 font-mono text-[12.5px] shadow-xs");
const BUTTON = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";

export function ReadingNow({
  data,
  onPage,
  onEdit,
  onFinish,
  onAdd,
}: {
  data: LearnData;
  onPage: (b: Book, page: number) => void;
  onEdit: (b: Book) => void;
  onFinish: (b: Book) => void;
  onAdd: () => void;
}) {
  const now = data.books.filter((b) => b.status === "now");
  return (
    <section aria-labelledby="now-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <h2 id="now-t" className="kk-13 m-0 font-normal whitespace-nowrap">
          {":: 03 · "}
          <b>Czytam teraz</b>
          {" · "}
          <b>{now.length}</b>
        </h2>
        <span className="kk-13 truncate">{`postęp w stronach · ${PAGES_PER_DAY} str. dziennie`}</span>
      </div>
      {now.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">Nic w trakcie. Zacznij którąś z listy „Do przeczytania”.</p>
          {data.books.length === 0 && (
            <Button variant="outline" size="sm" className={BUTTON} onClick={onAdd}>
              <Plus aria-hidden="true" className="size-3.5" />
              Dodaj pierwszą książkę
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-4 px-6 pt-4 pb-5">
          {now.map((b) => (
            <NowCard key={b.id} book={b} onPage={(page) => onPage(b, page)} onEdit={() => onEdit(b)} onFinish={() => onFinish(b)} />
          ))}
        </div>
      )}
    </section>
  );
}

function NowCard({ book: b, onPage, onEdit, onFinish }: { book: Book; onPage: (page: number) => void; onEdit: () => void; onFinish: () => void }) {
  // The page being typed; null = the field shows the current one. Saved on Enter or leaving the field, so that "1" of
  // "150" is not saved
  const [entry, setEntry] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const pct = bookPct(b) ?? 0;
  const left = (b.pages ?? 0) - b.page;

  function commit() {
    if (entry) onPage(Number(entry));
    setEntry(null);
  }

  return (
    <article
      aria-label={b.title}
      className="flex min-w-0 animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] gap-4 rounded-lg border border-black/[.07] bg-white p-4"
    >
      <BookCover book={b} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-[15px] leading-5 font-semibold" title={b.title}>
          {b.title}
        </b>
        <span className="truncate text-xs leading-4 text-[#52525b]">{b.author || NO_AUTHOR}</span>
        <div className="mt-auto flex items-baseline justify-between gap-2 pt-2.5 font-mono text-[12.5px] leading-[18px] tabular-nums">
          {b.pages ? (
            <>
              <span>
                <b className="font-semibold">
                  <NumberTicker value={b.page} format={String} />
                </b>
                {` / ${b.pages} str.`}
              </span>
              <span className="text-[#52525b]">
                <NumberTicker value={pct} format={PERCENT} />
              </span>
            </>
          ) : (
            <b className="font-semibold">{`${pct}%`}</b>
          )}
        </div>
        <Progress
          value={pct}
          aria-label={`Postęp: ${b.title}`}
          className="my-1.5 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-450"
        />
        <span className="truncate text-xs leading-4 text-[#52525b]">
          {!b.pages
            ? "bez liczby stron"
            : left > 0
              ? `zostało ${left} str. · ok. ${plPlural(Math.ceil(left / PAGES_PER_DAY), "dzień", "dni", "dni")}`
              : "ostatnia strona — kliknij Skończyłem"}
        </span>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {b.pages ? (
            <span className="inline-flex items-center gap-1.5">
              <Button variant="outline" aria-label="Cofnij o 10 stron" onClick={() => onPage(b.page - 10)} className={PAGE_STEP}>
                −10
              </Button>
              <Input
                ref={field}
                inputMode="numeric"
                aria-label={`Aktualna strona: ${b.title}`}
                value={entry ?? String(b.page)}
                onFocus={() => field.current?.select()}
                onChange={(e) => setEntry(e.target.value.replace(/\D/g, "").slice(0, 5))}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit();
                  if (e.key === "Escape") setEntry(null);
                }}
                className="w-16 rounded-md border-black/10 px-1.5 text-center font-mono text-[13px] tabular-nums"
              />
              <Button variant="outline" aria-label="Dodaj 10 stron" onClick={() => onPage(b.page + 10)} className={PAGE_STEP}>
                +10
              </Button>
            </span>
          ) : (
            <Button variant="outline" size="sm" className={BUTTON} onClick={onEdit}>
              Podaj liczbę stron
            </Button>
          )}
          <Button variant="outline" size="sm" className={BUTTON} onClick={onFinish}>
            Skończyłem
          </Button>
        </div>
      </div>
    </article>
  );
}
