"use client";

import * as React from "react";
import { ChevronDown, Copy, Download, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { useSidebarState } from "@/components/shell/sidebar-state";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ZA_DUZO_WIERSZY } from "../messages";
import { boardField, childrenOf, exportCsv, rowsLabel, type PageTree } from "../page-model";
import type { PageStore } from "../use-page-store";
import { downloadCsv } from "./download-csv";
import { OptionPill } from "./parts";

const PRZYCISK = "flex h-9 cursor-pointer items-center gap-2 rounded-[6px] px-3 outline-none hover:bg-white/[.12] focus-visible:ring-2 focus-visible:ring-white/70 aria-expanded:bg-white/[.12]";
const KRESKA = "mx-1 h-5 w-px bg-white/20";

// Pasek zaznaczonych wierszy (CMPageBulk). Licznik i wszystkie czynności biorą tę samą listę `wybrane`.
// panel: otwarty panel wiersza; obok tabeli przesuwa pasek, a na całym ekranie go chowa
export function BulkBar({ store, ids, tree, panel = null, onClear }: { store: PageStore; ids: string[]; tree: PageTree; panel?: "side" | "full" | null; onClear: () => void }) {
  const { fields, rows } = store;
  const { collapsed } = useSidebarState();
  const [menu, setMenu] = React.useState(false);
  const zbior = new Set(ids);
  const objete = new Set(
    tree.nodes.flatMap(({ row, children, open }) => {
      if (!zbior.has(row.id)) return open ? children.filter((k) => zbior.has(k.id)) : [];
      // Nadrzędny zabiera podwiersze także zwinięte. Gdy filtr ukrywa część z nich, sam nie pasuje do filtra i jest tylko
      // ich nagłówkiem: jego usunięcie zabrałoby też te ukryte.
      return children.length < childrenOf(row.id, rows).length ? children : [row, ...children];
    }),
  );
  const wybrane = rows.filter((r) => objete.has(r)).map((r) => r.id);
  const jest = wybrane.length > 0 && panel !== "full";

  // Esc odznacza, chyba że zamyka otwarte okno albo menu (Radix oznacza wtedy zdarzenie) lub dotyczy pola tekstowego.
  // Toast staje nad paskiem.
  const odznacz = React.useEffectEvent(onClear);
  React.useLayoutEffect(() => {
    if (!jest) return;
    const klawisz = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=true], [role=dialog]"))) odznacz();
    };
    window.addEventListener("keydown", klawisz);
    document.documentElement.style.setProperty("--toast-bottom", "84px");
    return () => {
      window.removeEventListener("keydown", klawisz);
      document.documentElement.style.removeProperty("--toast-bottom");
      setMenu(false);
    };
  }, [jest]);
  if (!jest) return null;

  // Do 500 wierszy naraz (r. 26); zaznaczenie zostaje, żeby dało się je zmniejszyć
  const zRobieniem = (f: () => void) => () => {
    if (wybrane.length > 500) toast.error(ZA_DUZO_WIERSZY, { id: "strony-blad" });
    else f();
  };
  const pole = boardField(fields);
  const opcje = pole?.config.options ?? [];
  // Obok panelu na laptopie zostaje 480–640 px: wtedy przyciski mają same ikony
  const napis = panel ? "max-[1500px]:sr-only" : undefined;

  return (
    <>
      {/* Miejsce pod tabelą, żeby po przewinięciu do końca pasek nie leżał na ostatnim wierszu */}
      <div aria-hidden="true" className="h-[72px] flex-none" />
      <div
        role="toolbar"
        aria-label="Zaznaczone wiersze"
        className={cn(
          "fixed bottom-6 z-[44] flex -translate-x-1/2 items-center gap-0.5 rounded-[10px] bg-[#18181b] p-1.5 text-[13.5px] whitespace-nowrap text-white shadow-[0_12px_30px_rgba(0,0,0,.25)]",
          // Środek treści, bez paska bocznego (240 albo 56 px) i panelu wiersza (560 px)
          panel ? (collapsed ? "left-[calc(50%-252px)]" : "left-[calc(50%-160px)]") : collapsed ? "left-[calc(50%+28px)]" : "left-[calc(50%+120px)]",
        )}
      >
        <b aria-live="polite" className="px-3 font-medium">
          Zaznaczone: {wybrane.length}
        </b>
        <span aria-hidden="true" className={KRESKA} />
        {pole && opcje.length > 0 && (
          <DropdownMenu open={menu} onOpenChange={setMenu}>
            <DropdownMenuTrigger asChild>
              <button type="button" className={PRZYCISK}>
                <span className={cn("max-w-[220px] truncate", panel && "max-[1500px]:max-w-[120px]")}>Zmień: {pole.name}</span>
                <ChevronDown aria-hidden="true" className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" sideOffset={12} className="w-[248px] rounded-[10px] border-black/[.07] p-1.5">
              {opcje.map((o) => (
                <DropdownMenuItem
                  key={o.id}
                  className="min-h-9 cursor-pointer rounded-[6px] px-2 focus:bg-black/[.04]"
                  onSelect={zRobieniem(() => void store.setCells(wybrane, pole.id, o.id, `${pole.name} „${o.label}” · ${rowsLabel(wybrane.length)}`))}
                >
                  <OptionPill option={o} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <button
          type="button"
          title="Duplikuj"
          className={PRZYCISK}
          onClick={zRobieniem(() => {
            void store.duplicate(wybrane);
            onClear();
          })}
        >
          <Copy aria-hidden="true" className="size-3.5" />
          <span className={napis}>Duplikuj</span>
        </button>
        <button type="button" title="Eksportuj CSV" className={PRZYCISK} onClick={zRobieniem(() => downloadCsv(exportCsv(store.page.title, fields, rows, wybrane)))}>
          <Download aria-hidden="true" className="size-3.5" />
          <span className={napis}>Eksportuj CSV</span>
        </button>
        <button
          type="button"
          title="Usuń"
          className={PRZYCISK}
          onClick={zRobieniem(() => {
            void store.deleteRows(wybrane);
            onClear();
          })}
        >
          <Trash2 aria-hidden="true" className="size-3.5" />
          <span className={napis}>Usuń</span>
        </button>
        <span aria-hidden="true" className={KRESKA} />
        <button type="button" aria-label="Odznacz wszystkie" title="Odznacz (Esc)" className={PRZYCISK} onClick={onClear}>
          <X aria-hidden="true" className="size-[13px]" />
        </button>
      </div>
    </>
  );
}
