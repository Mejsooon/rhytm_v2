"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Button } from "./button";
import { FIELD } from "./field";
import { matchesWord } from "./match-word";

export function WordConfirm({
  word,
  label,
  confirmLabel,
  onConfirm,
  destructive = false,
  value,
  onValueChange,
  hideButton = false,
  labelClassName,
}: {
  word: string;
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
  // Optional control from outside, for example when the confirm button is in the dialog footer
  value?: string;
  onValueChange?: (v: string) => void;
  hideButton?: boolean;
  labelClassName?: string;
}) {
  const [local, setLocal] = React.useState("");
  const typed = value ?? local;
  const setTyped = (v: string) => {
    setLocal(v);
    onValueChange?.(v);
  };
  const matches = matchesWord(typed, word);

  const parts = label.split(word);

  return (
    <div className="flex flex-col gap-3.5">
      <label className={cn("flex flex-col gap-1.5 text-[13px] font-medium", labelClassName)}>
        <span>
          {parts.map((part, i) => (
            <React.Fragment key={i}>
              {i > 0 && (
                <span className="rounded-[4px] border border-input bg-muted px-[5px] font-mono">
                  {word}
                </span>
              )}
              {part}
            </React.Fragment>
          ))}
        </span>
        <input
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={word}
          autoComplete="off"
          className={cn(FIELD, "font-mono")}
        />
      </label>
      {!hideButton && (
      <div className="flex justify-end">
        <Button
          variant={destructive ? "destructive" : "primary"}
          aria-disabled={!matches}
          onClick={() => {
            if (matches) onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
      )}
    </div>
  );
}
