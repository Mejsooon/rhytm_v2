"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { hasContent } from "../doc-model";
import { rowProps, rowTitle, type PageTree } from "../page-model";
import { PAGE_SIZE, ShowMore } from "./cards-view";
import { RowIcon, RowProps } from "./parts";

const ROW = "flex min-h-9 min-w-0 cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[14px] leading-5 text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:shadow-focus";

export function ListView({ store, tree, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; panelRowId: string | null; onOpen: (id: string) => void; onNew: () => void }) {
  const { fields, rows, settings } = store;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const rest = tree.nodes.length - limit;
  return (
    <>
      <div className="-mx-2 mt-1 flex flex-col">
        {tree.nodes.slice(0, limit).map(({ row }) => (
          <button key={row.id} type="button" data-row={row.id} data-focus="" onClick={() => onOpen(row.id)} className={cn(ROW, panelRowId === row.id && "bg-[#f1f6f2]")}>
            <RowIcon icon={row.icon} filled={hasContent(row.body)} />
            <b className="max-w-[60%] flex-none truncate font-medium">{rowTitle(row, fields)}</b>
            <span className="ml-auto flex min-w-0 items-center gap-3.5 overflow-hidden">
              <RowProps props={rowProps(row, fields, settings, rows)} />
            </span>
          </button>
        ))}
        <button type="button" onClick={onNew} className={cn(ROW, "text-[#6b6b73]")}>
          <Plus aria-hidden="true" className="size-4" />
          Nowy wiersz
        </button>
      </div>
      {rest > 0 && <ShowMore rest={rest} onClick={() => setLimit(limit + PAGE_SIZE)} />}
    </>
  );
}
