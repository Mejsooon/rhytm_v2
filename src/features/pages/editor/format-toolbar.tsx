"use client";

import { useEffect, useRef, useState } from "react";
import { useBlockNoteEditor, useEditorState, useExtension } from "@blocknote/react";
import { FormattingToolbarExtension, ShowSelectionExtension } from "@blocknote/core/extensions";
import { toast } from "sonner";

import { isLink, linkHref } from "../page-model";
import { ItemIcon } from "./block-icon";
import { colorStyle } from "./block-menu";
import { ZLY_ADRES, type Editor } from "./blocks";
import { turnInto } from "./commands";
import { blockName, COLORS, isTextBlock, itemOf, TEXT_ITEMS } from "./menu";

const STYLE = [
  { id: "bold", sign: "B", label: "Pogrubienie · Ctrl B", css: { fontWeight: 700 } },
  { id: "italic", sign: "I", label: "Kursywa · Ctrl I", css: { fontStyle: "italic", fontFamily: "Georgia, serif" } },
  { id: "underline", sign: "U", label: "Podkreślenie · Ctrl U", css: { textDecoration: "underline", textUnderlineOffset: 2 } },
  { id: "strike", sign: "S", label: "Przekreślenie · Ctrl ⇧ S", css: { textDecoration: "line-through" } },
  { id: "code", sign: "</>", label: "Kod · Ctrl E", css: { fontFamily: "var(--font-mono)", fontSize: 12 } },
] as const;

// Pasek nad zaznaczonym tekstem: typ bloku, kolor, style, link i „Wyczyść”
export function FormatToolbar() {
  const editor = useBlockNoteEditor() as unknown as Editor;
  const { showSelection } = useExtension(ShowSelectionExtension);
  const pasek = useExtension(FormattingToolbarExtension);
  const [panel, setPanel] = useState<"" | "type" | "color" | "link">("");
  const [adres, setAdres] = useState("");
  const poleLinku = useRef<HTMLInputElement>(null);

  const stan = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const b = e.getTextCursorPosition().block;
      const style = e.getActiveStyles() as Record<string, unknown>;
      return { type: b.type as string, props: b.props as Record<string, unknown>, style, link: e.getSelectedLinkUrl(), calyBlok: "node" in e.prosemirrorState.selection };
    },
  });

  // Fokus przechodzi do pola adresu, więc zaznaczenie podświetla BlockNote
  useEffect(() => {
    showSelection(panel === "link", "strony-link");
    if (panel === "link") poleLinku.current?.focus();
    return () => showSelection(false, "strony-link");
  }, [panel, showSelection]);

  const link = () => {
    if (stan.link) return editor.deleteLink();
    setAdres("");
    setPanel("link");
  };
  // Ctrl+K tylko przy zaznaczeniu; bez niego otwiera wyszukiwarkę aplikacji
  const najnowszyLink = useRef(link);
  useEffect(() => {
    najnowszyLink.current = link;
  });
  useEffect(() => {
    if (stan.calyBlok) return;
    const dom = editor.domElement;
    const klawisz = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      e.stopPropagation();
      najnowszyLink.current();
    };
    dom?.addEventListener("keydown", klawisz, true);
    return () => dom?.removeEventListener("keydown", klawisz, true);
  }, [editor, stan.calyBlok]);

  // Zmiana typu obejmuje wszystkie zaznaczone bloki z tekstem
  const zamien = (item: string) => {
    const bloki = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
    editor.transact(() => bloki.filter((b) => isTextBlock(b.type)).forEach((b) => turnInto(editor, b.id, item)));
    setPanel("");
    editor.focus();
  };
  const maluj = (styl: "textColor" | "backgroundColor", kolor: string) => {
    if (kolor === "default") editor.removeStyles({ [styl]: "" });
    else editor.addStyles({ [styl]: kolor });
    setPanel("");
    editor.focus();
  };
  // Wszystkie znaczniki naraz, także link: jeden krok cofania
  const wyczysc = () => editor.transact((tr) => void tr.removeMark(tr.selection.from, tr.selection.to));

  // Zaznaczony cały blok bez tekstu (zdjęcie, baza danych, kreska): nie ma czego formatować
  if (stan.calyBlok) return null;
  return (
    <div
      className="dx-f"
      role="toolbar"
      aria-label="Formatowanie"
      // Klik w pasek nie zabiera zaznaczenia
      onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (panel) setPanel("");
          else pasek.store.setState(false);
          editor.focus();
          return;
        }
        const krok = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!krok) return;
        e.preventDefault();
        const guziki = [...e.currentTarget.querySelectorAll("button")];
        guziki[(guziki.indexOf(document.activeElement as HTMLButtonElement) + krok + guziki.length) % guziki.length]?.focus();
      }}
    >
      {panel === "link" ? (
        <input
          ref={poleLinku}
          placeholder="Wklej link i Enter"
          aria-label="Adres linku"
          value={adres}
          maxLength={2000}
          onChange={(e) => setAdres(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              setPanel("");
              editor.focus();
            }
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const href = linkHref(adres);
            if (!href || !isLink(adres)) return void toast.error(ZLY_ADRES, { id: "strony-blok" });
            editor.createLink(href);
            setPanel("");
            editor.focus();
          }}
        />
      ) : (
        <>
          <button type="button" aria-haspopup="menu" aria-expanded={panel === "type"} onClick={() => setPanel(panel === "type" ? "" : "type")}>
            {blockName(stan.type, stan.props)}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <span className="sep" />
          <button type="button" aria-label="Kolor" title="Kolor" aria-haspopup="menu" aria-expanded={panel === "color"} onClick={() => setPanel(panel === "color" ? "" : "color")}>
            <span className="kol">A</span>
          </button>
          {STYLE.map((s) => (
            <button key={s.id} type="button" aria-label={s.label} title={s.label} aria-pressed={!!stan.style[s.id]} onClick={() => editor.toggleStyles({ [s.id]: true })}>
              <span style={s.css}>{s.sign}</span>
            </button>
          ))}
          <button type="button" aria-label="Link · Ctrl K" title="Link · Ctrl K" aria-pressed={!!stan.link} onClick={link}>
            <span style={{ textDecoration: "underline", textUnderlineOffset: 3, fontSize: 13 }}>Link</span>
          </button>
          <button type="button" aria-label="Wyczyść formatowanie" title="Wyczyść formatowanie" onClick={wyczysc}>
            <span style={{ fontSize: 13 }}>Tx</span>
          </button>
        </>
      )}
      {panel === "type" && (
        <div className="dx-p" role="menu" aria-label="Zamień na">
          <div className="dx-pl">
            {TEXT_ITEMS.map((x) => {
              const ten = itemOf(stan.type, stan.props) === x.id;
              return (
                <button key={x.id} type="button" className="dx-o" role="menuitemradio" aria-checked={ten} onClick={() => zamien(x.id)}>
                  <ItemIcon item={x} />
                  {x.name}
                  <em>{ten && "✓"}</em>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {panel === "color" && (
        <div className="dx-p" role="menu" aria-label="Kolor tekstu">
          <div className="dx-pl">
            {(["textColor", "backgroundColor"] as const).map((styl) => {
              const etykieta = styl === "textColor" ? "Tekst" : "Tło";
              return (
                <div key={styl} role="group" aria-label={etykieta}>
                  <span className="dx-k">{etykieta}</span>
                  <div className="dx-sw">
                    {COLORS.map((c) => (
                      <button key={c.id} type="button" role="menuitemradio" aria-checked={(stan.style[styl] ?? "default") === c.id} aria-label={`${etykieta}: ${c.name}`} title={c.name} style={colorStyle(styl === "textColor" ? "text" : "background", c)} onClick={() => maluj(styl, c.id)}>
                        {styl === "textColor" ? "A" : ""}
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
