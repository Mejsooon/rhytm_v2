"use client";

// Widok Karty (CMPageCards .gal): kafel na wiersz główny, gdy strona ma kolumnę Link
import { useLayoutEffect, useRef, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cardOf, cellText, linkField, linkHref, type PageTree } from "../page-model";
import type { PageStore } from "../use-page-store";
import { Favicon, OptionPill } from "./parts";

// Tyle kart pokazuje się od razu i po każdym „Pokaż więcej”
export const NA_RAZ = 200;
// Nazwa wiersza na karcie i na Tablicy; fokus wraca tu po przeniesieniu
export const NAZWA = "max-w-full cursor-pointer truncate rounded-sm text-left text-[14px] leading-6 text-[#18181b] underline-offset-3 outline-none hover:underline focus-visible:shadow-focus";
export const idKarty = (rowId: string) => `karta-${rowId}`;

export function CardsView({ store, tree, onOpen, onAdd }: { store: PageStore; tree: PageTree; onOpen: (id: string) => void; onAdd: () => void }) {
  const { fields } = store;
  const [limit, setLimit] = useState(NA_RAZ);
  // Pierwsza z dołożonych kart przejmuje fokus, bo przycisk „Pokaż więcej” znika albo odjeżdża
  const fokus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (fokus.current) document.getElementById(fokus.current)?.focus({ preventScroll: true });
    fokus.current = null;
  }, [limit]);
  const link = linkField(fields);
  const reszta = tree.nodes.length - limit;

  return (
    <div className="px-6 pt-4 pb-5">
      <div className="grid grid-cols-3 gap-3">
        {tree.nodes.slice(0, limit).map(({ row }) => {
          const k = cardOf(row, fields, tree.rows);
          const href = k.url && linkHref(k.url);
          const adres = k.url && link ? cellText(k.url, link) : "Bez adresu";
          return (
            <article
              key={row.id}
              data-wiersz={row.id}
              className="flex min-w-0 animate-[rh-mnin_.3s_cubic-bezier(.16,1,.3,1)_backwards] flex-col gap-3 rounded-[8px] border border-black/[.07] bg-white p-4 transition-colors duration-150 hover:border-black/[.16]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Favicon url={k.url ?? ""} large />
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  <button type="button" data-fokus="" id={idKarty(row.id)} title={k.title} onClick={() => onOpen(row.id)} className={cn(NAZWA, "-my-0.5")}>
                    {k.title}
                  </button>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="-my-0.5 inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm font-mono text-[12px] leading-6 text-[#6b6b73] no-underline outline-none hover:text-[#18181b] focus-visible:shadow-focus"
                    >
                      <span className="truncate">{adres}</span>
                      <ExternalLink aria-hidden="true" className="size-3 flex-none" />
                    </a>
                  ) : (
                    <span className="-my-0.5 max-w-full truncate font-mono text-[12px] leading-6 text-[#6b6b73]">{adres}</span>
                  )}
                </div>
              </div>
              <p className={cn("m-0 line-clamp-2 min-h-10 text-[13.5px] leading-5 wrap-anywhere", k.note ? "text-[#3f3f46]" : "text-[#6b6b73]")}>{k.note || "Bez notatki"}</p>
              <div className="mt-auto flex min-h-[37px] min-w-0 items-center gap-2 border-t border-black/[.07] pt-3">
                {k.tag && <OptionPill option={k.tag} />}
                {k.price !== null && <span className="font-mono text-[12px] whitespace-nowrap text-[#6b6b73]">{k.price}</span>}
                {k.rating && (
                  <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[12px] whitespace-nowrap text-[#18181b]">
                    <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#d0882a]" />
                    {k.rating}
                  </span>
                )}
              </div>
            </article>
          );
        })}
        {!store.readOnly && (
          <button
            type="button"
            onClick={onAdd}
            className="flex min-h-[150px] min-w-0 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-dashed border-black/10 bg-[#fcfcfb] text-[14px] text-[#6b6b73] transition-colors duration-150 outline-none hover:border-black/[.16] hover:text-[#18181b] focus-visible:shadow-focus"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Dodaj wiersz
          </button>
        )}
      </div>
      {reszta > 0 && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fokus.current = idKarty(tree.nodes[limit].row.id);
              setLimit(limit + NA_RAZ);
            }}
          >
            Pokaż więcej ({reszta})
          </Button>
        </div>
      )}
    </div>
  );
}
