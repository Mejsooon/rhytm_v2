"use client";

// "Dodaj blok" and "Zapisz bieg" in the desktop app: from the icon by the clock and with Ctrl/⌘ ⇧ B and R. They do the
// same as the entries in ⌘K.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { quickHref } from "@/features/today/quick-request";
import { desktopBridge, type DesktopCommand } from "@/lib/desktop";

const KEYS: Record<string, DesktopCommand> = { b: "add-block", r: "log-run" };

export function DesktopCommands() {
  const router = useRouter();

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    function run(command: DesktopCommand) {
      // An open form would lose what was typed. The locked vault is a form with this role on the screen itself, and a
      // screen that was left stays in the document hidden. The same check is in desktop/src/main.ts
      const dialogs = [...document.querySelectorAll("[role=dialog]:not(form), [role=alertdialog]")];
      if (dialogs.some((dialog) => dialog.checkVisibility())) return;
      if (command === "add-block") router.push(quickHref("blok"));
      if (command === "log-run") router.push("/sport?nowy=bieg");
    }
    function onKeyDown(e: KeyboardEvent) {
      const command = (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey ? KEYS[e.key.toLowerCase()] : undefined;
      if (!command) return;
      e.preventDefault();
      // The page editor uses Ctrl ⇧ B for a quote
      e.stopPropagation();
      if (!e.repeat) run(command);
    }
    const stop = bridge.onCommand(run);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      stop();
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [router]);

  return null;
}
