"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, FormDialog } from "@/components/controls";
import { cn } from "@/lib/utils";
import { LIMIT_EVENT, LIMIT_TITLES, type LimitKind } from "./limits";

const OPISY: Record<LimitKind, string> = {
  pages: "Na planie Free możesz mieć 5 stron. Pro nie ma limitu.",
  habits: "Na planie Free możesz śledzić 10 nawyków. Pro nie ma limitu.",
  templates: "Na planie Free możesz mieć 3 szablony treningów. Pro nie ma limitu.",
};

const WIERSZE: [LimitKind | null, string, string, string][] = [
  ["templates", "Szablony treningów", "3", "bez limitu"],
  ["pages", "Strony", "5", "bez limitu"],
  ["habits", "Nawyki", "10", "bez limitu"],
  [null, "Historia statystyk (wkrótce)", "6 mies.", "pełna"],
  [null, "Import z Garmin / Amazfit (wkrótce)", "—", "✓"],
];

// Okno limitu (S2LimitDialog; na telefonie arkusz jak CMLimitSheet). Otwiera je showLimit().
export function LimitDialog() {
  const [rodzaj, setRodzaj] = useState<LimitKind | null>(null);
  useEffect(() => {
    const otworz = (e: Event) => setRodzaj((e as CustomEvent<LimitKind>).detail);
    window.addEventListener(LIMIT_EVENT, otworz);
    return () => window.removeEventListener(LIMIT_EVENT, otworz);
  }, []);
  if (!rodzaj) return null;
  const zamknij = () => setRodzaj(null);

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && zamknij()}
      title={LIMIT_TITLES[rodzaj]}
      description={OPISY[rodzaj]}
      descriptionClassName="max-[799px]:block"
      footer={
        <>
          <Button variant="ghost" onClick={zamknij}>
            Nie teraz
          </Button>
          <Button asChild variant="primary">
            <Link href="/ustawienia/plan" onClick={zamknij}>
              Przejdź na Pro · 9,99 zł / mies.
            </Link>
          </Button>
        </>
      }
    >
      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-lg border border-border text-[13px]">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="px-3.5 py-2 text-left font-medium">
              <span className="sr-only">Cecha</span>
            </th>
            <th className="px-3.5 py-2 text-left font-medium">Free</th>
            <th className="px-3.5 py-2 text-left font-medium">Pro</th>
          </tr>
        </thead>
        <tbody>
          {WIERSZE.map(([k, nazwa, free, pro]) => (
            <tr key={nazwa} className={cn(k === rodzaj && "bg-[#fff7ed] font-medium")}>
              <th scope="row" className="border-t border-border-soft px-3.5 py-2 text-left font-[inherit]">
                {nazwa}
              </th>
              <td className="border-t border-border-soft px-3.5 py-2">{free}</td>
              <td className="border-t border-border-soft px-3.5 py-2">{pro}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 text-xs text-muted-foreground">
        Możesz też zwolnić miejsce: usuń albo zarchiwizuj coś, czego nie używasz.
      </p>
    </FormDialog>
  );
}
