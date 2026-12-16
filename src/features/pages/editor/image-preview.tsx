"use client";

// Zdjęcie na cały ekran (wzór: Notion): strzałki przechodzą między zdjęciami z tej samej treści, klik powiększa,
// Esc i klik obok zamykają.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, X, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";

import { eachBlock, IMG, type DocBlock } from "../doc-model";
import { saveFile } from "../view/download-csv";
import { useBlockContext, type EditorHost } from "./host";

export type PageImage = { id: string; path: string; name: string; caption: string };

// Wgrane zdjęcia z dokumentu po kolei
export function docImages(doc: DocBlock[]): PageImage[] {
  return [...eachBlock(doc)].flatMap((b) => {
    const url = String(b.props?.url ?? "");
    return b.type === "image" && url.startsWith(IMG) ? [{ id: b.id, path: url.slice(IMG.length), name: String(b.props?.name ?? ""), caption: String(b.props?.caption ?? "") }] : [];
  });
}

// Podpisany adres zdjęcia: undefined = jeszcze go nie ma, null = nie udało się go dostać
export function useImageUrl(path: string): [string | null | undefined, () => void] {
  const { host } = useBlockContext();
  // `src` pamięta, dla której ścieżki jest adres
  const [adres, setAdres] = useState<{ path: string; src: string | null } | null>(null);
  const imageUrl = useRef(host.imageUrl);
  useEffect(() => {
    imageUrl.current = host.imageUrl;
  });
  useEffect(() => {
    if (!path) return;
    let aktualne = true;
    imageUrl
      .current(path)
      .catch(() => null)
      .then((src) => aktualne && setAdres({ path, src }));
    return () => {
      aktualne = false;
    };
  }, [path]);
  return [adres?.path === path ? adres.src : undefined, () => setAdres({ path, src: null })];
}

// Pod nazwą, z którą zdjęcie wgrano. Plik idzie przez fetch, bo atrybut download nie działa na adres z innej domeny.
export async function downloadImage(host: EditorHost, { path, name }: Pick<PageImage, "path" | "name">) {
  try {
    const src = await host.imageUrl(path);
    const odp = src ? await fetch(src, { cache: "no-store" }) : null;
    if (!odp?.ok) throw new Error("Brak pliku");
    saveFile(await odp.blob(), name || `zdjecie.${path.split(".").at(-1)}`);
  } catch {
    toast.error("Nie udało się pobrać zdjęcia. Spróbuj ponownie.", { id: "strona-blad" });
  }
}

const POWIEKSZENIA = [1, 1.5, 2, 3];
const GUZIK =
  "grid size-8 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent [&_svg]:size-4";

export function ImagePreview({ images, start, onClose }: { images: PageImage[]; start: string; onClose: () => void }) {
  const { host } = useBlockContext();
  const [id, setId] = useState(start);
  const [stopien, setStopien] = useState(0);
  const [wymiary, setWymiary] = useState<{ path: string; w: number; h: number } | null>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const obraz = useRef<HTMLImageElement>(null);
  // Miejsce zdjęcia (0–1) i punkt ekranu, pod którym ma zostać po powiększeniu
  const punkt = useRef<{ rx: number; ry: number; x: number; y: number } | null>(null);

  const nr = Math.max(0, images.findIndex((z) => z.id === id));
  const zdjecie = images[nr];
  const [src, onError] = useImageUrl(zdjecie?.path ?? "");
  const gotowe = wymiary?.path === zdjecie?.path ? wymiary : null;

  useLayoutEffect(() => {
    const p = punkt.current;
    const r = obraz.current?.getBoundingClientRect();
    if (!p || !r || !tlo.current) return;
    punkt.current = null;
    tlo.current.scrollLeft += r.left + p.rx * r.width - p.x;
    tlo.current.scrollTop += r.top + p.ry * r.height - p.y;
  }, [stopien]);

  if (!zdjecie) return null;
  // Bez punktu powiększa wokół środka ekranu
  const powieksz = (na: number, x = window.innerWidth / 2, y = window.innerHeight / 2) => {
    const r = obraz.current?.getBoundingClientRect();
    if (r) punkt.current = { rx: (x - r.left) / r.width, ry: (y - r.top) / r.height, x, y };
    setStopien(na);
  };
  const przejdz = (o: number) => {
    const nastepne = images[nr + o];
    if (!nastepne) return;
    setId(nastepne.id);
    setStopien(0);
  };

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/65" />
        <Dialog.Content
          ref={tlo}
          aria-describedby={undefined}
          // Fokus na całym oknie, a nie na pierwszym przycisku: strzałki działają od razu
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            tlo.current?.focus();
          }}
          className="fixed inset-0 z-[60] flex overflow-auto outline-none"
          onClick={(e) => e.target === e.currentTarget && onClose()}
          onKeyDown={(e) => {
            const o = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!o) return;
            e.preventDefault();
            przejdz(o);
          }}
        >
          <Dialog.Title className="sr-only">{zdjecie.caption || "Podgląd zdjęcia"}</Dialog.Title>
          {src ? (
            // Klik z klawiatury zastępują przyciski lupy
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={zdjecie.id}
              ref={obraz}
              src={src}
              alt={zdjecie.caption}
              draggable={false}
              onLoad={(e) => setWymiary({ path: zdjecie.path, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={onError}
              onClick={(e) => powieksz(stopien ? 0 : 1, e.clientX, e.clientY)}
              // 100% = całe zdjęcie z marginesem 32 px, ale nie większe niż plik
              style={gotowe ? { width: `calc(min(${gotowe.w}px, 100vw - 64px, (100dvh - 64px) * ${gotowe.w / gotowe.h}) * ${POWIEKSZENIA[stopien]})`, cursor: stopien ? "zoom-out" : "zoom-in" } : { visibility: "hidden", width: 0 }}
              className="m-auto block h-auto max-w-none flex-none"
            />
          ) : (
            <p role="status" className="m-auto text-sm text-white">
              {src === null ? "Nie udało się wczytać zdjęcia" : "Wczytuję zdjęcie…"}
            </p>
          )}
          <div role="toolbar" aria-label="Podgląd zdjęcia" className="fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-[9px] bg-[#18181b]/90 p-1 text-white shadow-pop">
            {images.length > 1 && (
              <>
                <button type="button" aria-label="Poprzednie zdjęcie" title="Poprzednie · ←" disabled={nr === 0} onClick={() => przejdz(-1)} className={GUZIK}>
                  <ArrowLeft aria-hidden="true" />
                </button>
                <button type="button" aria-label="Następne zdjęcie" title="Następne · →" disabled={nr === images.length - 1} onClick={() => przejdz(1)} className={GUZIK}>
                  <ArrowRight aria-hidden="true" />
                </button>
                <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/20" />
              </>
            )}
            <button type="button" aria-label="Pomniejsz" title="Pomniejsz" disabled={!gotowe || stopien === 0} onClick={() => powieksz(stopien - 1)} className={GUZIK}>
              <ZoomOut aria-hidden="true" />
            </button>
            <span role="status" className="w-11 text-center font-mono text-[12px]">
              {POWIEKSZENIA[stopien] * 100}%
            </span>
            <button type="button" aria-label="Powiększ" title="Powiększ" disabled={!gotowe || stopien === POWIEKSZENIA.length - 1} onClick={() => powieksz(stopien + 1)} className={GUZIK}>
              <ZoomIn aria-hidden="true" />
            </button>
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/20" />
            <button type="button" aria-label="Pobierz zdjęcie" title="Pobierz" onClick={() => void downloadImage(host, zdjecie)} className={GUZIK}>
              <Download aria-hidden="true" />
            </button>
            <button type="button" aria-label="Zamknij podgląd" title="Zamknij · Esc" onClick={onClose} className={GUZIK}>
              <X aria-hidden="true" />
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
