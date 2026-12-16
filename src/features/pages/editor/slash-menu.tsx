"use client";

import { useEffect, useRef } from "react";
import { useBlockNoteEditor, useExtension, type SuggestionMenuProps } from "@blocknote/react";
import { SuggestionMenu } from "@blocknote/core/extensions";

import { ItemIcon } from "./block-icon";
import type { searchMenu } from "./menu";

type Item = ReturnType<typeof searchMenu>[number];

// Menu „/”. Strzałki obsługuje BlockNote, Tab i Enter bez trafień dokładamy tutaj. Id listy i pozycji zna pole edytora (aria-activedescendant).
export function SlashMenu({ items, selectedIndex, onItemClick, loadingState }: SuggestionMenuProps<Item>) {
  const editor = useBlockNoteEditor();
  const { closeMenu } = useExtension(SuggestionMenu);
  const lista = useRef<HTMLDivElement>(null);
  const wybrana = selectedIndex === undefined ? undefined : items[selectedIndex];

  useEffect(() => {
    const dom = editor.domElement;
    const klawisz = (e: KeyboardEvent) => {
      if (e.isComposing || (e.key !== "Tab" && !(e.key === "Enter" && !wybrana))) return;
      e.preventDefault();
      e.stopPropagation();
      if (wybrana) onItemClick?.(wybrana);
      else closeMenu();
    };
    dom?.addEventListener("keydown", klawisz, true);
    return () => dom?.removeEventListener("keydown", klawisz, true);
  }, [editor, wybrana, onItemClick, closeMenu]);
  useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  return (
    <div className="dx-p">
      <div ref={lista} className="dx-pl" role="listbox" id="bn-suggestion-menu" aria-label="Dodaj blok">
        {items.map((x, i) => (
          <div key={`${x.group} ${x.id}`} role="presentation">
            {x.group !== items[i - 1]?.group && (
              <span className="dx-k" role="presentation">
                {x.group}
              </span>
            )}
            <button type="button" className="dx-o" role="option" tabIndex={-1} id={`bn-suggestion-menu-item-${i}`} aria-selected={i === selectedIndex} onClick={() => onItemClick?.(x)}>
              <ItemIcon item={x} />
              <span>{x.name}</span>
              <em>{x.key}</em>
            </button>
          </div>
        ))}
        {!items.length && loadingState === "loaded" && <p className="dx-no">Nie ma takiego bloku</p>}
      </div>
      <div className="dx-pf">
        <span>Zamknij menu</span>
        <kbd>esc</kbd>
      </div>
    </div>
  );
}
