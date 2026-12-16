"use client";

import { Eye, EyeOff, TriangleAlert } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { FieldError, INPUT } from "./parts";

// Pole hasła z „Pokaż hasło” i ostrzeżeniem o Caps Locku (CMLoginBoard, .pw).
// data-haslo: po tym znaczniku ludzik obok wie, że ma zasłonić oczy.
// Pole jest sterowane: React 19 czyści niesterowane pola po akcji formularza.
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
  const sprawdzCaps = (e: KeyboardEvent) => setCaps(e.getModifierState("CapsLock"));

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="kk">
          {label}
        </label>
        {rightLink}
      </div>
      <div data-haslo="" className="relative">
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={sprawdzCaps}
          onKeyDown={sprawdzCaps}
          onBlur={() => setCaps(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-blad` : undefined}
          className={cn(INPUT, "pr-11")}
        />
        <button
          type="button"
          aria-label={shown ? "Ukryj hasło" : "Pokaż hasło"}
          aria-pressed={shown}
          // Kursor zostaje w polu, więc ludzik od razu zerka
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((v) => !v)}
          className="absolute top-1 right-1 grid size-7 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-foreground focus-visible:shadow-focus"
        >
          {shown ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
      </div>
      {error && <FieldError id={`${id}-blad`}>{error}</FieldError>}
      {caps && (
        <span role="status" className="kk flex items-center gap-1.5 text-[#b54708]">
          <TriangleAlert aria-hidden="true" className="size-3.5" />
          Caps Lock jest włączony
        </span>
      )}
    </div>
  );
}
