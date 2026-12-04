"use client";

// „Plan dnia” na Dziś (web, S2Today): lista w godzinach aktywnych — wiersze bloków i treningów
// poprzedzielane przerwami „N h wolne”, ostatnia przerwa „… do 23:00”. Klik w blok otwiera
// dymek z zadaniami (ten sam co w kalendarzu), klik w przerwę — „Nowy blok” od jej początku.
// Trening jest tylko do odczytu i prowadzi do /sport.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowUpDown, CalendarDays, Check, ListFilter, Plus, X } from "lucide-react";
import { toast } from "sonner";

import {
  ActionPopover,
  Button,
  Checkbox,
  ConfirmDialog,
  MENU_ITEM,
  StatusBadge,
  type BadgeTone,
} from "@/components/controls";
import {
  BlockDialog,
  type BlockDialogInitial,
} from "@/features/calendar/block-dialog";
import { BlockPopover } from "@/features/calendar/block-popover";
import { DeleteBlockDialog } from "@/features/calendar/delete-block-dialog";
import type { Occurrence } from "@/features/calendar/occurrences";
import { sportItemHref } from "@/features/sport/model";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import type { TodayData } from "./load-today";
import { runBulk, type BulkKind } from "./day-plan-bulk";
import { dayPlan, durationLabel, planItemStatus, type BlockStatus, type PlanItem } from "./model";
import type { TodayChange } from "./use-today-store";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
type Sortowanie = "godzina" | "status" | "nazwa" | "kategoria";
const SORTOWANIA: [Sortowanie, string][] = [
  ["godzina", "Godzina"],
  ["status", "Status"],
  ["nazwa", "Nazwa"],
  ["kategoria", "Kategoria"],
];
const KOLEJNOSC: BlockStatus[] = ["running", "planned", "done", "skipped"];
const ETYKIETY: Record<BlockStatus, string> = {
  done: "Zrobiony",
  skipped: "Pominięty",
  running: "W toku",
  planned: "Zaplanowany",
};
const TONY: Record<BlockStatus, BadgeTone> = { done: "green", skipped: "red", running: "blue", planned: "gray" };

// „PR” z „Poranna rutyna”, „BI” z „Bieg 10 km”: pierwsze litery dłuższych słów przed pierwszą liczbą
function inicjaly(tytul: string): string {
  const slowa: string[] = [];
  for (const w of tytul.split(/\s+/)) {
    if (/^\p{N}/u.test(w)) break;
    if (/^\p{L}/u.test(w) && w.length > 2) slowa.push(w);
  }
  const litery = slowa.length > 1 ? slowa[0][0] + slowa[1][0] : (slowa[0] ?? tytul).slice(0, 2);
  return litery.toUpperCase();
}

type Okno =
  | { typ: "blok"; mode: "create" | "edit"; initial: BlockDialogInitial }
  | { typ: "usun"; occurrence: Occurrence };

export function DayPlan({
  data,
  nowMin: teraz,
  applyOptimistic,
  onNewBlock,
}: {
  data: TodayData;
  // Bieżąca minuta w strefie profilu (zegar co minutę w TodayView)
  nowMin: number;
  applyOptimistic: (
    zmiana: TodayChange,
    akcja: () => Promise<ActionResult>,
  ) => Promise<boolean>;
  // „Dodaj pierwszy blok” w pustym dniu — to samo okno co „Nowy blok” w nagłówku
  onNewBlock: () => void;
}) {
  const router = useRouter();
  const { today, profile } = data;
  const { clock } = profile;

  const plan = dayPlan(
    data.occurrencesToday,
    data.categories,
    data.tasks,
    data.sportItems,
    today,
  );

  // Wybrany blok (klucz wystąpienia) z otwartym dymkiem
  const [wybrany, setWybrany] = useState<string | null>(null);
  // Zaznaczone wiersze (klucze), filtr po statusie, sortowanie i otwarty dymek menu
  const [zaznaczenie, setZaznaczenie] = useState<string[]>([]);
  const [filtr, setFiltr] = useState<BlockStatus[]>([]);
  const [sortowanie, setSortowanie] = useState<Sortowanie>("godzina");
  const [menu, setMenu] = useState<"filtr" | "sort" | null>(null);
  const [usuwanie, setUsuwanie] = useState(false);
  const [pracuje, setPracuje] = useState(false);
  const [okno, setOkno] = useState<Okno | null>(null);

  const wybraneWystapienie =
    plan.find((p) => p.key === wybrany)?.occurrence ?? null;

  const godz = (minuty: number) =>
    formatClockTime(Math.floor(minuty / 60), minuty % 60, clock);

  function edytuj(o: Occurrence) {
    setWybrany(null);
    // Oryginalna data wystąpienia siedzi w kluczu (blok mógł zostać przesunięty)
    const dataOryginalna = o.key.slice(o.blockId.length + 1);
    setOkno({
      typ: "blok",
      mode: "edit",
      initial: {
        title: o.title,
        categoryId: o.categoryId,
        date: o.date,
        startMin: o.startMin,
        durationMin: o.durationMin,
        recurrence: o.recurrence,
        note: o.note ?? "",
        remind: o.remind,
        blockId: o.blockId,
        occurrenceDate: dataOryginalna,
        // Start serii zawsze należy do serii, więc pierwsze wystąpienie ma datę startu bloku
        firstOccurrence:
          data.blocks
            .find((b) => b.id === o.blockId)
            ?.start_local.slice(0, 10) === dataOryginalna,
      },
    });
  }

  const status = (p: PlanItem) => planItemStatus(p, today, teraz);
  const widoczne = plan
    .filter((p) => filtr.length === 0 || filtr.includes(status(p)))
    .sort((x, y) => {
      if (sortowanie === "godzina") return x.startMin - y.startMin;
      if (sortowanie === "status") return KOLEJNOSC.indexOf(status(x)) - KOLEJNOSC.indexOf(status(y)) || x.startMin - y.startMin;
      if (sortowanie === "nazwa") return x.title.localeCompare(y.title, "pl");
      return (x.categoryName ?? "").localeCompare(y.categoryName ?? "", "pl") || x.startMin - y.startMin;
    });
  // Zaznaczenie obejmuje tylko bloki, które nadal są w danych (po odświeżeniu znikają usunięte)
  const zaznaczalne = widoczne.filter((p) => p.occurrence !== null);
  const zaznaczone = zaznaczalne.filter((p) => zaznaczenie.includes(p.key));
  const wszystkie = zaznaczalne.length > 0 && zaznaczone.length === zaznaczalne.length;

  function przelaczWiersz(klucz: string) {
    setZaznaczenie((z) => (z.includes(klucz) ? z.filter((k) => k !== klucz) : [...z, klucz]));
  }

  async function akcjaZbiorcza(rodzaj: BulkKind) {
    setPracuje(true);
    const wynik = await runBulk(
      rodzaj,
      zaznaczone.map((p) => p.occurrence!),
      today,
    );
    setPracuje(false);
    setZaznaczenie([]);
    setUsuwanie(false);
    if (wynik.failed > 0) toast.error(BLAD_ZAPISU);
    router.refresh();
  }

  return (
    <section aria-labelledby="plan-dnia" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plan-dnia" className="m-0 flex items-center gap-2 text-[15px] font-semibold">
          Plan dnia
          <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-subtle px-1.5 text-xs font-semibold text-[#52525b]">
            {plan.length}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <ActionPopover
            open={menu === "filtr"}
            onOpenChange={(o) => setMenu(o ? "filtr" : null)}
            align="end"
            width={220}
            ariaLabel="Filtruj po statusie"
            trigger={
              <Button variant="secondary" size="sm">
                <ListFilter size={16} aria-hidden="true" />
                {filtr.length > 0 ? `Filtruj (${filtr.length})` : "Filtruj"}
              </Button>
            }
          >
            <div className="flex flex-col gap-2 p-1">
              <span className="text-xs font-medium text-muted-foreground">Status</span>
              {KOLEJNOSC.map((st) => (
                <Checkbox
                  key={st}
                  checked={filtr.includes(st)}
                  onChange={(v) => setFiltr((f) => (v ? [...f, st] : f.filter((x) => x !== st)))}
                  label={ETYKIETY[st]}
                />
              ))}
            </div>
          </ActionPopover>
          <ActionPopover
            open={menu === "sort"}
            onOpenChange={(o) => setMenu(o ? "sort" : null)}
            align="end"
            width={200}
            className="p-1"
            ariaLabel="Sortuj plan dnia"
            trigger={
              <Button variant="secondary" size="sm">
                <ArrowUpDown size={16} aria-hidden="true" />
                Sortuj
              </Button>
            }
          >
            {SORTOWANIA.map(([klucz, nazwa]) => (
              <button
                key={klucz}
                type="button"
                aria-pressed={sortowanie === klucz}
                className={MENU_ITEM}
                onClick={() => {
                  setSortowanie(klucz);
                  setMenu(null);
                }}
              >
                {nazwa}
                {sortowanie === klucz && <Check size={14} aria-hidden="true" className="ml-auto" />}
              </button>
            ))}
          </ActionPopover>
          <Button asChild variant="secondary" size="sm">
            <Link href="/kalendarz">Otwórz kalendarz</Link>
          </Button>
        </div>
      </div>
      {plan.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-white px-5 py-9 text-center">
          <span aria-hidden="true" className="mb-1 grid size-12 place-items-center rounded-xl bg-brand-soft text-brand">
            <CalendarDays size={20} />
          </span>
          <b className="font-medium">Brak bloków na dziś</b>
          <p className="m-0 max-w-[340px] text-muted-foreground">
            Blok to czas na zadania, np. „Matematyka 8:00–9:30” z listą rzeczy do zrobienia.
          </p>
          <Button variant="primary" className="mt-2" onClick={onNewBlock}>
            <Plus size={14} aria-hidden="true" />
            Dodaj pierwszy blok
          </Button>
        </div>
      ) : (
        <div data-testid="plan-dnia-lista" className="overflow-x-auto rounded-lg border border-border bg-white">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-muted-foreground">
                <th className="h-[42px] w-10 bg-subtle px-3">
                  <Checkbox
                    checked={wszystkie}
                    ariaLabel="Zaznacz wszystkie bloki"
                    disabled={zaznaczalne.length === 0}
                    onChange={(v) => setZaznaczenie(v ? zaznaczalne.map((p) => p.key) : [])}
                  />
                </th>
                {["Blok", "Status", "Kategoria", "Godziny", "Zadania"].map((n) => (
                  <th key={n} className="h-[42px] bg-subtle px-3 font-medium">{n}</th>
                ))}
                <th className="h-[42px] bg-subtle px-3 text-right font-medium">Czas</th>
                <th className="h-[42px] bg-subtle px-3 font-medium">Przypomnienie</th>
              </tr>
            </thead>
            <tbody>
              {widoczne.map((p) => {
                const st = status(p);
                const zaznaczony = wybrany === p.key;
                const jestZaznaczony = zaznaczone.some((z) => z.key === p.key);
                const ikona = (
                  <span
                    aria-hidden="true"
                    className="inline-grid size-7 flex-none place-items-center rounded-md text-[11px] font-semibold"
                    style={{ background: `${p.color}1f`, color: p.color }}
                  >
                    {inicjaly(p.title)}
                  </span>
                );
                return (
                  <tr
                    key={p.key}
                    data-testid="wiersz-planu"
                    aria-selected={jestZaznaczony}
                    className={cn(
                      "h-12 border-t border-black/[.06] aria-selected:bg-brand-soft",
                      st === "running" && "[&>td:first-child]:shadow-[inset_3px_0_0_#1d4ed8]",
                    )}
                  >
                    <td className="px-3">
                      {p.occurrence && (
                        <Checkbox
                          checked={jestZaznaczony}
                          ariaLabel={`Zaznacz blok ${p.title}`}
                          onChange={() => przelaczWiersz(p.key)}
                        />
                      )}
                    </td>
                    <td className="px-3">
                      {p.kind !== "block" ? (
                        // Trening: tylko do odczytu, prowadzi do podglądu na /sport
                        <Link
                          href={sportItemHref({ date: today, key: p.key })}
                          className="inline-flex items-center gap-2.5 font-medium text-foreground no-underline hover:underline"
                        >
                          {ikona}
                          {p.title}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          data-occurrence-key={p.key}
                          aria-pressed={zaznaczony}
                          onClick={() => setWybrany((x) => (x === p.key ? null : p.key))}
                          className="inline-flex cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent p-0 text-left font-medium text-foreground outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
                        >
                          {ikona}
                          {p.title}
                        </button>
                      )}
                    </td>
                    <td className="px-3">
                      <StatusBadge tone={TONY[st]}>{ETYKIETY[st]}</StatusBadge>
                    </td>
                    <td className="px-3">
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />
                        {p.categoryName ?? "Bez kategorii"}
                      </span>
                    </td>
                    <td className="px-3 tabular-nums">{`${godz(p.startMin)}–${godz(p.endMin)}`}</td>
                    <td className="px-3">
                      {p.tasksTotal > 0 ? (
                        <span className="inline-flex items-center gap-2.5">
                          <span className="min-w-7 tabular-nums">{`${p.tasksDone}/${p.tasksTotal}`}</span>
                          <span aria-hidden="true" className="h-1.5 w-[72px] overflow-hidden rounded-full bg-subtle">
                            <span
                              className="block h-full rounded-full bg-data"
                              style={{ width: `${Math.round((p.tasksDone / p.tasksTotal) * 100)}%` }}
                            />
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 text-right tabular-nums">{durationLabel(p.endMin - p.startMin)}</td>
                    <td className="px-3 text-xs text-muted-foreground">
                      {p.occurrence?.remind ? "włączone" : "—"}
                    </td>
                  </tr>
                );
              })}
              {widoczne.length === 0 && (
                <tr>
                  <td colSpan={8} className="h-12 px-3 text-center text-muted-foreground">
                    Żaden wpis nie pasuje do filtra.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {zaznaczone.length > 0 && (
        <div
          role="toolbar"
          aria-label="Akcje dla zaznaczonych bloków"
          className="flex items-center gap-2 self-start rounded-lg border border-border bg-white px-3 py-2 shadow-pop"
        >
          <span className="text-sm tabular-nums">
            {zaznaczone.length} {zaznaczone.length === 1 ? "zaznaczony" : "zaznaczone"}
          </span>
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <Button variant="ghost" size="sm" disabled={pracuje} onClick={() => void akcjaZbiorcza("move")}>
            Przesuń na jutro
          </Button>
          <Button variant="ghost" size="sm" disabled={pracuje} onClick={() => void akcjaZbiorcza("duplicate")}>
            Duplikuj
          </Button>
          <Button variant="ghost" size="sm" disabled={pracuje} onClick={() => setUsuwanie(true)}>
            Usuń
          </Button>
          <Button variant="ghost" size="sm" icon aria-label="Odznacz wszystkie" onClick={() => setZaznaczenie([])}>
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={usuwanie}
        onOpenChange={setUsuwanie}
        title={zaznaczone.length === 1 ? "Usunąć zaznaczony blok?" : `Usunąć zaznaczone bloki (${zaznaczone.length})?`}
        description="Bloki z serii znikną tylko z dzisiejszego dnia. Zadania bloku też zostaną usunięte."
        confirmLabel="Usuń"
        pending={pracuje}
        onConfirm={() => akcjaZbiorcza("delete")}
      />

      {wybraneWystapienie && (
        <BlockPopover
          // Blok zajmuje całą szerokość listy: dymek pod blokiem (Radix przerzuca nad
          // blok przy dolnej krawędzi i przesuwa w poziomie, żeby nie wyszedł poza stronę)
          side="bottom"
          occurrence={wybraneWystapienie}
          tasks={data.tasks}
          category={data.categories.find(
            (k) => k.id === wybraneWystapienie.categoryId,
          )}
          clock={clock}
          applyOptimistic={applyOptimistic}
          onEdit={() => edytuj(wybraneWystapienie)}
          onDelete={() => {
            setWybrany(null);
            setOkno({ typ: "usun", occurrence: wybraneWystapienie });
          }}
          onClose={() => setWybrany(null)}
        />
      )}
      {okno?.typ === "blok" && (
        <BlockDialog
          mode={okno.mode}
          initial={okno.initial}
          categories={data.categories}
          clock={clock}
          weekStart={profile.weekStart}
          today={today}
          onSaved={() => {
            setOkno(null);
            // Akcje bloku odświeżają tylko /kalendarz, więc Dziś pobiera dane sam
            router.refresh();
          }}
          onCancel={() => setOkno(null)}
        />
      )}
      {okno?.typ === "usun" && (
        <DeleteBlockDialog
          occurrence={okno.occurrence}
          clock={clock}
          onDeleted={() => {
            setOkno(null);
            router.refresh();
          }}
          onCancel={() => setOkno(null)}
        />
      )}
    </section>
  );
}
