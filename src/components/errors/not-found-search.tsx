"use client";

// Karta „Czego szukasz?” na 404 (NWNotFound): filtr po tytułach i opisach stron, bez zapytań do serwera i bez modułów spoza konta.
import * as React from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";

import { Kbd } from "@/components/controls";
import { hrefAllowed } from "@/features/modules/model";
import { useAccountModules } from "@/features/modules/modules-context";
import { bezOgonkow } from "@/features/pages/table-model";

const STRONY: { tytul: string; opis: string; href: string; kolor: string }[] = [
  { tytul: "Dziś", opis: "plan dnia, podsumowanie", href: "/dzis", kolor: "bg-[#fef3c7] text-[#713f12]" },
  { tytul: "Kalendarz", opis: "bloki czasu na tydzień", href: "/kalendarz", kolor: "bg-[#eff6ff] text-[#1d4ed8]" },
  { tytul: "Sport", opis: "bieganie i treningi", href: "/sport", kolor: "bg-[#fef6e0] text-[#92400e]" },
  { tytul: "Nawyki i sen", opis: "odhaczanie i heatmapa", href: "/nawyki", kolor: "bg-brand-soft text-brand-foreground" },
  { tytul: "Pieniądze", opis: "koszty, konta i subskrypcje", href: "/pieniadze", kolor: "bg-[#ecfdf3] text-[#15803d]" },
  { tytul: "Hasła", opis: "sejf", href: "/hasla", kolor: "bg-subtle text-[#3f3f46]" },
  { tytul: "Nauka", opis: "książki i kursy", href: "/nauka", kolor: "bg-[#fdf6dc] text-[#7a5a06]" },
  { tytul: "Projekty", opis: "postęp, terminy i zadania", href: "/projekty", kolor: "bg-brand-soft text-brand-foreground" },
  { tytul: "Podróże", opis: "wyjazdy, rezerwacje i plan dni", href: "/podroze", kolor: "bg-[#fdf2f8] text-[#be185d]" },
  { tytul: "Odżywianie", opis: "posiłki, przepisy i zakupy", href: "/odzywianie", kolor: "bg-[#fff1e8] text-[#9a3412]" },
  { tytul: "Kosz", opis: "usunięte rzeczy · 30 dni", href: "/ustawienia/kosz", kolor: "bg-subtle text-[#3f3f46]" },
  { tytul: "Ustawienia", opis: "profil, plan, powiadomienia", href: "/ustawienia/ogolne", kolor: "bg-subtle text-[#3f3f46]" },
];

export function NotFoundSearch() {
  const [fraza, setFraza] = React.useState("");
  const przycieta = fraza.trim();
  const moduly = useAccountModules();
  const strony = STRONY.filter((s) => hrefAllowed(s.href, moduly));
  const trafienia = przycieta ? strony.filter((s) => bezOgonkow(`${s.tytul} ${s.opis}`).includes(bezOgonkow(przycieta))) : strony.slice(0, 6);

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
            value={fraza}
            onChange={(e) => setFraza(e.target.value)}
            className="h-8 w-full rounded-lg border border-input bg-white pr-3 pl-[34px] text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          />
        </div>
      </div>
      <div id="nf-list" className="flex flex-col border-t border-border-soft">
        {trafienia.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="flex items-center gap-3 border-t border-border-soft px-4 py-3 text-sm text-foreground no-underline first:border-t-0 hover:bg-[#fafafa]"
          >
            <span aria-hidden="true" className={`grid size-[30px] flex-none place-items-center rounded-lg text-xs font-semibold ${s.kolor}`}>
              {s.tytul.slice(0, 2).toLocaleUpperCase("pl")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{s.tytul}</span>
              <span className="text-xs text-muted-foreground">{s.opis}</span>
            </span>
            <ChevronRight size={14} aria-hidden="true" className="ml-auto text-muted-foreground" />
          </Link>
        ))}
        {trafienia.length === 0 && <div className="px-4 py-7 text-center text-sm text-muted-foreground">Nic nie pasuje do „{przycieta}”.</div>}
      </div>
    </section>
  );
}
