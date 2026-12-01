"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { TAB_ITEMS } from "./nav-items";

// Dolny pasek telefonu (MNTabBar.dc.html, .mn-tab): 5 pozycji, widoczny tylko poniżej 800 px.
// Wysokość --tabbar-h = 56 px treści + dolny odstęp max(8 px, safe-area) (w makiecie 84 px w ramce 390×844);
// w poziomie omija boczne wcięcia (notch) przez safe-area. Aktywna ikona w pigułce 52×30 na limonkowym tle.
// Aktywna pozycja wynika z prefiksu trasy (href albo alsoActive z TAB_ITEMS, np. /hasla → „Więcej”).
export function TabBar() {
  const sciezka = usePathname();

  return (
    <nav
      aria-label="Główne sekcje"
      className="fixed inset-x-0 bottom-0 z-40 grid h-(--tabbar-h) grid-cols-5 border-t border-black/7 bg-white/94 pt-1.5 pr-[max(8px,env(safe-area-inset-right))] pl-[max(8px,env(safe-area-inset-left))] pb-[max(8px,env(safe-area-inset-bottom))] text-[11px] backdrop-blur-[12px] min-[800px]:hidden"
    >
      {TAB_ITEMS.map(({ key, label, href, icon: Ikona, alsoActive = [] }) => {
        const aktywna = [href, ...alsoActive].some(
          (prefiks) => sciezka === prefiks || sciezka.startsWith(`${prefiks}/`),
        );
        return (
          <Link
            key={key}
            href={href}
            aria-current={aktywna ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-col items-center gap-[3px] rounded-[8px] pt-1 no-underline outline-none focus-visible:shadow-focus",
              aktywna ? "font-semibold text-foreground" : "font-medium text-[#71717a] hover:text-foreground",
            )}
          >
            <i className={cn("grid h-[30px] w-[52px] place-items-center rounded-full not-italic", aktywna && "bg-lime")}>
              <Ikona size={22} strokeWidth={2} aria-hidden="true" />
            </i>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
