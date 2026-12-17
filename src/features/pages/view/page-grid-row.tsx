"use client";

// Jeden wiersz tabeli (CMPageRows): na marginesie uchwyt z menu i pole zaznaczania, potem ikona, nazwa i komórki
import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronRight, FileText, GripVertical, PanelRight } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { hasContent } from "../doc-model";
import { IconPicker } from "../icon-picker";
import { childrenLabel, endSeason, rowTitle, type PageField, type PageRow } from "../page-model";
import { CellInput, GridCell, PTASZEK } from "./grid-cell";
import { MENU, MENU_OKNO, MENU_USUN, RowIcon } from "./parts";

// Margines przed pierwszą kolumną
export const MARGINES = 48;
// Pole zaznaczania widać po najechaniu, z klawiatury i gdy coś jest zaznaczone
export const PTASZEK_WIERSZA = cn(
  PTASZEK,
  "absolute top-1/2 left-[26px] z-[1] -mt-2 opacity-0 group-hover/wiersz:opacity-100 group-data-[zaznaczanie=true]/tabela:opacity-100 after:absolute after:-inset-y-3.5 after:-right-1.5 after:-left-1 focus-visible:opacity-100",
);
export const MALY = "grid h-7 w-6 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none hover:bg-black/[.06] focus-visible:shadow-focus aria-expanded:bg-black/[.06]";

type Props = {
  store: DatabaseStore;
  row: PageRow;
  // Wszystkie żywe podwiersze
  kids: PageRow[];
  fields: PageField[];
  maksima: string;
  open: boolean;
  selected: boolean;
  // Otwarty w panelu
  current: boolean;
  // W tabeli są podwiersze: wiersze bez nich mają puste miejsce na strzałkę
  gap: boolean;
  // Stałe przez całe życie tabeli
  actions: { open: (id: string) => void; select: (row: PageRow) => void; expand: (id: string, on: boolean) => void; addSub: (id: string) => void };
};

function Wiersz({ store, row, kids, fields, open, selected, current, gap, actions }: Props) {
  const tytul = rowTitle(row, store.fields);
  const glowny = row.parentId === null;
  // Co zrobić po zamknięciu menu, gdy fokus ma iść dalej, a nie wrócić na uchwyt
  const poMenu = useRef<(() => void) | null>(null);
  return (
    <tr data-wiersz={row.id} className="group/wiersz">
      <td className="relative p-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Menu wiersza: ${tytul}`}
              title="Menu wiersza"
              className="absolute top-1/2 left-0.5 grid h-6 w-5 -translate-y-1/2 cursor-pointer place-items-center rounded-[5px] border-0 bg-transparent p-0 text-[#8a8a86] opacity-0 outline-none group-hover/wiersz:opacity-100 hover:bg-black/[.06] hover:text-[#3f3f46] focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-black/[.06] aria-expanded:text-[#3f3f46] aria-expanded:opacity-100"
            >
              <GripVertical aria-hidden="true" className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={2}
            className={cn(MENU_OKNO, "w-[220px] data-[state=closed]:animate-none!")}
            onCloseAutoFocus={(e) => {
              if (!poMenu.current) return;
              e.preventDefault();
              poMenu.current();
              poMenu.current = null;
            }}
          >
            <DropdownMenuItem className={MENU} onSelect={() => (poMenu.current = () => actions.open(row.id))}>
              Otwórz
            </DropdownMenuItem>
            {glowny && (
              <DropdownMenuItem className={MENU} onSelect={() => (poMenu.current = () => actions.addSub(row.id))}>
                Dodaj podwiersz
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className={MENU} onSelect={() => void store.duplicate([row.id])}>
              Duplikuj
            </DropdownMenuItem>
            {glowny && endSeason(row, store.fields) && (
              <DropdownMenuItem className={MENU} onSelect={() => void store.episode(row.id, "season")}>
                Koniec sezonu
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className={cn(MENU, MENU_USUN)} onSelect={() => void store.deleteRows([row.id])}>
              Usuń
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" role="checkbox" aria-checked={selected} aria-label={`Zaznacz: ${tytul}`} onClick={() => actions.select(row)} className={PTASZEK_WIERSZA}>
          {selected && <Check aria-hidden="true" className="size-3" />}
        </button>
      </td>
      {fields.map((f, i) => (
        <td
          key={f.id}
          // Pole do wpisywania otwiera klik w dowolne miejsce komórki, nie tylko w sam napis
          onClick={(e) => !(e.target as Element).closest("button, a, input") && e.currentTarget.querySelector<HTMLElement>("[data-edytuj]")?.click()}
          className={cn("relative h-11 scroll-my-12 truncate border-t border-black/[.07] px-3 has-[[data-edytuj]]:cursor-text", i === 0 && "pl-1.5", selected || current ? "bg-[#f1f6f2]" : "group-hover/wiersz:bg-[#fcfcfb]")}
        >
          {f.isTitle ? <Nazwa {...{ store, row, field: f, kids, open, gap, actions }} /> : <GridCell store={store} row={row} field={f} />}
        </td>
      ))}
      <td colSpan={2} className={cn("h-11 border-t border-black/[.07] p-0", selected || current ? "bg-[#f1f6f2]" : "group-hover/wiersz:bg-[#fcfcfb]")} />
    </tr>
  );
}

function Nazwa({ store, row, field, kids, open, gap, actions }: Pick<Props, "store" | "row" | "kids" | "open" | "gap" | "actions"> & { field: PageField }) {
  const [edycja, setEdycja] = useState(false);
  const [ikony, setIkony] = useState(false);
  const przycisk = useRef<HTMLButtonElement>(null);
  const ikona = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => () => {
      setEdycja(false);
      setIkony(false);
    },
    [],
  );
  const tytul = rowTitle(row, store.fields);
  const wpisana = typeof row.values[field.id] === "string" ? String(row.values[field.id]) : "";
  const glowny = row.parentId === null;
  const tresc = hasContent(row.body);
  const opisIkony = `${row.icon ? "Zmień" : "Dodaj"} ikonę: ${tytul}`;
  return (
    <div className={cn("-ml-1 flex min-w-0 items-center gap-1", !glowny && "pl-[52px]")}>
      {kids.length > 0 ? (
        <button type="button" aria-expanded={open} aria-label={`${open ? "Zwiń" : "Rozwiń"}: ${tytul}, ${childrenLabel(kids.length)}`} onClick={() => actions.expand(row.id, !open)} className={cn(MALY, "text-[#6b6b73] aria-expanded:not-hover:bg-transparent")}>
          <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
        </button>
      ) : (
        glowny && gap && <span className="w-6 flex-none" />
      )}
      <button ref={ikona} type="button" aria-haspopup="dialog" aria-expanded={ikony} aria-label={opisIkony} title={opisIkony} onClick={() => setIkony(!ikony)} className={MALY}>
        <RowIcon icon={row.icon} filled={tresc} />
      </button>
      {ikony && (
        <Popover open onOpenChange={(o) => !o && setIkony(false)}>
          <PopoverAnchor virtualRef={ikona as RefObject<HTMLButtonElement>} />
          <PopoverContent
            align="start"
            aria-label={`Ikona: ${tytul}`}
            onOpenAutoFocus={(e) => e.preventDefault()}
            // Klik w ikonę zamyka okienko sam
            onInteractOutside={(e) => ikona.current?.contains(e.target as Node) && e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (document.activeElement === document.body) ikona.current?.focus();
            }}
            className="w-auto border-0 bg-transparent p-0 shadow-none"
          >
            <IconPicker
              value={row.icon}
              onPick={(icon, opcje) => {
                if (!opcje?.keepOpen) setIkony(false);
                void store.setIcon(row.id, icon);
              }}
              onClose={() => setIkony(false)}
            />
          </PopoverContent>
        </Popover>
      )}
      {edycja ? (
        <CellInput
          label="Nazwa wiersza"
          start={wpisana}
          placeholder="Bez nazwy"
          onDone={(tekst, fokus) => {
            flushSync(() => setEdycja(false));
            if (fokus) przycisk.current?.focus();
            if (tekst !== null) void store.setCell(row.id, field.id, tekst.trim() || null);
          }}
        />
      ) : (
        <>
          <button
            ref={przycisk}
            type="button"
            data-fokus=""
            data-edytuj=""
            aria-label={`Zmień nazwę: ${tytul}`}
            onClick={() => setEdycja(true)}
            className="flex h-8 min-w-0 flex-1 cursor-text items-center gap-2 rounded-[6px] border-0 bg-transparent px-1 text-left text-[14px] text-[#18181b] outline-none focus-visible:shadow-focus"
          >
            <b className={cn("min-w-0 truncate", !wpisana ? "font-normal text-[#737373]" : glowny ? "font-medium" : "font-normal")}>{tytul}</b>
            {row.icon && tresc && (
              <span title="Wiersz ma treść" className="flex-none text-[#6b6b73]">
                <FileText aria-hidden="true" className="size-[13px]" />
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={`Otwórz: ${tytul}`}
            onClick={() => actions.open(row.id)}
            // Bez najechania schowany, ale dostępny z klawiatury
            className="inline-flex h-[26px] flex-none cursor-pointer items-center gap-[5px] rounded-[6px] border border-black/10 bg-white px-2 text-[14px] leading-5 text-[#52525b] shadow-xs outline-none not-group-hover/wiersz:not-focus-visible:sr-only hover:bg-[#fafafa] hover:text-[#18181b] focus-visible:shadow-focus"
          >
            <PanelRight aria-hidden="true" className="size-[13px]" />
            Otwórz
          </button>
        </>
      )}
    </div>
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
