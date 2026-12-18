"use client";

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

// Signed image addresses are valid for an hour; they are kept shorter so that they do not expire while being viewed
const VALID_MS = 50 * 60 * 1000;
const urls = new Map<string, { until: number; url: Promise<string | null> }>();
export function imageUrl(path: string): Promise<string | null> {
  const cached = urls.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  const url = signFiles("page-images", [path])
    .then(
      (signed) => signed[path] ?? null,
      () => null,
    )
    .then((u) => {
      // Signing failed: the next request tries again
      if (!u) urls.delete(path);
      return u;
    });
  urls.set(path, { until: Date.now() + VALID_MS, url });
  return url;
}

// A link to a block (#<id>): the editor is created a moment after the screen, so this waits for the block to appear.
// The anchor works once.
export function useBlockAnchor(area: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!active || !id) return;
    let attempts = 0;
    const timer = setInterval(() => {
      const block = area.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (block) {
        block.scrollIntoView({ block: "center" });
        window.history.replaceState(null, "", window.location.pathname);
      }
      if (block || ++attempts > 50) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [area, active]);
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
      // This context does not know a subpage created a moment ago, so an unknown one counts as a page without a title
      openPage: (id) => router.push(`/strony/${id}${ctx.subpage(id)?.title ? "" : "?nowa=1"}`),
      pageInfo: (id) => ctx.subpage(id),
      patchBlock: (blockId, props) => ctx.patchBlock({ rowId }, blockId, props),
      blockLink: (blockId) => `${window.location.origin}/strony/${ctx.pageId}${rowId ? `?wiersz=${rowId}` : ""}#${blockId}`,
      imageUrl,
      async uploadImage(file) {
        const result = await uploadRowImage(file);
        if (result.ok) return result.path;
        toast.error(result.message, { id: "page-error" });
        return null;
      },
      async linkTitle(url) {
        const result = await fetchLinkTitles([url]).catch(() => null);
        return (result?.ok && result.titles[0]) || null;
      },
      renderIcon: (icon, size) => <PageIcon icon={icon} size={size} />,
      renderIconPicker: (props) => <IconPicker {...props} />,
    }),
    [ctx, router, rowId],
  );
}
