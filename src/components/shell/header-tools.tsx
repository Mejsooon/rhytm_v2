"use client";

import * as React from "react";

import { SidebarTrigger } from "@/components/ui/sidebar";
import { useInShell, useSidebarState } from "./sidebar-state";

export function HeaderSidebarToggle() {
  const inShell = useInShell();
  const { collapsed } = useSidebarState();
  // Ctrl on the server so that the HTML matches; ⌘ on a Mac after hydration
  const mac = React.useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  // Outside the shell (a guest on 404) there is no sidebar to collapse
  if (!inShell) return null;
  const label = collapsed ? "Pokaż pasek boczny" : "Schowaj pasek boczny";
  return (
    <SidebarTrigger
      aria-label={label}
      title={`${label} · ${mac ? "⌘+\\" : "Ctrl+\\"}`}
      className="size-7 flex-none text-muted-foreground [&_svg]:size-[15px]"
    />
  );
}
