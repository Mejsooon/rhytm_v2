"use client";

// Wiersz metryk i trzy karty Sportu (NWSport): Cel tygodnia, Następny trening, Rekordy
import { Play } from "lucide-react";

import { Button, Card, StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";
import { sportStatus, type SportClock, type SportItem } from "./model";
import type { Rekord } from "./overview-model";
import type { weekGoalProgress } from "./sport-table-model";

// Litera i kolory rodzaju (B bieg, S siłownia, I inny sport)
const RODZAJ = {
  run: { litera: "B", klasa: "bg-[#fef6e0] text-[#92400e]" },
  gym: { litera: "S", klasa: "bg-[#f4f4f5] text-[#3f3f46]" },
  other: { litera: "I", klasa: "bg-[#fef3c7] text-[#713f12]" },
} as const;

export function KindIcon({ kind, className }: { kind: SportItem["kind"]; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-[22px] flex-none place-items-center rounded-md text-xs font-semibold", RODZAJ[kind].klasa, className)}
    >
      {RODZAJ[kind].litera}
    </span>
  );
}

// „Ten tydzień 0 / 4”, „Bieg w listopadzie 42,4 km” …
// `tiles` (web, NWSport `.sh-k`): kafelki w siatce na #fafafa, etykieta nad wartością
export function SportStatsRow({ stats, tiles = false }: { stats: { label: string; value: string }[]; tiles?: boolean }) {
  if (tiles) {
    return (
      <div role="list" aria-label="Podsumowanie" className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] border-b border-black/[.07] bg-[#fafafa]">
        {stats.map((s) => (
          <div key={s.label} role="listitem" className="flex min-w-0 flex-col gap-1.5 px-5 py-4 [&+&]:border-l [&+&]:border-black/[.07]">
            <span className="text-[13px] font-medium text-[#52525b]">{s.label}</span>
            <b className="text-2xl leading-[30px] font-semibold tracking-[-0.02em] tabular-nums">{s.value}</b>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div role="list" aria-label="Podsumowanie" className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
      {stats.map((s) => (
        <span key={s.label} role="listitem">
          {s.label}{" "}
          <b className="font-semibold text-foreground tabular-nums">{s.value}</b>
        </span>
      ))}
    </div>
  );
}

const KARTA = "flex min-h-[150px] flex-col gap-3 px-[18px] py-4";
const NAGLOWEK = "m-0 text-sm font-semibold";
// `bare`: sekcja bez ramki karty, do osadzenia w karcie podsumowania (NWSport `.sh-2 > section`)
const SEKCJA = "flex min-w-0 flex-col gap-3 px-5 pt-4 pb-[18px]";

export function GoalCard({
  goals,
  rangeLabel,
  bare = false,
}: {
  goals: ReturnType<typeof weekGoalProgress>;
  rangeLabel: string;
  bare?: boolean;
}) {
  const Kontener = bare ? "section" : Card;
  return (
    <Kontener className={bare ? "flex flex-col gap-3.5" : KARTA} aria-labelledby="sport-cel">
      <div className="flex items-center justify-between gap-2">
        <h2 id="sport-cel" className={NAGLOWEK}>Cel tygodnia</h2>
        <span className="text-xs text-muted-foreground">{rangeLabel}</span>
      </div>
      {goals.length === 0 && (
        <p className="m-0 text-sm text-muted-foreground">Nie ustawiono celu tygodnia. Dodasz go w ustawieniach Sportu.</p>
      )}
      {goals.map((g) => {
        const jednostka = g.label === "Kilometry" ? " km" : "";
        const procent = Math.min(100, (g.done / g.goal) * 100);
        return (
          <div key={g.label} className="flex flex-col gap-[5px]">
            <span className="flex justify-between text-sm">
              <span>{g.label === "Kilometry" ? "Bieg" : g.label}</span>
              <b className={cn("font-semibold tabular-nums", bare && "text-brand-foreground")}>{`${String(g.done).replace(".", ",")} / ${g.goal}${jednostka}`}</b>
            </span>
            <span
              role="progressbar"
              aria-label={g.label === "Kilometry" ? "Bieg" : g.label}
              aria-valuenow={g.done}
              aria-valuemin={0}
              aria-valuemax={g.goal}
              className={cn("block overflow-hidden rounded-full", bare ? "h-2 bg-white" : "h-1.5 bg-subtle")}
            >
              <i className="block h-full rounded-full not-italic" style={{ width: `${procent}%`, background: procent >= 100 ? "#3f7350" : "#6b9a78" }} />
            </span>
            <span className="text-xs text-muted-foreground">{g.remainingText}</span>
          </div>
        );
      })}
    </Kontener>
  );
}

const DNI = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
export const dzienKrotko = (iso: string) => `${DNI[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${Number(iso.slice(8, 10))}.${iso.slice(5, 7)}`;

export function NextCard({
  item,
  today,
  meta,
  onStart,
  onReschedule,
  onSkip,
  bare = false,
}: {
  item: SportItem | null;
  today: string;
  // Druga linia pod nazwą, np. „Siłownia · 13 serii”
  meta: string;
  onStart: (i: SportItem) => void;
  onReschedule: (i: SportItem) => void;
  onSkip: (i: SportItem) => void;
  bare?: boolean;
}) {
  const Kontener = bare ? "section" : Card;
  return (
    <Kontener className={bare ? SEKCJA : KARTA} aria-labelledby="sport-nastepny">
      <div className="flex items-center justify-between gap-2">
        <h2 id="sport-nastepny" className={NAGLOWEK}>Następny trening</h2>
        {item && (
          <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums", item.date === today ? "bg-[#ecf3ee] text-[#2f5239]" : "bg-subtle text-[#52525b]")}>
            {item.date === today ? "dziś" : dzienKrotko(item.date)}
          </span>
        )}
      </div>
      {item ? (
        <>
          <div className="flex items-center gap-2.5">
            <KindIcon kind={item.kind} className="size-7" />
            <span className="flex min-w-0 flex-col">
              <b className="font-semibold">{item.title}</b>
              <span className="text-[13px] text-muted-foreground">{meta}</span>
            </span>
          </div>
          <div className="mt-auto flex flex-wrap gap-1.5">
            <Button variant="primary" size="sm" onClick={() => onStart(item)}>
              <Play size={14} aria-hidden="true" />
              Rozpocznij
            </Button>
            <Button size="sm" onClick={() => onReschedule(item)}>Zmień termin</Button>
            <Button variant="ghost" size="sm" onClick={() => onSkip(item)}>Pomiń</Button>
          </div>
        </>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">Brak zaplanowanych treningów. Zaplanuj kolejny z menu „Dodaj trening”.</p>
      )}
    </Kontener>
  );
}

const ETYKIETA_REKORDU = { run: "bieg", gym: "siła", other: "sport" } as const;

export function RecordsCard({
  records,
  monthName,
  onOpen,
  bare = false,
}: {
  records: Rekord[];
  monthName: string;
  onOpen: (r: Rekord) => void;
  bare?: boolean;
}) {
  const Kontener = bare ? "section" : Card;
  return (
    <Kontener className={bare ? SEKCJA : KARTA} aria-labelledby="sport-rekordy">
      <div className="flex items-center justify-between gap-2">
        <h2 id="sport-rekordy" className={NAGLOWEK}>Rekordy</h2>
        <span className="text-xs text-muted-foreground">{monthName}</span>
      </div>
      {records.length === 0 && <p className="m-0 text-sm text-muted-foreground">Jeszcze bez rekordów w tym miesiącu.</p>}
      {records.map((r) => (
        <button
          key={r.key}
          type="button"
          onClick={() => onOpen(r)}
          className="-mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-1.5 py-1 text-left text-sm outline-none hover:bg-[#fafafa] focus-visible:shadow-focus"
        >
          <span className="inline-flex h-5 items-center gap-[5px] rounded-md bg-[#fef3c7] px-[7px] text-xs font-medium text-[#713f12] before:size-1.5 before:rounded-full before:bg-current before:content-['']">
            {ETYKIETA_REKORDU[r.kind]}
          </span>
          <span className="min-w-0 flex-1 truncate">{`${r.label} · ${r.value}`}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{`${Number(r.date.slice(8, 10))}.${r.date.slice(5, 7)}`}</span>
        </button>
      ))}
    </Kontener>
  );
}

// Tony plakietek statusu (Zaplanowany szary, W toku niebieski, Do potwierdzenia pomarańczowy, Zrobiony zielony, Niezrobiony czerwony)
export const STATUS_NAZWA = { planned: "Zaplanowany", live: "W toku", toConfirm: "Do potwierdzenia", done: "Zrobiony", missed: "Niezrobiony" } as const;
export const STATUS_TON = { planned: "gray", live: "blue", toConfirm: "orange", done: "green", missed: "red" } as const;

export function StatusPill({ item, clock }: { item: SportItem; clock: SportClock }) {
  const s = sportStatus(item, clock);
  return (
    <StatusBadge tone={STATUS_TON[s]} className={s === "planned" ? "before:content-[''] before:size-1.5 before:flex-none before:rounded-full before:bg-current" : undefined}>
      {STATUS_NAZWA[s]}
    </StatusBadge>
  );
}
