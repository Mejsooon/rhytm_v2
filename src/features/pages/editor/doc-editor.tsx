"use client";

import "@blocknote/core/style.css";
import "./editor.css";

import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type JSX, type Ref } from "react";
import { BlockNoteEditor, createExtension } from "@blocknote/core";
import { pl } from "@blocknote/core/locales";
import { BlockNoteViewRaw, FormattingToolbarController, SideMenuController, SuggestionMenuController } from "@blocknote/react";
import { toast } from "sonner";

import { eachBlock, IMG, type DocBlock } from "../doc-model";
import { DATABASE_FAILED } from "../page-event";
import { linkHref } from "../page-model";
import { rowImageError } from "../row-images";
import { BlockHandle } from "./block-handle";
import { BlockMenu } from "./block-menu";
import { schema, type Editor } from "./blocks";
import { cleanDoc } from "./clean-doc";
import { duplicate, insertItem, isEmptyText, openToggle, remove, turnInto } from "./commands";
import { refsToClone } from "./database-refs";
import { FormatToolbar } from "./format-toolbar";
import { BlockContext, type EditorApi, type EditorHost } from "./host";
import { isTextBlock, searchMenu } from "./menu";
import { afterSpace, HANDLE_OPTIONS, SLASH_OPTIONS, TOOLBAR_OPTIONS } from "./placement";
import { SlashMenu } from "./slash-menu";

export type { DatabaseView, EditorApi, EditorHost } from "./host";

type Props = {
  // Czytane tylko przy montowaniu
  initial: DocBlock[];
  small?: boolean;
  host: EditorHost;
  // Cały dokument po każdej zmianie
  onChange(doc: DocBlock[]): void;
  // Strzałka w górę z pierwszej linii
  onTop?(): void;
  apiRef?: Ref<EditorApi>;
  ariaLabel: string;
};

const szukaj = async (query: string) => searchMenu(query);

// Skróty wołają bieżące funkcje komponentu, a edytor żyje dłużej niż jeden render
const AKCJE = new WeakMap<object, { menu(id: string): void; duplikuj(id: string): void; naGore(): boolean }>();

function createEditor(initial: DocBlock[], ariaLabel: string): Editor {
  const doc = cleanDoc(initial);
  for (const b of eachBlock(doc)) if (b.type === "toggleListItem") openToggle(b.id, true);
  return BlockNoteEditor.create({
    schema,
    initialContent: doc as never,
    animations: false,
    trailingBlock: false,
    dictionary: { ...pl, placeholders: {}, toggle_blocks: { add_block_button: "Pusta lista. Kliknij, żeby coś dodać.", toggle_button: "Zwiń albo rozwiń" } },
    domAttributes: { editor: { role: "textbox", "aria-multiline": "true", "aria-label": ariaLabel, spellcheck: "false" } },
    dropCursor: { width: 3, color: "#3f7350" },
    sideMenu: { hoverMargin: 56 },
    disableExtensions: ["quote-block-shortcuts", "divider-block-shortcuts"],
    links: {
      isValidLink: (href) => linkHref(href) !== null && !/^[/#?]/.test(href.trim()),
      onClick: (e) => {
        const href = linkHref((e.target as Element).closest("a")?.getAttribute("href") ?? "");
        if (href) window.open(href, "_blank", "noopener,noreferrer");
      },
    },
    // Pliki zdjęć obsługuje pole edytora (niżej); zwykły tekst wchodzi linia po linii, Markdown jako bloki
    pasteHandler: ({ defaultPasteHandler }) => defaultPasteHandler({ plainTextAsMarkdown: false }),
    extensions: [
      createExtension({
        key: "strony",
        inputRules: [
          {
            find: /^>\s$/,
            replace: ({ editor: e }) => {
              openToggle(e.getTextCursorPosition().block.id);
              return { type: "toggleListItem", props: {} };
            },
          },
          { find: /^["„”“]\s$/, replace: () => ({ type: "quote", props: {} }) },
          { find: /^1\)\s$/, replace: ({ editor: e }) => (e.getTextCursorPosition().block.type === "heading" ? undefined : { type: "numberedListItem", props: {} }) },
          { find: /^```$/, replace: ({ editor: e }) => (e.getTextCursorPosition().block.type === "paragraph" ? { type: "codeBlock", props: {}, content: [] } : undefined) },
          {
            find: /^(---|—-)$/,
            replace: ({ editor: e }) => {
              const { block } = e.getTextCursorPosition();
              if (block.type !== "paragraph") return undefined;
              // Po zamianie kursor przechodzi do linii pod kreską
              queueMicrotask(() => {
                const nastepny = e.getNextBlock(block.id);
                e.setTextCursorPosition(nastepny && isTextBlock(nastepny.type) ? nastepny : e.insertBlocks([{ type: "paragraph" }], block.id, "after")[0], "start");
              });
              return { type: "divider", props: {} };
            },
          },
        ],
        keyboardShortcuts: {
          "Mod-Enter": ({ editor: e }) => {
            const { block } = e.getTextCursorPosition();
            if (block.type === "checkListItem") e.updateBlock(block.id, { props: { checked: !block.props.checked } });
            return block.type === "checkListItem";
          },
          "Mod-d": ({ editor: e }) => {
            AKCJE.get(e)?.duplikuj(e.getTextCursorPosition().block.id);
            return true;
          },
          // Menu bloku bez myszy
          "Mod-/": ({ editor: e }) => {
            AKCJE.get(e)?.menu(e.getTextCursorPosition().block.id);
            return true;
          },
          ArrowUp: ({ editor: e, event }) => !event.shiftKey && !!AKCJE.get(e)?.naGore(),
        },
      }),
    ],
  }) as unknown as Editor;
}

export function DocEditor({ initial, small, host, onChange, onTop, apiRef, ariaLabel }: Props): JSX.Element {
  const kontener = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [uploading, setUploading] = useState<ReadonlySet<string>>(new Set());
  const [focusField, setFocusField] = useState<string | null>(null);
  // Id bazy → blok, który pokazywał ją ostatnio (r. 13); także bazy założone w tej sesji
  const bazy = useRef<Map<string, string> | null>(null);

  const [editor] = useState(() => createEditor(initial, ariaLabel));

  // Host, który pamięta założone bazy, żeby nie wziąć ich za obce
  const hostZBazami = useMemo<EditorHost>(() => {
    const nasza = (id: string) => {
      bazy.current?.set(id, "");
      return id;
    };
    return { ...host, createDatabase: (v) => nasza(host.createDatabase(v)), cloneDatabase: (from) => nasza(host.cloneDatabase(from)) };
  }, [host]);

  // Robi kopie baz, które stoją w dokumencie drugi raz albo przyszły z innej strony. true = dokument się zmienił.
  const pilnujBaz = (): boolean => {
    const doc = editor.document as DocBlock[];
    const teraz = [...eachBlock(doc)].filter((b) => b.type === "database" && b.props?.ref);
    // Przy otwarciu wszystkie bazy z dokumentu są nasze; powtórzoną zachowuje pierwszy blok
    bazy.current ??= new Map(teraz.toReversed().map((b) => [String(b.props?.ref), b.id]));
    const kopie = refsToClone(doc, bazy.current);
    for (const b of teraz) if (!kopie.some((k) => k.blockId === b.id)) bazy.current.set(String(b.props?.ref), b.id);
    if (!kopie.length) return false;
    editor.transact((tr) => {
      // Poza cofaniem: Ctrl+Z ma zabrać wklejony blok, a nie przywrócić mu cudzą bazę
      tr.setMeta("addToHistory", false);
      for (const { blockId, from } of kopie) editor.updateBlock(blockId, { type: "database", props: { ref: hostZBazami.cloneDatabase(from), from: "" } });
    });
    return true;
  };
  useEffect(() => {
    if (!bazy.current) pilnujBaz();
  });

  useEffect(() => {
    const zabierz = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const bloki = [...eachBlock(editor.document as DocBlock[])].filter((b) => b.type === "database" && b.props?.ref === id);
      if (bloki.length) editor.removeBlocks(bloki.map((b) => b.id));
    };
    window.addEventListener(DATABASE_FAILED, zabierz);
    return () => window.removeEventListener(DATABASE_FAILED, zabierz);
  }, [editor]);

  const pierwszyTekst = () => {
    for (const b of eachBlock(editor.document as DocBlock[])) if (isTextBlock(b.type)) return b.id;
    return null;
  };
  // `x`, `y` w oknie → miejsce w edytorze
  const openMenu = (id: string, x: number, y: number) => {
    const k = kontener.current?.getBoundingClientRect();
    if (k) setMenu({ id, x: x - k.left, y: y - k.top + 4 });
  };
  useLayoutEffect(() => {
    AKCJE.set(editor, {
      menu: (id) => {
        const r = kontener.current?.querySelector(`[data-id="${id}"] .bn-block-content`)?.getBoundingClientRect();
        if (r) openMenu(id, r.left - 50, Math.min(r.bottom, r.top + 30));
      },
      duplikuj: (id) => duplicate(editor, hostZBazami, id),
      naGore: () => {
        const { block } = editor.getTextCursorPosition();
        const zostaje = isTextBlock(block.type)
          ? !editor.prosemirrorState.selection.empty || block.id !== pierwszyTekst() || !editor.prosemirrorView.endOfTextblock("up")
          : block.id !== editor.document[0].id;
        if (!onTop || zostaje) return false;
        onTop();
        return true;
      },
    });
  });

  // Ukryty ekran (Activity) nie odmontowuje się, a menu rysuje się w body
  useLayoutEffect(() => () => setMenu(null), []);

  const naStart = () => {
    editor.setTextCursorPosition(pierwszyTekst() ?? editor.document[0].id, "start");
    editor.focus();
  };
  const naKoniec = () => {
    const ostatni = editor.document.at(-1)!;
    const pusty = ostatni.type === "paragraph" && isEmptyText(ostatni) && !ostatni.children.length;
    editor.setTextCursorPosition(pusty ? ostatni : editor.insertBlocks([{ type: "paragraph" }], ostatni, "after")[0], "start");
    editor.focus();
  };
  const wstaw = (gdzie: string, pozycja: string) =>
    void insertItem(editor, hostZBazami, gdzie, pozycja)
      .then((id) => {
        if (pozycja === "bookmark") setFocusField(id);
        else if (id && pozycja !== "page") editor.focus();
      })
      .catch(() => {
        toast.error("Nie udało się dodać bloku. Spróbuj ponownie.", { id: "strony-blok" });
      });
  useImperativeHandle(apiRef, () => ({
    focusStart: naStart,
    add: (type) => wstaw(editor.document.at(-1)!.id, type === "todo" ? "checkListItem" : type),
  }));

  // ---------- Zdjęcia ----------

  const naEkranie = useRef(false);
  useEffect(() => {
    naEkranie.current = true;
    return () => {
      naEkranie.current = false;
    };
  }, []);
  // `nowy`: blok dodany na czas wgrywania; gdy się nie uda, znika
  const wgraj = async (blockId: string, plik: File, nowy = false) => {
    setUploading((u) => new Set(u).add(blockId));
    const path = await host.uploadImage(plik).catch(() => null);
    setUploading((u) => new Set([...u].filter((x) => x !== blockId)));
    // Panel zamknięty albo strona opuszczona w trakcie: ten edytor niczego już nie zapisze
    if (path && !naEkranie.current) host.patchBlock(blockId, { url: IMG + path, name: plik.name });
    const b = editor.getBlock(blockId);
    if (b?.type !== "image") return;
    if (path) editor.updateBlock(blockId, { type: "image", props: { url: IMG + path, name: plik.name } });
    else if (nowy && !b.props.url) editor.removeBlocks([blockId]);
  };
  const dodajZdjecia = (pliki: File[], gdzie: string, strona: "before" | "after") => {
    let obok = gdzie;
    for (const plik of pliki) {
      // Złego pliku nie wstawiamy, a komunikat pokazuje ekran
      if (rowImageError(plik)) {
        void host.uploadImage(plik).catch(() => null);
        continue;
      }
      const b = editor.getBlock(obok);
      if (!b) return;
      if (b.type === "image" && !b.props.url && obok === gdzie && !uploading.has(b.id)) {
        void wgraj(b.id, plik);
        obok = b.id;
        continue;
      }
      const id = crypto.randomUUID();
      const zdjecie = { id, type: "image" as const };
      if (isEmptyText(b) && !b.children.length) editor.replaceBlocks([b], [zdjecie]);
      else editor.insertBlocks([zdjecie], b, obok === gdzie ? strona : "after");
      if (!editor.getNextBlock(id)) editor.insertBlocks([{ type: "paragraph" }], id, "after");
      obok = id;
      void wgraj(id, plik, true);
    }
  };
  // Baza przyjmuje pliki sama (CSV)
  const wBazie = (cel: EventTarget) => cel instanceof Element && !!cel.closest('[data-content-type="database"]');
  // Blok na wysokości wskaźnika i czy wskaźnik jest w jego górnej połowie
  const blokNa = (y: number) => {
    const bloki = [...(kontener.current?.querySelectorAll<HTMLElement>(".bn-block-content") ?? [])];
    const blok = bloki.find((b) => b.getBoundingClientRect().bottom >= y) ?? bloki.at(-1);
    const r = blok?.getBoundingClientRect();
    return { id: blok?.closest("[data-id]")?.getAttribute("data-id"), r, wGorze: !!r && y < r.top + r.height / 2 };
  };
  // ProseMirror wybiera „przed” albo „za” po miejscu w tekście; u nas liczy się połowa wysokości bloku,
  // więc przenoszony blok zawsze celuje w początek albo koniec linii
  const celuj = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("blocknote/html")) return;
    const { r, wGorze } = blokNa(e.nativeEvent.clientY);
    if (!r) return;
    const clientX = wGorze ? r.left + 1 : r.right - 1;
    Object.defineProperty(e.nativeEvent, "clientX", { value: clientX, configurable: true });
    if (!wBazie(e.target)) return;
    // Blok przeciągany nad bazą: jej wiersze i kolumny nie mogą go przejąć, więc zdarzenie idzie prosto do edytora
    e.stopPropagation();
    const { type, clientY, dataTransfer } = e.nativeEvent;
    editor.prosemirrorView.dom.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientX, clientY, dataTransfer, preventDefault: () => e.preventDefault() }));
  };
  const upusc = (e: DragEvent) => {
    const pliki = [...e.dataTransfer.files];
    if (!pliki.length || wBazie(e.target)) return celuj(e);
    e.preventDefault();
    e.stopPropagation();
    const { id, wGorze } = blokNa(e.clientY);
    if (id) dodajZdjecia(pliki, id, wGorze ? "before" : "after");
  };

  const wybrany = menu && editor.getBlock(menu.id);

  return (
    <BlockContext value={{ host: hostZBazami, uploading, upload: (id, plik) => void wgraj(id, plik), focusField, openMenu }}>
      <div
        ref={kontener}
        className={`dx${small ? " sm" : ""}`}
        onDragOverCapture={celuj}
        onDropCapture={upusc}
        onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onPasteCapture={(e) => {
          const pliki = [...e.clipboardData.files];
          // Word i Excel obok tekstu dokładają jego zdjęcie; wtedy liczy się tekst
          if (!pliki.length || e.clipboardData.types.includes("text/plain") || e.target instanceof HTMLInputElement || wBazie(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
          dodajZdjecia(pliki, editor.getTextCursorPosition().block.id, "after");
        }}
      >
        {/* Zielone tło bloku z otwartym menu, bez bloków wciętych pod nim; id jest sprawdzone w cleanDoc */}
        {/* Tło zaznaczonego bloku wychodzi poza treść: 14 px wokół bazy, 5 px wokół pozostałych; zastępuje tło z editor.css */}
        {menu && (
          <style>{`.dx [data-id="${menu.id}"] .bn-block-content:not([data-id="${menu.id}"] .bn-block-group *){
            ${wybrany?.type === "database" ? "border-radius:2px;box-shadow:0 0 0 14px rgba(63,115,80,.1)" : "border-radius:3px;box-shadow:0 0 0 5px rgba(63,115,80,.1)"};
            background:rgba(63,115,80,.1)!important;&::after{content:none!important}}`}</style>
        )}
        <BlockNoteViewRaw
          editor={editor}
          theme="light"
          formattingToolbar={false}
          linkToolbar={false}
          slashMenu={false}
          sideMenu={false}
          filePanel={false}
          tableHandles={false}
          emojiPicker={false}
          comments={false}
          onChange={() => {
            if (!pilnujBaz()) onChange(editor.document as DocBlock[]);
          }}
        >
          <SuggestionMenuController
            triggerCharacter="/"
            shouldOpen={afterSpace}
            floatingUIOptions={SLASH_OPTIONS}
            suggestionMenuComponent={SlashMenu}
            getItems={szukaj}
            onItemClick={(x: ReturnType<typeof searchMenu>[number]) => wstaw(editor.getTextCursorPosition().block.id, x.id)}
          />
          <FormattingToolbarController formattingToolbar={FormatToolbar} floatingUIOptions={TOOLBAR_OPTIONS} />
          <SideMenuController sideMenu={BlockHandle} floatingUIOptions={HANDLE_OPTIONS} />
        </BlockNoteViewRaw>
        {/* Puste miejsce pod treścią stawia kursor na końcu */}
        <div className="dx-end" onMouseDown={(e) => e.preventDefault()} onClick={naKoniec} />
        {menu && wybrany && (
          <BlockMenu
            type={wybrany.type}
            props={wybrany.props}
            x={menu.x}
            y={menu.y}
            onClose={() => setMenu(null)}
            onClosed={() => editor.focus()}
            onTurn={(item) => {
              turnInto(editor, menu.id, item);
              editor.setTextCursorPosition(menu.id, "end");
            }}
            onColor={(prop, kolor) => editor.updateBlock(menu.id, { props: { [prop]: kolor } })}
            onDuplicate={() => duplicate(editor, hostZBazami, menu.id)}
            onCopyLink={() =>
              void navigator.clipboard.writeText(host.blockLink(menu.id)).then(
                () => toast("Skopiowano link do bloku"),
                () => toast.error("Nie udało się skopiować linku."),
              )
            }
            onRemove={() => remove(editor, menu.id)}
          />
        )}
      </div>
    </BlockContext>
  );
}
