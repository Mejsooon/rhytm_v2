"use client";

// "Ułóż plan": every entry asks for a plan in a new conversation
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Access } from "./access";
import { offsetAbove, PANEL, TOOL } from "./chat-composer";
import { onDay } from "./chat-texts";
import { ASSISTANT_LIMITS } from "./limits";
import { ASSISTANT_SETTINGS_HREF } from "./settings-href";
import { offeredModules, type ChangeModule, type SourceKey } from "./sources";
import type { AssistantChat } from "./use-assistant-chat";

const PLANS: { module: ChangeModule; name: string; description: string; text: string; sources: SourceKey[] }[] = [
  { module: "calendar", name: "Tydzień", description: "bloki w wolnych miejscach Kalendarza", text: "Ułóż mi następny tydzień", sources: ["calendar", "projects"] },
  { module: "sport", name: "Trening", description: "4 tygodnie biegania albo siłowni", text: "Ułóż mi plan treningu na 4 tygodnie", sources: ["sport", "calendar"] },
  { module: "food", name: "Jadłospis", description: "7 dni z Twoich przepisów", text: "Ułóż mi jadłospis na przyszły tydzień", sources: ["food", "sport"] },
];
const ITEM = "min-h-9 rounded-md px-2 py-1 no-underline";
const Entry = ({ name, description }: { name: string; description: string }) => (
  <span className="flex flex-1 flex-col text-[13.5px] leading-5">
    {name} <small className="text-xs leading-4 text-muted-foreground">{description}</small>
  </span>
);

export function PlanMenu({ chat, access, disabled, focusField }: { chat: AssistantChat; access: Access; disabled: boolean; focusField: () => void }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  // Next keeps the left screen in <Activity>
  useLayoutEffect(() => () => setIsOpen(false), []);
  const { plan: used, resetsOn } = chat.usage;
  const max = ASSISTANT_LIMITS[access.plan].plan;
  const offered = offeredModules(access.accountModules);

  return (
    <DropdownMenu
      modal={false}
      open={isOpen}
      onOpenChange={(open) => {
        if (open) setOffset(offsetAbove(triggerRef.current));
        setIsOpen(open);
      }}
    >
      <DropdownMenuTrigger ref={triggerRef} type="button" disabled={disabled} className={TOOL}>
        <CalendarCheck size={15} aria-hidden="true" />
        Ułóż plan
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={offset}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          focusField();
        }}
        className={cn(PANEL, "w-[300px]")}
      >
        <DropdownMenuLabel className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">{used >= max ? `Limit na ten miesiąc wykorzystany, od nowa ${onDay(resetsOn)}` : `Zostało ${max - used} z ${max} w tym miesiącu`}</DropdownMenuLabel>
        {PLANS.filter(({ module }) => offered.includes(module)).map(({ module, name, description, text, sources }) =>
          access.changeModules.includes(module) ? (
            <DropdownMenuItem key={module} disabled={used >= max} onSelect={() => chat.startPlan(text, sources.filter((key) => access.sources.includes(key)))} className={ITEM}>
              <Entry name={name} description={description} />
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={module} asChild className={cn(ITEM, "text-muted-foreground")}>
              <Link href={ASSISTANT_SETTINGS_HREF}>
                <Entry name={name} description="Włącz zmiany w Ustawieniach" />
              </Link>
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
