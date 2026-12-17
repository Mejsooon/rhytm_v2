"use client";

// Archiwum nawyków (CMHabitsArchive): odczyt czterech liczb, szukanie i tabela z 12 tygodniami sprzed archiwizacji.
// Przywrócenie widać od razu i ma „Cofnij”, usunięcie na zawsze wymaga zaznaczenia zgody.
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
import { LIMIT_INFO, showLimit } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
import { Wynik } from "@/features/sport/sport-readouts";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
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

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const PANEL = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const OKRUSZEK = "rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus";
const BTN_S = "h-8 px-3 text-[13.5px] has-[>svg]:px-3";
const OBRYS = "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-11 border-t border-black/[.07] px-3 py-1 align-middle group-first/w:border-t-0 first:pl-6 last:pr-6";
const LICZBY = "text-right font-mono text-[12.5px] whitespace-nowrap";
// .w0–.w4: odcień tygodnia
const ODCIENIE = ["bg-black/[.06]", "bg-[#dce7df]", "bg-[#a9c9b2]", "bg-[#5f9070]", "bg-[#2f5239]"];
const odcien = (dni: number) => ODCIENIE[dni === 0 ? 0 : dni <= 2 ? 1 : dni <= 4 ? 2 : dni <= 6 ? 3 : 4];

export function HabitsArchive({
  data,
  plan,
}: {
  data: HabitsPageData;
  // undefined = nie wiadomo (błąd odczytu): bez limitu na ekranie, pilnuje go baza
  plan: "free" | "pro" | undefined;
}) {
  const { today, weekStart } = data;
  const router = useRouter();
  const undoToast = useUndoToast();
  const tabela = useRef<HTMLElement>(null);
  const [szukaj, setSzukaj] = useState("");
  const [usuwany, setUsuwany] = useState<{ id: string; name: string; ile: number } | null>(null);
  // Wiersze, które zniknęły z tabeli, zanim zrobiły to dane z serwera
  const [ukryte, setUkryte] = useState<{ id: string; przywrocony: boolean }[]>([]);

  const checks: Checks = new Map();
  for (const c of data.checks) checks.set(c.habitId, (checks.get(c.habitId) ?? new Set()).add(c.date));
  // Ostatnio zarchiwizowane na górze
  const archiwum = data.habits
    .flatMap((h) => {
      const od = archivedSince(h, today);
      return od ? [{ h, od, ile: totalChecks(h.id, checks), seria: longestStreak(h, checks, today, weekStart) }] : [];
    })
    .sort((a, b) => (a.od < b.od ? 1 : a.od > b.od ? -1 : 0));
  // Dane już to wiedzą: wpis znika, żeby ten sam nawyk zarchiwizowany ponownie znów był widoczny
  const aktualne = ukryte.filter((u) => archiwum.some((w) => w.h.id === u.id));
  if (aktualne.length < ukryte.length) setUkryte(aktualne);

  const wiersze = archiwum.filter((w) => !aktualne.some((u) => u.id === w.h.id));
  const fraza = bezOgonkow(szukaj.trim());
  const widoczne = wiersze.filter((w) => bezOgonkow(w.h.name).includes(fraza));
  const aktywne = data.habits.length - archiwum.length + aktualne.filter((u) => u.przywrocony).length;
  const pelny = plan === "free" && aktywne >= LIMIT_INFO.habits.limit;
  // Tygodnie porównujemy jako 7 dni, jak na pulpicie
  const dni = (w: (typeof wiersze)[number]) => w.seria.value * (w.seria.unit === "weeks" ? 7 : 1);
  const rekord = wiersze.reduce<(typeof wiersze)[number] | null>((a, b) => (a && dni(a) >= dni(b) ? a : b), null);
  const jednostka = (w: (typeof wiersze)[number]) => streakUnit(activeVersion(w.h, today)?.type, w.seria.value);

  const odslon = (id: string) => setUkryte((u) => u.filter((x) => x.id !== id));

  async function przywroc(h: Habit) {
    if (pelny) return void showLimit({ ok: false, limit: "habits" });
    setUkryte((u) => [...u, { id: h.id, przywrocony: true }]);
    // Przycisk znika razem z wierszem
    tabela.current?.focus({ preventScroll: true });
    const w = await setHabitArchived(h.id, false, { fitToday: true }).catch(() => null);
    if (!w?.ok) {
      // Wiersz od razu, żeby fokus miał dokąd wrócić (o ile nikt go w międzyczasie nie przeniósł)
      flushSync(() => odslon(h.id));
      if (document.activeElement === tabela.current)
        tabela.current?.querySelector<HTMLElement>(`[data-przywroc="${h.id}"]`)?.focus({ preventScroll: true });
      if (!showLimit(w)) toast.error(w?.message ?? BLAD_ZAPISU);
      return;
    }
    const { undo, hiddenFromToday } = w;
    undoToast(
      `Przywrócono „${h.name}”${restoredNote(hiddenFromToday) || " na listę nawyków. Seria liczy się dalej."}`,
      undo &&
        (() => {
          odslon(h.id);
          return undoHabitArchive(h.id, undo);
        }),
    );
  }

  const odczyt = [
    { k: "W archiwum", v: wiersze.length, u: plPlural(wiersze.length, "nawyk", "nawyki", "nawyków").replace(/^\d+ /, ""), d: "nie liczą się do limitu planu" },
    plan === "free"
      ? { k: "Limit Free", v: aktywne, u: `/ ${LIMIT_INFO.habits.limit} aktywnych`, limit: true }
      : { k: "Aktywne nawyki", v: aktywne, u: "", d: plan === "pro" ? "bez limitu w Pro" : "" },
    { k: "Najdłuższa seria", v: rekord?.seria.value ?? 0, u: rekord ? jednostka(rekord) : "dni", d: rekord?.h.name ?? "brak nawyków w archiwum" },
    { k: "Odhaczeń w historii", v: wiersze.reduce((a, w) => a + w.ile, 0), u: "razem", d: "zostają po przywróceniu" },
  ];

  return (
    <div data-testid="web-archiwum" className="flex min-w-0 flex-col">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className={OKRUSZEK}>
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/nawyki" className={OKRUSZEK}>
            Nawyki i sen
          </Link>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">Archiwum</b>
        </nav>
        <div className="flex flex-none items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className={cn("gap-1.5 has-[>svg]:px-4", OBRYS)}>
            <Link href="/nawyki">
              <ArrowLeft aria-hidden="true" className="size-[15px]" />
              Wróć do nawyków
            </Link>
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-9 px-7 pt-6 pb-10">
        <div className={cn("leading-5", WEJSCIE)}>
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
          className={cn("grid grid-cols-4 [animation-delay:30ms] max-[1100px]:grid-cols-2", PANEL, WEJSCIE)}
        >
          {odczyt.map((r) => (
            <div
              key={r.k}
              role="group"
              aria-label={r.k}
              className="flex min-w-0 flex-col gap-1.5 border-l border-black/[.07] px-6 py-5 first:border-l-0 max-[1100px]:nth-3:border-l-0 max-[1100px]:nth-[n+3]:border-t"
            >
              <span className="kk truncate">{r.k}</span>
              <Wynik v={String(r.v)} u={r.u} />
              {r.limit && (
                <>
                  <Progress
                    value={Math.min(aktywne, LIMIT_INFO.habits.limit)}
                    max={LIMIT_INFO.habits.limit}
                    getValueLabel={() => `${aktywne} z ${LIMIT_INFO.habits.limit}`}
                    aria-label="Aktywne nawyki w planie Free"
                    className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-700"
                  />
                  <span className={cn("truncate text-xs leading-5", pelny ? "text-[#b42318]" : "text-muted-foreground")}>
                    {pelny ? "limit pełny · przywrócenie wymaga Pro" : "przywrócenie zajmie jedno miejsce"}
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
          ref={tabela}
          tabIndex={-1}
          aria-labelledby="ar-t"
          className={cn("outline-none [animation-delay:60ms]", PANEL, WEJSCIE)}
        >
          <div className="flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4">
            <h2 id="ar-t" className="kk m-0 font-normal">
              :: 02 · <b>Archiwum</b> · <span className="tabular-nums">{wiersze.length}</span>
            </h2>
            <label className="flex h-9 w-[260px] items-center gap-2 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
              <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
              <input
                type="text"
                aria-label="Szukaj w archiwum"
                placeholder="Szukaj w archiwum"
                value={szukaj}
                onChange={(e) => setSzukaj(e.target.value)}
                className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none placeholder:text-[#757575]"
              />
            </label>
          </div>

          {widoczne.length > 0 && (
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
                  {widoczne.map((w) => {
                    const { h, od } = w;
                    const kolor = HABIT_PALETTE.find((k) => k.key === h.color);
                    const tygodnie = weeksBefore(checks, h.id, od);
                    const razem = tygodnie.reduce((a, b) => a + b, 0);
                    return (
                      <tr key={h.id} className="group/w hover:bg-[#fcfcfb]">
                        <td className={TD}>
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className="grid size-7 flex-none place-items-center rounded-[6px] text-[11px] font-bold"
                              style={{ background: kolor?.bg, color: kolor?.fg }}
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
                          {`${od.slice(8)}.${od.slice(5, 7)}${od.slice(0, 4) === today.slice(0, 4) ? "" : `.${od.slice(0, 4)}`}`}
                        </td>
                        <td className={cn(TD, LICZBY)}>{`${w.seria.value} ${jednostka(w)}`}</td>
                        <td className={cn(TD, LICZBY)}>{w.ile}</td>
                        <td className={TD}>
                          <span
                            role="img"
                            aria-label={`${h.name}: ${plPlural(razem, "dzień", "dni", "dni")} z odhaczeniem w ostatnich 12 tygodniach przed archiwizacją`}
                            className="inline-grid grid-cols-[repeat(12,12px)] gap-[3px] align-middle"
                          >
                            {tygodnie.map((n, i) => (
                              <i key={i} title={`tydzień ${i + 1}: ${n} z 7 dni`} className={cn("size-3 rounded-[3px]", odcien(n))} />
                            ))}
                          </span>
                        </td>
                        <td className={cn(TD, "text-right whitespace-nowrap")}>
                          <span className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              data-przywroc={h.id}
                              aria-label={`Przywróć „${h.name}”`}
                              className={cn("gap-1.5", BTN_S, OBRYS)}
                              onClick={() => void przywroc(h)}
                            >
                              <RotateCcw aria-hidden="true" className="size-3.5" />
                              Przywróć
                            </Button>
                            <Button
                              variant="ghost"
                              aria-label={`Usuń na zawsze „${h.name}”`}
                              className={cn("text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]", BTN_S)}
                              onClick={() => setUsuwany({ id: h.id, name: h.name, ile: w.ile })}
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
          {/* Zawsze w drzewie, inaczej czytnik ekranu nie ogłosi tekstu */}
          <p role="status" className="m-0 px-6 py-4 text-[13px] leading-5 break-words text-[#52525b] empty:p-0">
            {wiersze.length > 0 && widoczne.length === 0 ? `Nic nie pasuje do „${szukaj.trim()}”.` : null}
          </p>
          {wiersze.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
              <span className="kk">archiwum puste</span>
              <b className="text-sm leading-5 font-bold">Nie masz zarchiwizowanych nawyków</b>
              <span className="text-[13px] leading-5 text-[#52525b]">Nawyk zarchiwizujesz z menu wiersza w tabeli nawyków.</span>
              <Button asChild variant="outline" className={cn(BTN_S, OBRYS)}>
                <Link href="/nawyki">Wróć do nawyków</Link>
              </Button>
            </div>
          )}

          <p className="m-0 flex items-center border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
            <span className="mr-4 inline-flex items-center gap-[3px]">
              <span className="mx-1">mniej</span>
              {ODCIENIE.map((o) => (
                <i key={o} aria-hidden="true" className={cn("size-3 rounded-[3px]", o)} />
              ))}
              <span className="mx-1">więcej</span>
            </span>
            kwadrat = tydzień · odcień = dni z odhaczeniem (0–7)
          </p>
        </section>
      </div>

      {usuwany && (
        <DeleteHabitDialog
          consent
          habitId={usuwany.id}
          name={usuwany.name}
          checks={usuwany.ile}
          onDeleted={() => {
            setUkryte((u) => [...u, { id: usuwany.id, przywrocony: false }]);
            setUsuwany(null);
            undoToast(`Usunięto „${usuwany.name}” z historią.`);
            router.refresh();
            window.setTimeout(() => tabela.current?.focus({ preventScroll: true }));
          }}
          onClose={() => setUsuwany(null)}
        />
      )}
    </div>
  );
}
