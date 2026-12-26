"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { CreditCard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Pill, Row, Section, Seg } from "@/features/settings/section";
import { SportDialog } from "@/features/sport/sport-dialog";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { ASSISTANT_LIMITS, COST_LIMITS } from "@/features/assistant/limits";
import { ACCOUNT_MODULES } from "@/features/modules/model";
import { isUnlimited, LIMIT_INFO, LIMIT_KINDS, planLabel, PRICE, type LimitKind, type Plan } from "./limits";

type Period = "month" | "year";

const PERIODS = [
  { value: "month", label: "Miesięcznie" },
  { value: "year", label: "Rocznie −17%" },
] as const;
const price = (plan: "pro" | "ultra", p: Period) => `${PRICE[plan][p]} / ${p === "month" ? "mies." : "rok"}`;

// Not available yet, so they are not promised as part of Pro
const COMING_SOON = [
  ["Historia statystyk", "6 mies.", "pełna"],
  ["Import z Garmin i Amazfit", "—", "tak"],
  ["Plany treningowe od trenera", "—", "tak"],
] as const;

const OPTIONAL_MODULES = ACCOUNT_MODULES.map((m) => m.label).join(", ");

const ASSISTANT_ROWS = [
  { name: `Asystent · pytania do modelu ${APP_NAME}`, kind: "question" },
  { name: "Asystent · ułożone plany", kind: "plan" },
] as const;
const perMonth = (n: number) => `${n} / mies.`;

const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-4 max-[1439px]:px-2 font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-4 py-1.5 max-[1439px]:px-2 first:pl-6 last:pr-6";
const FREE = "w-[170px] max-[1439px]:w-auto whitespace-nowrap text-right font-mono text-[12.5px] tabular-nums";
const PRO = "w-[170px] max-[1439px]:w-auto text-right font-mono text-[12.5px] tabular-nums";

function EmptyNote({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 border-t border-black/[.07] px-6 py-7 text-center text-muted-foreground">
      {children}
      <b className="mt-1 text-[13px] font-medium text-[#3f3f46]">{title}</b>
      <span className="text-xs">{description}</span>
    </div>
  );
}

// There are no payments yet: the purchase dialog shows the price and says so, and a Pro account has nothing to renew or
// cancel
export function PlanView({ plan, usage, assistant = false }: { plan: Plan; usage: Record<LimitKind, number>; assistant?: boolean }) {
  const [period, setPeriod] = useState<Period>("month");
  const [buying, setBuying] = useState<"pro" | "ultra" | null>(null);
  // The dialog lies above the route, and Next hides the route together with its state, so close it on leaving
  useLayoutEffect(() => () => setBuying(null), []);
  const pro = isUnlimited(plan);
  const label = planLabel[plan];
  const atLimitCount = LIMIT_KINDS.filter((k) => usage[k] >= LIMIT_INFO[k].limit).length;

  return (
    <>
      <Section
        testId="plan-card"
        nr="02"
        title="Obecny plan"
        description={pro ? "Wszystkie moduły bez limitów." : "Bez karty i bez limitu czasu. Limity dotyczą liczby modułów i elementów w nich."}
        meta={
          <Pill tone={pro ? "ok" : "gray"} dot={pro}>
            {pro ? "aktywny" : label}
          </Pill>
        }
      >
        <div className="flex min-h-20 items-center gap-4 border-t border-black/[.07] px-6 py-4">
          <span aria-hidden="true" className={cn("grid size-11 flex-none place-items-center rounded-[8px] bg-[#f4f4f5] text-[#52525b]", pro && "bg-[#1d3527] text-[#f6e7a6]")}>
            <CreditCard className="size-[15px]" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="font-[family-name:var(--font-dm-sans)] text-lg leading-6 font-semibold tracking-[-.02em]">{`${APP_NAME} ${label}`}</b>
            <span className="truncate font-mono text-xs tracking-[.05em] text-muted-foreground">
              {pro ? "bez opłat, dopóki płatności nie są aktywne" : "0 zł · na zawsze · bez karty"}
            </span>
          </div>
          {!pro && <Button onClick={() => setBuying("pro")}>Przejdź na Pro</Button>}
        </div>
        {assistant && plan === "pro" && (
          <Row title={`Ultra · ${price("ultra", period)}`} description={`${ASSISTANT_LIMITS.ultra.question} pytań do asystenta w miesiącu zamiast ${ASSISTANT_LIMITS.pro.question} i ${ASSISTANT_LIMITS.ultra.plan} ułożonych planów zamiast ${ASSISTANT_LIMITS.pro.plan}`}>
            <Button variant="outline" onClick={() => setBuying("ultra")}>
              Przejdź na Ultra
            </Button>
          </Row>
        )}
      </Section>

      <Section
        testId="limits-card"
        nr="03"
        title={pro ? "Wykorzystanie" : "Limity planu Free"}
        name={pro ? "Wykorzystanie" : "Limity"}
        description={pro ? `Ile elementów masz w modułach. W ${label} nie ma limitów.` : "Ile miejsca zostało w każdym module. Pro znosi wszystkie limity."}
        meta={pro ? "bez limitu" : `Free · ${atLimitCount} z ${LIMIT_KINDS.length} na limicie`}
      >
        {LIMIT_KINDS.map((k) => {
          const { limit, module, unit } = LIMIT_INFO[k];
          const atLimit = !pro && usage[k] >= limit;
          return (
            <Row
              key={k}
              title={module}
              warn={atLimit}
              description={`${unit} · ${pro ? "bez limitu" : atLimit ? "limit wykorzystany" : `zostało ${limit - usage[k]}`}`}
            >
              {pro ? (
                <span aria-hidden="true" className="h-2 w-[200px] rounded-full bg-[repeating-linear-gradient(90deg,#3f7350_0_10px,#6b9a78_10px_20px)]" />
              ) : (
                <Progress
                  aria-label={`${module}: ${unit}`}
                  value={Math.min(usage[k], limit)}
                  max={limit}
                  getValueLabel={() => `${usage[k]} z ${limit}`}
                  className={cn("w-[200px] bg-black/[.06] [&>*]:rounded-full [&>*]:bg-[#3f7350]", atLimit && "[&>*]:bg-[#d97706]")}
                />
              )}
              <b className="w-[76px] text-right font-mono text-[12.5px] font-medium whitespace-nowrap tabular-nums">{pro ? usage[k] : `${usage[k]} / ${limit}`}</b>
            </Row>
          );
        })}
      </Section>

      {!pro && (
        <Section
          testId="comparison-card"
          nr="04"
          title="Porównaj plany"
          name={assistant ? "Free · Pro · Ultra" : "Free · Pro"}
          description="Rocznie płacisz za 10 miesięcy."
          meta={<Seg label="Okres rozliczenia" value={period} onChange={setPeriod} options={PERIODS} />}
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
                {assistant && (
                  <th scope="col" className={cn(TH, "text-right")}>
                    Ultra
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="[&>tr:first-child>*]:border-t-0">
              <tr>
                <th scope="row" className={cn(TD, "text-left font-normal")}>
                  Cena
                </th>
                <td className={cn(TD, FREE, "text-[#52525b]")}>0 zł</td>
                <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>{price("pro", period)}</td>
                {assistant && <td className={cn(TD, PRO)}>{price("ultra", period)}</td>}
              </tr>
              {LIMIT_KINDS.map((k) => (
                <tr key={k}>
                  <th scope="row" className={cn(TD, "text-left font-normal")}>
                    {LIMIT_INFO[k].module} · {k === "modules" ? OPTIONAL_MODULES : LIMIT_INFO[k].unit}
                  </th>
                  <td className={cn(TD, FREE, "text-[#52525b]")}>{k === "modules" ? `${LIMIT_INFO[k].limit} do wyboru` : `do ${LIMIT_INFO[k].limit}`}</td>
                  <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>{k === "modules" ? "wszystkie" : "bez limitu"}</td>
                  {assistant && <td className={cn(TD, PRO)}>{k === "modules" ? "wszystkie" : "bez limitu"}</td>}
                </tr>
              ))}
              {assistant &&
                ASSISTANT_ROWS.map(({ name, kind }) => (
                  <tr key={name}>
                    <th scope="row" className={cn(TD, "text-left font-normal")}>
                      {name}
                    </th>
                    <td className={cn(TD, FREE, "text-[#52525b]")}>{perMonth(ASSISTANT_LIMITS.free[kind])}</td>
                    <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>{perMonth(ASSISTANT_LIMITS.pro[kind])}</td>
                    <td className={cn(TD, PRO)}>{perMonth(ASSISTANT_LIMITS.ultra[kind])}</td>
                  </tr>
                ))}
              {assistant && (
                <tr>
                  <th scope="row" className={cn(TD, "text-left font-normal")}>
                    Asystent · zużycie modelu
                  </th>
                  <td className={cn(TD, FREE, "text-[#52525b]")}>{`do ${COST_LIMITS.free} USD / mies.`}</td>
                  <td className={cn(TD, PRO, "bg-[#f6faf7] font-medium text-[#1d3527]")}>{`do ${COST_LIMITS.pro} USD / mies.`}</td>
                  <td className={cn(TD, PRO)}>{`do ${COST_LIMITS.ultra} USD / mies.`}</td>
                </tr>
              )}
              {COMING_SOON.map(([name, free, inPro]) => (
                <tr key={name}>
                  <th scope="row" className={cn(TD, "text-left font-normal text-muted-foreground")}>
                    {name} <span className="text-xs">(wkrótce)</span>
                  </th>
                  <td className={cn(TD, FREE, "text-muted-foreground")}>{free}</td>
                  <td className={cn(TD, PRO, "bg-[#f6faf7] text-muted-foreground")}>{inPro}</td>
                  {assistant && <td className={cn(TD, PRO, "text-muted-foreground")}>{inPro}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex min-h-[72px] items-center justify-end gap-2 rounded-b-[12px] border-t border-black/[.07] bg-[#fafafa] px-6 py-3">
            {assistant && (
              <Button variant="outline" onClick={() => setBuying("ultra")}>
                Przejdź na Ultra · {price("ultra", period)}
              </Button>
            )}
            <Button onClick={() => setBuying("pro")}>Przejdź na Pro · {price("pro", period)}</Button>
          </div>
        </Section>
      )}

      <Section
        nr={pro ? "04" : "05"}
        title="Metoda płatności"
        description={pro ? `Płatności nie są jeszcze aktywne. ${label} działa bez opłat.` : "Karta albo BLIK, dodasz ją przy przejściu na Pro."}
      >
        <EmptyNote title="Brak zapisanej metody płatności" description="Pojawi się tu po pierwszej płatności.">
          <CreditCard aria-hidden="true" className="size-4" />
        </EmptyNote>
      </Section>
      <Section
        nr={pro ? "05" : "06"}
        title="Faktury"
        description={pro ? "PDF z danymi podanymi przy płatności." : "Do pobrania jako PDF. Dane do faktury podasz przy płatności."}
        meta="0"
      >
        <EmptyNote title="Brak faktur" description={pro ? "Pierwsza pojawi się po pierwszej płatności." : "Pierwsza pojawi się po opłaceniu Pro."} />
      </Section>

      {buying && (
        <SportDialog
          kk={`:: Plan · ${APP_NAME} ${planLabel[buying]}`}
          title={`Przejdź na ${APP_NAME} ${planLabel[buying]}`}
          description={
            buying === "ultra"
              ? `Wszystko z Pro, do tego ${ASSISTANT_LIMITS.ultra.question} pytań i ${ASSISTANT_LIMITS.ultra.plan} ułożonych planów w miesiącu.`
              : assistant
                ? `Bez limitów w modułach, ${ASSISTANT_LIMITS.pro.question} pytań i ${ASSISTANT_LIMITS.pro.plan} planów od asystenta w miesiącu.`
                : "Bez limitów w modułach."
          }
          pending={false}
          cancelLabel={null}
          onClose={() => setBuying(null)}
          actions={<Button onClick={() => setBuying(null)}>Rozumiem</Button>}
        >
          <div className="flex flex-col items-start gap-3.5">
            <Seg label={`Okres rozliczenia ${planLabel[buying]}`} value={period} onChange={setPeriod} options={PERIODS} />
            <dl className="m-0 w-full rounded-[8px] border border-black/[.07] text-[13.5px]">
              {[
                ["Plan", `${APP_NAME} ${planLabel[buying]}`],
                ["Okres", period === "month" ? "miesięcznie" : "rocznie · 12 mies."],
                ["Cena", PRICE[buying][period]],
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
