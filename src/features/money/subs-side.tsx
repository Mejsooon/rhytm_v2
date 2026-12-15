"use client";

// Prawa kolumna subskrypcji (CMMoneySubs, aside): 04 najbliższe 30 dni, 05 przełączniki Kalendarza i Dziś,
// 06 wniosek o kilku chmurach naraz.
import { startTransition, useOptimistic } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { updateField } from "@/features/pages/actions";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, SwitchRow } from "@/features/sport/sport-dialog";
import { nazwaMiesiaca } from "@/features/sport/stats-model";
import { cn } from "@/lib/utils";
import { dzienMies, formatZl, kiedy, type MoneyData } from "./model";
import { setTodayRenewals } from "./subscription-actions";
import { SUB_KINDS, subscriptionFields, subsTotals, upcomingRenewals, type Subscription } from "./subscriptions";

const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
// Długa suma przechodzi pod tytuł
const NAGLOWEK = "flex min-h-14 flex-wrap items-center justify-between gap-x-1 gap-y-1 border-b border-black/[.07] px-6 py-2.5";
const LICZBA = "text-right font-mono text-[12.5px] font-medium whitespace-nowrap";

export function SubsSide({
  data,
  onPause,
  onShowClouds,
}: {
  data: MoneyData;
  onPause: (s: Subscription) => void;
  // Filtruje tabelę po rodzaju „Chmura”
  onShowClouds: () => void;
}) {
  const zl = (gr: number) => formatZl(gr, data.currency);
  // Zmiana widoczna od razu; po odpowiedzi serwera (także z błędem) zostają dane z serwera
  const [wKalendarzu, setWKalendarzu] = useOptimistic(data.showRenewals);
  const [naDzis, setNaDzis] = useOptimistic(data.todayRenewals);

  const najblizsze = upcomingRenewals(data.subs.subs, data.today);

  // Bez ceny nie wiadomo, która chmura jest tańsza; roczne liczą się w przeliczeniu na miesiąc
  const chmury = data.subs.subs
    .filter((s) => s.active && s.price !== null && s.kind.label === "Chmura")
    .map((sub) => ({ sub, miesiecznie: subsTotals([sub]).monthly }));
  const odNajtanszej = [...chmury].sort((a, b) => a.miesiecznie - b.miesiecznie);
  const tania = odNajtanszej[0]?.sub;
  const droga = odNajtanszej.at(-1);

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="up-t" className={cn(PANEL, "[animation-delay:100ms]")}>
        <div className={NAGLOWEK}>
          <span id="up-t" className="kk whitespace-nowrap">
            {":: 04 · "}
            <b>Najbliższe 30 dni</b>
          </span>
          <span className="kk tracking-normal whitespace-nowrap">{`razem ${zl(najblizsze.reduce((a, o) => a + (o.sub.price ?? 0), 0))}`}</span>
        </div>
        {najblizsze.length === 0 ? (
          <p className="m-0 px-6 pt-3 pb-4 text-[13px] leading-[18px] text-[#52525b]">Brak odnowień w ciągu 30 dni.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-1 px-4 pt-2 pb-3">
            {najblizsze.map(({ sub, date, days }) => (
              <li
                key={`${sub.rowId} ${date}`}
                className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#fafafa]"
              >
                <span
                  className={cn(
                    "flex flex-col items-center rounded-[3px] border border-black/[.07] py-1 font-mono leading-none",
                    days <= 7 && "border-[#ecd77d] bg-[#fffbea]",
                  )}
                >
                  <small className="text-[11px] tracking-[.06em] text-muted-foreground uppercase">{nazwaMiesiaca(date).slice(0, 3)}</small>
                  <b className="mt-0.5 text-[15px] font-medium">{Number(date.slice(8))}</b>
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-[13px] leading-[18px] font-medium" title={sub.name}>
                    {sub.name}
                  </b>
                  <span className="truncate text-xs leading-4 text-[#52525b]">{`${kiedy(days)}${sub.cycle === "year" ? " · roczna" : ""}`}</span>
                </span>
                <b className={LICZBA}>{zl(sub.price ?? 0)}</b>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="kal-t" className={cn(PANEL, "[animation-delay:140ms]")}>
        <div className={NAGLOWEK}>
          <span id="kal-t" className="kk whitespace-nowrap">
            {":: 05 · "}
            <b>Kalendarz</b>
          </span>
          <Link
            href="/kalendarz"
            className="rounded-sm text-xs leading-4 font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
          >
            Podgląd w kalendarzu
          </Link>
        </div>
        <div className="px-4 pt-2 pb-3 [&_label]:rounded-md [&_label]:border-0 [&_label]:p-2">
          <SwitchRow
            label="Odnowienia w kalendarzu"
            hint={wKalendarzu ? "w dniu płatności" : "ukryte, lista zostaje tutaj"}
            checked={wKalendarzu}
            onChange={(v) =>
              startTransition(async () => {
                setWKalendarzu(v);
                // Pole ukryte dawnym menu kolumny chowa odnowienia i wyłącza powiadomienia mimo ustawienia w profilu
                const pole = subscriptionFields(data.subs.fields).odnowienie;
                if (v && pole?.config.show_in_calendar === false) {
                  const p = await updateField(pole.id, { config: { ...pole.config, show_in_calendar: true } }).catch(() => null);
                  if (!p?.ok) return void toast.error(p?.message ?? BLAD_ZAPISU);
                }
                const w = await saveCalendarSettings({ showRenewals: v }).catch(() => null);
                if (w?.ok) toast(v ? "Odnowienia wróciły do kalendarza" : "Odnowienia ukryte w kalendarzu");
                else toast.error(w?.message ?? BLAD_ZAPISU);
              })
            }
          />
          <SwitchRow
            label="Kartka na ekranie Dziś"
            hint="dzień przed płatnością, np. „Jutro: Netflix”"
            checked={naDzis}
            onChange={(v) =>
              startTransition(async () => {
                setNaDzis(v);
                const w = await setTodayRenewals(v).catch(() => null);
                if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
              })
            }
          />
        </div>
      </section>

      {chmury.length >= 2 && tania && droga && (
        <section aria-labelledby="wn-t" className={cn(PANEL, "[animation-delay:180ms]")}>
          <div className={NAGLOWEK}>
            <span id="wn-t" className="kk whitespace-nowrap">
              {":: 06 · "}
              <b>Wniosek</b>
              {` · ${chmury.length === 2 ? "dwie chmury" : plPlural(chmury.length, "chmura", "chmury", "chmur")}`}
            </span>
          </div>
          <ul className="m-0 list-none px-6">
            {chmury.map(({ sub, miesiecznie }) => (
              <li key={sub.rowId} className="grid h-8 grid-cols-[118px_minmax(0,1fr)_minmax(72px,auto)] items-center gap-3 text-[13px]">
                <span className="truncate" title={sub.name}>
                  {sub.name}
                </span>
                <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-black/[.06]">
                  <i
                    className="block h-full rounded-full"
                    style={{ width: `${(miesiecznie / Math.max(1, droga.miesiecznie)) * 100}%`, background: SUB_KINDS.Chmura.dot }}
                  />
                </span>
                <b className={LICZBA}>{zl(miesiecznie)}</b>
              </li>
            ))}
          </ul>
          <p className="mx-6 mt-2 mb-0 text-[13.5px] leading-5 break-words text-[#3f3f46]">
            {`${chmury.length === 2 ? "Dwie chmury" : "Te chmury"} kosztują razem ${zl(subsTotals(chmury.map((c) => c.sub)).monthly)} miesięcznie. ${droga.sub.name} pewnie wystarczy, ${tania.name} możesz wstrzymać${
              tania.next ? ` przed odnowieniem ${dzienMies(tania.next)}` : ""
            }.`}
          </p>
          <div className="flex flex-wrap items-center gap-2 px-6 py-4">
            <Button size="sm" className="max-w-full text-[13.5px]" onClick={() => onPause(tania)}>
              <span className="truncate">{`Wstrzymaj ${tania.name}`}</span>
            </Button>
            <Button size="sm" variant="ghost" className="text-[13.5px]" onClick={onShowClouds}>
              Pokaż w tabeli
            </Button>
          </div>
        </section>
      )}
    </aside>
  );
}
