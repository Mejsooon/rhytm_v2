"use client";

import { Eye, EyeOff, TriangleAlert } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { FieldError, INPUT } from "./parts";

// data-password tells the figure next to the form to cover its eyes. The field is controlled because React 19 clears
// uncontrolled fields after a form action.
export function PasswordInput({
  name,
  label,
  autoComplete,
  placeholder,
  value,
  onChange,
  error,
  rightLink,
}: {
  name: string;
  label: string;
  autoComplete: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  rightLink?: ReactNode;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const checkCaps = (e: KeyboardEvent) => setCaps(e.getModifierState("CapsLock"));

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="kk-12">
          {label}
        </label>
        {rightLink}
      </div>
      <div data-password="" className="relative">
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={checkCaps}
          onKeyDown={checkCaps}
          onBlur={() => setCaps(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(INPUT, "pr-11")}
        />
        <button
          type="button"
          aria-label={shown ? "Ukryj hasło" : "Pokaż hasło"}
          aria-pressed={shown}
          // Focus stays in the field, so the figure peeks right away
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((v) => !v)}
          className="absolute top-1 right-1 grid size-7 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
        >
          {shown ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      {caps && (
        <span role="status" className="kk-12 flex items-center gap-1.5 text-[#b54708]">
          <TriangleAlert aria-hidden="true" className="size-3.5" />
          Caps Lock jest włączony
        </span>
      )}
    </div>
  );
}
