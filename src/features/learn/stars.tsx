"use client";

// Ocena 1–5 gwiazdkami (.stars w CMLearnBooks): najechanie pokazuje wybór, strzałki zmieniają ocenę z klawiatury.
import { RadioGroup } from "radix-ui";

import { cn } from "@/lib/utils";

export function Stars({ value, onChange, label, big = false }: { value: number; onChange: (n: number) => void; label: string; big?: boolean }) {
  return (
    <RadioGroup.Root
      aria-label={label}
      orientation="horizontal"
      value={value ? String(value) : ""}
      onValueChange={(v) => onChange(Number(v))}
      className="group/oceny inline-flex items-center gap-px"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <RadioGroup.Item
          key={n}
          value={String(n)}
          aria-label={`${n} z 5`}
          className={cn(
            "grid cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 transition-[color,scale] duration-100 outline-none group-hover/oceny:text-[#e2b53c] hover:scale-115 focus-visible:shadow-focus [button:hover~&]:text-[#e4e4e7]!",
            big ? "size-8" : "size-[18px]",
            n <= value ? "text-[#e2b53c]" : "text-[#e4e4e7]",
          )}
        >
          <Gwiazdka className={big ? "size-[26px]" : "size-[13px]"} />
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export function Gwiazdka({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.3 6.1 20.5l1.3-6.6L2.5 9.4l6.6-.8z" />
    </svg>
  );
}
