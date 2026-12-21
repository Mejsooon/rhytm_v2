"use client";

import { useRef } from "react";

// Open dialogs from the top one: where focus returns, the frame of the dialog and the dialog below
type OpenDialog = { returnTo: Element | null; frame: Element; below: OpenDialog | null };
let topDialog: OpenDialog | null = null;

// For a dialog without a button of its own: after closing focus returns to the element from before opening
export function useReturnFocus() {
  const ownDialog = useRef<OpenDialog | null>(null);
  return {
    onOpenAutoFocus: (e: Event) => {
      // A dialog opened from a menu: the menu item is about to disappear, so focus returns to the button of that menu
      const menu = document.activeElement?.closest("[role=menu]");
      const returnTo = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : document.activeElement;
      // A dialog in place of the previous one ("Zaplanuj ten bieg"): the clicked button disappeared with it, so take
      // over its return target
      const replaced = topDialog && !topDialog.frame.isConnected ? topDialog : null;
      ownDialog.current = {
        returnTo: replaced && returnTo === document.body ? replaced.returnTo : returnTo,
        frame: e.currentTarget as Element,
        below: replaced ? replaced.below : topDialog,
      };
      topDialog = ownDialog.current;
    },
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const dialog = ownDialog.current;
      // A new dialog took the place of this one and already holds focus
      const takenOver = topDialog !== dialog && topDialog?.frame.isConnected;
      while (topDialog && !topDialog.frame.isConnected) topDialog = topDialog.below;
      if (!dialog || takenOver) return;
      // A button disabled while saving gives focus to the page: then it returns to the dialog below, not behind it
      const target = dialog.returnTo !== document.body && dialog.returnTo?.isConnected ? dialog.returnTo : dialog.below?.frame;
      if (target instanceof HTMLElement) target.focus();
    },
  };
}
