"use client";

// Menu „⋯” obok szukania: eksport i import CSV
import { useLayoutEffect, useState } from "react";
import { Download, Ellipsis, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { exportCsv, rowsLabel, type PageTree } from "../page-model";
import type { PageStore } from "../use-page-store";

const POZYCJA = "cursor-pointer items-start gap-2 rounded-[6px] px-2 py-1.5 text-[13.5px] leading-5 text-[#18181b] focus:bg-black/[.04] focus:text-[#18181b]";

export function PageActions({ store, tree, onImport }: { store: PageStore; tree: PageTree; onImport: () => void }) {
  const [otwarte, setOtwarte] = useState(false);
  useLayoutEffect(() => () => setOtwarte(false), []);

  function eksportuj() {
    const { name, text, count } = exportCsv(store.page.title, store.fields, store.rows, tree.narrowed ? tree.order : null);
    const adres = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = adres;
    link.download = name;
    link.click();
    URL.revokeObjectURL(adres);
    toast(`Pobrano ${name} · ${rowsLabel(count)}`);
  }

  return (
    <DropdownMenu open={otwarte} onOpenChange={setOtwarte}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Menu strony" title="Eksport i import" className="rounded-[6px] border-black/10 bg-white hover:bg-[#f6f6f6]">
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-[248px] rounded-[10px] border-black/[.07] p-1.5 shadow-lg motion-reduce:animate-none!">
        <DropdownMenuItem className={POZYCJA} onSelect={eksportuj}>
          <Download aria-hidden="true" className="mt-[3px] size-3.5 text-[#6b6b73]" />
          <span className="flex min-w-0 flex-col">
            Eksportuj CSV
            <small className="text-xs leading-4 text-[#6b6b73]">{tree.narrowed ? `Tylko widoczne, ${rowsLabel(tree.order.length)}` : `Cała tabela, ${rowsLabel(store.rows.length)}`}</small>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem className={POZYCJA} disabled={store.readOnly} onSelect={onImport}>
          <Upload aria-hidden="true" className="mt-[3px] size-3.5 text-[#6b6b73]" />
          <span className="flex min-w-0 flex-col">
            Importuj z CSV…
            <small className="text-xs leading-4 text-[#6b6b73]">Dodaje wiersze do tej tabeli</small>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
