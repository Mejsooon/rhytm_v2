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
import { blocksLabel, duplicate, insertItem, isEmptyText, openToggle, remove, setColor, turnInto } from "./commands";
import { refsToClone } from "./database-refs";
import { FormatToolbar } from "./format-toolbar";
import { BlockContext, type EditorApi, type EditorHost } from "./host";
import { isTextBlock, searchMenu } from "./menu";
import { afterSpace, HANDLE_OPTIONS, SLASH_OPTIONS, TOOLBAR_OPTIONS } from "./placement";
import { SlashMenu } from "./slash-menu";
import { useBlockSelection } from "./use-block-selection";

export type { DatabaseView, EditorApi, EditorHost } from "./host";

type Props = {
  // Read only when mounting
  initial: DocBlock[];
  small?: boolean;
  host: EditorHost;
  onChange(doc: DocBlock[]): void;
  // Arrow up from the first line
  onTop?(): void;
  apiRef?: Ref<EditorApi>;
  ariaLabel: string;
};

const search = async (query: string) => searchMenu(query);

// Shortcuts call the current functions of the component, while the editor outlives a single render
const ACTIONS = new WeakMap<object, { menu(id: string): void; duplicate(id: string): void; leaveTop(): boolean }>();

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
    // The editor container handles image files (below); plain text is pasted line by line, Markdown as blocks
    pasteHandler: ({ defaultPasteHandler }) => defaultPasteHandler({ plainTextAsMarkdown: false }),
    extensions: [
      createExtension({
        key: "pages",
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
              // After the conversion the cursor moves to the line below the divider
              queueMicrotask(() => {
                const next = e.getNextBlock(block.id);
                e.setTextCursorPosition(next && isTextBlock(next.type) ? next : e.insertBlocks([{ type: "paragraph" }], block.id, "after")[0], "start");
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
            ACTIONS.get(e)?.duplicate(e.getTextCursorPosition().block.id);
            return true;
          },
          "Mod-/": ({ editor: e }) => {
            ACTIONS.get(e)?.menu(e.getTextCursorPosition().block.id);
            return true;
          },
          ArrowUp: ({ editor: e, event }) => !event.shiftKey && !!ACTIONS.get(e)?.leaveTop(),
        },
      }),
    ],
  }) as unknown as Editor;
}

export function DocEditor({ initial, small, host, onChange, onTop, apiRef, ariaLabel }: Props): JSX.Element {
  const container = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; several: boolean } | null>(null);
  const [uploading, setUploading] = useState<ReadonlySet<string>>(new Set());
  const [focusField, setFocusField] = useState<string | null>(null);
  // Database id → the block that showed it last; includes databases created in this session
  const databaseOwners = useRef<Map<string, string> | null>(null);

  const [editor] = useState(() => createEditor(initial, ariaLabel));

  // A host that remembers created databases, so they are not taken for foreign ones
  const hostWithDatabases = useMemo<EditorHost>(() => {
    const register = (id: string) => {
      databaseOwners.current?.set(id, "");
      return id;
    };
    return { ...host, createDatabase: (v) => register(host.createDatabase(v)), cloneDatabase: (from) => register(host.cloneDatabase(from)) };
  }, [host]);

  const moveLine = useRef<HTMLDivElement>(null);
  const selection = useBlockSelection(container, moveLine, editor, hostWithDatabases);

  // Copies databases that stand in the document twice or came from another page. true = the document changed.
  const keepDatabasesUnique = (): boolean => {
    const doc = editor.document as DocBlock[];
    const current = [...eachBlock(doc)].filter((b) => b.type === "database" && b.props?.ref);
    // On opening all databases in the document are ours; a repeated one stays with its first block
    databaseOwners.current ??= new Map(current.toReversed().map((b) => [String(b.props?.ref), b.id]));
    const clones = refsToClone(doc, databaseOwners.current);
    for (const b of current) if (!clones.some((k) => k.blockId === b.id)) databaseOwners.current.set(String(b.props?.ref), b.id);
    if (!clones.length) return false;
    editor.transact((tr) => {
      // Outside undo: Ctrl+Z should remove the pasted block instead of giving it the foreign database back
      tr.setMeta("addToHistory", false);
      for (const { blockId, from } of clones) editor.updateBlock(blockId, { type: "database", props: { ref: hostWithDatabases.cloneDatabase(from), from: "" } });
    });
    return true;
  };
  useEffect(() => {
    if (!databaseOwners.current) keepDatabasesUnique();
  });

  useEffect(() => {
    const removeFailedDatabase = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const blocks = [...eachBlock(editor.document as DocBlock[])].filter((b) => b.type === "database" && b.props?.ref === id);
      if (blocks.length) editor.removeBlocks(blocks.map((b) => b.id));
    };
    window.addEventListener(DATABASE_FAILED, removeFailedDatabase);
    return () => window.removeEventListener(DATABASE_FAILED, removeFailedDatabase);
  }, [editor]);

  const firstTextBlock = () => {
    for (const b of eachBlock(editor.document as DocBlock[])) if (isTextBlock(b.type)) return b.id;
    return null;
  };
  // `x`, `y` in the window → a place in the editor
  const openMenu = (id: string, x: number, y: number) => {
    const box = container.current?.getBoundingClientRect();
    if (box) setMenu({ id, x: x - box.left, y: y - box.top + 4, several: selection.includes(id) });
  };
  useLayoutEffect(() => {
    ACTIONS.set(editor, {
      menu: (id) => {
        const r = container.current?.querySelector(`[data-id="${CSS.escape(id)}"] .bn-block-content`)?.getBoundingClientRect();
        if (r) openMenu(id, r.left - 50, Math.min(r.bottom, r.top + 30));
      },
      duplicate: (id) => void duplicate(editor, hostWithDatabases, [id]),
      leaveTop: () => {
        const { block } = editor.getTextCursorPosition();
        const staysInEditor = isTextBlock(block.type)
          ? !editor.prosemirrorState.selection.empty || block.id !== firstTextBlock() || !editor.prosemirrorView.endOfTextblock("up")
          : block.id !== editor.document[0].id;
        if (!onTop || staysInEditor) return false;
        onTop();
        return true;
      },
    });
  });

  // A hidden screen (Activity) does not unmount, and the menu renders in body
  useLayoutEffect(() => () => setMenu(null), []);

  const focusStart = () => {
    editor.setTextCursorPosition(firstTextBlock() ?? editor.document[0].id, "start");
    editor.focus();
  };
  const focusEnd = () => {
    const last = editor.document.at(-1)!;
    const empty = last.type === "paragraph" && isEmptyText(last) && !last.children.length;
    editor.setTextCursorPosition(empty ? last : editor.insertBlocks([{ type: "paragraph" }], last, "after")[0], "start");
    editor.focus();
  };
  const insertNear = (at: string, item: string) =>
    void insertItem(editor, hostWithDatabases, at, item)
      .then((id) => {
        if (item === "bookmark") setFocusField(id);
        else if (id && item !== "page") editor.focus();
      })
      .catch(() => {
        toast.error("Nie udało się dodać bloku. Spróbuj ponownie.", { id: "pages-block" });
      });
  useImperativeHandle(apiRef, () => ({
    focusStart: focusStart,
    add: (type) => insertNear(editor.document.at(-1)!.id, type === "todo" ? "checkListItem" : type),
  }));


  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // `isNew`: a block added for the time of the upload; it disappears when the upload fails
  const uploadInto = async (blockId: string, file: File, isNew = false) => {
    setUploading((u) => new Set(u).add(blockId));
    const path = await host.uploadImage(file).catch(() => null);
    setUploading((u) => new Set([...u].filter((x) => x !== blockId)));
    // The panel closed or the page was left meanwhile: this editor will not save anything any more
    if (path && !mounted.current) host.patchBlock(blockId, { url: IMG + path, name: file.name });
    const b = editor.getBlock(blockId);
    if (b?.type !== "image") return;
    if (path) editor.updateBlock(blockId, { type: "image", props: { url: IMG + path, name: file.name } });
    else if (isNew && !b.props.url) editor.removeBlocks([blockId]);
  };
  const addImages = (files: File[], at: string, side: "before" | "after") => {
    let anchor = at;
    for (const file of files) {
      // A bad file is not inserted, and the screen shows the message
      if (rowImageError(file)) {
        void host.uploadImage(file).catch(() => null);
        continue;
      }
      const b = editor.getBlock(anchor);
      if (!b) return;
      if (b.type === "image" && !b.props.url && anchor === at && !uploading.has(b.id)) {
        void uploadInto(b.id, file);
        anchor = b.id;
        continue;
      }
      const id = crypto.randomUUID();
      const image = { id, type: "image" as const };
      if (isEmptyText(b) && !b.children.length) editor.replaceBlocks([b], [image]);
      else editor.insertBlocks([image], b, anchor === at ? side : "after");
      if (!editor.getNextBlock(id)) editor.insertBlocks([{ type: "paragraph" }], id, "after");
      anchor = id;
      void uploadInto(id, file, true);
    }
  };
  // A database takes files on its own (CSV)
  const insideDatabase = (target: EventTarget) => target instanceof Element && !!target.closest('[data-content-type="database"]');
  const blockAt = (y: number) => {
    const blocks = [...(container.current?.querySelectorAll<HTMLElement>(".bn-block-content") ?? [])];
    const block = blocks.find((b) => b.getBoundingClientRect().bottom >= y) ?? blocks.at(-1);
    const r = block?.getBoundingClientRect();
    return { id: block?.closest("[data-id]")?.getAttribute("data-id"), r, upperHalf: !!r && y < r.top + r.height / 2 };
  };
  // ProseMirror picks before or after by the place in the text; here the middle of the block decides, so a moved block
  // always aims at the start or end of a line
  const aim = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("blocknote/html")) return;
    const { r, upperHalf } = blockAt(e.nativeEvent.clientY);
    if (!r) return;
    const clientX = upperHalf ? r.left + 1 : r.right - 1;
    Object.defineProperty(e.nativeEvent, "clientX", { value: clientX, configurable: true });
    if (!insideDatabase(e.target)) return;
    // A block dragged over a database: its rows and columns must not take it over, so the event goes straight to the
    // editor
    e.stopPropagation();
    const { type, clientY, dataTransfer } = e.nativeEvent;
    editor.prosemirrorView.dom.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientX, clientY, dataTransfer, preventDefault: () => e.preventDefault() }));
  };
  const drop = (e: DragEvent) => {
    const files = [...e.dataTransfer.files];
    if (!files.length || insideDatabase(e.target)) return aim(e);
    e.preventDefault();
    e.stopPropagation();
    const { id, upperHalf } = blockAt(e.clientY);
    if (id) addImages(files, id, upperHalf ? "before" : "after");
  };

  const selected = menu && editor.getBlock(menu.id);
  // The menu of one of the selected blocks works for all of them
  const several = !!menu?.several;
  const menuIds = several ? selection.all : menu ? [menu.id] : [];

  return (
    <BlockContext value={{ host: hostWithDatabases, uploading, upload: (id, file) => void uploadInto(id, file), focusField, openMenu, isSelected: selection.includes, grabSelected: selection.grab, justDropped: selection.justDropped }}>
      <div
        ref={container}
        className={`dx${small ? " sm" : ""}${selection.selected.length ? " bsm" : ""}`}
        {...selection.props}
        onDragOverCapture={aim}
        onDropCapture={drop}
        onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onPasteCapture={(e) => {
          const files = [...e.clipboardData.files];
          // Word and Excel add an image of the text next to it; the text counts then
          if (!files.length || e.clipboardData.types.includes("text/plain") || e.target instanceof HTMLInputElement || insideDatabase(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
          addImages(files, editor.getTextCursorPosition().block.id, "after");
        }}
      >
        {/* Green background of the block with an open menu, without the blocks nested below it. A pasted block keeps its id, so it is escaped */}
        {/* The background of a selected block reaches beyond the content: 14 px around a database, 5 px around others; it replaces the one from editor.css */}
        {selection.roots.length > 0 && (
          <style>{`:is(${selection.roots.map((id) => `.dx [data-id="${CSS.escape(id)}"]`).join()}){
            .bn-block-content,.bn-toggle-frame{border-radius:3px;background-image:linear-gradient(rgba(63,115,80,.13),rgba(63,115,80,.13))!important}
            .bn-toggle-frame .bn-block-content{background-image:none!important}
            [data-content-type="image"],[data-content-type="bookmark"]{box-shadow:0 0 0 3px rgba(63,115,80,.25)}}`}</style>
        )}
        {menu && !several && (
          <style>{`.dx [data-id="${CSS.escape(menu.id)}"] .bn-block-content:not([data-id="${CSS.escape(menu.id)}"] .bn-block-group *){
            ${selected?.type === "database" ? "border-radius:2px;box-shadow:0 0 0 14px rgba(63,115,80,.1)" : "border-radius:3px;box-shadow:0 0 0 5px rgba(63,115,80,.1)"};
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
            if (!keepDatabasesUnique()) onChange(editor.document as DocBlock[]);
          }}
        >
          <SuggestionMenuController
            triggerCharacter="/"
            shouldOpen={afterSpace}
            floatingUIOptions={SLASH_OPTIONS}
            suggestionMenuComponent={SlashMenu}
            getItems={search}
            onItemClick={(x: ReturnType<typeof searchMenu>[number]) => insertNear(editor.getTextCursorPosition().block.id, x.id)}
          />
          <FormattingToolbarController formattingToolbar={FormatToolbar} floatingUIOptions={TOOLBAR_OPTIONS} />
          <SideMenuController sideMenu={BlockHandle} floatingUIOptions={HANDLE_OPTIONS} />
        </BlockNoteViewRaw>
        <div ref={moveLine} hidden className="dx-ml" aria-hidden="true" />
        {/* The empty space below the content puts the cursor at the end */}
        <div className="dx-end" onMouseDown={(e) => e.preventDefault()} onClick={focusEnd} />
        {menu && selected && (
          <BlockMenu
            type={selected.type}
            props={selected.props}
            several={several ? { name: blocksLabel(menuIds.length), text: menuIds.some((id) => isTextBlock(editor.getBlock(id)?.type ?? "")) } : undefined}
            x={menu.x}
            y={menu.y}
            onClose={() => setMenu(null)}
            onClosed={() => (several ? container.current?.focus({ preventScroll: true }) : editor.focus())}
            onTurn={(item) => {
              turnInto(editor, menuIds, item);
              if (!several) editor.setTextCursorPosition(menu.id, "end");
            }}
            onColor={(prop, color) => setColor(editor, menuIds, prop, color)}
            onDuplicate={() => (several ? selection.duplicateSelected() : void duplicate(editor, hostWithDatabases, menuIds))}
            onCopyLink={() =>
              void navigator.clipboard.writeText(host.blockLink(menu.id)).then(
                () => toast("Skopiowano link do bloku"),
                () => toast.error("Nie udało się skopiować linku."),
              )
            }
            onRemove={() => (several ? selection.removeSelected() : remove(editor, menuIds))}
          />
        )}
      </div>
    </BlockContext>
  );
}
