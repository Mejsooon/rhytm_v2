"use client";

import * as React from "react";

import { SidebarTrigger } from "@/components/ui/sidebar";
import { useInShell, useSidebarState } from "./sidebar-state";

// Przycisk schowania/pokazania paska bocznego w górnym pasku web (makieta CMToday: ikona panelu przed „rhytm”).
// Wspólny dla ModuleHeader i własnych nagłówków ekranów; skrót Ctrl+\ obsługuje SidebarStateProvider.
// shadcn SidebarTrigger przełącza SidebarProvider, którym steruje useSidebarState; nazwa dostępna po polsku z aria-label.
export function HeaderSidebarToggle() {
  const wPowloce = useInShell();
  const { collapsed } = useSidebarState();
  // Skrót w podpowiedzi zależy od systemu; na serwerze Ctrl, żeby HTML się zgadzał (po hydratacji ⌘ na Macu)
  const mac = React.useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  // Poza powłoką (gość na 404) nie ma paska do zwijania
  if (!wPowloce) return null;
  const etykieta = collapsed ? "Pokaż pasek boczny" : "Schowaj pasek boczny";
  return (
    <SidebarTrigger
      aria-label={etykieta}
      title={`${etykieta} · ${mac ? "⌘+\\" : "Ctrl+\\"}`}
      className="size-7 flex-none text-muted-foreground max-[799px]:hidden [&_svg]:size-[15px]"
    />
  );
}
