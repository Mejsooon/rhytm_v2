import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

// Closed sections ("moduly.strony"); the server reads them so that the list does not flash after a reload
export const SECTIONS_COOKIE = "rhytm_sekcje";

export function SectionToggle({ id, open, onToggle, children }: { id: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={id}
      title={open ? "Zwiń" : "Rozwiń"}
      onClick={onToggle}
      className="relative -ml-1.5 flex h-[22px] cursor-pointer items-center gap-1 rounded-[6px] border-0 bg-transparent px-1.5 text-xs font-medium text-muted-foreground outline-none after:absolute after:-inset-px hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
    >
      {children}
      <ChevronDown size={12} aria-hidden="true" className={cn("transition-transform duration-[180ms]", !open && "-rotate-90")} />
    </button>
  );
}

// A closed list is also invisible to the keyboard and screen readers. The padding inside the clipped area leaves room
// for the active line and the focus ring
export function SectionList({ id, open, children }: { id: string; open: boolean; children: React.ReactNode }) {
  return (
    <div
      id={id}
      className={cn(
        "-mx-2 -my-1 grid transition-[grid-template-rows,visibility] duration-[180ms]",
        open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="px-2 py-1">{children}</div>
      </div>
    </div>
  );
}
