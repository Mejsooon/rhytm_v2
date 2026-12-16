"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, FormDialog } from "@/components/controls";
import { LIMIT_EVENT, LIMIT_INFO, limitTitle, PRICE, type LimitKind } from "./limits";

// Okno limitu planu Free. Otwiera je showLimit().
export function LimitDialog() {
  const [rodzaj, setRodzaj] = useState<LimitKind | null>(null);
  useEffect(() => {
    const otworz = (e: Event) => setRodzaj((e as CustomEvent<LimitKind>).detail);
    window.addEventListener(LIMIT_EVENT, otworz);
    return () => window.removeEventListener(LIMIT_EVENT, otworz);
  }, []);
  if (!rodzaj) return null;
  const zamknij = () => setRodzaj(null);
  const { module, unit, limit } = LIMIT_INFO[rodzaj];

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && zamknij()}
      title={limitTitle(rodzaj)}
      description="To limit planu Free. Pro nie ma limitów w żadnym module."
      footer={
        <>
          <Button variant="ghost" onClick={zamknij}>
            Nie teraz
          </Button>
          <Button asChild variant="primary">
            <Link href="/ustawienia/plan" onClick={zamknij}>
              Porównaj plany · {PRICE.month} / mies.
            </Link>
          </Button>
        </>
      }
    >
      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-lg border border-border text-[13px]">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="px-3.5 py-2 text-left font-medium">{module}</th>
            <th className="px-3.5 py-2 text-left font-medium">Free</th>
            <th className="px-3.5 py-2 text-left font-medium">Pro</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="border-t border-border-soft px-3.5 py-2 text-left font-[inherit]">
              {unit}
            </th>
            <td className="border-t border-border-soft px-3.5 py-2">{limit}</td>
            <td className="border-t border-border-soft px-3.5 py-2">bez limitu</td>
          </tr>
        </tbody>
      </table>
      <p className="m-0 text-xs text-muted-foreground">
        Możesz też zwolnić miejsce: ukończ, zarchiwizuj albo usuń coś, czego nie używasz. To, co już masz, zostaje.
      </p>
    </FormDialog>
  );
}
