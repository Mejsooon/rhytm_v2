"use client";

// Jeden wiersz tabeli (CMPageRows): pole zaznaczania, nazwa ze strzałką podwierszy, komórki i przyciski po prawej
import { memo } from "react";
import { Check, ChevronRight, CornerDownRight, FileText, PanelRight, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { childrenLabel, endSeason, rowTitle, type PageField, type PageRow } from "../page-model";
import type { PageStore } from "../use-page-store";
import { GridCell, PTASZEK } from "./grid-cell";

// Pole zaznaczania w marginesie pierwszej kolumny: widać je po najechaniu, z klawiatury i gdy coś jest zaznaczone
export const PTASZEK_WIERSZA = cn(
  PTASZEK,
  "absolute top-1/2 left-6 z-[1] -mt-2 opacity-0 group-hover/wiersz:opacity-100 group-data-[zaznaczanie=true]/tabela:opacity-100 after:absolute after:-inset-y-3.5 after:-right-2 after:-left-4 focus-visible:opacity-100",
);
const IKONA = "size-8 rounded-[6px] p-0 text-[#18181b] opacity-0 hover:bg-black/[.04] group-hover/wiersz:opacity-100 focus-visible:opacity-100 has-[>svg]:px-0 [&_svg]:size-3.5!";

type Props = {
  store: PageStore;
  row: PageRow;
  // Wszystkie żywe podwiersze
  kids: PageRow[];
  fields: PageField[];
  maksima: string;
  open: boolean;
  selected: boolean;
  // Otwarty w panelu
  current: boolean;
  // Strona może mieć podwiersze
  nesting: boolean;
  // W tabeli są podwiersze: wiersze bez nich mają puste miejsce na strzałkę
  gap: boolean;
  // Stałe przez całe życie tabeli
  actions: { open: (id: string) => void; remove: (id: string) => void; select: (row: PageRow) => void; expand: (id: string, on: boolean) => void; addSub: (id: string) => void };
};

function Wiersz({ store, row, kids, fields, open, selected, current, nesting, gap, actions }: Props) {
  const tytul = rowTitle(row, store.fields);
  const glowny = row.parentId === null;
  const tlo = selected || current ? "bg-[#f1f6f2]" : "group-hover/wiersz:bg-[#fcfcfb]";
  return (
    <tr data-wiersz={row.id} className="group/wiersz">
      {fields.map((f, i) => (
        <td
          key={f.id}
          // Pole do wpisywania otwiera klik w dowolne miejsce komórki, nie tylko w sam napis
          onClick={(e) => !(e.target as Element).closest("button, a, input") && e.currentTarget.querySelector<HTMLElement>("[data-edytuj]")?.click()}
          className={cn("relative h-11 scroll-my-12 truncate border-t border-black/[.07] px-3 align-middle has-[[data-edytuj]]:cursor-text", i === 0 && "pl-[52px]", tlo)}
        >
          {i === 0 && (
            <button type="button" role="checkbox" aria-checked={selected} aria-label={`Zaznacz: ${tytul}`} onClick={() => actions.select(row)} className={PTASZEK_WIERSZA}>
              {selected && <Check aria-hidden="true" className="size-3" />}
            </button>
          )}
          {!f.isTitle ? (
            <GridCell store={store} row={row} field={f} />
          ) : (
            <div className={cn("-ml-1 flex min-w-0 items-center gap-1", !glowny && "pl-[52px]")}>
              {kids.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${open ? "Zwiń" : "Rozwiń"}: ${tytul}, ${childrenLabel(kids.length)}`}
                  onClick={() => actions.expand(row.id, !open)}
                  className="grid h-7 w-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.05] focus-visible:shadow-focus"
                >
                  <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
                </button>
              ) : (
                glowny && gap && <span className="w-6 flex-none" />
              )}
              <button
                type="button"
                data-fokus=""
                aria-label={`Otwórz: ${tytul}`}
                onClick={() => actions.open(row.id)}
                className="group/nazwa relative flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-1 text-left text-[#18181b] outline-none focus-visible:shadow-focus"
              >
                <b className={cn("min-w-0 truncate underline-offset-[3px] group-hover/nazwa:underline group-hover/nazwa:decoration-[#c4c4cc]", glowny ? "font-medium" : "font-normal")}>{tytul}</b>
                {row.body.length > 0 && (
                  <span title="Wiersz ma treść" className="flex-none text-[#6b6b73]">
                    <FileText aria-hidden="true" className="size-[13px]" />
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1 right-0 grid size-6 place-items-center rounded-[6px] text-[#6b6b73] opacity-0 group-hover/wiersz:opacity-100 group-focus-visible/nazwa:opacity-100",
                    selected || current ? "bg-[#f1f6f2]" : "bg-[#fcfcfb]",
                  )}
                >
                  <PanelRight className="size-3.5" />
                </span>
              </button>
            </div>
          )}
        </td>
      ))}
      <td colSpan={2} className={cn("h-11 border-t border-black/[.07] pr-3 pl-1", tlo)}>
        <div className="flex items-center justify-end gap-1">
          {glowny && endSeason(row, store.fields) && (
            <Button
              variant="outline"
              aria-label={`Koniec sezonu: ${tytul}`}
              onClick={() => void store.episode(row.id, "season")}
              className="h-8 rounded-[6px] border-black/10 bg-white px-2.5 text-[13px] hover:bg-[#f6f6f6]"
            >
              Koniec sezonu
            </Button>
          )}
          {glowny && nesting && (
            <Button variant="ghost" aria-label={`Dodaj podwiersz do: ${tytul}`} title="Dodaj podwiersz" onClick={() => actions.addSub(row.id)} className={IKONA}>
              <CornerDownRight aria-hidden="true" />
            </Button>
          )}
          <Button variant="ghost" aria-label={`Usuń wiersz: ${tytul}`} title="Usuń wiersz" onClick={() => actions.remove(row.id)} className={IKONA}>
            <X aria-hidden="true" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

// Wiersz renderuje się tylko wtedy, gdy zmieni się coś, co pokazuje: pisanie w jednej komórce nie rusza pozostałych wierszy.
// Nowy `store` sam tego nie robi: jego funkcje są stałe, a z danych wiersz bierze siebie, swoje podwiersze, kolumny
// i największe wartości.
export const GridRow = memo(
  Wiersz,
  (a, b) =>
    a.row === b.row &&
    a.maksima === b.maksima &&
    a.open === b.open &&
    a.selected === b.selected &&
    a.current === b.current &&
    a.gap === b.gap &&
    a.store.fields === b.store.fields &&
    a.fields.length === b.fields.length &&
    a.fields.every((f, i) => f === b.fields[i]) &&
    a.kids.length === b.kids.length &&
    a.kids.every((k, i) => k === b.kids[i]),
);
