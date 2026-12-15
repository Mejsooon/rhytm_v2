"use client";

import * as React from "react";
import { Ellipsis, Pencil, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { addView, filterChip, openView, readyFilters, removeView, renameView, topRows, updateView, viewEquals, viewHits, viewNameError } from "../page-model";
import type { PageStore } from "../use-page-store";
import { filterButtonId } from "./filter-button";

// Tyle widoków przyjmuje zapis ustawień tabeli
const MAX_WIDOKOW = 20;
const BTN = "h-8 rounded-[6px] px-3 text-[13.5px]";
const OBRYS = "border-black/10 bg-white";
const FOKUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const POZYCJA = "min-h-9 cursor-pointer rounded-[6px] px-2 text-[13.5px] focus:bg-black/[.04] [&_svg]:size-3.5!";

// Zapisane widoki i aktywne filtry (CMPageViews). Pasek pojawia się dopiero, gdy jest co pokazać.
export function ViewBar({ store }: { store: PageStore }) {
  const { fields, rows, settings, today } = store;
  const { views } = settings;
  // Pole „Nazwa widoku”: id null = nowy widok, inaczej zmiana nazwy
  const [nazwa, setNazwa] = React.useState<{ id: string | null; text: string; blad: string | null } | null>(null);
  const [menu, setMenu] = React.useState(false);
  const pasek = React.useRef<HTMLDivElement>(null);
  const pole = React.useRef<HTMLInputElement>(null);
  const bladId = React.useId();
  React.useLayoutEffect(
    () => () => {
      setNazwa(null);
      setMenu(false);
    },
    [],
  );
  const trafienia = React.useMemo(() => new Map(views.map((v) => [v.id, viewHits(v.filters, fields, rows, today)])), [views, fields, rows, today]);

  const otwarty = views.find((v) => v.id === settings.active_view_id) ?? null;
  const filtruje = readyFilters(settings.filters, fields).length > 0;
  const zmieniony = otwarty !== null && !viewEquals(otwarty, settings, fields);
  if (!views.length && !filtruje && !nazwa) return null;

  const idz = (id: string | null) => {
    setNazwa(null);
    store.setSettings(openView(settings, id));
  };
  const wpisuj = () => {
    pole.current?.focus();
    pole.current?.select();
  };
  // Pole z nazwą znika: fokus na otwarty widok albo z powrotem na „Zapisz jako widok”
  const schowajPole = () => {
    setNazwa(null);
    requestAnimationFrame(() => pasek.current?.querySelector<HTMLElement>("[aria-pressed=true], [data-nowy]")?.focus());
  };
  const zapiszNazwe = () => {
    if (!nazwa) return;
    const { id, text } = nazwa;
    const blad = viewNameError(text, views, id) ?? (id === null && views.length >= MAX_WIDOKOW ? `Strona może mieć najwyżej ${MAX_WIDOKOW} widoków.` : null);
    if (blad) return setNazwa({ ...nazwa, blad });
    if (id) store.setSettings(renameView(settings, id, text));
    else store.setSettings(addView(settings, fields, text), `Zapisano widok „${text.trim()}”`);
    schowajPole();
  };
  const plakietki = settings.filters.flatMap((c, i) => {
    const t = filterChip(c, fields);
    return t ? [{ t, i }] : [];
  });

  return (
    <div ref={pasek} className="flex min-h-[52px] flex-wrap items-center gap-2 border-b border-black/[.07] px-6 py-2 text-[13.5px]">
      {views.length > 0 && (
        <div role="group" aria-label="Zapisane widoki" className="-ml-2.5 flex flex-wrap gap-0.5">
          {[null, ...views].map((v) => {
            const on = v === otwarty;
            return (
              <span key={v?.id ?? ""} className="inline-flex max-w-full">
                <button
                  type="button"
                  aria-pressed={on}
                  data-fokus={on ? "" : undefined}
                  // „Wszystkie” czyści też filtr ustawiony bez widoku
                  onClick={() => (on && v ? undefined : idz(v?.id ?? null))}
                  className={`inline-flex h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 font-medium ${FOKUS} ${on ? "bg-black/[.06] text-[#18181b]" : "text-[#52525b] hover:bg-black/[.04]"}`}
                >
                  <span className="truncate">{v ? v.name : "Wszystkie"}</span>{" "}
                  <span className="font-mono text-[11.5px] font-normal text-[#5f5f67]">{v ? trafienia.get(v.id) : topRows(rows).length}</span>
                </button>
                {on && v && (
                  <DropdownMenu open={menu} onOpenChange={setMenu}>
                    <DropdownMenuTrigger asChild>
                      <button type="button" aria-label={`Menu widoku: ${v.name}`} className={`grid h-8 w-7 flex-none cursor-pointer place-items-center rounded-[6px] text-[#6b6b73] hover:bg-black/[.04] ${FOKUS}`}>
                        <Ellipsis aria-hidden="true" className="size-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      sideOffset={6}
                      className="w-[248px] rounded-[10px] border-black/[.07] p-1.5"
                      onCloseAutoFocus={(e) => {
                        if (!pole.current) return;
                        e.preventDefault();
                        wpisuj();
                      }}
                    >
                      <DropdownMenuItem className={POZYCJA} onSelect={() => setNazwa({ id: v.id, text: v.name, blad: null })}>
                        <Pencil aria-hidden="true" />
                        Zmień nazwę
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        className={`${POZYCJA} text-[#b42318]! [&_svg]:text-[#b42318]!`}
                        onSelect={() => {
                          setNazwa(null);
                          store.setSettings(removeView(settings, v.id), `Usunięto widok „${v.name}”, wiersze zostają`);
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                        Usuń widok
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </span>
            );
          })}
        </div>
      )}
      {views.length > 0 && plakietki.length > 0 && <span aria-hidden="true" className="h-5 w-px bg-black/10" />}
      {plakietki.map(({ t, i }) => (
        <span key={i} className="inline-flex h-7 max-w-[320px] items-center rounded-[6px] bg-[#ecf5ee] text-[13px] text-[#2f5239]">
          <button type="button" title={t} onClick={() => document.getElementById(filterButtonId(store))?.click()} className={`h-7 min-w-0 cursor-pointer truncate rounded-[6px] pr-0.5 pl-2.5 ${FOKUS}`}>
            {t}
          </button>
          <button
            type="button"
            aria-label={`Usuń filtr: ${t}`}
            onClick={() => {
              store.setSettings({ filters: settings.filters.filter((_, j) => j !== i) });
              document.getElementById(filterButtonId(store))?.focus();
            }}
            className={`grid h-7 w-[26px] flex-none cursor-pointer place-items-center rounded-[6px] ${FOKUS}`}
          >
            <X aria-hidden="true" className="size-[13px]" />
          </button>
        </span>
      ))}
      <span className="ml-auto flex items-center gap-2">
        {nazwa ? (
          <>
            {nazwa.blad && (
              <span id={bladId} role="alert" className="text-[12px] text-[#b42318]">
                {nazwa.blad}
              </span>
            )}
            <Input
              ref={pole}
              // Przy zmianie nazwy fokus oddaje dopiero zamykane menu
              autoFocus={nazwa.id === null}
              maxLength={40}
              placeholder="Nazwa widoku"
              aria-label="Nazwa widoku"
              aria-invalid={nazwa.blad !== null}
              aria-describedby={nazwa.blad ? bladId : undefined}
              value={nazwa.text}
              onChange={(e) => setNazwa({ ...nazwa, text: e.target.value, blad: null })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  zapiszNazwe();
                }
                if (e.key === "Escape") {
                  e.stopPropagation();
                  schowajPole();
                }
              }}
              className="w-[190px] rounded-[6px] border-black/10 px-2.5 placeholder:text-[#6b6b73]"
            />
            <Button variant="ghost" className={BTN} onClick={schowajPole}>
              Anuluj
            </Button>
            <Button className={BTN} onClick={zapiszNazwe}>
              Zapisz
            </Button>
          </>
        ) : (
          <>
            {otwarty && zmieniony && (
              <>
                <Button variant="ghost" className={BTN} onClick={() => idz(otwarty.id)}>
                  Cofnij zmiany
                </Button>
                <Button variant="outline" className={`${BTN} ${OBRYS}`} onClick={() => store.setSettings(updateView(settings, fields), `Zapisano zmiany w widoku „${otwarty.name}”`)}>
                  Zapisz zmiany
                </Button>
              </>
            )}
            {filtruje && (!otwarty || zmieniony) && (
              <Button data-nowy variant="outline" className={`${BTN} ${OBRYS}`} onClick={() => setNazwa({ id: null, text: "", blad: null })}>
                Zapisz jako widok
              </Button>
            )}
          </>
        )}
      </span>
    </div>
  );
}
