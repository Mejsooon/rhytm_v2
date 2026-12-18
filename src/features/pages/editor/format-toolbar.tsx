"use client";

import { useEffect, useRef, useState } from "react";
import { useBlockNoteEditor, useEditorState, useExtension } from "@blocknote/react";
import { FormattingToolbarExtension, ShowSelectionExtension } from "@blocknote/core/extensions";
import { toast } from "sonner";

import { isLink, linkHref } from "../page-model";
import { ItemIcon } from "./block-icon";
import { colorStyle } from "./block-menu";
import { BAD_ADDRESS, type Editor } from "./blocks";
import { turnInto } from "./commands";
import { blockName, COLORS, isTextBlock, itemOf, TEXT_ITEMS } from "./menu";

const STYLE = [
  { id: "bold", sign: "B", label: "Pogrubienie · Ctrl B", css: { fontWeight: 700 } },
  { id: "italic", sign: "I", label: "Kursywa · Ctrl I", css: { fontStyle: "italic", fontFamily: "Georgia, serif" } },
  { id: "underline", sign: "U", label: "Podkreślenie · Ctrl U", css: { textDecoration: "underline", textUnderlineOffset: 2 } },
  { id: "strike", sign: "S", label: "Przekreślenie · Ctrl ⇧ S", css: { textDecoration: "line-through" } },
  { id: "code", sign: "</>", label: "Kod · Ctrl E", css: { fontFamily: "var(--font-mono)", fontSize: 12 } },
] as const;

export function FormatToolbar() {
  const editor = useBlockNoteEditor() as unknown as Editor;
  const { showSelection } = useExtension(ShowSelectionExtension);
  const toolbar = useExtension(FormattingToolbarExtension);
  const [panel, setPanel] = useState<"" | "type" | "color" | "link">("");
  const [url, setUrl] = useState("");
  const linkInput = useRef<HTMLInputElement>(null);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const b = e.getTextCursorPosition().block;
      const style = e.getActiveStyles() as Record<string, unknown>;
      return { type: b.type as string, props: b.props as Record<string, unknown>, style, link: e.getSelectedLinkUrl(), wholeBlock: "node" in e.prosemirrorState.selection };
    },
  });

  // Focus moves to the address field, so BlockNote highlights the selection
  useEffect(() => {
    showSelection(panel === "link", "pages-link");
    if (panel === "link") linkInput.current?.focus();
    return () => showSelection(false, "pages-link");
  }, [panel, showSelection]);

  const link = () => {
    if (state.link) return editor.deleteLink();
    setUrl("");
    setPanel("link");
  };
  // Ctrl+K only with a selection; without one it opens the app search
  const latestLink = useRef(link);
  useEffect(() => {
    latestLink.current = link;
  });
  useEffect(() => {
    if (state.wholeBlock) return;
    const dom = editor.domElement;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      e.stopPropagation();
      latestLink.current();
    };
    dom?.addEventListener("keydown", onKeyDown, true);
    return () => dom?.removeEventListener("keydown", onKeyDown, true);
  }, [editor, state.wholeBlock]);

  const turnSelected = (item: string) => {
    const blocks = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
    editor.transact(() => blocks.filter((b) => isTextBlock(b.type)).forEach((b) => turnInto(editor, [b.id], item)));
    setPanel("");
    editor.focus();
  };
  const applyColor = (styleName: "textColor" | "backgroundColor", color: string) => {
    if (color === "default") editor.removeStyles({ [styleName]: "" });
    else editor.addStyles({ [styleName]: color });
    setPanel("");
    editor.focus();
  };
  // All marks at once, the link included: one undo step
  const clearFormatting = () => editor.transact((tr) => void tr.removeMark(tr.selection.from, tr.selection.to));

  // A whole block without text is selected (image, database, divider): nothing to format
  if (state.wholeBlock) return null;
  return (
    <div
      className="dx-f"
      role="toolbar"
      aria-label="Formatowanie"
      // A click on the toolbar does not take the selection away
      onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (panel) setPanel("");
          else toolbar.store.setState(false);
          editor.focus();
          return;
        }
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const buttons = [...e.currentTarget.querySelectorAll("button")];
        buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length]?.focus();
      }}
    >
      {panel === "link" ? (
        <input
          ref={linkInput}
          placeholder="Wklej link i Enter"
          aria-label="Adres linku"
          value={url}
          maxLength={2000}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              setPanel("");
              editor.focus();
            }
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const href = linkHref(url);
            if (!href || !isLink(url)) return void toast.error(BAD_ADDRESS, { id: "pages-block" });
            editor.createLink(href);
            setPanel("");
            editor.focus();
          }}
        />
      ) : (
        <>
          <button type="button" aria-haspopup="menu" aria-expanded={panel === "type"} onClick={() => setPanel(panel === "type" ? "" : "type")}>
            {blockName(state.type, state.props)}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <span className="sep" />
          <button type="button" aria-label="Kolor" title="Kolor" aria-haspopup="menu" aria-expanded={panel === "color"} onClick={() => setPanel(panel === "color" ? "" : "color")}>
            <span className="swatch">A</span>
          </button>
          {STYLE.map((s) => (
            <button key={s.id} type="button" aria-label={s.label} title={s.label} aria-pressed={!!state.style[s.id]} onClick={() => editor.toggleStyles({ [s.id]: true })}>
              <span style={s.css}>{s.sign}</span>
            </button>
          ))}
          <button type="button" aria-label="Link · Ctrl K" title="Link · Ctrl K" aria-pressed={!!state.link} onClick={link}>
            <span style={{ textDecoration: "underline", textUnderlineOffset: 3, fontSize: 13 }}>Link</span>
          </button>
          <button type="button" aria-label="Wyczyść formatowanie" title="Wyczyść formatowanie" onClick={clearFormatting}>
            <span style={{ fontSize: 13 }}>Tx</span>
          </button>
        </>
      )}
      {panel === "type" && (
        <div className="dx-p" role="menu" aria-label="Zamień na">
          <div className="dx-pl">
            {TEXT_ITEMS.map((x) => {
              const isCurrent = itemOf(state.type, state.props) === x.id;
              return (
                <button key={x.id} type="button" className="dx-o" role="menuitemradio" aria-checked={isCurrent} onClick={() => turnSelected(x.id)}>
                  <ItemIcon item={x} />
                  {x.name}
                  <em>{isCurrent && "✓"}</em>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {panel === "color" && (
        <div className="dx-p" role="menu" aria-label="Kolor tekstu">
          <div className="dx-pl">
            {(["textColor", "backgroundColor"] as const).map((styleName) => {
              const heading = styleName === "textColor" ? "Tekst" : "Tło";
              return (
                <div key={styleName} role="group" aria-label={heading}>
                  <span className="dx-k">{heading}</span>
                  <div className="dx-sw">
                    {COLORS.map((c) => (
                      <button key={c.id} type="button" role="menuitemradio" aria-checked={(state.style[styleName] ?? "default") === c.id} aria-label={`${heading}: ${c.name}`} title={c.name} style={colorStyle(styleName === "textColor" ? "text" : "background", c)} onClick={() => applyColor(styleName, c.id)}>
                        {styleName === "textColor" ? "A" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
