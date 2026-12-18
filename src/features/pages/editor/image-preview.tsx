"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, X, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";

import { eachBlock, IMG, type DocBlock } from "../doc-model";
import { saveFile } from "../view/download-csv";
import { useBlockContext, type EditorHost } from "./host";

export type PageImage = { id: string; path: string; name: string; caption: string };

export function docImages(doc: DocBlock[]): PageImage[] {
  return [...eachBlock(doc)].flatMap((b) => {
    const url = String(b.props?.url ?? "");
    return b.type === "image" && url.startsWith(IMG) ? [{ id: b.id, path: url.slice(IMG.length), name: String(b.props?.name ?? ""), caption: String(b.props?.caption ?? "") }] : [];
  });
}

// undefined = not there yet, null = it could not be obtained
export function useImageUrl(path: string): [string | null | undefined, () => void] {
  const { host } = useBlockContext();
  // `src` remembers which path it belongs to
  const [signed, setSigned] = useState<{ path: string; src: string | null } | null>(null);
  const imageUrl = useRef(host.imageUrl);
  useEffect(() => {
    imageUrl.current = host.imageUrl;
  });
  useEffect(() => {
    if (!path) return;
    let active = true;
    imageUrl
      .current(path)
      .catch(() => null)
      .then((src) => active && setSigned({ path, src }));
    return () => {
      active = false;
    };
  }, [path]);
  return [signed?.path === path ? signed.src : undefined, () => setSigned({ path, src: null })];
}

// Goes through fetch, because the download attribute does not work for an address on another domain
export async function downloadImage(host: EditorHost, { path, name }: Pick<PageImage, "path" | "name">) {
  try {
    const src = await host.imageUrl(path);
    const response = src ? await fetch(src, { cache: "no-store" }) : null;
    if (!response?.ok) throw new Error("Brak pliku");
    saveFile(await response.blob(), name || `zdjecie.${path.split(".").at(-1)}`);
  } catch {
    toast.error("Nie udało się pobrać zdjęcia. Spróbuj ponownie.", { id: "page-error" });
  }
}

const ZOOM_LEVELS = [1, 1.5, 2, 3];
const BUTTON =
  "grid size-8 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent p-0 text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent [&_svg]:size-4";

export function ImagePreview({ images, start, onClose }: { images: PageImage[]; start: string; onClose: () => void }) {
  const { host } = useBlockContext();
  const [id, setId] = useState(start);
  const [zoomStep, setZoomStep] = useState(0);
  const [size, setSize] = useState<{ path: string; w: number; h: number } | null>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  // A place in the image (0–1) and the screen point it should stay under after zooming
  const focalPoint = useRef<{ rx: number; ry: number; x: number; y: number } | null>(null);

  const index = Math.max(0, images.findIndex((x) => x.id === id));
  const image = images[index];
  const [src, onError] = useImageUrl(image?.path ?? "");
  const loaded = size?.path === image?.path ? size : null;

  useLayoutEffect(() => {
    const p = focalPoint.current;
    const r = imageRef.current?.getBoundingClientRect();
    if (!p || !r || !backdrop.current) return;
    focalPoint.current = null;
    backdrop.current.scrollLeft += r.left + p.rx * r.width - p.x;
    backdrop.current.scrollTop += r.top + p.ry * r.height - p.y;
  }, [zoomStep]);

  if (!image) return null;
  const zoomTo = (step: number, x = window.innerWidth / 2, y = window.innerHeight / 2) => {
    const r = imageRef.current?.getBoundingClientRect();
    if (r) focalPoint.current = { rx: (x - r.left) / r.width, ry: (y - r.top) / r.height, x, y };
    setZoomStep(step);
  };
  const goTo = (o: number) => {
    const following = images[index + o];
    if (!following) return;
    setId(following.id);
    setZoomStep(0);
  };

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/65" />
        <Dialog.Content
          ref={backdrop}
          aria-describedby={undefined}
          // Focus on the whole dialog instead of the first button: the arrows work at once
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            backdrop.current?.focus();
          }}
          className="fixed inset-0 z-[60] flex overflow-auto outline-none"
          onClick={(e) => e.target === e.currentTarget && onClose()}
          onKeyDown={(e) => {
            const o = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!o) return;
            e.preventDefault();
            goTo(o);
          }}
        >
          <Dialog.Title className="sr-only">{image.caption || "Podgląd zdjęcia"}</Dialog.Title>
          {src ? (
            // For the keyboard the zoom buttons replace the click
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={image.id}
              ref={imageRef}
              src={src}
              alt={image.caption}
              draggable={false}
              onLoad={(e) => setSize({ path: image.path, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={onError}
              onClick={(e) => zoomTo(zoomStep ? 0 : 1, e.clientX, e.clientY)}
              // 100% = the whole image with a 32 px margin, but not larger than the file
              style={loaded ? { width: `calc(min(${loaded.w}px, 100vw - 64px, (100dvh - 64px) * ${loaded.w / loaded.h}) * ${ZOOM_LEVELS[zoomStep]})`, cursor: zoomStep ? "zoom-out" : "zoom-in" } : { visibility: "hidden", width: 0 }}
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
                <button type="button" aria-label="Poprzednie zdjęcie" title="Poprzednie · ←" disabled={index === 0} onClick={() => goTo(-1)} className={BUTTON}>
                  <ArrowLeft aria-hidden="true" />
                </button>
                <button type="button" aria-label="Następne zdjęcie" title="Następne · →" disabled={index === images.length - 1} onClick={() => goTo(1)} className={BUTTON}>
                  <ArrowRight aria-hidden="true" />
                </button>
                <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/20" />
              </>
            )}
            <button type="button" aria-label="Pomniejsz" title="Pomniejsz" disabled={!loaded || zoomStep === 0} onClick={() => zoomTo(zoomStep - 1)} className={BUTTON}>
              <ZoomOut aria-hidden="true" />
            </button>
            <span role="status" className="w-11 text-center font-mono text-[12px]">
              {ZOOM_LEVELS[zoomStep] * 100}%
            </span>
            <button type="button" aria-label="Powiększ" title="Powiększ" disabled={!loaded || zoomStep === ZOOM_LEVELS.length - 1} onClick={() => zoomTo(zoomStep + 1)} className={BUTTON}>
              <ZoomIn aria-hidden="true" />
            </button>
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/20" />
            <button type="button" aria-label="Pobierz zdjęcie" title="Pobierz" onClick={() => void downloadImage(host, image)} className={BUTTON}>
              <Download aria-hidden="true" />
            </button>
            <button type="button" aria-label="Zamknij podgląd" title="Zamknij · Esc" onClick={onClose} className={BUTTON}>
              <X aria-hidden="true" />
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
