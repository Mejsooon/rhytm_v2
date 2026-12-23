"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, FormDialog } from "@/components/controls";
import { LIMIT_EVENT, LIMIT_INFO, limitTitle, PRICE, type LimitKind } from "./limits";

// Opened by showLimit()
export function LimitDialog() {
  const [kind, setKind] = useState<LimitKind | null>(null);
  useEffect(() => {
    const onLimit = (e: Event) => setKind((e as CustomEvent<LimitKind>).detail);
    window.addEventListener(LIMIT_EVENT, onLimit);
    return () => window.removeEventListener(LIMIT_EVENT, onLimit);
  }, []);
  if (!kind) return null;
  const close = () => setKind(null);
  const { module, unit, limit } = LIMIT_INFO[kind];

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && close()}
      title={limitTitle(kind)}
      description="To limit planu Free. Pro nie ma limitów w żadnym module."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Nie teraz
          </Button>
          <Button asChild variant="primary">
            <Link href="/ustawienia/plan" onClick={close}>
              Porównaj plany · {PRICE.pro.month} / mies.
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
        {kind === "modules"
          ? "Możesz też zwolnić miejsce: usuń z konta moduł, którego nie używasz. Jego dane zostaną."
          : "Możesz też zwolnić miejsce: ukończ, zarchiwizuj albo usuń coś, czego nie używasz. To, co już masz, zostaje."}
      </p>
    </FormDialog>
  );
}
