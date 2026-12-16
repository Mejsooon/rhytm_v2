"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { CreditCard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Pill, Row, Section, Seg } from "@/features/settings/section";
import { SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { LIMIT_INFO, LIMIT_KINDS, PRICE, type LimitKind } from "./limits";

export type Plan = "free" | "pro";
type Okres = "month" | "year";

const OKRESY = [
  { value: "month", label: "Miesięcznie" },
  { value: "year", label: "Rocznie −17%" },
] as const;
const cena = (o: Okres) => `${PRICE[o]} / ${o === "month" ? "mies." : "rok"}`;

// Jeszcze nie działają, więc nie obiecujemy ich w zamian za Pro
const WKROTCE = [
  ["Historia statystyk", "6 mies.", "pełna"],
  ["Import z Garmin i Amazfit", "—", "tak"],
  ["Plany treningowe od trenera", "—", "tak"],
] as const;

const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-4 font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-4 first:pl-6 last:pr-6";
const FREE = "w-[150px] text-right font-mono text-[12.5px] tabular-nums";
const PRO = "w-[170px] text-right font-mono text-[12.5px] tabular-nums";

function Pusto({ tytul, opis, children }: { tytul: string; opis: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 border-t border-black/[.07] px-6 py-7 text-center text-muted-foreground">
      {children}
      <b className="mt-1 text-[13px] font-medium text-[#3f3f46]">{tytul}</b>
      <span className="text-xs">{opis}</span>
    </div>
  );
}

// „Plan i płatności” (CMSettingsPlan, CMSettingsPlanPro). Płatności jeszcze nie ma: okno zakupu pokazuje cenę i mówi to wprost,
// a konto Pro nie ma czego odnawiać ani anulować.
export function PlanView({ plan, usage }: { plan: Plan; usage: Record<LimitKind, number> }) {
  const [okres, setOkres] = useState<Okres>("month");
  const [okno, setOkno] = useState(false);
  // Okno leży nad trasą, a Next chowa trasę razem ze stanem, więc przy wyjściu zamykamy je sami
  useLayoutEffect(() => () => setOkno(false), []);
  const pro = plan === "pro";
  const naLimicie = LIMIT_KINDS.filter((k) => usage[k] >= LIMIT_INFO[k].limit).length;

  return (
    <>
      <Section
        testId="karta-plan"
        nr="02"
        title="Obecny plan"
        description={pro ? "Wszystkie moduły bez limitów." : "Bez karty i bez limitu czasu. Limity dotyczą tylko liczby elementów w modułach."}
        meta={
          <Pill tone={pro ? "ok" : "gray"} dot={pro}>
            {pro ? "aktywny" : "Free"}
          </Pill>
        }
      >
        <div className="flex min-h-20 items-center gap-4 border-t border-black/[.07] px-6 py-4">
          <span aria-hidden="true" className={cn("grid size-11 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#52525b]", pro && "bg-[#1d3527] text-[#f6e7a6]")}>
            <CreditCard className="size-[15px]" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="font-[family-name:var(--font-dm-sans)] text-lg leading-6 font-semibold tracking-[-.02em]">{pro ? "Rhytm Pro" : "Rhytm Free"}</b>
            <span className="truncate font-mono text-xs tracking-[.05em] text-muted-foreground">
              {pro ? "bez opłat, dopóki płatności nie są aktywne" : "0 zł · na zawsze · bez karty"}
            </span>
          </div>
          {!pro && <Button onClick={() => setOkno(true)}>Przejdź na Pro</Button>}
        </div>
      </Section>

      <Section
        testId="karta-limity"
        nr="03"
        title={pro ? "Wykorzystanie" : "Limity planu Free"}
        name={pro ? "Wykorzystanie" : "Limity"}
        description={pro ? "Ile elementów masz w modułach. W Pro nie ma limitów." : "Ile miejsca zostało w każdym module. Pro znosi wszystkie limity."}
        meta={pro ? "bez limitu" : `Free · ${naLimicie} z ${LIMIT_KINDS.length} na limicie`}
      >
        {LIMIT_KINDS.map((k) => {
          const { limit, module, unit } = LIMIT_INFO[k];
          const pelne = !pro && usage[k] >= limit;
          return (
            <Row
              key={k}
              title={module}
              warn={pelne}
              description={`${unit} · ${pro ? "bez limitu" : pelne ? "limit wykorzystany" : `zostało ${limit - usage[k]}`}`}
            >
              {pro ? (
                <span aria-hidden="true" className="h-2 w-[200px] rounded-full bg-[repeating-linear-gradient(90deg,#3f7350_0_10px,#6b9a78_10px_20px)]" />
              ) : (
                <Progress
                  aria-label={`${module}: ${unit}`}
                  value={Math.min(usage[k], limit)}
                  max={limit}
                  getValueLabel={() => `${usage[k]} z ${limit}`}
                  className={cn("w-[200px] bg-black/[.06] [&>*]:rounded-full [&>*]:bg-[#3f7350]", pelne && "[&>*]:bg-[#d97706]")}
                />
              )}
              <b className="w-[76px] text-right font-mono text-[12.5px] font-medium whitespace-nowrap tabular-nums">{pro ? usage[k] : `${usage[k]} / ${limit}`}</b>
            </Row>
          );
        })}
      </Section>

      {!pro && (
        <Section
          testId="karta-porownanie"
          nr="04"
          title="Porównaj plany"
          name="Free · Pro"
          description="Rocznie płacisz za 10 miesięcy."
          meta={<Seg label="Okres rozliczenia" value={okres} onChange={setOkres} options={OKRESY} />}
        >
          <table className="w-full border-collapse border-t border-black/[.07] text-sm">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, "text-left")}>
                  Funkcja
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Free
                </th>
                <th scope="col" className={cn(TH, "bg-[#eef4ef] text-right text-[#1d3527]")}>
                  Pro
                </th>
              </tr>
            </thead>
            <tbody className="[&>tr:first-child>*]:border-t-0">
              <tr>
                <th scope="row" className={cn(TD, "text-left font-normal")}>
                  Cena
                </th>
                <td className={cn(TD, FREE, "text-[#52525b]")}>0 zł</td>
                <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>{cena(okres)}</td>
              </tr>
              {LIMIT_KINDS.map((k) => (
                <tr key={k}>
                  <th scope="row" className={cn(TD, "text-left font-normal")}>
                    {LIMIT_INFO[k].module} · {LIMIT_INFO[k].unit}
                  </th>
                  <td className={cn(TD, FREE, "text-[#52525b]")}>do {LIMIT_INFO[k].limit}</td>
                  <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>bez limitu</td>
                </tr>
              ))}
              {WKROTCE.map(([nazwa, free, zPro]) => (
                <tr key={nazwa}>
                  <th scope="row" className={cn(TD, "text-left font-normal text-muted-foreground")}>
                    {nazwa} <span className="text-xs">(wkrótce)</span>
                  </th>
                  <td className={cn(TD, FREE, "text-muted-foreground")}>{free}</td>
                  <td className={cn(TD, PRO, "bg-[#f6faf7] text-muted-foreground")}>{zPro}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex min-h-[72px] items-center justify-end rounded-b-[12px] border-t border-black/[.07] bg-[#fafafa] px-6 py-3">
            <Button onClick={() => setOkno(true)}>Przejdź na Pro · {cena(okres)}</Button>
          </div>
        </Section>
      )}

      <Section
        nr={pro ? "04" : "05"}
        title="Metoda płatności"
        description={pro ? "Płatności nie są jeszcze aktywne. Pro działa bez opłat." : "Karta albo BLIK, dodasz ją przy przejściu na Pro."}
      >
        <Pusto tytul="Brak zapisanej metody płatności" opis="Pojawi się tu po pierwszej płatności.">
          <CreditCard aria-hidden="true" className="size-4" />
        </Pusto>
      </Section>
      <Section
        nr={pro ? "05" : "06"}
        title="Faktury"
        description={pro ? "PDF z danymi podanymi przy płatności." : "Do pobrania jako PDF. Dane do faktury podasz przy płatności."}
        meta="0"
      >
        <Pusto tytul="Brak faktur" opis={pro ? "Pierwsza pojawi się po pierwszej płatności." : "Pierwsza pojawi się po opłaceniu Pro."} />
      </Section>

      {okno && (
        <SportDialog
          kk=":: Plan · Rhytm Pro"
          title="Przejdź na Rhytm Pro"
          description="Bez limitów w modułach."
          pending={false}
          cancelLabel={null}
          onClose={() => setOkno(false)}
          actions={<Button onClick={() => setOkno(false)}>Rozumiem</Button>}
        >
          <div className="flex flex-col items-start gap-3.5">
            <Seg label="Okres rozliczenia Pro" value={okres} onChange={setOkres} options={OKRESY} />
            <dl className="m-0 w-full rounded-[8px] border border-black/[.07] text-[13.5px]">
              {[
                ["Plan", "Rhytm Pro"],
                ["Okres", okres === "month" ? "miesięcznie" : "rocznie · 12 mies."],
                ["Cena", PRICE[okres]],
              ].map(([k, v], i) => (
                <div key={k} className={cn("flex h-10 items-center justify-between gap-3 border-t border-black/[.07] px-3.5 first:border-t-0", i === 2 && "rounded-b-[8px] bg-[#fafafa]")}>
                  <dt>{k}</dt>
                  <dd className={cn("m-0 font-mono text-[12.5px] font-medium", i === 2 && "text-sm")}>{v}</dd>
                </div>
              ))}
            </dl>
            <p role="status" className="m-0 w-full rounded-[8px] bg-[#fdf8e4] px-3.5 py-2.5 text-[13px] leading-[18px] text-[#5c4608]">
              Płatności będą dostępne wkrótce. Teraz niczego nie zapłacisz ani nie zmienisz.
            </p>
          </div>
        </SportDialog>
      )}
    </>
  );
}
