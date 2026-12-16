"use client";

import { useEffect, useRef, useState } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { Drawing, ItemIcon } from "./block-icon";
import { blockName, COLORS, isTextBlock, itemOf, TEXT_ITEMS } from "./menu";

// Siatka 8 kolorów; ta sama w menu bloku i na pasku zaznaczenia
export const colorStyle = (kind: "text" | "background", c: (typeof COLORS)[number]) => (kind === "text" ? { color: c.text } : { background: c.background });

type Props = {
  type: string;
  props: Record<string, unknown>;
  // Miejsce menu względem edytora
  x: number;
  y: number;
  onClose: () => void;
  // Menu już zniknęło i oddało fokus
  onClosed: () => void;
  onTurn: (item: string) => void;
  onColor: (prop: "textColor" | "backgroundColor", color: string) => void;
  onDuplicate: () => void;
  onCopyLink: () => void;
  onRemove: () => void;
};

// Menu bloku otwierane uchwytem. Podstrony menu („Zamień na”, „Kolor”) podmieniają listę w tym samym okienku, jak w makiecie.
export function BlockMenu({ type, props, x, y, onClose, onClosed, onTurn, onColor, onDuplicate, onCopyLink, onRemove }: Props) {
  const [strona, setStrona] = useState<"" | "turn" | "color">("");
  const srodek = useRef<HTMLDivElement>(null);
  const pierwsza = useRef(true);
  // Po podmianie listy fokus przechodzi na jej pierwszą pozycję
  useEffect(() => {
    if (pierwsza.current) pierwsza.current = false;
    else srodek.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
  }, [strona]);

  const przejdz = (dokad: "" | "turn" | "color") => (e: Event) => {
    e.preventDefault();
    setStrona(dokad);
  };
  const siatka = (kind: "text" | "background", prop: "textColor" | "backgroundColor", etykieta: string) => (
    <>
      <span className="dx-k">{etykieta}</span>
      <div
        className="dx-sw"
        role="group"
        aria-label={etykieta}
        // Menu chodzi strzałkami ↑↓; w siatce działają też ←→
        onKeyDown={(e) => {
          const obok = e.key === "ArrowRight" ? document.activeElement?.nextElementSibling : e.key === "ArrowLeft" ? document.activeElement?.previousElementSibling : null;
          if (obok instanceof HTMLElement) obok.focus();
        }}
      >
        {COLORS.map((c) => (
          <DropdownMenuItem key={c.id} role="menuitemradio" aria-checked={(props[prop] ?? "default") === c.id} aria-label={`${etykieta}: ${c.name}`} title={c.name} style={colorStyle(kind, c)} onSelect={() => onColor(prop, c.id)}>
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
        <div className="dx-pl" ref={srodek}>
          {strona === "" && (
            <>
              <span className="dx-k">{blockName(type, props)}</span>
              {isTextBlock(type) && (
                <>
                  <DropdownMenuItem className="dx-o" onSelect={przejdz("turn")}>
                    <i>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 8h14l-4-4M20 16H6l4 4" />
                      </svg>
                    </i>
                    Zamień na<em>›</em>
                  </DropdownMenuItem>
                  <DropdownMenuItem className="dx-o" onSelect={przejdz("color")}>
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
              <DropdownMenuItem className="dx-o" onSelect={onCopyLink}>
                <i>
                  <Drawing name="bookmark" size={16} />
                </i>
                Kopiuj link do bloku
              </DropdownMenuItem>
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
          {strona !== "" && (
            <DropdownMenuItem className="dx-o" aria-label={`${strona === "turn" ? "Zamień na" : "Kolor bloku"}: wróć`} onSelect={przejdz("")}>
              <i>‹</i>
              {strona === "turn" ? "Zamień na" : "Kolor bloku"}
            </DropdownMenuItem>
          )}
          {strona === "turn" &&
            TEXT_ITEMS.map((x) => {
              const ten = itemOf(type, props) === x.id;
              return (
                <DropdownMenuItem key={x.id} className="dx-o" role="menuitemradio" aria-checked={ten} onSelect={() => onTurn(x.id)}>
                  <ItemIcon item={x} />
                  {x.name}
                  <em>{ten && "✓"}</em>
                </DropdownMenuItem>
              );
            })}
          {strona === "color" && (
            <>
              {siatka("text", "textColor", "Tekst")}
              {siatka("background", "backgroundColor", "Tło")}
            </>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
