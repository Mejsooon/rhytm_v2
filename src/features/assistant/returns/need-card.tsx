"use client";

import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Pill } from "@/features/settings/section";
import { shortDay } from "@/features/sport/week-model";
import type { AnswerDetails } from "../load-conversations";
import { SOURCE_ICONS } from "../source-icons";
import { SOURCES } from "../sources";
import type { ReturnView } from "./return-store";

const NAMES = { nights: "Noce", blocks: "Zrobione bloki" };

// Under an answer that had too little data. state: of the return that waits for it, undefined = nobody asked.
// onWait: null = the assistant may not come back
export function NeedCard({ need, state, onWait }: { need: NonNullable<AnswerDetails["need"]>; state: ReturnView["state"] | undefined; onWait: (() => void) | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const source = need.rows.some((r) => r.key === "blocks") ? "calendar" : "sleep";
  const Icon = SOURCE_ICONS[source];
  const { color } = SOURCES[source];
  const isWaiting = state === "waiting" && onWait !== null;
  const isGathered = state === "ready" || state === "done";
  return (
    <div ref={boxRef} role="group" aria-label="Czego mi brakuje" tabIndex={-1} className="mt-1 overflow-hidden rounded-[10px] border border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none focus-visible:shadow-focus">
      <div className="flex min-h-12 items-center gap-2.5 py-2 pr-3.5 pl-2.5">
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-[7px]" style={{ color, background: `color-mix(in srgb, ${color} 14%, #fff)` }}>
          <Icon size={14} />
        </span>
        <b className="min-w-0 flex-1 text-sm leading-5 font-medium">Czego mi brakuje</b>
        <Pill tone={isWaiting || isGathered ? "ok" : "gray"} dot>
          {isWaiting ? "dam znać" : isGathered ? "uzbierało się" : "zbieram dane"}
        </Pill>
      </div>
      {need.rows.map(({ key, have, need: enough }) => (
        <div key={key} className="flex min-h-10 items-center gap-2.5 border-t border-border px-3.5 py-1.5 text-[13.5px] leading-5">
          <span className="min-w-[35%] flex-1">{NAMES[key]}</span>
          <Progress aria-label={NAMES[key]} value={Math.min(have, enough)} max={enough} className="h-[5px] w-40 min-w-0 rounded-[2px] bg-brand/15 [&>*]:rounded-[2px] [&>*]:bg-brand" />
          <span className="flex-none font-mono text-[12.5px] font-medium text-[#1d3527]">{`${have} / ${enough}`}</span>
        </div>
      ))}
      {!isGathered && (
        <div className="flex min-h-12 flex-wrap items-center justify-end gap-2 border-t border-border bg-[#fafaf9] py-2 pr-2.5 pl-3.5">
          <p className="m-0 flex-[1_1_240px] text-[12.5px] leading-[18px] text-[#52525b]">{need.expectedOn ? `W tym tempie uzbiera się do ${shortDay(need.expectedOn)}.` : "W tym tempie jeszcze się nie uzbiera."}</p>
          {onWait && !isWaiting && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="bg-white text-[13.5px]"
              onClick={() => {
                // The button goes away
                boxRef.current?.focus();
                onWait();
              }}
            >
              Daj znać, gdy się uzbiera
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
