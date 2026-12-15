"use client";

// Panel „Budżet” (CMTrip 05): rezerwacje + plan dni + inne wydatki (r. 11) i dopisywanie innych wydatków (r. 16)
import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseAmount } from "@/features/money/model";
import { FERR } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { dm, otherExpenses, paymentText, tripBudget, tripZl } from "./model";
import { ZLY_WYDATEK } from "./schemas";
import type { TripSideProps } from "./trip-side";
import { LINK, POLE_PANELU, SidePanel } from "./trip-ui";
import { useRowFocus } from "./use-row-focus";

const PUSTE = { id: "", nazwa: "", kwota: "" };

export function BudgetPanel({ page, save }: Pick<TripSideProps, "page" | "save">) {
  const { trip, payments } = page.data;
  const zl = (gr: number) => tripZl(gr, page.currency);
  const b = tripBudget(page.data);
  const czesci = [
    { t: "Rezerwacje", v: b.bookings, c: "#2f5fd0" },
    { t: "Plan dni", v: b.plan, c: "#3f7350" },
    { t: "Inne wydatki", v: b.other, c: "#a1a1aa" },
  ];
  // Zwroty zostawione w innych wydatkach mogą dać wartość ujemną, pasek jej nie rysuje
  const skala = Math.max(trip.budget, czesci.reduce((a, p) => a + Math.max(0, p.v), 0));
  const wydatki = otherExpenses(payments).sort((x, y) => y.date.localeCompare(x.date) || y.createdAt.localeCompare(x.createdAt));

  const fokusPoUsunieciu = useRowFocus();
  const [pola, setPola] = useState(PUSTE);
  const [proba, setProba] = useState(false);
  const nazwa = pola.nazwa.trim();
  const kwota = parseAmount(pola.kwota) ?? 0;
  const zle = proba && (!nazwa || kwota <= 0);

  async function dodaj() {
    if (!nazwa || kwota <= 0) {
      setProba(true);
      return document.getElementById(nazwa ? "bd-v" : "bd-n")?.focus();
    }
    // Nieudany wpis wraca do pól ze swoim id: ponowienie po zerwanej odpowiedzi nie doda go drugi raz
    const wpis = { ...pola, id: pola.id || crypto.randomUUID() };
    setProba(false);
    setPola(PUSTE);
    document.getElementById("bd-n")?.focus();
    const ok = await save.addExpense({ id: wpis.id, description: nazwa, amount: kwota }, `Dodano wydatek ${zl(kwota)}${trip.inMoney ? " · jest w Pieniądzach" : ""}`);
    // Chyba że jest w nich już następny
    if (!ok) setPola((p) => (p.nazwa || p.kwota ? p : wpis));
  }

  return (
    <SidePanel
      id="tp-budget"
      nr="05"
      title="Budżet"
      delay={150}
      right={<span className="kk whitespace-nowrap">{`${tripZl(b.total, "").trim()} / ${zl(trip.budget)}`}</span>}
      footer={
        <>
          <span>{trip.inMoney ? `w Pieniądzach ${zl(b.paid)}` : "poza Pieniędzmi"}</span>
          <Link href="/pieniadze" className={LINK}>
            Pieniądze →
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-2 px-6 py-4">
        <span
          role="img"
          aria-label={`Rezerwacje ${zl(b.bookings)}, plan ${zl(b.plan)}, inne ${zl(b.other)} z budżetu ${zl(trip.budget)}`}
          className="mb-1.5 flex h-2 overflow-hidden rounded-full bg-black/[.06]"
        >
          {czesci.map((p) => (
            <i
              key={p.t}
              className="h-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
              style={{ width: `${(Math.max(0, p.v) / skala) * 100}%`, background: p.c }}
            />
          ))}
        </span>
        {czesci.map((p) => (
          <div key={p.t} className="grid h-6 grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2.5 text-[13.5px]">
            <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: p.c }} />
            <span className="truncate text-[#3f3f46]">{p.t}</span>
            <span className="font-mono text-[12.5px]">{zl(p.v)}</span>
          </div>
        ))}
        <div className="mt-0.5 flex h-8 items-center justify-between border-t border-black/[.07] text-[13.5px]">
          <span>{b.left >= 0 ? "Zostaje" : "Ponad budżet"}</span>
          <b className={cn("font-mono text-[12.5px] font-medium", b.left < 0 ? "text-[#b42318]" : "text-[#2f5239]")}>{zl(Math.abs(b.left))}</b>
        </div>
        <span className="kk mt-1.5">Inne wydatki</span>
        {wydatki.map((e) => {
          const opis = paymentText(e);
          const skad = [dm(e.date), page.accounts.find((a) => a.id === e.accountId)?.name].filter(Boolean).join(" · ");
          return (
            <div key={e.id} className="grid h-8 grid-cols-[minmax(0,1fr)_auto_24px] items-center gap-2.5 border-t border-black/[.07] text-[13.5px]">
              <span className="truncate" title={`${opis} · ${skad}`}>
                {opis} <small className="text-[11.5px] text-muted-foreground">{skad}</small>
              </span>
              <span className="font-mono text-[12.5px]">{zl(e.amount)}</span>
              <button
                type="button"
                data-usun="wydatek"
                aria-label={`Usuń wydatek: ${opis}`}
                title="Usuń"
                onClick={(ev) => {
                  fokusPoUsunieciu(ev.currentTarget, "#tp-budget [data-usun]", "bd-n");
                  void save.deleteExpense(e.id, `Usunięto wydatek „${opis}”`);
                }}
                className="grid size-6 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-black/[.04] hover:text-[#b42318] focus-visible:shadow-focus"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          );
        })}
        <form
          noValidate
          className="mt-1 grid grid-cols-[minmax(0,1fr)_84px_auto] gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void dodaj();
          }}
        >
          <Input
            id="bd-n"
            autoComplete="off"
            maxLength={200}
            placeholder="Nazwa"
            aria-label="Nowy wydatek: nazwa"
            aria-invalid={zle && !nazwa}
            aria-describedby={zle ? "bd-e" : undefined}
            value={pola.nazwa}
            onChange={(e) => setPola({ ...pola, nazwa: e.target.value })}
            className={POLE_PANELU}
          />
          <span className="relative block">
            <Input
              id="bd-v"
              autoComplete="off"
              inputMode="decimal"
              placeholder="0"
              aria-label="Nowy wydatek: kwota"
              aria-invalid={zle && kwota <= 0}
              aria-describedby={zle ? "bd-e" : undefined}
              value={pola.kwota}
              onChange={(e) => setPola({ ...pola, kwota: e.target.value })}
              className={cn(POLE_PANELU, "pr-7")}
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
              {page.currency}
            </span>
          </span>
          <Button type="submit" variant="outline" size="sm" className="h-8 border-black/10 bg-white px-2.5 text-[13px] hover:bg-[#f4f4f5]">
            Dodaj
          </Button>
        </form>
        {zle && (
          <span id="bd-e" role="alert" className={FERR}>
            {ZLY_WYDATEK}
          </span>
        )}
      </div>
    </SidePanel>
  );
}
