"use client";

import { useId } from "react";
import { Check, Flag } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { returnChoices, returnText, type ReturnDay } from "./return-dates";

const ITEM = "min-h-9 cursor-pointer gap-2.5 rounded-md px-2 py-1 text-[13.5px] leading-5 focus:bg-black/[.04] focus:text-foreground";

// In the header of a conversation: when the assistant comes back to it
export function ReturnFlag({ day, today, onPick, onDrop }: { day: ReturnDay | undefined; today: IsoDate; onPick: (date: IsoDate) => void; onDrop: () => void }) {
  const labelId = useId();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title="Kiedy asystent ma wrócić do tej rozmowy"
        className="inline-flex h-6 flex-none cursor-pointer items-center gap-[5px] rounded-md border border-input bg-white px-2 text-xs font-medium whitespace-nowrap text-[#3f3f46] outline-none hover:bg-[#fafaf9] focus-visible:shadow-focus"
      >
        <Flag size={12} aria-hidden="true" className="text-brand" />
        {day ? returnText(day) : "Ustaw powrót"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} loop aria-labelledby={labelId} className="w-60 rounded-[10px] border-border p-1 shadow-lg">
        <DropdownMenuLabel id={labelId} className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
          Kiedy mam wrócić?
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={day ?? ""} onValueChange={onPick}>
          {returnChoices(today).map(({ date, label, note }) => (
            // The check on the right instead of the shadcn dot (the first span)
            <DropdownMenuRadioItem key={date} value={date} className={cn(ITEM, "group/date [&>span:first-child]:hidden")}>
              <span className="flex flex-1 flex-col">
                {label} <small className="text-xs leading-5 text-muted-foreground">{note}</small>
              </span>
              <Check aria-hidden="true" className="invisible size-3.5 text-brand group-data-[state=checked]/date:visible" />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {day && (
          <>
            <DropdownMenuSeparator className="mx-0 bg-border" />
            <DropdownMenuItem className={ITEM} onSelect={onDrop}>
              Nie wracaj do tego
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
