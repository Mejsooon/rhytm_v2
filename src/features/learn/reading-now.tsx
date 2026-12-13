"use client";

// 03 · Czytam teraz (CMLearnBooks .nowg): okładka, postęp w stronach z −10/+10 i polem, „Skończyłem”.
import { useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Progress } from "@/components/ui/progress";
import { plPlural } from "@/features/sport/model";
import { KROK } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { BookCover } from "./book-cover";
import { BEZ_AUTORA, bookPct, type Book, type LearnData } from "./model";

// Stała z makiety, nie zmierzone tempo (decyzja 4 w specu)
const STR_DZIENNIE = 25;
// Stałe funkcje: nowa przy każdym renderze uruchamiałaby efekty licznika
const PROCENT = (v: number) => `${v}%`;
const KROK_STRON = cn(KROK, "w-auto min-w-8 rounded-md border-black/10 px-2 font-mono text-[12.5px] shadow-xs");
const PRZYCISK = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";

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
  const teraz = data.books.filter((b) => b.status === "now");
  return (
    <section aria-labelledby="now-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="now-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Czytam teraz</b>
          {" · "}
          <b>{teraz.length}</b>
        </span>
        <span className="kk truncate">{`postęp w stronach · ${STR_DZIENNIE} str. dziennie`}</span>
      </div>
      {teraz.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <p className="m-0 text-[13px] leading-[18px] text-[#52525b]">Nic w trakcie. Zacznij którąś z listy „Do przeczytania”.</p>
          {data.books.length === 0 && (
            <Button variant="outline" size="sm" className={PRZYCISK} onClick={onAdd}>
              <Plus aria-hidden="true" className="size-3.5" />
              Dodaj pierwszą książkę
            </Button>
          )}
        </div>
      ) : (
        // Karty dzielą całą szerokość: dwie w rzędzie jak w makiecie, na szerokim oknie trzy
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-4 px-6 pt-4 pb-5">
          {teraz.map((b) => (
            <NowCard key={b.id} book={b} onPage={(page) => onPage(b, page)} onEdit={() => onEdit(b)} onFinish={() => onFinish(b)} />
          ))}
        </div>
      )}
    </section>
  );
}

function NowCard({ book: b, onPage, onEdit, onFinish }: { book: Book; onPage: (page: number) => void; onEdit: () => void; onFinish: () => void }) {
  // Wpisywana strona; null = pole pokazuje bieżącą. Zapis po Enterze albo wyjściu z pola, żeby „1” z „150” się nie zapisało
  const [wpis, setWpis] = useState<string | null>(null);
  const pole = useRef<HTMLInputElement>(null);
  const pct = bookPct(b) ?? 0;
  const zostalo = (b.pages ?? 0) - b.page;

  function zatwierdz() {
    if (wpis) onPage(Number(wpis));
    setWpis(null);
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
        <span className="truncate text-xs leading-4 text-[#52525b]">{b.author || BEZ_AUTORA}</span>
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
                <NumberTicker value={pct} format={PROCENT} />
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
            : zostalo > 0
              ? `zostało ${zostalo} str. · ok. ${plPlural(Math.ceil(zostalo / STR_DZIENNIE), "dzień", "dni", "dni")}`
              : "ostatnia strona — kliknij Skończyłem"}
        </span>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {b.pages ? (
            <span className="inline-flex items-center gap-1.5">
              <Button variant="outline" aria-label="Cofnij o 10 stron" onClick={() => onPage(b.page - 10)} className={KROK_STRON}>
                −10
              </Button>
              <Input
                ref={pole}
                inputMode="numeric"
                aria-label={`Aktualna strona: ${b.title}`}
                value={wpis ?? String(b.page)}
                onFocus={() => pole.current?.select()}
                onChange={(e) => setWpis(e.target.value.replace(/\D/g, "").slice(0, 5))}
                onBlur={zatwierdz}
                onKeyDown={(e) => {
                  if (e.key === "Enter") zatwierdz();
                  if (e.key === "Escape") setWpis(null);
                }}
                className="w-16 rounded-md border-black/10 px-1.5 text-center font-mono text-[13px] tabular-nums"
              />
              <Button variant="outline" aria-label="Dodaj 10 stron" onClick={() => onPage(b.page + 10)} className={KROK_STRON}>
                +10
              </Button>
            </span>
          ) : (
            <Button variant="outline" size="sm" className={PRZYCISK} onClick={onEdit}>
              Podaj liczbę stron
            </Button>
          )}
          <Button variant="outline" size="sm" className={PRZYCISK} onClick={onFinish}>
            Skończyłem
          </Button>
        </div>
      </div>
    </article>
  );
}
