"use client";

import { useEffect, useRef, useState } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { Drawing, ItemIcon } from "./block-icon";
import { blockName, COLORS, isTextBlock, itemOf, TEXT_ITEMS } from "./menu";

export const colorStyle = (kind: "text" | "background", c: (typeof COLORS)[number]) => (kind === "text" ? { color: c.text } : { background: c.background });

type Props = {
  type: string;
  props: Record<string, unknown>;
  // The menu works for several blocks: its name, and whether any of them is text
  several?: { name: string; text: boolean };
  x: number;
  y: number;
  onClose: () => void;
  // The menu is gone and has returned focus
  onClosed: () => void;
  onTurn: (item: string) => void;
  onColor: (prop: "textColor" | "backgroundColor", color: string) => void;
  onDuplicate: () => void;
  onCopyLink: () => void;
  onRemove: () => void;
};

// The submenu pages replace the list in the same popover
export function BlockMenu({ type, props, several, x, y, onClose, onClosed, onTurn, onColor, onDuplicate, onCopyLink, onRemove }: Props) {
  const [page, setPage] = useState<"" | "turn" | "color">("");
  const contentRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // When the list is replaced, focus moves to its first item
  useEffect(() => {
    if (first.current) first.current = false;
    else contentRef.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
  }, [page]);

  const goTo = (target: "" | "turn" | "color") => (e: Event) => {
    e.preventDefault();
    setPage(target);
  };
  const grid = (kind: "text" | "background", prop: "textColor" | "backgroundColor", label: string) => (
    <>
      <span className="dx-k">{label}</span>
      <div
        className="dx-sw"
        role="group"
        aria-label={label}
        // The menu moves with ↑↓; in the grid ←→ work too
        onKeyDown={(e) => {
          const neighbor = e.key === "ArrowRight" ? document.activeElement?.nextElementSibling : e.key === "ArrowLeft" ? document.activeElement?.previousElementSibling : null;
          if (neighbor instanceof HTMLElement) neighbor.focus();
        }}
      >
        {COLORS.map((c) => (
          <DropdownMenuItem key={c.id} role="menuitemradio" aria-checked={(props[prop] ?? "default") === c.id} aria-label={`${label}: ${c.name}`} title={c.name} style={colorStyle(kind, c)} onSelect={() => onColor(prop, c.id)}>
            {kind === "text" ? "A" : ""}
          </DropdownMenuItem>
        ))}
      </div>
    </>
  );

  return (
    <DropdownMenu open onOpenChange={(o) => !o && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="dx-at" style={{ left: x, top: y }} aria-hidden="true" tabIndex={-1} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={0} className="dx-p dx-bm" aria-label="Menu bloku" onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}>
        <div className="dx-pl" ref={contentRef}>
          {page === "" && (
            <>
              <span className="dx-k">{several?.name ?? blockName(type, props)}</span>
              {(several ? several.text : isTextBlock(type)) && (
                <>
                  <DropdownMenuItem className="dx-o" onSelect={goTo("turn")}>
                    <i>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 8h14l-4-4M20 16H6l4 4" />
                      </svg>
                    </i>
                    Zamień na<em>›</em>
                  </DropdownMenuItem>
                  <DropdownMenuItem className="dx-o" onSelect={goTo("color")}>
                    <i>A</i>Kolor<em>›</em>
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem className="dx-o" onSelect={onDuplicate}>
                <i>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect width="13" height="13" x="8" y="8" rx="2" />
                    <path d="M4 16V5a1 1 0 0 1 1-1h11" />
                  </svg>
                </i>
                Duplikuj<em>Ctrl D</em>
              </DropdownMenuItem>
              {!several && (
                <DropdownMenuItem className="dx-o" onSelect={onCopyLink}>
                  <i>
                    <Drawing name="bookmark" size={16} />
                  </i>
                  Kopiuj link do bloku
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="dx-o dg" onSelect={onRemove}>
                <i>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 6h18M19 6v14H5V6M8 6V4h8v2" />
                  </svg>
                </i>
                Usuń
              </DropdownMenuItem>
            </>
          )}
          {page !== "" && (
            <DropdownMenuItem className="dx-o" aria-label={`${page === "turn" ? "Zamień na" : "Kolor bloku"}: wróć`} onSelect={goTo("")}>
              <i>‹</i>
              {page === "turn" ? "Zamień na" : "Kolor bloku"}
            </DropdownMenuItem>
          )}
          {page === "turn" &&
            TEXT_ITEMS.map((x) => {
              const isCurrent = itemOf(type, props) === x.id;
              return (
                <DropdownMenuItem key={x.id} className="dx-o" role="menuitemradio" aria-checked={isCurrent} onSelect={() => onTurn(x.id)}>
                  <ItemIcon item={x} />
                  {x.name}
                  <em>{isCurrent && "✓"}</em>
                </DropdownMenuItem>
              );
            })}
          {page === "color" && (
            <>
              {grid("text", "textColor", "Tekst")}
              {grid("background", "backgroundColor", "Tło")}
            </>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
