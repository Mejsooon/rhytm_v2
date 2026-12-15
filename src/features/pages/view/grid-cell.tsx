"use client";

// Komórka tabeli (CMPage): tekst, liczbę i datę wpisuje się w miejscu, reszta działa jednym kliknięciem.
// Nazwę wiersza rysuje page-grid.
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { cellText, cellValue, editText, isSummed, linkHref, nextEpisode, parseCell, rowTitle, type PageField, type PageRow } from "../page-model";
import type { PageStore } from "../use-page-store";
import { OptionMenu } from "./option-menu";
import { Favicon, Meter, OptionPill } from "./parts";

export const PTASZEK =
  "relative grid size-4 cursor-pointer place-items-center rounded-[4px] border border-[#8a8a86] bg-white p-0 text-white outline-none focus-visible:shadow-focus aria-[checked=mixed]:border-[#18181b] aria-[checked=mixed]:bg-[#18181b] aria-checked:border-[#18181b] aria-checked:bg-[#18181b]";
const NAPIS = "block min-w-0 truncate";

export function GridCell({ store, row, field }: { store: PageStore; row: PageRow; field: PageField }) {
  switch (field.type) {
    case "select":
    case "status":
      return <Opcja store={store} row={row} field={field} />;
    case "checkbox": {
      const tak = row.values[field.id] === true;
      return (
        <button
          type="button"
          role="checkbox"
          aria-checked={tak}
          aria-label={`${field.name}: ${rowTitle(row, store.fields)}`}
          onClick={() => void store.setCell(row.id, field.id, tak ? null : true)}
          className={cn(PTASZEK, "after:absolute after:-inset-1.5")}
        >
          {tak && <Check aria-hidden="true" strokeWidth={3.5} className="size-[11px]" />}
        </button>
      );
    }
    case "rating":
      return <Ocena store={store} row={row} field={field} />;
    case "url": {
      const adres = cellValue(row, field, store.rows) as string | null;
      const href = adres && linkHref(adres);
      if (!adres) return <span className="text-[13px] text-[#6b6b73]">—</span>;
      const napis = <span className="min-w-0 truncate font-mono text-[12.5px] text-[#3f3f46]">{cellText(adres, field)}</span>;
      if (!href) return <span className="flex min-w-0 items-center gap-2.5">{napis}</span>;
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Otwórz ${cellText(adres, field)} w nowej karcie`}
          className="group/link inline-flex max-w-full min-w-0 items-center gap-2.5 rounded-[4px] align-middle no-underline outline-none hover:underline hover:underline-offset-[3px] focus-visible:shadow-focus"
        >
          <Favicon url={adres} />
          {napis}
          <ExternalLink aria-hidden="true" className="size-3 flex-none text-[#6b6b73] opacity-0 transition-opacity group-hover/link:opacity-100" />
        </a>
      );
    }
    default:
      return <Wpisywana store={store} row={row} field={field} />;
  }
}

// Tekst, liczba i data: klik otwiera pole (w całej komórce, patrz page-grid-row), Enter i wyjście zapisują, Esc zostawia poprzednią wartość
function Wpisywana({ store, row, field }: { store: PageStore; row: PageRow; field: PageField }) {
  const [szkic, setSzkic] = useState<string | null>(null);
  const przycisk = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setSzkic(null), []);
  const { rows, fields } = store;
  const wartosc = cellValue(row, field, rows);
  const napis = cellText(wartosc, field);
  const tytul = rowTitle(row, fields);
  const odcinek = field.config.role === "episode" ? nextEpisode(row, fields) : null;

  function zamknij(zapisz: boolean, fokus: boolean) {
    if (szkic === null) return;
    flushSync(() => setSzkic(null));
    if (fokus) przycisk.current?.focus();
    if (!zapisz || szkic === editText(wartosc, field)) return;
    const w = parseCell(field, szkic);
    if (w.ok) void store.setCell(row.id, field.id, w.value);
    else toast.error(w.message, { id: "strony-blad" });
  }

  const klasa = cn(
    NAPIS,
    field.type === "text" ? "text-[13px] text-[#52525b]" : "font-mono text-[12.5px] text-[#18181b] tabular-nums",
    (wartosc === null || napis === "za darmo") && "text-[#6b6b73]",
  );
  return (
    <div className="flex min-w-0 items-center gap-2">
      {szkic !== null ? (
        <input
          autoFocus
          aria-label={`${field.name}, ${tytul}`}
          value={szkic}
          inputMode={field.type === "number" ? "decimal" : undefined}
          placeholder={field.type === "date" ? "dd.mm.rrrr" : undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setSzkic(e.target.value)}
          onBlur={() => zamknij(true, false)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== "Escape") return;
            e.preventDefault();
            zamknij(e.key === "Enter", true);
          }}
          className="-mx-[7px] h-8 w-full min-w-0 rounded-[6px] border border-[#3f7350] bg-white px-1.5 text-[13px] outline-none"
        />
      ) : isSummed(row, field, rows) ? (
        <span title="Suma podwierszy" className={klasa}>
          {napis}
        </span>
      ) : (
        <button
          ref={przycisk}
          type="button"
          data-edytuj=""
          aria-label={`${field.name}, ${tytul}: ${napis}. Edytuj`}
          onClick={() => setSzkic(editText(wartosc, field))}
          className={cn(klasa, "h-8 cursor-text rounded-[4px] border-0 bg-transparent p-0 text-left outline-none hover:text-[#18181b] focus-visible:shadow-focus", field.type === "text" && "flex-1")}
        >
          {napis}
        </button>
      )}
      <Meter value={wartosc} field={field} rows={rows} />
      {odcinek && (
        <button
          type="button"
          title="+1 odcinek"
          aria-label={`+1 odcinek: ${tytul}`}
          onClick={() => void store.episode(row.id, "next")}
          className="grid h-8 flex-none cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white px-2 font-mono text-[12px] font-medium text-[#2f5239] shadow-xs outline-none hover:border-[#cfe3d5] hover:bg-[#ecf5ee] focus-visible:shadow-focus"
        >
          +1
        </button>
      )}
    </div>
  );
}

function Opcja({ store, row, field }: { store: PageStore; row: PageRow; field: PageField }) {
  const [otwarte, setOtwarte] = useState(false);
  const plakietka = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setOtwarte(false), []);
  const opcje = field.config.options ?? [];
  const opcja = opcje.find((o) => o.id === row.values[field.id]) ?? null;
  return (
    <>
      <button
        ref={plakietka}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={otwarte}
        aria-label={`${field.name}, ${rowTitle(row, store.fields)}: ${opcja?.label ?? "brak"}`}
        title="Kliknij, żeby zmienić"
        onClick={() => setOtwarte(!otwarte)}
        className="inline-flex max-w-full cursor-pointer rounded-[6px] border-0 bg-transparent p-0 align-middle transition-[filter] outline-none hover:brightness-[.96] focus-visible:shadow-focus aria-expanded:shadow-[0_0_0_2px_#fff,0_0_0_3px_#18181b]"
      >
        <OptionPill option={opcja} />
      </button>
      {otwarte && <OptionMenu row={row} field={field} anchor={plakietka} onClose={() => setOtwarte(false)} />}
    </>
  );
}

// Pięć kwadratów; klik w bieżącą ocenę ją zdejmuje. Strzałki przechodzą między kwadratami.
function Ocena({ store, row, field }: { store: PageStore; row: PageRow; field: PageField }) {
  const ocena = (cellValue(row, field, store.rows) as number | null) ?? 0;
  return (
    <span
      role="radiogroup"
      aria-label={`${field.name}: ${rowTitle(row, store.fields)}`}
      onKeyDown={(e) => {
        const krok = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        const kwadraty = [...e.currentTarget.children] as HTMLElement[];
        if (krok) kwadraty[kwadraty.indexOf(document.activeElement as HTMLElement) + krok]?.focus();
      }}
      className="inline-flex items-center align-middle [&:hover>button>i]:bg-[#eec58a] [&>button:hover~button>i]:bg-[#e8e8e6]"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === ocena}
          aria-label={`${n} na 5`}
          tabIndex={n === (ocena || 1) ? 0 : -1}
          onClick={() => void store.setCell(row.id, field.id, n === ocena ? null : n)}
          className="grid h-8 w-4 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
        >
          <i aria-hidden="true" className={cn("block size-2.5 rounded-[2px] transition-colors", n <= ocena ? "bg-[#d0882a]" : "bg-[#e8e8e6]")} />
        </button>
      ))}
    </span>
  );
}
