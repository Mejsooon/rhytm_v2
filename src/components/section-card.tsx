// A section of a screen: a white card on the full width with the heading ":: 03 · TYDZIEŃ · …" (13 px)
import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export const SECTION_LINK = "kk-13 flex-none whitespace-nowrap underline hover:text-[#18181b]";

// A lower heading for sections with tabs or a switch on the right: 56 px whatever stands there (className)
export const SECTION_LOW_HEADING = "[&>div:first-child]:min-h-14 [&>div:first-child]:py-2.5";

export function SectionCard({
  num,
  name,
  meta,
  side,
  top,
  className,
  children,
  ...props
}: Omit<ComponentProps<"section">, "aria-labelledby"> & {
  num?: string;
  name: string;
  // After the name, following "·"
  meta?: ReactNode;
  // On the right side of the heading: a link (SECTION_LINK), a sum or a button
  side?: ReactNode;
  // Above the heading: a picture
  top?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section {...props} aria-labelledby={headingId} className={cn("min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs", className)}>
      {top}
      <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
        <h2 className="kk-13 m-0 truncate font-normal" id={headingId}>
          :: {num && `${num} · `}
          <b>{name}</b>
          {(meta || meta === 0) && <> · {meta}</>}
        </h2>
        {side}
      </div>
      {children}
    </section>
  );
}
