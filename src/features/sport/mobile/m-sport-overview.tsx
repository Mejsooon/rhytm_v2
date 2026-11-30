"use client";

// Zakładka „Przegląd” (CMSport): karta okresu, „Ten tydzień”, aktywności tygodniami z rozwijanymi
// szczegółami i rekordy. Kotwicą okresu jest zawsze dziś (makieta nie ma strzałek).
import { useState } from "react";
import Link from "next/link";

import { Button, Card, Segment, StatusBadge } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import type { SportItem } from "../model";
import { activityDetails, periodRange, periodSummary, sportRecords, stats, weekStartOf, wZakresie, type Filtr, type Okres, type Rekord } from "../overview-model";
import { DNI, godzina, Ikona, kolor, wynik } from "./m-sport-row";

const KOLOR_REKORDU = { run: "#f59e0b", gym: "#525252", other: "#7c3aed" };
const dm = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
// „16–22 lis”, a na przełomie miesiąca „30 lis–6 gru”
function tydzienTekst(od: IsoDate) {
  const doDnia = addDays(od, 6);
  const m = (d: IsoDate) => MIESIACE[Number(d.slice(5, 7)) - 1].slice(0, 3);
  const dzien = (d: IsoDate) => Number(d.slice(8, 10));
  return m(od) === m(doDnia) ? `${dzien(od)}–${dzien(doDnia)} ${m(od)}` : `${dzien(od)} ${m(od)}–${dzien(doDnia)} ${m(doDnia)}`;
}

export function MSportOverview({
  data,
  items,
  filtr,
  onOpen,
  onDelete,
  onReschedule,
  onAdd,
}: {
  data: SportMonthData;
  items: SportItem[];
  filtr: Filtr;
  onOpen: (item: SportItem) => void;
  onDelete: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
  onAdd: (date: IsoDate | null) => void;
}) {
  const { today, profile } = data;
  const [okres, setOkres] = useState<Okres>("miesiac");
  const [slupek, setSlupek] = useState<number | null>(null);
  const [otwarta, setOtwarta] = useState<string | null>(null);

  const widoczne = filtr === "all" ? items : items.filter((i) => i.kind === filtr);
  const s = periodSummary(widoczne, filtr, okres, today, today, data);
  const max = Math.max(1, ...s.slupki.map((b) => Math.max(b.done, b.plan)));
  const kolorSlupka = filtr === "gym" ? KOLOR_REKORDU.gym : filtr === "other" ? KOLOR_REKORDU.other : KOLOR_REKORDU.run;

  // Lista: wykonane z okresu i plany od dziś, tygodniami od najnowszych
  const zakres = periodRange(okres, today, profile.weekStart);
  const lista = wZakresie(widoczne, zakres.from, zakres.to)
    .filter((i) => !i.planned || i.date >= today)
    .sort((a, b) => (a.date !== b.date ? (a.date > b.date ? -1 : 1) : b.startMin - a.startMin));
  const tygodnie = new Map<IsoDate, SportItem[]>();
  for (const i of lista) {
    const t = weekStartOf(i.date, profile.weekStart);
    tygodnie.set(t, [...(tygodnie.get(t) ?? []), i]);
  }

  const poczatek = weekStartOf(today, profile.weekStart);
  const nastepny = items
    .filter((i) => i.planned && i.date >= today)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin))[0];

  const rekordy = sportRecords(items, data).filter((r) => filtr === "all" || r.kind === filtr);
  const rekordowe = new Set(rekordy.map((r) => r.itemKey));

  function otworzRekord(r: Rekord) {
    const item = items.find((i) => i.key === r.itemKey);
    if (item) onOpen(item);
  }

  function szczegoly(i: SportItem) {
    const { pola, cwiczenia, akcja } = activityDetails(i, data);
    return (
      <div className="flex flex-col gap-2.5 px-3.5 pb-3.5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {pola.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <div className="text-[11px] text-muted-foreground">{k}</div>
              <div className="truncate font-semibold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
        {cwiczenia.map((c) => (
          <div key={c.n} className="flex justify-between gap-3 border-b border-black/5 py-1 text-[13px]">
            <span className="min-w-0 truncate">{c.n}</span>
            <span className="flex-none text-muted-foreground tabular-nums">{c.v}</span>
          </div>
        ))}
        {i.note && <div className="text-[13px] text-soft-foreground">„{i.note}”</div>}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="h-11 flex-1" onClick={() => onOpen(i)}>
            {akcja}
          </Button>
          {i.kind === "gym" && i.planned && (
            <Button className="h-11" onClick={() => onReschedule(i)}>
              Zmień termin
            </Button>
          )}
          <Button variant="ghost" className="h-11 text-destructive-foreground" onClick={() => onDelete(i)}>
            {i.planned && !i.sessionId ? "Pomiń" : "Usuń"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Card className="flex flex-col gap-3 px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">{s.title}</span>
          <div className="flex-none">
            <Segment
              ariaLabel="Okres"
              value={okres}
              onChange={(v) => {
                setOkres(v);
                setSlupek(null);
              }}
              options={[
                { value: "tydzien", label: "Tydz." },
                { value: "miesiac", label: "Mies." },
                { value: "rok", label: "Rok" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span data-testid="m-suma-okresu" className="text-[34px] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {s.razem.toLocaleString("pl-PL", { maximumFractionDigits: 1 })}
          </span>
          <span className="text-[13px] text-muted-foreground">{s.jednostka}</span>
          <StatusBadge tone={s.zmiana.tone} className="ml-1 tabular-nums before:hidden">
            {s.zmiana.tekst}
          </StatusBadge>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          {s.kafle.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <div className="text-xs text-muted-foreground">{k}</div>
              <div className="truncate font-semibold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
        <div className="flex h-[110px] items-end gap-1.5 border-b border-border">
          {s.slupki.map((b, i) => {
            const duch = b.done === 0 && b.plan > 0;
            return (
              <button
                key={b.label}
                type="button"
                aria-label={`${b.label}: ${b.opis}`}
                onClick={() => setSlupek(slupek === i ? null : i)}
                className="flex h-full min-w-0 flex-1 cursor-pointer items-end border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
              >
                <span
                  className={cn("block w-full rounded-t-[5px] rounded-b-[2px]", duch && "box-border border-[1.5px] border-dashed border-[#a3a3a3]")}
                  style={{
                    height: `${((duch ? b.plan : b.done) / max) * 100}%`,
                    minHeight: b.done > 0 || duch ? 3 : 0,
                    background: duch ? undefined : b.trwa ? "#18181b" : slupek === i ? kolorSlupka : `${kolorSlupka}99`,
                  }}
                />
              </button>
            );
          })}
        </div>
        <div className="-mt-1.5 flex gap-1.5 text-center text-[11px] text-muted-foreground">
          {s.slupki.map((b) => (
            <span key={b.label} className="min-w-0 flex-1 truncate">
              {b.label.replace("tydz. ", "t")}
            </span>
          ))}
        </div>
        {slupek !== null && s.slupki[slupek] && (
          <div className="-mt-1 text-center text-xs text-muted-foreground tabular-nums">{`${s.slupki[slupek].label}: ${s.slupki[slupek].opis}`}</div>
        )}
      </Card>

      <Card className="flex flex-col gap-3 px-4 py-3.5" role="region" aria-label="Ten tydzień">
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">Ten tydzień</span>
          <span className="text-xs text-muted-foreground tabular-nums">{tydzienTekst(poczatek)}</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, n) => {
            const d = addDays(poczatek, n);
            const wpis = items.find((i) => i.date === d);
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className="text-[11px] text-muted-foreground">{DNI[weekdayOf(d)]}</span>
                <span
                  aria-label={`${dm(d)}: ${wpis ? `${wpis.title}${wpis.planned ? " (plan)" : ""}` : "odpoczynek"}`}
                  className={cn(
                    "box-border grid size-[34px] place-items-center rounded-full text-xs font-semibold tabular-nums",
                    !wpis && "bg-black/[.04] text-faint-foreground",
                    wpis && !wpis.planned && "text-white",
                    wpis?.planned && "border-[1.5px] border-dashed",
                    d === today && "shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]",
                  )}
                  style={wpis ? (wpis.planned ? { borderColor: kolor(wpis) } : { background: kolor(wpis) }) : undefined}
                >
                  {Number(d.slice(8, 10))}
                </span>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-black/[.015] px-3 py-2.5">
          {nastepny && <Ikona item={nastepny} />}
          <span className="min-w-0 flex-1">
            <b className="block truncate font-semibold">{nastepny ? nastepny.title : "Brak planu"}</b>
            <span className="text-xs text-muted-foreground tabular-nums">
              {nastepny
                ? `${nastepny.date === today ? "dziś" : `${DNI[weekdayOf(nastepny.date)]} ${dm(nastepny.date)}`} · ${godzina(nastepny.startMin)}`
                : "dodaj trening"}
            </span>
          </span>
          <Button className="h-11" onClick={() => (nastepny ? onOpen(nastepny) : onAdd(null))}>
            {!nastepny ? "Dodaj" : nastepny.kind === "gym" ? "Rozpocznij" : "Uzupełnij"}
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden" role="region" aria-label="Aktywności">
        <div className="flex items-baseline justify-between px-3.5 pt-3.5 pb-2.5">
          <span className="font-semibold">Aktywności</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {`${lista.filter((i) => !i.planned).length} wykonanych · ${lista.filter((i) => i.planned).length} w planie`}
          </span>
        </div>
        {lista.length === 0 && <p className="m-0 border-t border-border px-3.5 py-6 text-center text-muted-foreground">Brak aktywności w tym widoku.</p>}
        {[...tygodnie].map(([od, wpisy]) => {
          const km = stats(wpisy).km;
          const zrobione = wpisy.filter((i) => !i.planned).length;
          return (
            <div key={od}>
              <div className="flex justify-between border-t border-border bg-panel px-3.5 py-2 text-xs font-medium text-muted-foreground tabular-nums">
                <span>{`Tydz. ${isoWeekNumber(addDays(od, 3))} · ${tydzienTekst(od)}`}</span>
                <span>
                  {[km > 0 ? `${km.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km` : "", zrobione ? `${zrobione} wyk.` : "", wpisy.length > zrobione ? `${wpisy.length - zrobione} w planie` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {wpisy.map((i) => (
                <div key={i.key}>
                  <button
                    type="button"
                    aria-expanded={otwarta === i.key}
                    onClick={() => setOtwarta(otwarta === i.key ? null : i.key)}
                    className="flex w-full cursor-pointer items-center gap-3 border-0 border-t border-solid border-border bg-transparent px-3.5 py-2.5 text-left text-sm text-foreground outline-none focus-visible:shadow-focus-inset"
                  >
                    <Ikona item={i} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <b className="truncate font-medium">{i.title}</b>
                        {i.planned && <StatusBadge tone="gray">plan</StatusBadge>}
                        {rekordowe.has(i.key) && <StatusBadge tone="green">rekord</StatusBadge>}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {`${DNI[weekdayOf(i.date)]} ${dm(i.date)} · ${godzina(i.startMin)}${i.difficulty !== null ? ` · ${i.difficulty}/10` : ""}`}
                      </span>
                    </span>
                    <span className="flex-none font-medium tabular-nums">{wynik(i, data)}</span>
                  </button>
                  {otwarta === i.key && szczegoly(i)}
                </div>
              ))}
            </div>
          );
        })}
      </Card>

      <Card className="px-4 py-3.5" role="region" aria-label="Rekordy">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="font-semibold">Rekordy</span>
          <span className="text-xs text-muted-foreground">najlepsze wyniki</span>
        </div>
        {rekordy.length === 0 && <p className="m-0 py-2 text-xs text-muted-foreground">Brak rekordów w tym filtrze.</p>}
        {rekordy.map((r) => {
          const tresc = (
            <>
              <span aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: KOLOR_REKORDU[r.kind] }} />
              <span className="min-w-0 flex-1">{r.label}</span>
              <span className="text-right">
                <b className="block font-semibold tabular-nums">{r.value}</b>
                <span className="text-[11px] text-muted-foreground tabular-nums">{`${dm(r.date)}.${r.date.slice(0, 4)}`}</span>
              </span>
            </>
          );
          const klasa = "flex min-h-12 w-full items-center gap-2.5 border-0 border-t border-solid border-border bg-transparent p-0 text-left text-sm text-foreground no-underline outline-none focus-visible:shadow-focus";
          // Rekord siłowy prowadzi do ćwiczenia, pozostałe do aktywności, w której padł
          return r.kind === "gym" ? (
            <Link key={r.key} href={`/sport/cwiczenia/${r.key}`} className={klasa}>
              {tresc}
            </Link>
          ) : (
            <button key={r.key} type="button" onClick={() => otworzRekord(r)} className={cn(klasa, "cursor-pointer")}>
              {tresc}
            </button>
          );
        })}
      </Card>
    </>
  );
}
