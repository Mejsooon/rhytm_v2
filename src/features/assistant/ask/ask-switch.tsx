"use client";

import { useLayoutEffect } from "react";

import { Kbd } from "@/components/controls";
import { MascotHead } from "@/components/brand/mascot-head";
import { cn } from "@/lib/utils";
import { useAsk } from "./ask-provider";

// Nothing on accounts without the assistant
export function AskSwitch() {
  const ask = useAsk();
  const register = ask?.register;
  // A layout effect: <Activity> removes it when the screen is left
  useLayoutEffect(() => register?.(), [register]);
  if (!ask) return null;
  const { on, toggle } = ask;
  return (
    <button
      type="button"
      role="switch"
      data-ask-switch=""
      aria-checked={on}
      aria-keyshortcuts="Control+J"
      title="Tryb „Zapytaj”: kliknij sekcję albo wiersz, żeby zapytać o niego asystenta"
      onClick={toggle}
      className={cn(
        "inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-lg border py-0 pr-2 pl-2.5 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:shadow-focus",
        on ? "border-brand/45 bg-[#eef4ef] text-[#1d3527]" : "border-[#e4e4e7] bg-white text-foreground hover:bg-[#fafaf9]",
      )}
    >
      <span aria-hidden="true" className={cn("relative h-[18px] w-[30px] flex-none rounded-full transition-colors", on ? "bg-brand" : "bg-[#d4d4d8]")}>
        <i className={cn("absolute top-0.5 left-0.5 size-3.5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.25)] transition-transform motion-reduce:transition-none", on && "translate-x-3")} />
      </span>
      <MascotHead className="h-[18px] w-[21px]" />
      Zapytaj
      <Kbd className={cn("ml-0.5 font-mono text-xs font-normal", on && "border-brand/30 text-[#2f5239]")}>Ctrl J</Kbd>
    </button>
  );
}
