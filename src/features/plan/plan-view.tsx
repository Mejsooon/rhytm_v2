"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button, Card, CardDescription, CardHeader, CardTitle, ConfirmDialog, StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";
import { LIMITS, type LimitKind } from "./limits";

export type Plan = "free" | "pro";

const NAZWY: [LimitKind, string][] = [
  ["pages", "Strony"],
  ["habits", "Nawyki"],
  ["templates", "Szablony treningów"],
];

const CECHY_FREE = [
  "Kalendarz bloków z zadaniami",
  "Sport, nawyki i sen ze statystykami",
  "Sejf na hasła",
  "Do 5 stron, 10 nawyków, 3 szablonów treningów",
];

const CECHY_PRO = [
  "Wszystko z Free, bez limitów",
  "Import treningów z Garmin i Amazfit (wkrótce)",
  "Plany treningowe od trenera (wkrótce)",
  "Pełna historia statystyk (wkrótce)",
];

function Cechy({ lista }: { lista: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {lista.map((c) => (
        <li key={c} className="flex items-start gap-2">
          <Check size={16} aria-hidden="true" className="mt-0.5 flex-none text-muted-foreground" />
          {c}
        </li>
      ))}
    </ul>
  );
}

// „Plan i płatności” (NWSettingsPlan / NWSettingsPlanPro, CMSettingsPlan*). Płatności jeszcze nie ma:
// przyciski zakupu i anulowania niczego nie wołają, tylko mówią to wprost.
export function PlanView({ plan, usage }: { plan: Plan; usage: Record<LimitKind, number> }) {
  const [wkrotce, setWkrotce] = useState(false);
  const [rocznie, setRocznie] = useState(false);
  const [anuluj, setAnuluj] = useState(false);
  const pro = plan === "pro";

  return (
    <>
      <Card>
        <CardHeader className="pb-4">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2">
              {pro ? "Obecny plan: rhytm Pro" : "Obecny plan: Free"}
              {pro && <StatusBadge tone="green">aktywny</StatusBadge>}
            </CardTitle>
            <CardDescription>{pro ? "Wszystko bez limitów." : "Bez karty i bez limitu czasu."}</CardDescription>
          </div>
        </CardHeader>
        <dl className="m-0 flex flex-col gap-3 px-6 pb-6 max-[799px]:px-4 min-[800px]:gap-0 min-[800px]:pb-3">
          {NAZWY.map(([k, nazwa]) => {
            const pelne = !pro && usage[k] >= LIMITS[k];
            return (
              <div
                key={k}
                className={cn(
                  "grid grid-cols-[1fr_1fr_auto] items-center gap-3 min-[800px]:min-h-10 min-[800px]:grid-cols-[140px_minmax(0,1fr)_80px] min-[800px]:gap-4 min-[800px]:border-t min-[800px]:border-black/[.06]",
                  // makieta Free: Szablony treningów na górze (tylko web)
                  !pro && k === "templates" && "min-[800px]:order-first",
                  // pierwszy widoczny wiersz bez kreski
                  k === (pro ? "pages" : "templates") && "min-[800px]:border-t-0",
                )}
              >
                <dt className="font-medium">{nazwa}</dt>
                <dd aria-hidden="true" className="m-0 h-1.5 overflow-hidden rounded-full bg-black/[.06]">
                  {!pro && (
                    <span
                      className={cn("block h-full rounded-full", pelne ? "bg-[#c2410c]" : "bg-foreground")}
                      style={{ width: `${Math.min(100, (usage[k] / LIMITS[k]) * 100)}%` }}
                    />
                  )}
                </dd>
                <dd className={cn("m-0 text-right tabular-nums", pelne && "font-semibold text-[#c2410c]")}>
                  {pro ? `${usage[k]} · bez limitu` : `${usage[k]} / ${LIMITS[k]}`}
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>

      {!pro && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3 max-[799px]:px-4">
            <h2 className="m-0 text-base font-semibold">Porównaj plany</h2>
            {/* .seg z makiety: przyciski z aria-pressed, w „Rocznie” plakietka (Segment przyjmuje tylko tekst) */}
            <div
              role="group"
              aria-label="Okres rozliczenia"
              className="inline-flex gap-1 rounded-[10px] bg-black/[.05] p-[3px] max-[799px]:hidden"
            >
              {[false, true].map((roczny) => (
                <button
                  key={String(roczny)}
                  type="button"
                  aria-pressed={rocznie === roczny}
                  onClick={() => setRocznie(roczny)}
                  className={cn(
                    "inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3 text-[13px] font-medium outline-none focus-visible:shadow-focus",
                    rocznie === roczny
                      ? "bg-white text-foreground shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                      : "bg-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {roczny ? "Rocznie" : "Miesięcznie"}
                  {roczny && <StatusBadge tone="green">2 mies. gratis</StatusBadge>}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 max-[799px]:grid-cols-1">
            <Card className="flex flex-col gap-4 p-5">
              <div className="flex items-center justify-between">
                <b className="text-base font-semibold">Free</b>
                <StatusBadge tone="gray">Obecny plan</StatusBadge>
              </div>
              <div>
                <span className="text-[28px] font-semibold tracking-[-0.02em]">0 zł</span>{" "}
                <span className="text-xs text-muted-foreground">na zawsze</span>
              </div>
              <Button disabled className="w-full">
                Twój plan
              </Button>
              <Cechy lista={CECHY_FREE} />
            </Card>
            <Card className="flex flex-col gap-4 border-foreground p-5">
              <b className="text-base font-semibold">rhytm Pro</b>
              <div>
                <span className="text-[28px] font-semibold tracking-[-0.02em]">{rocznie ? "99,99 zł" : "9,99 zł"}</span>{" "}
                <span className="text-xs text-muted-foreground">{rocznie ? "/ rok" : "/ mies."}</span>
              </div>
              <Button variant="primary" className="w-full" onClick={() => setWkrotce(true)}>
                {rocznie ? "Przejdź na Pro rocznie" : "Przejdź na Pro"}
              </Button>
              <Cechy lista={CECHY_PRO} />
              {wkrotce && (
                <p role="status" className="m-0 text-[13px] text-muted-foreground">
                  Płatności będą dostępne wkrótce.
                </p>
              )}
            </Card>
          </div>
        </section>
      )}

      <Card className="max-[799px]:hidden">
        <CardHeader>
          <div>
            <CardTitle as="h2">Metoda płatności</CardTitle>
            <CardDescription>
              {pro
                ? "Płatności w rhytm nie są jeszcze aktywne. Pro działa bez opłat."
                : "Karta albo BLIK, dodasz ją przy przejściu na Pro."}
            </CardDescription>
          </div>
        </CardHeader>
        <div className="px-6 pb-5 text-[13px] text-muted-foreground max-[799px]:px-4 min-[800px]:p-4">
          Brak zapisanej metody płatności.
        </div>
      </Card>

      <Card className="max-[799px]:hidden">
        <CardHeader>
          <div>
            <CardTitle as="h2">Faktury</CardTitle>
            <CardDescription>
              {pro
                ? "PDF z danymi podanymi przy płatności."
                : "Do pobrania jako PDF. Dane do faktury podasz przy płatności."}
            </CardDescription>
          </div>
        </CardHeader>
        <div className="flex flex-col items-center gap-1 px-6 pt-4 pb-6 text-center max-[799px]:px-4 min-[800px]:py-6">
          <b className="font-medium">Brak faktur</b>
          {!pro && <span className="text-[13px] text-muted-foreground">Pojawią się tu po pierwszej płatności.</span>}
        </div>
      </Card>

      {pro && (
        <>
          <Card className="max-[799px]:hidden">
            <CardHeader className="items-center gap-6 pb-5">
              <div>
                <CardTitle as="h2">Anuluj subskrypcję</CardTitle>
                <CardDescription>
                  Płatności nie są jeszcze aktywne, więc nie ma czego anulować. Gdy ruszą, tu zrezygnujesz z Pro.
                </CardDescription>
              </div>
              <Button variant="destructive" className="flex-none" onClick={() => setAnuluj(true)}>
                Anuluj subskrypcję
              </Button>
            </CardHeader>
          </Card>
          {/* Płatności nie działają, więc potwierdzenie niczego nie zmienia: bez akcji serwera */}
          <ConfirmDialog
            open={anuluj}
            onOpenChange={setAnuluj}
            title="Anulować Rhytm Pro?"
            description="Płatności nie są jeszcze aktywne, więc niczego nie anulujemy. Pro zostaje na koncie bez opłat."
            cancelLabel="Zostaję przy Pro"
            confirmLabel="Anuluj subskrypcję"
            destructive={false}
            onConfirm={() => {
              setAnuluj(false);
              toast("Płatności nie są jeszcze aktywne. Nic nie zostało anulowane.");
            }}
          />
        </>
      )}
    </>
  );
}
