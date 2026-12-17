"use client";

// Zakładki widoków (CMDatabase .vts): klik w inną ją otwiera, klik w bieżącą daje menu, „+” dodaje widok w jednym z pięciu układów
import { useLayoutEffect, useRef, useState } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { Drawing } from "../editor/block-icon";
import { IconPicker } from "../icon-picker";
import { PageIcon } from "../page-icon";
import { duplicateView, LAYOUTS, MAX_VIEWS, removeView, renameView, setViewIcon, VIEW_NAMES, type TableSettings, type ViewLayout } from "../page-model";
import type { TableView } from "../table-model";
import { KK, MENU, MENU_OKNO, MENU_USUN, NARZEDZIE, Sliders } from "./parts";

// Kafel układu (.vg button); ten sam w „+” i w ustawieniach widoku
export const KAFEL =
  "flex h-[58px] cursor-pointer flex-col items-center justify-center gap-[5px] rounded-[7px] border border-black/10 bg-white p-0 text-[13.5px] leading-5 text-[#3f3f46] outline-none hover:bg-black/[.03] focus-visible:shadow-focus aria-checked:border-[#18181b] aria-checked:text-[#18181b] aria-checked:shadow-[inset_0_0_0_1px_#18181b]";

// Przycisk ikony przy nazwie widoku (.vi-b); bez własnej ikony widać ikonę układu.
// Przesunięcia równają wybór ikony (372 px) do krawędzi okienka, w którym stoi przycisk.
export function ViewIconButton({ store, view, alignOffset, sideOffset }: { store: DatabaseStore; view: TableView; alignOffset: number; sideOffset: number }) {
  const [otwarte, setOtwarte] = useState(false);
  useLayoutEffect(() => () => setOtwarte(false), []);
  return (
    <Popover open={otwarte} onOpenChange={setOtwarte}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Zmień ikonę widoku"
          title="Zmień ikonę widoku"
          className="grid size-9 flex-none cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white p-0 text-[#52525b] outline-none hover:bg-black/5 focus-visible:shadow-focus aria-expanded:bg-black/5"
        >
          <PageIcon icon={view.icon} size={18} empty={<Drawing name={view.layout} size={16} />} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" alignOffset={alignOffset} sideOffset={sideOffset} collisionPadding={8} aria-label="Ikona widoku" className="w-auto border-0 bg-transparent p-0 shadow-none">
        <IconPicker
          value={view.icon}
          onPick={(icon, opcje) => {
            store.setSettings(setViewIcon(store.settings, view.id, icon));
            if (!opcje?.keepOpen) setOtwarte(false);
          }}
          onClose={() => setOtwarte(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

// onOpen: przejście do innego widoku razem z podaną zmianą ustawień
export function ViewTabs({ store, onOpen, onAdd, onSettings }: { store: DatabaseStore; onOpen: (patch: Partial<TableSettings>) => void; onAdd: (layout: ViewLayout) => void; onSettings: () => void }) {
  const { settings } = store;
  const { views } = settings;
  const [menu, setMenu] = useState(false);
  const [dodaj, setDodaj] = useState(false);
  const [nazwa, setNazwa] = useState<{ id: string; text: string } | null>(null);
  const zakladki = useRef<HTMLDivElement>(null);
  // Z menu otwiera się następne okienko, więc fokus nie wraca na zakładkę
  const poMenu = useRef<(() => void) | null>(null);
  useLayoutEffect(
    () => () => {
      setMenu(false);
      setDodaj(false);
      setNazwa(null);
    },
    [],
  );
  const zapiszNazwe = () => {
    if (nazwa && nazwa.text.trim() !== views.find((v) => v.id === nazwa.id)?.name) store.setSettings(renameView(settings, nazwa.id, nazwa.text));
    setNazwa(null);
  };

  return (
    <div ref={zakladki} role="group" aria-label="Widoki" className="-ml-2 flex max-w-full min-w-0 flex-auto flex-wrap items-center gap-0.5">
      {views.map((v) => {
        const on = v.id === settings.active_view_id;
        return (
          <Popover key={v.id} open={nazwa?.id === v.id} onOpenChange={(o) => !o && zapiszNazwe()}>
            <PopoverAnchor asChild>
              <span className="inline-flex max-w-full min-w-0">
                <DropdownMenu open={on && menu} onOpenChange={(o) => (on ? setMenu(o) : o && onOpen({ active_view_id: v.id }))}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-haspopup={on ? "menu" : undefined}
                      aria-expanded={on ? menu : undefined}
                      data-fokus={on ? "" : undefined}
                      title={on ? "Kliknij: menu widoku" : VIEW_NAMES[v.layout]}
                      // Menu otwiera już naciśnięcie; czytnik ekranu wysyła sam klik
                      onClick={() => !on && onOpen({ active_view_id: v.id })}
                      className="inline-flex h-[30px] max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-[6px] border-0 bg-transparent px-2.5 text-[14px] leading-5 text-[#52525b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus aria-pressed:bg-black/[.06] aria-pressed:text-[#18181b] [&>svg]:flex-none [&>svg]:text-[#6b6b73] aria-pressed:[&>svg]:text-[#18181b]"
                    >
                      <PageIcon icon={v.icon} size={16} empty={<Drawing name={v.layout} size={16} />} />
                      <span className="truncate">{v.name}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    sideOffset={6}
                    className={cn(MENU_OKNO, "data-[state=closed]:animate-none!")}
                    onCloseAutoFocus={(e) => {
                      if (!poMenu.current) return;
                      e.preventDefault();
                      poMenu.current();
                      poMenu.current = null;
                    }}
                  >
                    <DropdownMenuItem className={MENU} onSelect={() => (poMenu.current = () => setNazwa({ id: v.id, text: v.name }))}>
                      <Pencil aria-hidden="true" />
                      Zmień nazwę
                    </DropdownMenuItem>
                    <DropdownMenuItem className={MENU} onSelect={() => (poMenu.current = onSettings)}>
                      <Sliders />
                      Ustawienia widoku
                    </DropdownMenuItem>
                    {views.length < MAX_VIEWS && (
                      <DropdownMenuItem className={MENU} onSelect={() => onOpen(duplicateView(settings, v.id))}>
                        <Copy aria-hidden="true" />
                        Duplikuj widok
                      </DropdownMenuItem>
                    )}
                    {views.length > 1 && (
                      <>
                        <DropdownMenuSeparator className="mx-0 my-1.5 bg-black/[.07]" />
                        <DropdownMenuItem className={cn(MENU, MENU_USUN)} onSelect={() => store.setSettings(removeView(settings, v.id), `Usunięto widok „${v.name}”, wiersze zostają`)}>
                          <Trash2 aria-hidden="true" />
                          Usuń widok
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </PopoverAnchor>
            <PopoverContent
              align="start"
              sideOffset={6}
              aria-label="Nazwa widoku"
              className="flex w-[248px] gap-1.5 rounded-[10px] border-black/[.07] p-1.5"
              onEscapeKeyDown={(e) => {
                e.preventDefault();
                setNazwa(null);
              }}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                if (document.activeElement === document.body) zakladki.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
              }}
            >
              <ViewIconButton store={store} view={v} alignOffset={-7} sideOffset={13} />
              <Input
                autoFocus
                aria-label="Nazwa widoku"
                maxLength={40}
                value={nazwa?.text ?? ""}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setNazwa({ id: v.id, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  zapiszNazwe();
                }}
                className="h-9 min-w-0 flex-1 rounded-[6px] border-black/10 px-2.5 text-[14px]"
              />
            </PopoverContent>
          </Popover>
        );
      })}
      {views.length < MAX_VIEWS && (
        <DropdownMenu open={dodaj} onOpenChange={setDodaj}>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Dodaj widok" title="Dodaj widok" className={NARZEDZIE}>
              <Plus aria-hidden="true" className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={6} className={cn(MENU_OKNO, "w-[332px] p-4")}>
            <DropdownMenuLabel className={cn(KK, "p-0 pb-3 text-[11px] leading-5 font-normal")}>Nowy widok</DropdownMenuLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {LAYOUTS.map((l) => (
                <DropdownMenuItem key={l} onSelect={() => onAdd(l)} className={cn(KAFEL, "focus:bg-black/[.03] focus:text-[#18181b] focus-visible:shadow-none data-[highlighted]:border-black/30")}>
                  <Drawing name={l} size={16} />
                  {VIEW_NAMES[l]}
                </DropdownMenuItem>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
