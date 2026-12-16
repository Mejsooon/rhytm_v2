"use client";

// Widok Karty (CMPageCards .gal): okładka z treści wiersza (zdjęcie, początek tekstu albo litera z kolumny Link), nazwa i właściwości
import { memo, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DatabaseStore } from "../database-store";
import { docImage, docText, hasContent, type DocBlock } from "../doc-model";
import { linkField, rowProps, rowTitle, type PageRow, type PageTree, type RowProp } from "../page-model";
import { signFiles } from "../sign-files";
import { Favicon, RowIcon, RowProps } from "./parts";

// Tyle wierszy pokazuje się od razu i po każdym „Pokaż więcej”; także na Liście i Tablicy
export const NA_RAZ = 200;

// Podpisane adresy okładek, wspólne dla wszystkich baz. Adres działa godzinę; trzymamy go krócej, żeby nie wygasł w trakcie oglądania.
const WAZNY_MS = 50 * 60 * 1000;
const adresy = new Map<string, { do: number; url: string }>();
const swiezy = (path: string) => {
  const a = adresy.get(path);
  return a && a.do > Date.now() ? a.url : undefined;
};
async function podpisz(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 200) {
    const w = await signFiles("page-images", paths.slice(i, i + 200)).catch(() => ({}));
    for (const [path, url] of Object.entries(w)) adresy.set(path, { do: Date.now() + WAZNY_MS, url });
  }
}

// `bodies`: bieżąca treść wierszy. `store` jej nie odświeża, żeby pisanie w panelu nie rysowało od nowa całej bazy.
export function CardsView({ store, tree, bodies, panelRowId, onOpen, onNew }: { store: DatabaseStore; tree: PageTree; bodies: ReadonlyMap<string, DocBlock[]>; panelRowId: string | null; onOpen: (id: string) => void; onNew: () => void }) {
  const { fields, rows, settings } = store;
  const [limit, setLimit] = useState(NA_RAZ);
  const link = linkField(fields);
  const karty = tree.nodes.slice(0, limit).map((n) => n.row);
  const reszta = tree.nodes.length - limit;
  // Pasek okładek jest, gdy choć jedna karta może mieć okładkę
  const okladki = !!link || karty.some((r) => hasContent(bodies.get(r.id) ?? r.body));

  const zdjecia = new Map(karty.map((r) => [r.id, docImage(bodies.get(r.id) ?? r.body)]));
  const sciezki = [...new Set([...zdjecia.values()].filter((p) => p !== null))].sort().join("|");
  const [, odswiez] = useState(0);
  useEffect(() => {
    const brak = sciezki.split("|").filter((p) => p && !swiezy(p));
    if (!brak.length) return;
    let aktualne = true;
    void podpisz(brak).then(() => aktualne && odswiez((n) => n + 1));
    return () => {
      aktualne = false;
    };
  }, [sciezki]);
  // Zdjęcie się nie wczytało, bo adres wygasł: jeden nowy podpis na plik
  const [ponowione, setPonowione] = useState<ReadonlySet<string>>(new Set());
  const popraw = (path: string) => {
    adresy.delete(path);
    if (ponowione.has(path)) return odswiez((n) => n + 1);
    setPonowione(new Set(ponowione).add(path));
    void podpisz([path]).then(() => odswiez((n) => n + 1));
  };

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3.5 pt-2 pb-1">
        {karty.map((row) => {
          const path = zdjecia.get(row.id) ?? null;
          const body = bodies.get(row.id) ?? row.body;
          const adres = link ? row.values[link.id] : null;
          return (
            <Karta
              key={row.id}
              row={row}
              title={rowTitle(row, fields)}
              props={rowProps(row, fields, settings, rows)}
              current={panelRowId === row.id}
              cover={!okladki ? null : { image: path ? (swiezy(path) ?? null) : null, text: path ? "" : docText(body), link: !path && typeof adres === "string" ? adres : "" }}
              onImageError={() => path && popraw(path)}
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
      {reszta > 0 && <ShowMore rest={reszta} onClick={() => setLimit(limit + NA_RAZ)} />}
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

type KartaProps = {
  row: PageRow;
  title: string;
  props: RowProp[];
  current: boolean;
  // null = baza bez okładek
  cover: { image: string | null; text: string; link: string } | null;
  onImageError: () => void;
  onOpen: (id: string) => void;
};
// Pisanie w panelu odświeża tylko kartę tego wiersza. Nowe `onOpen` samo tego nie robi: działa tak samo jak poprzednie.
const Karta = memo(
  function Karta({ row, title, props, current, cover, onImageError, onOpen }: KartaProps) {
    return (
      <article
        data-wiersz={row.id}
        onClick={() => onOpen(row.id)}
        className={cn("flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[8px] border border-black/[.07] bg-white transition-colors duration-150 hover:border-black/[.16]", current && "border-[#3f7350]/50 bg-[#f1f6f2]")}
      >
        {cover && (
          <div aria-hidden="true" className="h-28 flex-none overflow-hidden border-b border-black/[.07] bg-[#f6f5f1] text-[12px] leading-[17px] text-[#6b6b73]">
            {cover.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- podpisany adres z prywatnego magazynu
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
            <button type="button" data-fokus="" title={title} className="-my-0.5 min-w-0 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left text-[14px] leading-6 text-[#18181b] outline-none focus-visible:shadow-focus">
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
