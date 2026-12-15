"use client";

// Nagłówek strony (CMPage .sx-mh): kafel, tytuł i opis edytowane w miejscu (r. 1) oraz przełącznik widoków
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { IconPicker } from "../icon-picker";
import { activeLayout, boardField, initials, kicker, linkField, PAGE_COLORS } from "../page-model";
import type { PageStore } from "../use-page-store";
import { TypeIcon } from "./parts";

export const KK = "kk text-[#6b6b73]";
const TYTUL = "font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em] pb-1.5 -mb-1.5";
const POLE = "-mx-1.5 box-border rounded-[6px] border-0 bg-white px-1.5 text-[#18181b] shadow-[0_0_0_1px_#3f7350] outline-none";

// Tekst, który po kliknięciu zamienia się w pole; Enter i wyjście zapisują, Esc wraca do poprzedniego
function Edytowalny({ value, empty, label, max, className, suffix, onSave }: { value: string; empty: string; label: string; max: number; className: string; suffix?: string; onSave: (v: string) => void }) {
  const [szkic, setSzkic] = useState<string | null>(null);
  const przycisk = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setSzkic(null), []);

  function zamknij(zapisz: boolean, fokus: boolean) {
    if (szkic === null) return;
    const nowe = szkic.trim();
    flushSync(() => setSzkic(null));
    if (fokus) przycisk.current?.focus();
    if (zapisz && nowe !== value) onSave(nowe);
  }
  if (szkic !== null) {
    return (
      <input
        autoFocus
        aria-label={label}
        value={szkic}
        maxLength={max}
        onChange={(e) => setSzkic(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => zamknij(true, false)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          zamknij(e.key === "Enter", true);
        }}
        className={cn(POLE, "block w-full max-w-[900px]", className)}
      />
    );
  }
  return (
    <button
      ref={przycisk}
      type="button"
      aria-label={`${label}: ${value || empty}. Edytuj`}
      onClick={() => setSzkic(value)}
      className={cn("-mx-1.5 block max-w-full cursor-text truncate rounded-[6px] border-0 bg-transparent px-1.5 text-left outline-none hover:bg-black/[.03] focus-visible:shadow-focus", className)}
    >
      {value || empty}
      {suffix && <span className="text-[#8a8a86]">{suffix}</span>}
    </button>
  );
}

export function PageMasthead({ store }: { store: PageStore }) {
  const { page, fields, rows, settings } = store;
  const [kafel, setKafel] = useState(false);
  useLayoutEffect(() => () => setKafel(false), []);

  const link = linkField(fields);
  const grupa = boardField(fields);
  const widoki = [
    { id: "table" as const, label: "Tabela", typ: "text" as const, ok: true, tip: "Zawsze dostępna" },
    { id: "cards" as const, label: "Karty", typ: "url" as const, ok: !!link, tip: link ? `Bo masz kolumnę „${link.name}” (link)` : "Dodaj kolumnę typu Link, a pojawią się karty" },
    { id: "board" as const, label: "Tablica", typ: "status" as const, ok: !!grupa, tip: grupa ? `Grupuje po kolumnie „${grupa.name}”` : "Dodaj kolumnę Status albo Wybór, a pojawi się tablica" },
  ];
  const widok = activeLayout(settings, fields);

  return (
    <div className="flex animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both] items-end justify-between gap-4 motion-reduce:animate-none">
      <div className="flex min-w-0 flex-1 items-center gap-5">
        <Popover open={kafel} onOpenChange={setKafel}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Kolor i ikona strony"
              title="Zmień kolor i ikonę"
              className="grid size-16 flex-none cursor-pointer place-items-center rounded-[8px] border-0 font-mono text-[17px] font-semibold tracking-[.04em] text-white transition-[filter] outline-none hover:brightness-110 focus-visible:shadow-focus"
              style={{ background: page.color }}
            >
              {initials(page.title)}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} aria-label="Kolor i ikona strony" className="flex w-[332px] flex-col gap-4 rounded-[10px] border-black/[.07] p-4">
            <div className="flex flex-col gap-1.5">
              <span className={KK}>Kolor</span>
              <div role="group" aria-label="Kolor strony" className="flex h-9 items-center gap-1.5">
                {PAGE_COLORS.map((k) => (
                  <button
                    key={k.color}
                    type="button"
                    aria-pressed={page.color === k.color}
                    aria-label={k.name}
                    title={k.name}
                    onClick={() => void store.setPage({ color: k.color })}
                    className="size-6 cursor-pointer rounded-[4px] border-0 outline-none focus-visible:shadow-focus aria-pressed:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]"
                    style={{ background: k.color }}
                  />
                ))}
              </div>
            </div>
            <IconPicker
              value={page.icon}
              onPick={(icon) => {
                setKafel(false);
                if (icon !== page.icon) void store.setPage({ icon });
              }}
            />
          </PopoverContent>
        </Popover>
        <div className="min-w-0 flex-1">
          <span className={cn(KK, "block truncate")}>:: 01 · Strony · {kicker(page, fields, rows)}</span>
          <h2 className="m-0 mt-1.5 min-w-0">
            <Edytowalny value={page.title} empty="Bez tytułu" label="Nazwa strony" max={200} className={TYTUL} suffix=" / strona" onSave={(title) => void store.setPage({ title })} />
          </h2>
          <div className="mt-1.5">
            <Edytowalny value={page.description} empty="Dodaj opis strony…" label="Opis strony" max={300} className="text-[14px] leading-5 text-[#52525b]" onSave={(description) => void store.setPage({ description })} />
          </div>
        </div>
      </div>
      <div role="group" aria-label="Widok strony" className="inline-flex flex-none overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-xs">
        {widoki.map((w) => (
          <button
            key={w.id}
            type="button"
            aria-pressed={widok === w.id}
            aria-disabled={!w.ok}
            title={w.tip}
            onClick={() => (w.ok ? store.setSettings({ layout: w.id }) : toast(w.tip))}
            className="inline-flex h-[34px] cursor-pointer items-center gap-[7px] border-0 border-l border-black/10 bg-transparent px-3.5 text-[14px] font-medium whitespace-nowrap text-[#52525b] outline-none first:border-l-0 hover:bg-black/[.04] hover:text-[#18181b] focus-visible:bg-black/[.04] focus-visible:shadow-[inset_0_0_0_2px_#3f7350] aria-disabled:cursor-not-allowed aria-disabled:bg-transparent aria-disabled:text-[#6b6b73] aria-pressed:bg-black/[.06] aria-pressed:text-[#18181b]"
          >
            <TypeIcon type={w.typ} className="size-3.5" />
            {w.label}
          </button>
        ))}
      </div>
    </div>
  );
}
