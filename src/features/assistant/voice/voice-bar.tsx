"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { minutesText } from "../chat-texts";
import type { Voice } from "./use-voice";

const STEP_MS = 60;
const BUTTON = "h-[30px] px-2.5 text-[13px]";

// The loudness of the last seconds, one bar for each STEP_MS. Styles directly, because it changes all the time.
function Wave({ level, bars: count }: { level: () => number; bars: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const bars = [...ref.current!.children] as HTMLElement[];
    const levels = bars.map(() => 0);
    let drawnAt = 0;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      if (now - drawnAt < STEP_MS) return;
      drawnAt = now;
      levels.shift();
      levels.push(level());
      bars.forEach((bar, i) => (bar.style.height = `${6 + Math.round(levels[i] * 20)}px`));
    });
    return () => cancelAnimationFrame(frame);
  }, [level]);
  return (
    <span ref={ref} aria-hidden="true" className="flex h-[30px] min-w-0 flex-1 items-center justify-between">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className="h-1.5 w-[3px] rounded-[2px] bg-[#86b497]" />
      ))}
    </span>
  );
}

// In place of the field, from the question about the microphone to the text
// bars: as many as fit beside the buttons
export function VoiceBar({ voice, bars = 48 }: { voice: Voice; bars?: number }) {
  const { state } = voice;
  const recording = state === "recording";
  const barRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  // The button that had the focus is gone, and without the focus here Escape does nothing. Someone who went to another
  // field in the meantime stays there.
  useLayoutEffect(() => {
    const { activeElement } = document;
    if (activeElement === document.body || barRef.current?.contains(activeElement)) (doneRef.current ?? cancelRef.current)?.focus();
  }, [state]);

  return (
    <div
      ref={barRef}
      role="group"
      aria-label="Nagrywanie"
      data-own-escape=""
      // A click beside the buttons keeps the focus here, so Escape still works
      tabIndex={-1}
      className="outline-none"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        voice.cancel();
      }}
    >
      <div className="relative flex min-h-[60px] items-center gap-3 pt-2.5 pr-2.5 pb-1.5 pl-4">
        {/* Always the same element, because screen readers announce only a change in one that they know */}
        <span role="status" className={recording ? "sr-only" : "flex-1 text-sm text-[#52525b]"}>
          {state === "asking" ? "Zezwól na mikrofon w przeglądarce." : state === "transcribing" ? "Zamieniam na tekst…" : ""}
        </span>
        {recording && (
          <>
            <i aria-hidden="true" className="size-[9px] flex-none animate-[assistant-recording_1.4s_ease-in-out_infinite] rounded-full bg-[#c2410c] motion-reduce:animate-none" />
            <time className="w-9 flex-none font-mono text-[13px] text-foreground">{minutesText(voice.seconds)}</time>
            <Wave level={voice.level} bars={bars} />
          </>
        )}
        <Button ref={cancelRef} type="button" variant="ghost" className={BUTTON} onClick={voice.cancel}>
          Anuluj
        </Button>
        {/* Stays after the click: otherwise a second one would hit "Anuluj" */}
        {state !== "asking" && (
          <Button ref={doneRef} type="button" aria-disabled={!recording || undefined} className={cn(BUTTON, "aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-primary")} onClick={recording ? voice.finish : undefined}>
            Gotowe
          </Button>
        )}
      </div>
      <p className="m-0 px-4 pb-2.5 text-xs leading-[18px] text-muted-foreground">Do 2 minut. Nagranie zamieniamy na tekst i od razu usuwamy.</p>
    </div>
  );
}

export function VoiceError({ voice, disabled }: { voice: Voice; disabled: boolean }) {
  if (!voice.error) return null;
  return (
    <div role="alert" className="flex items-center gap-3 rounded-[10px] border border-border bg-[#fafaf9] py-3 pr-3 pl-4">
      <p className="m-0 flex-1 text-[13px] leading-[18px] text-[#52525b]">{voice.error}</p>
      {voice.canRetry && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={voice.retry}>
          Spróbuj ponownie
        </Button>
      )}
    </div>
  );
}
