"use client";

// Łączy edytor z ekranem strony: bazy danych, podstrony, zdjęcia i ikony. `place`: treść strony albo otwartego wiersza.
import { useEffect, useMemo, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { fetchLinkTitles } from "../actions";
import type { EditorHost } from "../editor/doc-editor";
import { IconPicker } from "../icon-picker";
import { usePageContext, type Place } from "../page-context";
import { PageIcon } from "../page-icon";
import { uploadRowImage } from "../row-images";
import { signFiles } from "../sign-files";
import { DatabaseView } from "./database-view";

// Podpisane adresy zdjęć są ważne godzinę; trzymamy je krócej, żeby nie wygasły w trakcie oglądania
const WAZNE_MS = 50 * 60 * 1000;
const adresy = new Map<string, { do: number; url: Promise<string | null> }>();
export function imageUrl(path: string): Promise<string | null> {
  const znany = adresy.get(path);
  if (znany && znany.do > Date.now()) return znany.url;
  const url = signFiles("page-images", [path])
    .then(
      (w) => w[path] ?? null,
      () => null,
    )
    .then((u) => {
      // Nieudane podpisanie: następne pytanie próbuje jeszcze raz
      if (!u) adresy.delete(path);
      return u;
    });
  adresy.set(path, { do: Date.now() + WAZNE_MS, url });
  return url;
}

// Link do bloku (#<id>): edytor zakłada się chwilę po ekranie, więc czekamy, aż blok się pojawi. Kotwica działa raz.
export function useBlockAnchor(obszar: RefObject<HTMLElement | null>, aktywny = true) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!aktywny || !id) return;
    let proby = 0;
    const zegar = setInterval(() => {
      const blok = obszar.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (blok) {
        blok.scrollIntoView({ block: "center" });
        window.history.replaceState(null, "", window.location.pathname);
      }
      if (blok || ++proby > 50) clearInterval(zegar);
    }, 100);
    return () => clearInterval(zegar);
  }, [obszar, aktywny]);
}

export function useEditorHost(place: Place): EditorHost {
  const ctx = usePageContext();
  const router = useRouter();
  const { rowId } = place;
  return useMemo(
    (): EditorHost => ({
      renderDatabase: ({ refId }) => <DatabaseView id={refId} />,
      createDatabase: (view) => ctx.newDatabase({ rowId }, view),
      cloneDatabase: (from) => ctx.copyDatabase({ rowId }, from),
      createSubpage: () => ctx.newSubpage({ rowId }),
      // Założonej przed chwilą podstrony ten kontekst jeszcze nie zna, więc nieznana liczy się jak strona bez tytułu
      openPage: (id) => router.push(`/strony/${id}${ctx.subpage(id)?.title ? "" : "?nowa=1"}`),
      pageInfo: (id) => ctx.subpage(id),
      patchBlock: (blockId, props) => ctx.patchBlock({ rowId }, blockId, props),
      blockLink: (blockId) => `${window.location.origin}/strony/${ctx.pageId}${rowId ? `?wiersz=${rowId}` : ""}#${blockId}`,
      imageUrl,
      async uploadImage(file) {
        const w = await uploadRowImage(file);
        if (w.ok) return w.path;
        toast.error(w.message, { id: "strona-blad" });
        return null;
      },
      async linkTitle(url) {
        const w = await fetchLinkTitles([url]).catch(() => null);
        return (w?.ok && w.titles[0]) || null;
      },
      renderIcon: (icon, size) => <PageIcon icon={icon} size={size} />,
      renderIconPicker: (props) => <IconPicker {...props} />,
    }),
    [ctx, router, rowId],
  );
}
