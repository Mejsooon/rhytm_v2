"use client";

import * as React from "react";

import { SidebarProvider } from "@/components/ui/sidebar";

type SidebarState = { collapsed: boolean; toggle: () => void };

// null = no provider, so outside the app shell (a guest on 404, an error in the root)
const SidebarContext = React.createContext<SidebarState | null>(null);

// Without a provider (such as tests of single views) the sidebar is expanded and the toggle does nothing
export function useSidebarState(): SidebarState {
  return React.useContext(SidebarContext) ?? { collapsed: false, toggle: () => {} };
}

export function useInShell(): boolean {
  return React.useContext(SidebarContext) !== null;
}

// The initial value comes from a cookie read on the server, so nothing flashes after a reload. This state is the only
// source of truth: it drives the shadcn SidebarProvider, whose own cookie and Ctrl+B shortcut are off.
export function SidebarStateProvider({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = React.useState(initialCollapsed);
  const collapsedRef = React.useRef(initialCollapsed);

  // The cookie is saved outside the state updater, which must stay pure
  const toggle = React.useCallback(() => {
    const next = !collapsedRef.current;
    collapsedRef.current = next;
    document.cookie = `rhytm_sidebar=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.dataset.sidebar = next ? "collapsed" : "open";
    setCollapsed(next);
  }, []);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        // A held shortcut must not make the sidebar flicker
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        // In a text field too: the shortcut wins and the field stays unchanged
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  const value = React.useMemo(() => ({ collapsed, toggle }), [collapsed, toggle]);
  return (
    <SidebarContext.Provider value={value}>
      <SidebarProvider
        open={!collapsed}
        // SidebarTrigger and SidebarRail pass the new state; switch only when it differs from the current one
        onOpenChange={(open) => {
          if (open === collapsedRef.current) toggle();
        }}
        // The wrapper replaces the former flex row of the shell
        style={{ "--sidebar-width": "240px", "--sidebar-width-icon": "56px" } as React.CSSProperties}
        className="min-h-dvh flex-1"
      >
        {children}
      </SidebarProvider>
    </SidebarContext.Provider>
  );
}
