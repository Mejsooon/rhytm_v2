import * as React from "react";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

type Variant =
  | "primary"
  | "secondary"
  | "soft"
  | "ghost"
  | "destructive"
  | "destructive-outline";
type Size = "xs" | "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // hover keeps the light text, also when the button is an <a>
  primary:
    "bg-primary text-primary-foreground border-primary shadow-[0_1px_2px_rgba(0,0,0,.18)] hover:bg-primary-hover hover:text-primary-foreground",
  secondary:
    "bg-white text-foreground border-input bg-clip-padding shadow-btn hover:bg-panel hover:text-foreground",
  soft: "bg-muted text-foreground border-transparent hover:bg-black/[.07] hover:text-foreground",
  ghost:
    "bg-transparent text-foreground border-transparent hover:bg-accent hover:text-foreground aria-expanded:bg-accent",
  destructive:
    "bg-destructive-strong text-white border-destructive-strong shadow-[inset_0_1px_0_rgba(255,255,255,.16),0_1px_2px_rgba(239,68,68,.24)] hover:bg-destructive-foreground hover:text-white",
  "destructive-outline":
    "bg-white text-destructive-foreground border-input shadow-xs hover:border-destructive/[.32] hover:bg-destructive/[.04] hover:text-destructive-foreground",
};

const SIZES: Record<Size, string> = {
  xs: "h-6 gap-1 rounded-[6px] px-[7px] text-xs",
  sm: "h-7 gap-1.5 px-[9px]",
  md: "h-8 gap-2 px-[11px]",
  lg: "h-9 gap-2 px-[13px]",
};

const ICON_SIZES: Record<Size, string> = {
  xs: "w-6 px-0",
  sm: "w-7 px-0",
  md: "w-8 px-0",
  lg: "w-9 px-0",
};

export function Button({
  variant = "secondary",
  size = "md",
  icon = false,
  asChild = false,
  className,
  type,
  ...props
}: {
  variant?: Variant;
  size?: Size;
  icon?: boolean;
  asChild?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      // type="button" by default, so a <button> never submits a form by accident
      {...(asChild ? {} : { type: type ?? "button" })}
      className={cn(
        "relative inline-flex flex-none cursor-pointer items-center justify-center rounded-md border text-sm leading-none font-medium whitespace-nowrap no-underline transition-[box-shadow,background-color,color] duration-150 outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-[.64] disabled:shadow-none aria-disabled:cursor-not-allowed aria-disabled:opacity-[.64] aria-disabled:shadow-none [&_svg]:flex-none [&_svg]:opacity-80",
        VARIANTS[variant],
        SIZES[size],
        icon && ICON_SIZES[size],
        className,
      )}
      {...props}
    />
  );
}
