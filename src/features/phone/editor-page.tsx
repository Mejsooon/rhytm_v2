"use client";

import "@blocknote/core/style.css";
import "@/features/pages/editor/editor.css";
import "./editor-page.css";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BlockNoteViewRaw } from "@blocknote/react";
import { flushSync } from "react-dom";
import { Ellipsis, FileText, ImageIcon, Link, Table2 } from "lucide-react";

import { IMG, type DocBlock } from "@/features/pages/doc-model";
import { BlockContext, type BlockContextValue, type EditorHost } from "@/features/pages/editor/host";
import { createEditor } from "@/features/pages/editor/create-editor";
import { isTextBlock } from "@/features/pages/editor/menu";
import { useUniqueDatabases } from "@/features/pages/editor/use-unique-databases";
import { PageIcon } from "@/features/pages/page-icon";
import { linkDomain } from "@/features/pages/page-model";
import { describe, runCommand } from "./editor-commands";
import type { EditorCommand, EditorMessage, EditorOrder, EditorScene, EditorState } from "./editor-scene";
import { tellPhone } from "./tell-phone";

const tell = (message: EditorMessage) => tellPhone(message);
const TELL_DELAY = 250;
// The title, or the caption of a photo
const isInField = () => document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
const ON_TEXT: ReadonlySet<EditorCommand["do"]> = new Set(["style", "color", "link", "clear", "nest"]);
type Act = (key: number, command: EditorCommand) => void;

function orderOf(data: unknown): EditorOrder | null {
  if (typeof data !== "string") return null;
  try {
    const order = JSON.parse(data) as Partial<EditorOrder> | null;
    return order?.type === "open" || order?.type === "do" || order?.type === "files" ? (order as EditorOrder) : null;
  } catch {
    return null;
  }
}

// The editor of the web in a web view of the phone. It has no session and asks for nothing: the phone gives the text,
// saves it, and draws the toolbar and the sheets.
export function EditorPage() {
  const [scene, setScene] = useState<EditorScene | null>(null);
  const actRef = useRef<Act>(() => {});
  useEffect(() => {
    const hear = ({ data }: MessageEvent) => {
      const order = orderOf(data);
      // At once: an order for it may come right after
      if (order?.type === "open") flushSync(() => setScene(order));
      if (order?.type === "do") actRef.current(order.key, order.command);
      if (order?.type === "files") setScene((now) => now && now.key === order.key ? { ...now, files: order.files, pages: order.pages, databases: order.databases, header: { ...now.header, icon: order.icon } } : now);
    };
    window.addEventListener("message", hear);
    tell({ type: "ready" });
    return () => window.removeEventListener("message", hear);
  }, []);
  return scene && <Writing key={scene.key} scene={scene} actRef={actRef} />;
}

function Writing({ scene, actRef }: { scene: EditorScene; actRef: React.RefObject<Act> }) {
  const { key, header, files, pages, databases } = scene;
  const [editor] = useState(() => createEditor(scene.doc, "Treść"));
  const [picked, setPicked] = useState<string[] | null>(null);
  const lastUndo = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isChanged = useRef(false);
  const newRef = useRef("");

  const host = useMemo<EditorHost>(() => {
    const nothing = async () => null;
    return {
      renderDatabase: () => null,
      // The phone makes subpages and databases before it asks for a block
      createDatabase: () => newRef.current,
      createSubpage: async () => newRef.current || null,
      cloneDatabase: (from) => {
        const id = crypto.randomUUID();
        tell({ type: "clone", key, from, id });
        return id;
      },
      openPage: () => {},
      pageInfo: () => null,
      blockLink: () => "",
      imageUrl: nothing,
      uploadImage: nothing,
      patchBlock: () => {},
      linkTitle: nothing,
      renderIcon: (icon, size) => <PageIcon icon={icon} size={size} />,
      renderIconPicker: () => null,
    };
  }, [key]);
  const { hostWithDatabases, keepDatabasesUnique } = useUniqueDatabases(editor, host);

  const sendDoc = () => {
    clearTimeout(timer.current);
    if (!isChanged.current) return;
    isChanged.current = false;
    tell({ type: "doc", key, doc: editor.document as DocBlock[] });
  };
  const sendState = (now: string[] | null = picked) => {
    // Taps on the bar of the phone and its sheets may take the focus, but the cursor stays
    const isWriting = now === null && !isInField();
    const { block } = editor.getTextCursorPosition();
    const state: EditorState = {
      block: isWriting ? describe(editor, block) : null,
      styles: isWriting ? editor.getActiveStyles() : {},
      link: isWriting ? (editor.getSelectedLinkUrl() ?? null) : null,
      picked: now,
    };
    tell({ type: "state", key, state });
  };
  const pick = (ids: string[] | null) => {
    setPicked(ids);
    if (ids) editor.blur();
    sendState(ids);
  };
  const run = async (command: EditorCommand) => {
    switch (command.do) {
      case "undo":
        lastUndo.current?.();
        lastUndo.current = null;
        return;
      case "pick":
        return pick(command.ids);
      case "focus":
        return editor.focus();
      case "done":
        // The title is said when its field loses the focus
        if (isInField()) (document.activeElement as HTMLElement).blur();
        editor.blur();
        sendDoc();
        return tell({ type: "closed", key });
    }
    if (command.do === "insert") newRef.current = command.newRef ?? "";
    const said = await runCommand(editor, hostWithDatabases, command);
    if (said) {
      lastUndo.current = said.undo;
      tell({ type: "said", key, text: said.text });
    }
    if (picked && (command.do === "duplicate" || command.do === "remove")) return pick(null);
    if (ON_TEXT.has(command.do)) editor.focus();
    if (command.do === "insert" && isTextBlock(editor.getTextCursorPosition().block.type)) editor.focus();
    sendState();
  };
  useLayoutEffect(() => {
    actRef.current = (of, command) => void (of === key && run(command));
  });

  useEffect(() => {
    const at = (scene.focus && editor.getBlock(scene.focus)) || editor.document.at(-1)!;
    // The faded top and the bar of the phone lie over the text
    const room = { top: 70, bottom: 100, left: 0, right: 0 };
    editor.prosemirrorView.setProps({ scrollMargin: room, scrollThreshold: room });
    editor.setTextCursorPosition(at, "end");
    if (scene.isWriting) editor.focus();
    sendState();
    // The keyboard and the toolbar take a part of the screen
    const keepCursorInView = () => editor.isFocused() && editor.prosemirrorView.dispatch(editor.prosemirrorState.tr.scrollIntoView());
    const hide = () => document.visibilityState === "hidden" && sendDoc();
    window.addEventListener("resize", keepCursorInView);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("resize", keepCursorInView);
      document.removeEventListener("visibilitychange", hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for one opening
  }, []);

  const tap = (what: Extract<EditorMessage, { type: "tap" }>["what"], id: string | null) => {
    const block = id ? editor.getBlock(id) : undefined;
    tell({ type: "tap", key, what, block: block ? describe(editor, block) : null });
  };
  const context: BlockContextValue = {
    host: hostWithDatabases,
    uploading: NO_BLOCKS,
    upload: () => {},
    focusField: null,
    openMenu: () => {},
    isSelected: () => false,
    grabSelected: () => {},
    justDropped: () => false,
    renderCard: ({ id, type, props }) => {
      const options = <Options onClick={() => tap("options", id)} />;
      switch (type) {
        case "callout":
          return (
            <button type="button" contentEditable={false} className="px-callout" aria-label="Zmień ikonę wyróżnienia" onClick={() => tap("calloutIcon", id)}>
              <PhoneIcon icon={String(props.icon)} size={23} files={files} />
            </button>
          );
        case "image": {
          const path = String(props.url).slice(IMG.length);
          if (!path)
            return (
              <Card tile={<ImageIcon />} title="Dodaj zdjęcie" note="z telefonu, do 5 MB" onClick={() => tap("photo", id)}>
                {options}
              </Card>
            );
          return (
            <figure className="px-card">
              <button type="button" className="px-photo" aria-label="Powiększ zdjęcie" onClick={() => tap("view", id)}>
                {/* A signed storage address: next/image has nothing to shrink or cache here */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {files[path] ? <img src={files[path]} alt={String(props.caption)} draggable={false} /> : "Nie udało się wczytać zdjęcia."}
              </button>
              <figcaption>
                <input aria-label="Podpis zdjęcia" placeholder="Dodaj podpis" value={String(props.caption)} maxLength={500} onChange={(e) => editor.updateBlock(id, { type: "image", props: { caption: e.target.value } })} />
                {options}
              </figcaption>
            </figure>
          );
        }
        case "bookmark":
          return (
            <Card tile={<Link />} isBlue title={String(props.title) || (props.url ? linkDomain(String(props.url)) : "Dodaj link")} note={String(props.url).replace(/^https?:\/\//i, "")} onClick={() => tap("link", id)}>
              {options}
            </Card>
          );
        case "page": {
          const page = pages[String(props.ref)];
          return (
            <Card tile={page?.icon ? <PhoneIcon icon={page.icon} size={22} files={files} /> : <FileText />} title={page ? page.title || "Nowa strona" : "Strona jest w Koszu albo już jej nie ma"} onClick={() => page && tap("page", id)}>
              {options}
            </Card>
          );
        }
        case "database":
          return (
            <Card tile={<Table2 />} title={databases[String(props.ref)] || "Baza danych"} note="Wiersze zobaczysz po skończeniu edycji" onClick={() => tap("options", id)}>
              {options}
            </Card>
          );
        default:
          return null;
      }
    },
  };

  const toggle = (id: string) => pick(picked!.includes(id) ? picked!.filter((one) => one !== id) : [...picked!, id]);
  return (
    <BlockContext value={context}>
      <main
        className="px"
        onFocus={() => sendState()}
        onClickCapture={(e) => {
          if (!picked) return;
          e.preventDefault();
          e.stopPropagation();
          const id = (e.target as Element).closest("[data-node-type='blockOuter']")?.getAttribute("data-id");
          if (id) toggle(id);
        }}
      >
        <Header header={header} files={files} onIcon={() => tap("icon", null)} onTitle={(title) => tell({ type: "title", key, title })} onDone={() => editor.focus()} />
        {picked && <style>{picked.map((id) => `.px [data-node-type="blockOuter"][data-id="${CSS.escape(id)}"] > .bn-block{background:rgba(63,115,80,.16);border-radius:12px;box-shadow:inset 0 0 0 1.5px #3f7350;margin-inline:-6px;padding-inline:6px}`).join("")}</style>}
        <div className={`dx${picked ? " bsm" : ""}`}>
          <BlockNoteViewRaw
            editor={editor}
            editable={!picked}
            theme="light"
            formattingToolbar={false}
            linkToolbar={false}
            slashMenu={false}
            sideMenu={false}
            filePanel={false}
            tableHandles={false}
            emojiPicker={false}
            comments={false}
            onSelectionChange={() => sendState()}
            onBlur={() => {
              sendDoc();
              sendState();
            }}
            onChange={() => {
              if (keepDatabasesUnique()) return;
              isChanged.current = true;
              clearTimeout(timer.current);
              timer.current = setTimeout(sendDoc, TELL_DELAY);
              sendState();
            }}
          />
          <div
            className="dx-end"
            onClick={() => {
              const last = editor.document.at(-1)!;
              const isEmpty = last.type === "paragraph" && Array.isArray(last.content) && last.content.length === 0;
              editor.setTextCursorPosition(isEmpty ? last : editor.insertBlocks([{ type: "paragraph" }], last, "after")[0], "end");
              editor.focus();
            }}
          />
        </div>
      </main>
    </BlockContext>
  );
}
const NO_BLOCKS: ReadonlySet<string> = new Set();

function Header({ header: { title, icon, canEdit }, files, onIcon, onTitle, onDone }: { header: EditorScene["header"]; files: EditorScene["files"]; onIcon: () => void; onTitle: (title: string) => void; onDone: () => void }) {
  const [text, setText] = useState(title);
  const said = useRef(title);
  if (!canEdit) return <h1 className="px-title">{title}</h1>;
  return (
    <>
      <button type="button" className={icon ? "px-icon" : "px-add"} aria-label={icon ? "Zmień ikonę strony" : undefined} onClick={onIcon}>
        {icon ? <PhoneIcon icon={icon} size={52} files={files} /> : "Dodaj ikonę"}
      </button>
      <textarea
        className="px-title"
        rows={1}
        aria-label="Tytuł strony"
        placeholder="Nowa strona"
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          onDone();
        }}
        onBlur={() => {
          const next = text.replace(/\s+/g, " ").trim();
          if (next === said.current) return;
          said.current = next;
          onTitle(next);
        }}
      />
    </>
  );
}

// Pictures of own icons come signed from the phone
function PhoneIcon({ icon, size, files }: { icon: string; size: number; files: EditorScene["files"] }) {
  const source = icon.startsWith("own:") ? files[icon.slice(4)] : undefined;
  // eslint-disable-next-line @next/next/no-img-element
  return source ? <img src={source} alt="" width={size} height={size} /> : <PageIcon icon={icon} size={size} />;
}

function Card({ tile, isBlue, title, note, onClick, children }: { tile: React.ReactNode; isBlue?: boolean; title: string; note?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="px-card px-row" contentEditable={false}>
      <button type="button" onClick={onClick}>
        <span className={`px-tile${isBlue ? " blue" : ""}`} aria-hidden="true">
          {tile}
        </span>
        <span>
          <b>{title}</b>
          {note && <small>{note}</small>}
        </span>
      </button>
      {children}
    </div>
  );
}

const Options = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="px-options" aria-label="Opcje bloku" onClick={onClick}>
    <Ellipsis size={20} aria-hidden="true" />
  </button>
);
