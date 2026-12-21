"use client";

import { useEffect, useRef } from "react";

import type { ShownMemory } from "../returns/note-saves";

// Under the answer that noted it
export function MemoryRow({ memory: { text, isForgotten }, onForget }: { memory: ShownMemory; onForget: () => void }) {
  const rowRef = useRef<HTMLParagraphElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Forgetting failed: the button is back, and so is its focus
  useEffect(() => {
    if (!isForgotten && document.activeElement === rowRef.current) buttonRef.current?.focus();
  }, [isForgotten]);
  return (
    <p ref={rowRef} tabIndex={-1} className="m-0 rounded-sm text-[12.5px] leading-[18px] break-words text-muted-foreground outline-none focus-visible:shadow-focus">
      {isForgotten ? (
        "Zapomniane"
      ) : (
        <>
          {`Zapamiętane: ${text} · `}
          <button
            ref={buttonRef}
            type="button"
            aria-label={`Zapomnij: ${text}`}
            onClick={() => {
              // The button goes away
              rowRef.current?.focus();
              onForget();
            }}
            className="cursor-pointer rounded-sm border-0 bg-transparent p-0 font-medium text-[#2f5239] underline-offset-2 outline-none hover:underline focus-visible:shadow-focus"
          >
            Zapomnij
          </button>
        </>
      )}
    </p>
  );
}
