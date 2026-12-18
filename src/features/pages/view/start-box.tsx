"use client";

import { useRef, useState } from "react";
import { ArrowUpFromLine, Plus, X } from "lucide-react";

import type { DatabaseStore } from "../database-store";
import { activeLayout, neededColumn, newView, pageFromCsv, rowsLabel, type PageField } from "../page-model";
import { PageIcon } from "../page-icon";
import { buildTemplateBlocks, PAGE_TEMPLATE_KEYS, TEMPLATES, type PageTemplateKey } from "../templates";
import { readCsv } from "./csv-drop";
import { KK, MENU_ITEM } from "./parts";

const EMOJI: Record<PageTemplateKey, string> = { sites: "🌍", plugins: "🧩", films: "🎬", shop: "🛒", people: "👥", ideas: "💡" };
const GRID = "-mx-2 mb-1 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-2 gap-y-0.5";
const OPTION = `${MENU_ITEM} min-h-[34px] text-[14px]`;

export function StartBox({ store }: { store: DatabaseStore }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const startEmpty = () => void store.setDatabase({ fresh: false });

  // One view stays, in the layout chosen earlier; a table when the new columns cannot support it
  const viewsFor = (fields: PageField[], column_widths: Record<string, number>) => {
    const layout = activeLayout(store.settings, store.fields);
    const view = newView(neededColumn(layout, fields) ? "table" : layout);
    return { version: 2 as const, views: [view], active_view_id: view.id, column_widths };
  };
  function fromTemplate(key: PageTemplateKey) {
    const [block] = buildTemplateBlocks(key, () => crypto.randomUUID());
    const fields = block.fields.map(({ is_title, ...f }, position): PageField => ({ ...f, position, isTitle: is_title }));
    const { column_widths } = block.content.settings as { column_widths: Record<string, number> };
    const { name } = TEMPLATES[key];
    void store.start({ title: store.title || name, settings: viewsFor(fields, column_widths), fields, rows: [], toast: `Dodano kolumny z szablonu „${name}”` });
  }
  async function fromFile(picked: File | undefined) {
    if (!picked) return;
    const result = await readCsv(picked);
    if (typeof result === "string") return setError(result);
    setError("");
    const { fields, rows } = pageFromCsv(result.csv);
    void store.start({ title: store.title || result.name.replace(/\.csv$/i, "").slice(0, 200), settings: viewsFor(fields, {}), fields, rows, toast: `Dodano ${rowsLabel(rows.length)} z pliku` });
  }

  return (
    <div role="group" aria-label="Od czego zacząć" className="relative mt-0.5 mb-3.5 flex flex-col gap-2 rounded-[10px] bg-[#f6f5f1] px-4 pt-3.5 pb-2.5">
      <button type="button" aria-label="Zamknij" title="Zamknij" onClick={startEmpty} className="absolute top-2 right-2 grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-[#6b6b73] outline-none hover:bg-black/[.05] focus-visible:shadow-focus">
        <X aria-hidden="true" className="size-3.5" />
      </button>
      <span className={`${KK} leading-5`}>Od czego zacząć?</span>
      <div className={GRID}>
        <button type="button" onClick={startEmpty} className={OPTION}>
          <Plus aria-hidden="true" className="size-4 text-[#6b6b73]" />
          Pusta baza danych
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} className={OPTION}>
          <ArrowUpFromLine aria-hidden="true" className="size-4 text-[#6b6b73]" />
          Import z CSV
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          aria-label="Plik CSV"
          className="hidden"
          onChange={(e) => {
            void fromFile(e.target.files?.[0]);
            // The same file can be chosen again after a fix
            e.target.value = "";
          }}
        />
      </div>
      {error && (
        <div role="alert" className="text-[12px] leading-4 text-[#b42318]">
          {error}
        </div>
      )}
      <span className={`${KK} leading-5`}>Szablony</span>
      <div className={GRID}>
        {PAGE_TEMPLATE_KEYS.map((key) => (
          <button key={key} type="button" title={TEMPLATES[key].desc} onClick={() => fromTemplate(key)} className={OPTION}>
            <PageIcon icon={`emoji:${EMOJI[key]}`} size={18} />
            {TEMPLATES[key].name}
          </button>
        ))}
      </div>
    </div>
  );
}
