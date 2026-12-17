import * as React from "react";

import { cn } from "@/lib/utils";

export function MonoLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase",
        className,
      )}
    >
      {children}
    </span>
  );
}

export const FIELD =
  "block h-8 w-full min-w-0 rounded-md border border-field-border bg-white bg-clip-padding px-[11px] text-sm font-normal text-foreground shadow-xs outline-none transition-[box-shadow,border-color] duration-150 placeholder:text-faint-foreground focus:border-ring focus:shadow-halo aria-[invalid=true]:border-destructive-strong aria-[invalid=true]:focus:shadow-[0_0_0_3px_rgba(239,68,68,.16)] disabled:cursor-not-allowed disabled:opacity-[.64]";

export function TextField({
  label,
  error,
  hint,
  webPlaceholder,
  id,
  className,
  ...props
}: {
  label: React.ReactNode;
  error?: string;
  hint?: string;
  // Different placeholder on the web (≥800 px): an overlay visible only while the field is empty
  webPlaceholder?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  const descriptionId = error || hint ? `${inputId}-description` : undefined;
  return (
    <div className="flex flex-col gap-1.5 text-[13px] font-medium">
      <label htmlFor={inputId}>{label}</label>
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={descriptionId}
          className={cn(
            "peer",
            FIELD,
            webPlaceholder && "placeholder:text-transparent",
            className,
          )}
          {...props}
        />
        {webPlaceholder && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-[11px] -translate-y-1/2 text-sm leading-[1.21] text-faint-foreground opacity-0 peer-placeholder-shown:opacity-100"
          >
            {webPlaceholder}
          </span>
        )}
      </div>
      {(error || hint) && (
        <p
          id={descriptionId}
          className={cn(
            "text-xs font-normal",
            error ? "text-destructive-foreground" : "text-muted-foreground",
          )}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
