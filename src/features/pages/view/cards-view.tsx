"use client";

import { memo, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { docImage, docText, hasContent, type DocBlock } from "../doc-model";
import { linkField, rowProps, rowTitle, type PageRow, type PageTree, type RowProp } from "../page-model";
import { signFiles } from "../sign-files";
import { Favicon, RowIcon, RowProps } from "./parts";

// So many rows show at once and after each "Pokaż więcej"; also in the list and on the board
export const PAGE_SIZE = 200;

// Signed cover addresses shared by all databases. An address works for an hour; it is kept shorter so that it does not
// expire while being viewed.
const VALID_MS = 50 * 60 * 1000;
const urls = new Map<string, { until: number; url: string }>();
const freshUrl = (path: string) => {
  const a = urls.get(path);
  return a && a.until > Date.now() ? a.url : undefined;
};
async function signPaths(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 200) {
    const result = await signFiles("page-images", paths.slice(i, i + 200)).catch(() => ({}));
    for (const [path, url] of Object.entries(result)) urls.set(path, { until: Date.now() + VALID_MS, url });
  }
}

// `bodies`: the current row bodies. `store` does not refresh them, so that typing in the panel does not redraw the
// whole database.
export function CardsView({ store, tree, bodies, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; bodies: ReadonlyMap<string, DocBlock[]>; panelRowId: string | null; onOpen: (id: string) => void; onNew: () => void }) {
  const { fields, rows, settings } = store;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const link = linkField(fields);
  const cards = tree.nodes.slice(0, limit).map((n) => n.row);
  const rest = tree.nodes.length - limit;
  // The cover strip is there when at least one card can have a cover
  const hasCovers = !!link || cards.some((r) => hasContent(bodies.get(r.id) ?? r.body));

  const images = new Map(cards.map((r) => [r.id, docImage(bodies.get(r.id) ?? r.body)]));
  const pathsKey = [...new Set([...images.values()].filter((p) => p !== null))].sort().join("|");
  const [, refresh] = useState(0);
  useEffect(() => {
    const missing = pathsKey.split("|").filter((p) => p && !freshUrl(p));
    if (!missing.length) return;
    let active = true;
    void signPaths(missing).then(() => active && refresh((n) => n + 1));
    return () => {
      active = false;
    };
  }, [pathsKey]);
  // The image did not load because its address expired: one new signature per file
  const [retried, setRetried] = useState<ReadonlySet<string>>(new Set());
  const retry = (path: string) => {
    urls.delete(path);
    if (retried.has(path)) return refresh((n) => n + 1);
    setRetried(new Set(retried).add(path));
    void signPaths([path]).then(() => refresh((n) => n + 1));
  };

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3.5 pt-2 pb-1">
        {cards.map((row) => {
          const path = images.get(row.id) ?? null;
          const body = bodies.get(row.id) ?? row.body;
          const href = link ? row.values[link.id] : null;
          return (
            <Card
              key={row.id}
              row={row}
              title={rowTitle(row, fields)}
              props={rowProps(row, fields, settings, rows)}
              current={panelRowId === row.id}
              cover={!hasCovers ? null : { image: path ? (freshUrl(path) ?? null) : null, text: path ? "" : docText(body), link: !path && typeof href === "string" ? href : "" }}
              onImageError={() => path && retry(path)}
              onOpen={onOpen}
            />
          );
        })}
        <button
          type="button"
          onClick={onNew}
          className="flex min-h-28 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-black/10 bg-transparent text-[14px] text-[#6b6b73] outline-none hover:border-black/[.16] hover:text-[#18181b] focus-visible:shadow-focus"
        >
          <Plus aria-hidden="true" className="size-4" />
          Nowy wiersz
        </button>
      </div>
      {rest > 0 && <ShowMore rest={rest} onClick={() => setLimit(limit + PAGE_SIZE)} />}
    </>
  );
}

export function ShowMore({ rest, onClick }: { rest: number; onClick: () => void }) {
  return (
    <div className="mt-3 flex justify-center">
      <Button variant="outline" size="sm" onClick={onClick}>
        Pokaż więcej ({rest})
      </Button>
    </div>
  );
}

type CardProps = {
  row: PageRow;
  title: string;
  props: RowProp[];
  current: boolean;
  // null = a database without covers
  cover: { image: string | null; text: string; link: string } | null;
  onImageError: () => void;
  onOpen: (id: string) => void;
};
// Typing in the panel refreshes only the card of that row. A new `onOpen` alone does not: it works the same as the
// previous one.
const Card = memo(
  function Card({ row, title, props, current, cover, onImageError, onOpen }: CardProps) {
    return (
      <article
        data-row={row.id}
        onClick={() => onOpen(row.id)}
        className={cn("flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[8px] border border-black/[.07] bg-white transition-colors duration-150 hover:border-black/[.16]", current && "border-[#3f7350]/50 bg-[#f1f6f2]")}
      >
        {cover && (
          <div aria-hidden="true" className="h-28 flex-none overflow-hidden border-b border-black/[.07] bg-[#f6f5f1] text-[12px] leading-[17px] text-[#6b6b73]">
            {cover.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- a signed address from the private storage
              <img src={cover.image} alt="" onError={onImageError} className="block h-full w-full object-cover" />
            ) : cover.text ? (
              <div className="line-clamp-5 px-3.5 py-3 wrap-anywhere">{cover.text}</div>
            ) : (
              cover.link && (
                <span className="grid h-full place-items-center">
                  <Favicon url={cover.link} large />
                </span>
              )
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-col items-start gap-[7px] px-3.5 pt-3 pb-3.5">
          <div className="flex max-w-full min-w-0 items-center gap-[7px]">
            {row.icon && <RowIcon icon={row.icon} filled />}
            <button type="button" data-focus="" title={title} className="-my-0.5 min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left text-[14px] leading-6 text-[#18181b] outline-none focus-visible:shadow-focus">
              {title}
            </button>
          </div>
          <RowProps props={props} />
        </div>
      </article>
    );
  },
  (a, b) => a.row === b.row && a.title === b.title && a.current === b.current && JSON.stringify([a.props, a.cover]) === JSON.stringify([b.props, b.cover]),
);
