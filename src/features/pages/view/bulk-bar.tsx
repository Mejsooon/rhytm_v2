"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Copy, Download, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { ZA_DUZO_WIERSZY } from "../messages";
import { boardField, childrenOf, exportCsv, rowsLabel, type PageTree } from "../page-model";
import { downloadCsv } from "./download-csv";
import { OptionPill } from "./parts";

const PRZYCISK = "flex h-9 cursor-pointer items-center gap-2 rounded-[6px] px-3 outline-none hover:bg-white/[.12] focus-visible:ring-2 focus-visible:ring-white/70 aria-expanded:bg-white/[.12]";
const KRESKA = "mx-1 h-5 w-px bg-white/20";

// Na ekranie jest jeden pasek: zaznaczenie w innej bazie zdejmuje poprzednie
let zdejmijPoprzednie: (() => void) | null = null;

// Pasek zaznaczonych wierszy (CMPageBulk). Licznik i wszystkie czynności biorą tę samą listę `wybrane`.
// `base`: baza, pod której środkiem stoi pasek; `panel`: otwarty jest panel wiersza
export function BulkBar({ store, ids, tree, base, panel, onClear }: { store: DatabaseStore; ids: ReadonlySet<string>; tree: PageTree; base: React.RefObject<HTMLElement | null>; panel: boolean; onClear: () => void }) {
  const { fields, rows, settings } = store;
  const [menu, setMenu] = React.useState(false);
  const objete = new Set(
    tree.nodes.flatMap(({ row, children, open }) => {
      if (!ids.has(row.id)) return open ? children.filter((k) => ids.has(k.id)) : [];
      // Nadrzędny zabiera podwiersze także zwinięte. Gdy filtr ukrywa część z nich, sam nie pasuje do filtra i jest tylko
      // ich nagłówkiem: jego usunięcie zabrałoby też te ukryte.
      return children.length < childrenOf(row.id, rows).length ? children : [row, ...children];
    }),
  );
  const wybrane = rows.filter((r) => objete.has(r)).map((r) => r.id);
  const jest = wybrane.length > 0;

  const odznacz = React.useEffectEvent(onClear);
  React.useEffect(() => {
    if (!jest) return;
    const moje = () => odznacz();
    zdejmijPoprzednie?.();
    zdejmijPoprzednie = moje;
    // Esc przy fokusie w bazie obsługuje database-view, tu zostaje fokus poza nią. Pole tekstowe, menu i panel mają swoje Esc.
    const klawisz = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=true], [role=dialog]"))) odznacz();
    };
    window.addEventListener("keydown", klawisz);
    // Toast staje nad paskiem
    document.documentElement.style.setProperty("--toast-bottom", "84px");
    return () => {
      if (zdejmijPoprzednie === moje) zdejmijPoprzednie = null;
      window.removeEventListener("keydown", klawisz);
      document.documentElement.style.removeProperty("--toast-bottom");
      setMenu(false);
    };
  }, [jest]);

  // Środek widocznej części bazy: panel wiersza zasłania 560 px z prawej, chyba że baza jest w nim
  const [miejsce, setMiejsce] = React.useState<{ srodek: number; waski: boolean; wPanelu: boolean } | null>(null);
  React.useLayoutEffect(() => {
    const el = base.current;
    if (!jest || !el) return;
    const zmierz = () => {
      const { left, right } = el.getBoundingClientRect();
      const wPanelu = el.closest("[data-panel]") !== null;
      const brzeg = Math.max(left, Math.min(right, panel && !wPanelu ? window.innerWidth - 560 : window.innerWidth));
      setMiejsce({ srodek: (left + brzeg) / 2, waski: brzeg - left < 700, wPanelu });
    };
    zmierz();
    const obserwator = new ResizeObserver(zmierz);
    obserwator.observe(el);
    window.addEventListener("resize", zmierz);
    return () => {
      obserwator.disconnect();
      window.removeEventListener("resize", zmierz);
    };
  }, [jest, panel, base]);
  if (!jest || !miejsce) return null;

  // Do 500 wierszy naraz (r. 26); zaznaczenie zostaje, żeby dało się je zmniejszyć
  const zRobieniem = (f: () => void) => () => {
    if (wybrane.length > 500) toast.error(ZA_DUZO_WIERSZY, { id: "strony-blad" });
    else f();
  };
  const pole = boardField(fields, settings);
  const opcje = pole?.config.options ?? [];
  // W wąskim miejscu przyciski mają same ikony
  const napis = miejsce.waski ? "sr-only" : undefined;

  return createPortal(
    <div
      role="toolbar"
      aria-label="Zaznaczone wiersze"
      className={cn(
        "fixed bottom-6 flex -translate-x-1/2 items-center gap-0.5 rounded-[10px] bg-[#18181b] p-1.5 text-[13.5px] leading-5 whitespace-nowrap text-white shadow-[0_12px_30px_rgba(0,0,0,.25)]",
        // Panel wiersza ma 46
        miejsce.wPanelu ? "z-[47]" : "z-[44]",
      )}
      style={{ left: miejsce.srodek }}
    >
      <b aria-live="polite" className="px-3 font-medium">
        Zaznaczone: {wybrane.length}
      </b>
      <span aria-hidden="true" className={KRESKA} />
      {pole && opcje.length > 0 && (
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <button type="button" className={PRZYCISK}>
              <span className={cn("truncate", miejsce.waski ? "max-w-[120px]" : "max-w-[220px]")}>Zmień: {pole.name}</span>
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
      <button type="button" title="Eksportuj CSV" className={PRZYCISK} onClick={zRobieniem(() => downloadCsv(exportCsv(store.title || "Baza danych", fields, rows, wybrane)))}>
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
    </div>,
    document.body,
  );
}
