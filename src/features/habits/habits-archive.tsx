"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, RotateCcw, SearchIcon } from "lucide-react";
import { toast } from "sonner";

import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { NotificationBell } from "@/features/notifications/inbox";
import { isUnlimited, LIMIT_INFO, planLabel, showLimit, type Plan } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { ReadoutValue } from "@/features/sport/sport-readouts";
import { cn } from "@/lib/utils";
import { foldText } from "@/features/pages/table-model";
import { setHabitArchived, undoHabitArchive } from "./actions";
import { DeleteHabitDialog } from "./delete-habit-dialog";
import { HABIT_PALETTE } from "./habit-icon";
import type { HabitsPageData } from "./load-habits";
import {
  activeVersion,
  archivedSince,
  habitInitials,
  longestStreak,
  totalChecks,
  weeksBefore,
  type Checks,
  type Habit,
} from "./model";
import { restoredNote, streakUnit } from "./text";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const CRUMB = "rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus";
const BTN_S = "h-8 px-3 text-[13.5px] has-[>svg]:px-3";
const OUTLINE = "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-3 py-1 align-middle group-first/w:border-t-0 first:pl-6 last:pr-6";
const NUMBERS = "text-right font-mono text-[12.5px] whitespace-nowrap";
const SHADES = ["bg-black/[.06]", "bg-[#dce7df]", "bg-[#a9c9b2]", "bg-[#5f9070]", "bg-[#2f5239]"];
const shadeOf = (dayCount: number) => SHADES[dayCount === 0 ? 0 : dayCount <= 2 ? 1 : dayCount <= 4 ? 2 : dayCount <= 6 ? 3 : 4];

export function HabitsArchive({
  data,
  plan,
}: {
  data: HabitsPageData;
  // undefined = unknown (read error): no limit on the screen, the database guards it
  plan: Plan | undefined;
}) {
  const { today, weekStart } = data;
  const router = useRouter();
  const undoToast = useUndoToast();
  const table = useRef<HTMLElement>(null);
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<{ id: string; name: string; checks: number } | null>(null);
  // Rows that left the table before the server data caught up
  const [hidden, setHidden] = useState<{ id: string; restored: boolean }[]>([]);

  const checks: Checks = new Map();
  for (const c of data.checks) checks.set(c.habitId, (checks.get(c.habitId) ?? new Set()).add(c.date));
  // Last archived first
  const archived = data.habits
    .flatMap((h) => {
      const since = archivedSince(h, today);
      return since ? [{ h, since, checkCount: totalChecks(h.id, checks), streak: longestStreak(h, checks, today, weekStart) }] : [];
    })
    .sort((a, b) => (a.since < b.since ? 1 : a.since > b.since ? -1 : 0));
  // The data already knows: the entry goes away, so that the same habit archived again is visible
  const stillListed = hidden.filter((item) => archived.some((row) => row.h.id === item.id));
  if (stillListed.length < hidden.length) setHidden(stillListed);

  const rows = archived.filter((row) => !stillListed.some((item) => item.id === row.h.id));
  const query = foldText(search.trim());
  const visible = rows.filter((row) => foldText(row.h.name).includes(query));
  const activeCount = data.habits.length - archived.length + stillListed.filter((item) => item.restored).length;
  const isFull = plan === "free" && activeCount >= LIMIT_INFO.habits.limit;
  // A week counts as 7 days, as on the dashboard
  const streakDays = (row: (typeof rows)[number]) => row.streak.value * (row.streak.unit === "weeks" ? 7 : 1);
  const record = rows.reduce<(typeof rows)[number] | null>((a, b) => (a && streakDays(a) >= streakDays(b) ? a : b), null);
  const unitText = (row: (typeof rows)[number]) => streakUnit(activeVersion(row.h, today)?.type, row.streak.value);

  const reveal = (id: string) => setHidden((items) => items.filter((x) => x.id !== id));

  async function restore(h: Habit) {
    if (isFull) return void showLimit({ ok: false, limit: "habits" });
    setHidden((items) => [...items, { id: h.id, restored: true }]);
    // The button disappears together with the row
    table.current?.focus({ preventScroll: true });
    const result = await setHabitArchived(h.id, false, { fitToday: true }).catch(() => null);
    if (!result?.ok) {
      // The row comes back at once, so that the focus has somewhere to return (unless someone moved it meanwhile)
      flushSync(() => reveal(h.id));
      if (document.activeElement === table.current)
        table.current?.querySelector<HTMLElement>(`[data-restore="${h.id}"]`)?.focus({ preventScroll: true });
      if (!showLimit(result)) toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    const { undo, hiddenFromToday } = result;
    undoToast(
      `Przywrócono „${h.name}”${restoredNote(hiddenFromToday) || " na listę nawyków. Seria liczy się dalej."}`,
      undo &&
        (() => {
          reveal(h.id);
          return undoHabitArchive(h.id, undo);
        }),
    );
  }

  const readouts = [
    { k: "W archiwum", v: rows.length, u: plPlural(rows.length, "nawyk", "nawyki", "nawyków").replace(/^\d+ /, ""), d: "nie liczą się do limitu planu" },
    plan === "free"
      ? { k: "Limit Free", v: activeCount, u: `/ ${LIMIT_INFO.habits.limit} aktywnych`, limit: true }
      : { k: "Aktywne nawyki", v: activeCount, u: "", d: plan && isUnlimited(plan) ? `bez limitu w ${planLabel[plan]}` : "" },
    { k: "Najdłuższa seria", v: record?.streak.value ?? 0, u: record ? unitText(record) : "dni", d: record?.h.name ?? "brak nawyków w archiwum" },
    { k: "Odhaczeń w historii", v: rows.reduce((a, row) => a + row.checkCount, 0), u: "razem", d: "zostają po przywróceniu" },
  ];

  return (
    <div data-testid="web-habits-archive" className="flex min-w-0 flex-col">
      <header data-ask-keep="" className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className={CRUMB}>
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/nawyki" className={CRUMB}>
            Nawyki i sen
          </Link>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">Archiwum</b>
        </nav>
        <div className="flex flex-none items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className={cn("gap-1.5 has-[>svg]:px-4", OUTLINE)}>
            <Link href="/nawyki">
              <ArrowLeft aria-hidden="true" className="size-[15px]" />
              Wróć do nawyków
            </Link>
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-9 px-7 pt-6 pb-10">
        <div className={cn("leading-5", ENTRANCE)}>
          <span className="kk">:: 01 · Nawyki · archiwum</span>
          <h1 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Nawyki<span className="text-[#8a8a86]"> / archiwum</span>
          </h1>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
            Nie liczą się do limitu i nie przypominają. Historia zostaje, a po przywróceniu seria liczy się dalej.
          </p>
        </div>

        <section
          aria-label="Odczyty archiwum"
          className={cn("grid grid-cols-4 [animation-delay:30ms] max-[1100px]:grid-cols-2", PANEL, ENTRANCE)}
        >
          {readouts.map((r) => (
            <div
              key={r.k}
              role="group"
              aria-label={r.k}
              className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0 max-[1100px]:nth-3:border-l-0 max-[1100px]:nth-[n+3]:border-t"
            >
              <span className="kk truncate">{r.k}</span>
              <ReadoutValue v={String(r.v)} u={r.u} />
              {r.limit && (
                <>
                  <Progress
                    value={Math.min(activeCount, LIMIT_INFO.habits.limit)}
                    max={LIMIT_INFO.habits.limit}
                    getValueLabel={() => `${activeCount} z ${LIMIT_INFO.habits.limit}`}
                    aria-label="Aktywne nawyki w planie Free"
                    className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-700"
                  />
                  <span className={cn("truncate text-xs leading-5", isFull ? "text-[#b42318]" : "text-muted-foreground")}>
                    {isFull ? "limit pełny · przywrócenie wymaga Pro" : "przywrócenie zajmie jedno miejsce"}
                  </span>
                </>
              )}
              {r.d && (
                <span title={r.d} className="truncate text-[13px] leading-5 text-[#52525b]">
                  {r.d}
                </span>
              )}
            </div>
          ))}
        </section>

        <section
          ref={table}
          tabIndex={-1}
          aria-labelledby="ar-t"
          className={cn("outline-none [animation-delay:60ms]", PANEL, ENTRANCE)}
        >
          <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
            <h2 id="ar-t" className="kk m-0 font-normal">
              :: 02 · <b>Archiwum</b> · <span className="tabular-nums">{rows.length}</span>
            </h2>
            <label className="flex h-9 w-[260px] items-center gap-2 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
              <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
              <input
                type="text"
                aria-label="Szukaj w archiwum"
                placeholder="Szukaj w archiwum"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none placeholder:text-[#757575]"
              />
            </label>
          </div>

          {visible.length > 0 && (
            <div className="relative overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className={TH}>Nawyk</th>
                    <th scope="col" className={TH}>Zarchiwizowany</th>
                    <th scope="col" className={cn(TH, "text-right")}>Najdł. seria</th>
                    <th scope="col" className={cn(TH, "text-right")}>Odhaczeń</th>
                    <th scope="col" className={TH}>12 tygodni przed archiwizacją</th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const { h, since } = row;
                    const swatch = HABIT_PALETTE.find((c) => c.key === h.color);
                    const weeks = weeksBefore(checks, h.id, since);
                    const totalDays = weeks.reduce((a, b) => a + b, 0);
                    return (
                      <tr key={h.id} className="group/w hover:bg-[#fcfcfb]">
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className="grid size-7 flex-none place-items-center rounded-[6px] text-[11px] font-bold"
                              style={{ background: swatch?.bg, color: swatch?.fg }}
                            >
                              {habitInitials(h.name)}
                            </span>
                            <Link
                              href={`/nawyki/${h.id}`}
                              className="min-w-0 rounded-sm leading-5 font-medium break-words text-[#18181b] no-underline outline-none hover:underline focus-visible:shadow-focus"
                            >
                              {h.name}
                            </Link>
                          </span>
                        </td>
                        <td className={cn(TD, "font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums")}>
                          {`${since.slice(8)}.${since.slice(5, 7)}${since.slice(0, 4) === today.slice(0, 4) ? "" : `.${since.slice(0, 4)}`}`}
                        </td>
                        <td className={cn(TD, NUMBERS)}>{`${row.streak.value} ${unitText(row)}`}</td>
                        <td className={cn(TD, NUMBERS)}>{row.checkCount}</td>
                        <td className={TD}>
                          <span
                            role="img"
                            aria-label={`${h.name}: ${plPlural(totalDays, "dzień", "dni", "dni")} z odhaczeniem w ostatnich 12 tygodniach przed archiwizacją`}
                            className="inline-grid grid-cols-[repeat(12,12px)] gap-[3px] align-middle"
                          >
                            {weeks.map((n, i) => (
                              <i key={i} title={`tydzień ${i + 1}: ${n} z 7 dni`} className={cn("size-3 rounded-[3px]", shadeOf(n))} />
                            ))}
                          </span>
                        </td>
                        <td className={cn(TD, "text-right whitespace-nowrap")}>
                          <span className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              data-restore={h.id}
                              aria-label={`Przywróć „${h.name}”`}
                              className={cn("gap-1.5", BTN_S, OUTLINE)}
                              onClick={() => void restore(h)}
                            >
                              <RotateCcw aria-hidden="true" className="size-3.5" />
                              Przywróć
                            </Button>
                            <Button
                              variant="ghost"
                              aria-label={`Usuń na zawsze „${h.name}”`}
                              className={cn("text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]", BTN_S)}
                              onClick={() => setDeleting({ id: h.id, name: h.name, checks: row.checkCount })}
                            >
                              Usuń na zawsze
                            </Button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {/* Always in the tree, otherwise a screen reader will not announce the text */}
          <p role="status" className="m-0 px-6 py-4 text-[13px] leading-5 break-words text-[#52525b] empty:p-0">
            {rows.length > 0 && visible.length === 0 ? `Nic nie pasuje do „${search.trim()}”.` : null}
          </p>
          {rows.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
              <span className="kk">archiwum puste</span>
              <b className="text-sm leading-5 font-bold">Nie masz zarchiwizowanych nawyków</b>
              <span className="text-[13px] leading-5 text-[#52525b]">Nawyk zarchiwizujesz z menu wiersza w tabeli nawyków.</span>
              <Button asChild variant="outline" className={cn(BTN_S, OUTLINE)}>
                <Link href="/nawyki">Wróć do nawyków</Link>
              </Button>
            </div>
          )}

          <p className="m-0 flex items-center border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
            <span className="mr-4 inline-flex items-center gap-[3px]">
              <span className="mx-1">mniej</span>
              {SHADES.map((shade) => (
                <i key={shade} aria-hidden="true" className={cn("size-3 rounded-[3px]", shade)} />
              ))}
              <span className="mx-1">więcej</span>
            </span>
            kwadrat = tydzień · odcień = dni z odhaczeniem (0–7)
          </p>
        </section>
      </div>

      {deleting && (
        <DeleteHabitDialog
          consent
          habitId={deleting.id}
          name={deleting.name}
          checks={deleting.checks}
          onDeleted={() => {
            setHidden((items) => [...items, { id: deleting.id, restored: false }]);
            setDeleting(null);
            undoToast(`Usunięto „${deleting.name}” z historią.`);
            router.refresh();
            window.setTimeout(() => table.current?.focus({ preventScroll: true }));
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
