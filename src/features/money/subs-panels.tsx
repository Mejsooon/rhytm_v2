"use client";

import { startTransition, useEffect, useOptimistic, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { HEADING_PANEL_LINK, HeadingPanel, HeadingPanelButton } from "@/components/page-heading";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { updateField } from "@/features/pages/actions";
import { plPlural } from "@/features/sport/model";
import { SAVE_ERROR, SwitchRow } from "@/features/sport/sport-dialog";
import { monthNameOf } from "@/features/sport/stats-model";
import { cn } from "@/lib/utils";
import { dayMonth, formatMoney, inDays, type MoneyData } from "./model";
import { setTodayRenewals } from "./subscription-actions";
import { SUB_KINDS, subscriptionFields, subsTotals, upcomingRenewals, type Subscription } from "./subscriptions";

const NUMBER = "text-right font-mono text-sm font-medium whitespace-nowrap";

// The blocks under the buttons beside the title of Subscriptions: "Najbliższe", "Kalendarz" and "Wniosek" (CMMoneySubs)
export function SubsPanels({
  data,
  onPause,
  onShowClouds,
}: {
  data: MoneyData;
  onPause: (s: Subscription) => void;
  onShowClouds: () => void;
}) {
  const money = (cents: number) => formatMoney(cents, data.currency);
  // The change shows at once; after the server's response (an error too) the server's data stay
  const [inCalendar, setInCalendar] = useOptimistic(data.showRenewals);
  const [onToday, setOnToday] = useOptimistic(data.todayRenewals);

  const upcoming = upcomingRenewals(data.subs.subs, data.today);
  const upcomingSum = money(upcoming.reduce((a, o) => a + (o.sub.price ?? 0), 0));

  // Without a price it is unknown which cloud is cheaper; yearly ones are converted to a month
  const clouds = data.subs.subs
    .filter((s) => s.active && s.price !== null && s.kind.label === "Chmura")
    .map((sub) => ({ sub, monthly: subsTotals([sub]).monthly }));
  const cheapestFirst = [...clouds].sort((a, b) => a.monthly - b.monthly);
  const cheapest = cheapestFirst[0]?.sub;
  const dearest = cheapestFirst.at(-1);
  const insightReady = clouds.length >= 2;
  // "Wstrzymaj" leaves one cloud: the button that had focus becomes disabled, so focus stays beside it
  const wasReady = useRef(insightReady);
  useEffect(() => {
    if (wasReady.current && !insightReady && document.activeElement === document.body)
      document.querySelector<HTMLElement>("[data-heading-buttons]")?.focus();
    wasReady.current = insightReady;
  }, [insightReady]);

  return (
    <>
      <HeadingPanel
        label="Najbliższe"
        count={upcoming.length}
        emptyReason={upcoming.length > 0 ? undefined : "Brak odnowień w ciągu 30 dni"}
        title={<b>Najbliższe 30 dni</b>}
        side={<span className="kk-12 tracking-normal whitespace-nowrap">{`razem ${upcomingSum}`}</span>}
        className="w-[400px]"
        ask={{ detail: upcoming.map(({ sub, date }) => `${sub.name} ${dayMonth(date)} ${money(sub.price ?? 0)}`).join(", ") }}
      >
        <ol className="m-0 flex max-h-[min(600px,70vh)] list-none flex-col gap-1 overflow-y-auto p-2">
          {upcoming.map(({ sub, date, days }) => (
            <li key={`${sub.rowId} ${date}`} className="grid h-[46px] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 hover:bg-[#fafafa]">
              <span
                className={cn(
                  "flex flex-col items-center rounded-[3px] border border-black/[.07] py-1 font-mono leading-none",
                  days <= 7 && "border-[#ecd77d] bg-[#fffbea]",
                )}
              >
                <small className="text-xs tracking-[.04em] text-muted-foreground uppercase">{monthNameOf(date).slice(0, 3)}</small>
                <b className="mt-0.5 text-[15px] font-medium">{Number(date.slice(8))}</b>
              </span>
              <span className="flex min-w-0 flex-col">
                <b className="truncate text-sm leading-5 font-medium" title={sub.name}>
                  {sub.name}
                </b>
                <span className="truncate text-[13px] leading-[18px] text-[#52525b]">{`${inDays(days)}${sub.cycle === "year" ? " · roczna" : ""}`}</span>
              </span>
              <b className={NUMBER}>{money(sub.price ?? 0)}</b>
            </li>
          ))}
        </ol>
      </HeadingPanel>

      <HeadingPanel
        label="Kalendarz"
        title={<b>Kalendarz</b>}
        side={
          <Link href="/kalendarz" className={cn(HEADING_PANEL_LINK, "font-sans text-[13px] tracking-normal normal-case")}>
            Podgląd w kalendarzu
          </Link>
        }
        className="w-[400px]"
        ask={{ detail: `odnowienia w kalendarzu: ${inCalendar ? "tak" : "nie"}, odnowienia na Dziś: ${onToday ? "tak" : "nie"}` }}
      >
        <div className="px-3 pt-2 pb-3 [&_label]:rounded-md [&_label]:border-0 [&_label]:p-2">
          <SwitchRow
            label="Odnowienia w kalendarzu"
            hint={inCalendar ? "w dniu płatności" : "ukryte, lista zostaje tutaj"}
            checked={inCalendar}
            onChange={(v) =>
              startTransition(async () => {
                setInCalendar(v);
                // A field hidden by the old column menu hides renewals and switches off notifications despite the
                // profile setting
                const field = subscriptionFields(data.subs.fields).renewalField;
                if (v && field?.config.show_in_calendar === false) {
                  const fieldResult = await updateField(field.id, { config: { ...field.config, show_in_calendar: true } }).catch(() => null);
                  if (!fieldResult?.ok) return void toast.error(fieldResult?.message ?? SAVE_ERROR);
                }
                const result = await saveCalendarSettings({ showRenewals: v }).catch(() => null);
                if (result?.ok) toast(v ? "Odnowienia wróciły do kalendarza" : "Odnowienia ukryte w kalendarzu");
                else toast.error(result?.message ?? SAVE_ERROR);
              })
            }
          />
          <SwitchRow
            label="Odnowienia na ekranie Dziś"
            hint="w przycisku „Odnowienia” dzień przed płatnością i w jej dniu"
            checked={onToday}
            onChange={(v) =>
              startTransition(async () => {
                setOnToday(v);
                const result = await setTodayRenewals(v).catch(() => null);
                if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
              })
            }
          />
        </div>
      </HeadingPanel>

      <HeadingPanel
        label="Wniosek"
        emptyReason={clouds.length >= 2 && cheapest && dearest ? undefined : "Pojawi się, gdy będziesz mieć co najmniej dwie aktywne chmury z ceną"}
        title={
          <>
            <b>Wniosek</b> · {clouds.length === 2 ? "dwie chmury" : plPlural(clouds.length, "chmura", "chmury", "chmur")}
          </>
        }
        className="w-[400px]"
        ask={{ detail: clouds.map(({ sub, monthly }) => `${sub.name} ${money(monthly)} miesięcznie`).join(", ") }}
      >
        {cheapest && dearest && (
          <>
            <ul className="m-0 list-none px-5 pt-3">
              {clouds.map(({ sub, monthly }) => (
                <li key={sub.rowId} className="grid h-8 grid-cols-[118px_minmax(0,1fr)_minmax(72px,auto)] items-center gap-3 text-sm">
                  <span className="truncate" title={sub.name}>
                    {sub.name}
                  </span>
                  <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-black/[.06]">
                    <i className="block h-full rounded-full" style={{ width: `${(monthly / Math.max(1, dearest.monthly)) * 100}%`, background: SUB_KINDS.Chmura.dot }} />
                  </span>
                  <b className={NUMBER}>{money(monthly)}</b>
                </li>
              ))}
            </ul>
            <p className="mx-5 mt-2 mb-0 text-sm leading-5 break-words text-[#3f3f46]">
              {`${clouds.length === 2 ? "Dwie chmury" : "Te chmury"} kosztują razem ${money(subsTotals(clouds.map((c) => c.sub)).monthly)} miesięcznie. ${dearest.sub.name} pewnie wystarczy, ${cheapest.name} możesz wstrzymać${
                cheapest.next ? ` przed odnowieniem ${dayMonth(cheapest.next)}` : ""
              }.`}
            </p>
            <div className="flex flex-wrap items-center gap-2 px-5 pt-3 pb-4">
              <HeadingPanelButton size="sm" className="max-w-full text-[13px]" onClick={() => onPause(cheapest)}>
                <span className="truncate">{`Wstrzymaj ${cheapest.name}`}</span>
              </HeadingPanelButton>
              <HeadingPanelButton size="sm" variant="ghost" className="text-[13px]" onClick={onShowClouds}>
                Pokaż w tabeli
              </HeadingPanelButton>
            </div>
          </>
        )}
      </HeadingPanel>
    </>
  );
}
