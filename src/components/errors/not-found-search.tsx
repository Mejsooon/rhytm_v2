"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";

import { Kbd } from "@/components/controls";
import { hrefAllowed } from "@/features/modules/model";
import { useAccountModules } from "@/features/modules/modules-context";
import { bezOgonkow } from "@/features/pages/table-model";

const PAGES: { title: string; description: string; href: string; color: string }[] = [
  { title: "Dziś", description: "plan dnia, podsumowanie", href: "/dzis", color: "bg-[#fef3c7] text-[#713f12]" },
  { title: "Kalendarz", description: "bloki czasu na tydzień", href: "/kalendarz", color: "bg-[#eff6ff] text-[#1d4ed8]" },
  { title: "Sport", description: "bieganie i treningi", href: "/sport", color: "bg-[#fef6e0] text-[#92400e]" },
  { title: "Nawyki i sen", description: "odhaczanie i heatmapa", href: "/nawyki", color: "bg-brand-soft text-brand-foreground" },
  { title: "Pieniądze", description: "koszty, konta i subskrypcje", href: "/pieniadze", color: "bg-[#ecfdf3] text-[#15803d]" },
  { title: "Hasła", description: "sejf", href: "/hasla", color: "bg-subtle text-[#3f3f46]" },
  { title: "Nauka", description: "książki i kursy", href: "/nauka", color: "bg-[#fdf6dc] text-[#7a5a06]" },
  { title: "Projekty", description: "postęp, terminy i zadania", href: "/projekty", color: "bg-brand-soft text-brand-foreground" },
  { title: "Podróże", description: "wyjazdy, rezerwacje i plan dni", href: "/podroze", color: "bg-[#fdf2f8] text-[#be185d]" },
  { title: "Odżywianie", description: "posiłki, przepisy i zakupy", href: "/odzywianie", color: "bg-[#fff1e8] text-[#9a3412]" },
  { title: "Kosz", description: "usunięte rzeczy · 30 dni", href: "/ustawienia/kosz", color: "bg-subtle text-[#3f3f46]" },
  { title: "Ustawienia", description: "profil, plan, powiadomienia", href: "/ustawienia/ogolne", color: "bg-subtle text-[#3f3f46]" },
];

export function NotFoundSearch() {
  const [query, setQuery] = React.useState("");
  const trimmed = query.trim();
  const modules = useAccountModules();
  const pages = PAGES.filter((p) => hrefAllowed(p.href, modules));
  const matches = trimmed ? pages.filter((p) => bezOgonkow(`${p.title} ${p.description}`).includes(bezOgonkow(trimmed))) : pages.slice(0, 6);

  return (
    <section aria-labelledby="nf-t" className="overflow-hidden rounded-lg border border-border bg-white shadow-card">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 id="nf-t" className="m-0 text-base font-semibold">
          Czego szukasz?
        </h2>
        <Kbd>Ctrl K</Kbd>
      </div>
      <div className="px-4 py-3">
        <div className="relative">
          <Search size={16} aria-hidden="true" className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Szukaj strony lub modułu"
            placeholder="Szukaj strony lub modułu"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 w-full rounded-lg border border-input bg-white pr-3 pl-[34px] text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          />
        </div>
      </div>
      <div id="nf-list" className="flex flex-col border-t border-border-soft">
        {matches.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="flex items-center gap-3 border-t border-border-soft px-4 py-3 text-sm text-foreground no-underline first:border-t-0 hover:bg-[#fafafa]"
          >
            <span aria-hidden="true" className={`grid size-[30px] flex-none place-items-center rounded-lg text-xs font-semibold ${p.color}`}>
              {p.title.slice(0, 2).toLocaleUpperCase("pl")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{p.title}</span>
              <span className="text-xs text-muted-foreground">{p.description}</span>
            </span>
            <ChevronRight size={14} aria-hidden="true" className="ml-auto text-muted-foreground" />
          </Link>
        ))}
        {matches.length === 0 && <div className="px-4 py-7 text-center text-sm text-muted-foreground">Nic nie pasuje do „{trimmed}”.</div>}
      </div>
    </section>
  );
}
