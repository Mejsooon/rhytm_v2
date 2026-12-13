"use client";

// Ocena 1–5 gwiazdkami (.stars w CMLearnBooks): najechanie pokazuje wybór, strzałki zmieniają ocenę z klawiatury.
// Zwykłe pola radio zamiast Radix: tam szybkie naciśnięcie strzałki przesuwa sam fokus, a na półce mogą być setki ocen.
import { useId } from "react";

import { cn } from "@/lib/utils";

const POLE = { sm: "size-4", md: "size-[18px]", lg: "size-8" };

export function Stars({ value, onChange, label, size }: { value: number; onChange: (n: number) => void; label: string; size: keyof typeof POLE }) {
  const nazwa = useId();
  return (
    <span role="radiogroup" aria-label={label} className="group/oceny inline-flex items-center gap-px">
      {[1, 2, 3, 4, 5].map((n) => (
        <label
          key={n}
          className={cn(
            "relative grid cursor-pointer place-items-center rounded-sm transition-[color,scale] duration-100 group-hover/oceny:text-[#e2b53c] hover:scale-115 has-focus-visible:shadow-focus [label:hover~&]:text-[#e4e4e7]!",
            POLE[size],
            n <= value ? "text-[#e2b53c]" : "text-[#e4e4e7]",
          )}
        >
          <input
            type="radio"
            name={nazwa}
            value={n}
            checked={n === value}
            onChange={() => onChange(n)}
            aria-label={`${n} z 5`}
            className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          />
          <Gwiazdka className={size === "lg" ? "size-[26px]" : "size-[13px]"} />
        </label>
      ))}
    </span>
  );
}

export function Gwiazdka({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.3 6.1 20.5l1.3-6.6L2.5 9.4l6.6-.8z" />
    </svg>
  );
}
