"use client";

// Ramka „Od czego zacząć?” w nowej bazie (CMPageEmpty .su): pusta baza, plik CSV albo szablon (r. 15)
import { useRef, useState } from "react";
import { ArrowUpFromLine, Plus, X } from "lucide-react";

import type { DatabaseStore } from "../database-store";
import { activeLayout, neededColumn, newView, pageFromCsv, rowsLabel, type PageField } from "../page-model";
import { PageIcon } from "../page-icon";
import { buildTemplateBlocks, PAGE_TEMPLATE_KEYS, TEMPLATES, type PageTemplateKey } from "../templates";
import { readCsv } from "./csv-drop";
import { KK, POZYCJA } from "./parts";

const EMOJI: Record<PageTemplateKey, string> = { sites: "🌍", plugins: "🧩", films: "🎬", shop: "🛒", people: "👥", ideas: "💡" };
const SIATKA = "-mx-2 mb-1 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-2 gap-y-0.5";
const OPCJA = `${POZYCJA} min-h-[34px] text-[14px]`;

export function StartBox({ store }: { store: DatabaseStore }) {
  const plik = useRef<HTMLInputElement>(null);
  const [blad, setBlad] = useState("");
  const pusta = () => void store.setDatabase({ fresh: false });

  // Zostaje jeden widok w wybranym wcześniej układzie; gdy nowe kolumny go nie obsłużą, Tabela
  const widoki = (fields: PageField[], column_widths: Record<string, number>) => {
    const uklad = activeLayout(store.settings, store.fields);
    const widok = newView(neededColumn(uklad, fields) ? "table" : uklad);
    return { version: 2 as const, views: [widok], active_view_id: widok.id, column_widths };
  };
  function szablon(key: PageTemplateKey) {
    const [blok] = buildTemplateBlocks(key, () => crypto.randomUUID());
    const fields = blok.fields.map(({ is_title, ...f }, position): PageField => ({ ...f, position, isTitle: is_title }));
    const { column_widths } = blok.content.settings as { column_widths: Record<string, number> };
    const { name } = TEMPLATES[key];
    void store.start({ title: store.title || name, settings: widoki(fields, column_widths), fields, rows: [], toast: `Dodano kolumny z szablonu „${name}”` });
  }
  async function zPliku(wybrany: File | undefined) {
    if (!wybrany) return;
    const w = await readCsv(wybrany);
    if (typeof w === "string") return setBlad(w);
    setBlad("");
    const { fields, rows } = pageFromCsv(w.csv);
    void store.start({ title: store.title || w.name.replace(/\.csv$/i, "").slice(0, 200), settings: widoki(fields, {}), fields, rows, toast: `Dodano ${rowsLabel(rows.length)} z pliku` });
  }

  return (
    <div role="group" aria-label="Od czego zacząć" className="relative mt-0.5 mb-3.5 flex flex-col gap-2 rounded-[10px] bg-[#f6f5f1] px-4 pt-3.5 pb-2.5">
      <button type="button" aria-label="Zamknij" title="Zamknij" onClick={pusta} className="absolute top-2 right-2 grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.05] focus-visible:shadow-focus">
        <X aria-hidden="true" className="size-3.5" />
      </button>
      <span className={`${KK} leading-5`}>Od czego zacząć?</span>
      <div className={SIATKA}>
        <button type="button" onClick={pusta} className={OPCJA}>
          <Plus aria-hidden="true" className="size-4 text-[#6b6b73]" />
          Pusta baza danych
        </button>
        <button type="button" onClick={() => plik.current?.click()} className={OPCJA}>
          <ArrowUpFromLine aria-hidden="true" className="size-4 text-[#6b6b73]" />
          Import z CSV
        </button>
        <input
          ref={plik}
          type="file"
          accept=".csv,text/csv"
          aria-label="Plik CSV"
          className="hidden"
          onChange={(e) => {
            void zPliku(e.target.files?.[0]);
            // Ten sam plik po poprawce da się wybrać jeszcze raz
            e.target.value = "";
          }}
        />
      </div>
      {blad && (
        <div role="alert" className="text-[12px] leading-4 text-[#b42318]">
          {blad}
        </div>
      )}
      <span className={`${KK} leading-5`}>Szablony</span>
      <div className={SIATKA}>
        {PAGE_TEMPLATE_KEYS.map((key) => (
          <button key={key} type="button" title={TEMPLATES[key].desc} onClick={() => szablon(key)} className={OPCJA}>
            <PageIcon icon={`emoji:${EMOJI[key]}`} size={18} />
            {TEMPLATES[key].name}
          </button>
        ))}
      </div>
    </div>
  );
}
