"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Copy, Ellipsis, FileText, FoldHorizontal, Image as ImageIcon, Link2, ListTodo, Smile, Star, Table, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { deletePage, restorePage } from "../actions";
import { duplicatePage } from "../doc-actions";
import { isBlank } from "../doc-model";
import type { EditorApi } from "../editor/doc-editor";
import { IconPicker } from "../icon-picker";
import type { LoadedPage } from "../load-page";
import { SAVE_ERROR } from "../messages";
import { PageProvider, useDoc, usePageContext, type OpenRow } from "../page-context";
import { PageIcon } from "../page-icon";
import { formatIcon, parseIcon } from "../icons";
import { RowPanel } from "./row-panel";
import { useBlockAnchor, useEditorHost } from "./use-editor-host";

// The editor touches the browser already when created
const DocEditor = dynamic(() => import("../editor/doc-editor").then((m) => m.DocEditor), { ssr: false, loading: () => <div className="min-h-40" aria-busy="true" /> });

export const COVERS = [
  "linear-gradient(120deg,#2f5239,#6f9a7c)",
  "linear-gradient(120deg,#f3a06f,#f6d9b8)",
  "linear-gradient(120deg,#2643a8,#8fa4e8)",
  "linear-gradient(120deg,#e8e4da,#cfc8b8)",
  "linear-gradient(120deg,#5b3b8c,#c0a3e0)",
];
const ADD_BUTTON =
  "inline-flex h-[30px] cursor-pointer items-center gap-[7px] rounded-[6px] px-2 text-[13.5px] text-[#6b6b73] outline-none hover:bg-black/[.04] hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-[#3f7350]";
const START_BUTTON =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] border border-black/10 bg-white px-3.5 text-sm text-[#3f3f46] outline-none hover:bg-[#fafaf8] hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-[#3f7350]";
const COVER_BUTTON = "h-[30px] cursor-pointer bg-white/95 px-3 text-[13px] text-[#3f3f46] outline-none hover:bg-white hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3f7350]";

// open: the row from `?wiersz=` with the path to it; fresh: a page created a moment ago, the cursor goes to the title
export function PageScreen({ data, open, fresh }: { data: LoadedPage; open: OpenRow[]; fresh: boolean }) {
  return (
    <PageProvider key={data.page.id} data={data}>
      <PageContent data={data} open={open} fresh={fresh} />
      <RowPanel />
    </PageProvider>
  );
}

function PageContent({ data, open, fresh }: { data: LoadedPage; open: OpenRow[]; fresh: boolean }) {
  const router = useRouter();
  const ctx = usePageContext();
  const { page, doc, start, status } = useDoc();
  const host = useEditorHost({ rowId: null });
  const editor = useRef<EditorApi>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useBlockAnchor(content);
  const [menu, setMenu] = useState(false);
  const [pickingIcon, setPickingIcon] = useState(false);
  // cacheComponents keeps a left screen in <Activity>, so popovers are closed on leaving
  useLayoutEffect(
    () => () => {
      setMenu(false);
      setPickingIcon(false);
    },
    [],
  );

  // Entry from an address works once per server response; then the address returns to the plain one, so that a refresh
  // does not repeat it
  const handled = useRef<LoadedPage | null>(null);
  const openFromAddress = useEffectEvent(() => {
    if (handled.current === data) return;
    handled.current = data;
    if (!window.location.search) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    if (fresh) title.current?.focus();
    if (open.length) void ctx.openPath(open);
  });
  useEffect(() => {
    // After the strict mode cleanup that runs right after entering
    const t = setTimeout(openFromAddress);
    return () => clearTimeout(t);
  }, [data]);

  const name = page.title || "Nowa strona";
  const isEmptyPage = isBlank(doc);
  const { setPage } = ctx.doc;

  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/strony/${page.id}`);
    toast("Skopiowano link do strony", { id: "strona" });
  }
  async function duplicate() {
    await ctx.saveAll();
    const result = await duplicatePage(page.id).catch(() => null);
    if (result?.ok) router.push(`/strony/${result.id}`);
    else if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR, { id: "page-error" });
  }
  async function remove() {
    await ctx.saveAll();
    const result = await deletePage(page.id).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR, { id: "page-error" });
      return;
    }
    const { id } = page;
    router.push(page.parent ? `/strony/${page.parent.id}` : "/dzis");
    toast(`„${name}” jest w Koszu`, {
      id: "strona",
      action: {
        label: "Cofnij",
        onClick: () =>
          void restorePage(id)
            .catch(() => null)
            .then((p) => {
              if (p?.ok) router.push(`/strony/${id}`);
              else if (!showLimit(p)) toast.error(p?.message ?? SAVE_ERROR, { id: "page-error" });
            }),
      },
    });
  }

  const icon = parseIcon(page.icon, page.color);
  const iconPopover = (button: ReactNode) => (
    <Popover open={pickingIcon} onOpenChange={setPickingIcon}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} aria-label="Ikona strony" className="w-auto border-0 bg-transparent p-0 shadow-none">
        <IconPicker
          value={icon ? formatIcon(icon) : ""}
          onPick={(icon, options) => {
            setPage({ icon });
            if (!options?.keepOpen) setPickingIcon(false);
          }}
          onClose={() => setPickingIcon(false)}
        />
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="flex min-h-full min-w-0 flex-col bg-white">
      <ModuleHeader
        title={name}
        webParent={page.parent ? page.parent.title || "Nowa strona" : "Strony"}
        webParentHref={page.parent ? `/strony/${page.parent.id}${page.rowId ? `?wiersz=${page.rowId}` : ""}` : undefined}
        webAction={
          <>
            <span role="status" className={cn("text-xs", status === "error" ? "text-[#b42318]" : "text-[#6b6b73]")}>
              {status === "saved" ? "Zapisano" : status === "saving" ? "Zapisuję…" : "Nie zapisano"}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-pressed={page.favorite}
              aria-label={page.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
              title={page.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
              onClick={() => ctx.doc.setFavorite(!page.favorite)}
            >
              <Star aria-hidden="true" fill={page.favorite ? "currentColor" : "none"} />
            </Button>
            <DropdownMenu open={menu} onOpenChange={setMenu}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Menu strony" title="Menu strony">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => void copyLink()}>
                  <Link2 aria-hidden="true" />
                  Kopiuj link
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void duplicate()}>
                  <Copy aria-hidden="true" />
                  Duplikuj
                </DropdownMenuItem>
                <DropdownMenuItem role="menuitemcheckbox" aria-checked={page.narrow} onSelect={() => setPage({ narrow: !page.narrow })}>
                  <FoldHorizontal aria-hidden="true" />
                  Wąska kolumna
                  <span aria-hidden="true" className={cn("ml-auto flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors", page.narrow ? "justify-end bg-[#3f7350]" : "bg-[#d4d4d8]")}>
                    <i className="size-3.5 rounded-full bg-white" />
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
                  <Trash2 aria-hidden="true" />
                  Przenieś do Kosza
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {page.cover !== null && (
        <div className="group/cover relative h-[184px] flex-none" style={{ background: COVERS[page.cover - 1] }}>
          <span className="absolute right-6 bottom-3.5 flex gap-px overflow-hidden rounded-[7px] opacity-0 transition-opacity group-focus-within/cover:opacity-100 group-hover/cover:opacity-100 motion-reduce:transition-none">
            <button type="button" className={COVER_BUTTON} onClick={() => setPage({ cover: ((page.cover ?? 0) % COVERS.length) + 1 })}>
              Zmień okładkę
            </button>
            <button type="button" className={COVER_BUTTON} onClick={() => setPage({ cover: null })}>
              Usuń
            </button>
          </span>
        </div>
      )}

      <div ref={content} className={cn("w-full min-w-0 flex-1 py-10 pr-12 pl-[84px]", page.narrow && "mx-auto max-w-[852px]")}>
        <div className="group/header relative mb-3.5">
          {icon &&
            iconPopover(
              <button
                type="button"
                aria-label="Zmień ikonę strony"
                title="Zmień ikonę"
                className={cn(
                  "-ml-1.5 mb-1 grid size-[76px] cursor-pointer place-items-center rounded-[10px] outline-none hover:bg-black/[.04] focus-visible:ring-2 focus-visible:ring-[#3f7350]",
                  page.cover !== null && "-mt-[78px]",
                )}
              >
                <PageIcon icon={page.icon} pageColor={page.color} size={60} />
              </button>,
            )}
          <div
            className={cn(
              "-ml-2 flex min-h-[30px] gap-1 opacity-0 transition-opacity group-focus-within/header:opacity-100 group-hover/header:opacity-100 motion-reduce:transition-none",
              ((isEmptyPage && !icon && page.cover === null) || pickingIcon) && "opacity-100",
            )}
          >
            {!icon &&
              iconPopover(
                <button type="button" className={ADD_BUTTON}>
                  <Smile aria-hidden="true" className="size-3.5" />
                  Dodaj ikonę
                </button>,
              )}
            {page.cover === null && (
              <button type="button" className={ADD_BUTTON} onClick={() => setPage({ cover: 1 })}>
                <ImageIcon aria-hidden="true" className="size-3.5" />
                Dodaj okładkę
              </button>
            )}
          </div>
          <textarea
            ref={title}
            rows={1}
            value={page.title}
            maxLength={200}
            placeholder="Nowa strona"
            aria-label="Tytuł strony"
            onChange={(e) => setPage({ title: e.target.value.replace(/\n/g, "") })}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== "Enter" && !(e.key === "ArrowDown" && e.currentTarget.selectionEnd === e.currentTarget.value.length))) return;
              e.preventDefault();
              editor.current?.focusStart();
            }}
            className="field-sizing-content block w-full resize-none overflow-hidden bg-transparent p-0 font-[family-name:var(--font-dm-sans)] text-[42px] leading-[52px] font-semibold tracking-[-.03em] text-[#18181b] outline-none placeholder:text-[#737373]"
          />
        </div>

        <DocEditor
          key={start.revision}
          apiRef={editor}
          initial={start.doc}
          host={host}
          ariaLabel="Treść strony"
          onChange={ctx.doc.setDoc}
          onTop={() => {
            title.current?.focus();
            title.current?.setSelectionRange(page.title.length, page.title.length);
          }}
        />

        {isEmptyPage && (
          <div className="mt-[120px] flex flex-col gap-2.5">
            <span className="kk-12 text-[#6b6b73]">Zacznij od</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={START_BUTTON} onClick={() => editor.current?.add("database")}>
                <Table aria-hidden="true" className="size-4" />
                Baza danych
              </button>
              <button type="button" className={START_BUTTON} onClick={() => editor.current?.add("todo")}>
                <ListTodo aria-hidden="true" className="size-4" />
                Lista zadań
              </button>
              <button type="button" className={START_BUTTON} onClick={() => editor.current?.add("page")}>
                <FileText aria-hidden="true" className="size-4" />
                Podstrona
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
