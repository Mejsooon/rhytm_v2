"use client";

import * as React from "react";

import { SidebarProvider } from "@/components/ui/sidebar";

type StanPaska = { collapsed: boolean; toggle: () => void };

// null = brak providera, czyli poza powłoką aplikacji (gość na 404, błąd w katalogu głównym)
const KontekstPaska = React.createContext<StanPaska | null>(null);

// Bez providera (np. testy pojedynczych widoków) pasek jest rozwinięty, a przełącznik nic nie robi
export function useSidebarState(): StanPaska {
  return React.useContext(KontekstPaska) ?? { collapsed: false, toggle: () => {} };
}

// Czy ekran stoi w powłoce aplikacji; dzwonek i zwijanie w górnym pasku mają sens tylko tam
export function useInShell(): boolean {
  return React.useContext(KontekstPaska) !== null;
}

// Stan paska bocznego: początkowa wartość z ciasteczka czytanego na serwerze (bez mignięcia po odświeżeniu),
// zmiany zapisują ciasteczko rhytm_sidebar, a skrót Ctrl+\ (⌘+\) przełącza pasek z każdego miejsca.
// Ten stan jest jedynym źródłem prawdy: steruje shadcn SidebarProvider (open / onOpenChange), który ma
// wyłączone własne ciasteczko i skrót Ctrl+B, a w środku daje TooltipProvider dla dymków szyny.
export function SidebarStateProvider({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = React.useState(initialCollapsed);
  const collapsedRef = React.useRef(initialCollapsed);

  // Ciasteczko zapisujemy poza updaterem stanu (updater ma być czysty)
  const toggle = React.useCallback(() => {
    const nowy = !collapsedRef.current;
    collapsedRef.current = nowy;
    document.cookie = `rhytm_sidebar=${nowy ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.dataset.sidebar = nowy ? "collapsed" : "open";
    setCollapsed(nowy);
  }, []);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        // Przytrzymany skrót nie ma migać paskiem w kółko
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        // Także w polu tekstowym — skrót ma pierwszeństwo, a pole zostaje bez zmian
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  const wartosc = React.useMemo(() => ({ collapsed, toggle }), [collapsed, toggle]);
  return (
    <KontekstPaska.Provider value={wartosc}>
      <SidebarProvider
        open={!collapsed}
        // SidebarTrigger i SidebarRail podają nowy stan; przełączamy tylko, gdy różni się od bieżącego
        onOpenChange={(otwarty) => {
          if (otwarty === collapsedRef.current) toggle();
        }}
        // Szerokości z makiety: pasek 240 px, szyna 56 px; wrapper zastępuje dotychczasowy wiersz flex powłoki
        style={{ "--sidebar-width": "240px", "--sidebar-width-icon": "56px" } as React.CSSProperties}
        className="min-h-dvh flex-1"
      >
        {children}
      </SidebarProvider>
    </KontekstPaska.Provider>
  );
}
