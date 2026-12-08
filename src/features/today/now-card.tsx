"use client";

// Karta „Teraz” na Dziś (CMToday: .now, .ac, .trk, .ac-tk, .sec, .it, .pend, .undo, .sug): stany „trwa blok”,
// „Jak poszło?”, „koniec dnia” i „wolne”, potem „Dalej dziś” i „Do potwierdzenia”. Reguły: spec „Dziś v3”.
// Komponent tylko pokazuje i woła callbacki; zapis statusów podpina rodzic.
// shadcn Card, Badge (liczniki, plakietki pory), Button, Progress („TRWA”), Checkbox zadań i Empty (nowe konto).
import { useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Calendar, Check, Star, Undo2, X } from "lucide-react";
import { motion } from "motion/react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { rowsForm } from "@/features/pages/rows-label";
import type { TaskRow } from "@/features/tasks/model";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { blocksCountLabel } from "./model";
import { pendingBlocks, suggestion, type TodayBlock } from "./status-model";
import { CHIP_KATEGORII, nextUp } from "./today-stats";

// Card z wejściem przez motion (makieta CMToday: .rise .6s, opóźnienia kolejnych kart)
const RuchomaKarta = motion.create(Card);

const DNI = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const CHIP_INNE = { bg: "#f4f4f5", fg: "#3f3f46" };

// 40 → „40 min”, 130 → „2 h 10 min”, 120 → „2 h”
const czas = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};

// Przyciski shadcn w wyglądzie makiety: .btn (34 px, obwódka), .btn.p (ciemny), .btn.g (bez tła), .btn.s (30 px)
const BTN = "h-[34px] gap-1.5 rounded-[8px] px-3 has-[>svg]:px-3 shadow-none [&_svg:not([class*='size-'])]:size-[15px]";
const BTN_OBW = "border-[#e4e4e7] bg-white text-[#18181b] hover:bg-[#f4f4f5] hover:text-[#18181b]";
const BTN_P = "hover:bg-[#27272a]";
const BTN_G = "text-[#18181b] hover:bg-[#f4f4f5] hover:text-[#18181b]";
const BTN_S = "size-[30px] rounded-[8px] shadow-none";
const SEC_H = "m-0 text-xs leading-4 font-medium text-[#71717a]";
const IT = "flex items-center gap-2.5 border-b border-[#f4f4f5] px-1 py-2.5 last:border-b-0";
const IT_C = "grid size-[30px] flex-none place-items-center rounded-[8px] text-xs font-semibold";
const CNT = "ml-1.5 h-5 min-w-5 rounded-[6px] bg-[#f4f4f5] px-1.5 py-0 text-xs text-[#52525b] tabular-nums";
// .pill z makiety
const PILL = "h-6 gap-1.5 px-[9px] py-0";
// Karta wewnętrzna .ac
const AC = "gap-0 rounded-[12px] p-3.5 shadow-none";

export function NowCard({
  blocks,
  tasks,
  today,
  nowMin,
  clock,
  newAccount,
  categories,
  last,
  onStatus,
  onReject,
  onSummary,
  onUndo,
  onAddBlock,
  onToggleTask,
}: {
  blocks: TodayBlock[];
  tasks: TaskRow[];
  today: IsoDate;
  nowMin: number;
  clock: "24" | "12";
  newAccount: boolean;
  categories: CategoryRow[];
  last: { text: string; canUndo: boolean } | null;
  onStatus: (b: TodayBlock, status: "done" | "missed") => Promise<void>;
  onReject: (b: TodayBlock) => void;
  onSummary: () => void;
  onUndo: () => void;
  onAddBlock: (startMin: number | null) => void;
  onToggleTask: (taskId: string, done: boolean) => void;
}) {
  const id = useId();
  // „Później” w tej sesji karty: klucze bloków, o które teraz nie pytamy
  const [pozniej, setPozniej] = useState<Set<string>>(() => new Set());
  // Zapisy w toku: ref blokuje drugi klik w tej samej klatce, stan rysuje `disabled`
  const wToku = useRef<Set<string>>(new Set());
  const [zajete, setZajete] = useState<Set<string>>(() => new Set());

  async function status(b: TodayBlock, s: "done" | "missed") {
    if (wToku.current.has(b.key)) return;
    wToku.current.add(b.key);
    setZajete(new Set(wToku.current));
    try {
      await onStatus(b, s);
    } catch {
      // Błąd zapisu pokazuje rodzic (toast); tu tylko odblokowujemy przyciski
    } finally {
      wToku.current.delete(b.key);
      setZajete(new Set(wToku.current));
    }
  }

  const godz = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, clock);
  const odDo = (b: TodayBlock) => `${godz(b.startMin)}–${godz(b.startMin + b.durationMin)}`;
  const kategoria = (b: TodayBlock) => categories.find((c) => c.id === b.categoryId) ?? null;
  const meta = (b: TodayBlock) => {
    const k = kategoria(b);
    return k ? `${odDo(b)} · ${k.name}` : odDo(b);
  };
  const zadania = (b: TodayBlock) => (b.tasksTotal > 0 ? ` · ${b.tasksDone}/${b.tasksTotal} zadań` : "");
  const chip = (b: TodayBlock) => {
    const k = kategoria(b);
    const kolor = (k && CHIP_KATEGORII[k.color.toLowerCase()]) ?? CHIP_INNE;
    const skrot = (k?.name ?? b.title).slice(0, 2);
    return (
      <span aria-hidden="true" className={IT_C} style={{ background: kolor.bg, color: kolor.fg }}>
        {skrot.charAt(0).toUpperCase() + skrot.slice(1)}
      </span>
    );
  };

  const poStarcie = (a: TodayBlock, b: TodayBlock) => a.startMin - b.startMin;
  const dzis = blocks.filter((b) => b.day === today).sort(poStarcie);
  const trwa = dzis.find((b) => b.status === "running") ?? null;
  const zaplanowane = dzis.filter((b) => b.status === "planned");
  // Ostatni zakończony dziś blok: najpóźniejszy koniec
  const skonczone = dzis.filter((b) => b.status !== "running" && b.status !== "planned");
  const ostatni = skonczone.reduce<TodayBlock | null>(
    (a, b) => (!a || b.startMin + b.durationMin >= a.startMin + a.durationMin ? b : a),
    null,
  );
  const pytamy =
    !trwa && zaplanowane.length > 0 && ostatni?.status === "pending" && !pozniej.has(ostatni.key) ? ostatni : null;
  const koniecDnia = dzis.length > 0 && !trwa && zaplanowane.length === 0;
  const licznik = zaplanowane.length + (trwa || pytamy ? 1 : 0);
  const jutro = nextUp(blocks, today);

  // Tryby „wolne” z makiety (CMToday, skrypt: mode 'day' / 'ended'): ostatni blok zakończony przed czasem
  // („Zakończ”/„Pomiń”) → „Masz chwilę oddechu” i „pominięty”; skończony o czasie → „Wolne do …” i „: niezrobiony”
  const przedCzasem = !!ostatni && ostatni.startMin + ostatni.durationMin > nowMin;
  // Nagłówek „wolne”: „Później” albo ostatnia decyzja dziś (zrobiony / pominięty|niezrobiony / przeniesiony)
  let decyzja = "";
  if (ostatni?.status === "pending" && pozniej.has(ostatni.key)) {
    decyzja = "Później zapytamy ponownie";
  } else {
    let kiedy = "";
    for (const b of blocks) {
      if (b.day !== today && b.origDate !== today) continue;
      if (b.decidedAt && (b.status === "done" || b.status === "missed") && b.decidedAt > kiedy) {
        kiedy = b.decidedAt;
        decyzja = b.status === "done" ? `✓ ${b.title} zrobiony` : przedCzasem ? `${b.title} pominięty` : `${b.title}: niezrobiony`;
      }
      if (b.movedAt && b.moves > 0 && b.movedAt > kiedy) {
        kiedy = b.movedAt;
        decyzja = `${b.title}: przeniesiony`;
      }
    }
  }

  const doPotw = pendingBlocks(blocks, today);
  const wczoraj = addDays(today, -1);
  const dzien = (d: IsoDate) =>
    d === today ? "dziś" : d === wczoraj ? "wczoraj" : `${DNI[weekdayOf(d) - 1]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))}`;

  const nPending = dzis.filter((b) => b.status === "pending").length;
  const wolnyStart = Math.ceil(nowMin / 15) * 15;

  let karta;
  if (trwa) {
    const zostalo = trwa.startMin + trwa.durationMin - nowMin;
    const procent = Math.round((100 * (nowMin - trwa.startMin)) / trwa.durationMin);
    const lista = tasks
      .filter((t) => t.block_id === trwa.blockId && t.occurrence_date === trwa.origDate)
      .sort((a, b) => a.position - b.position);
    const zajety = zajete.has(trwa.key);
    karta = (
      <Card className={cn(AC, "border-[#e4e4e7] bg-white")}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[#2f5239]">
          <span
            aria-hidden="true"
            className="relative size-2 flex-none rounded-full bg-[#3f7350] after:absolute after:-inset-1 after:rounded-full after:border-2 after:border-[#3f7350] after:opacity-35 motion-safe:after:animate-[rh-pulse_1.8s_cubic-bezier(.16,1,.3,1)_infinite]"
          />
          {`TRWA · zostało ${czas(zostalo)}`}
        </div>
        <h3 className="mt-2 mb-0.5 text-[17px] leading-6 font-semibold tracking-[-.01em]">
          <Link href="/kalendarz" className="text-inherit no-underline hover:underline">
            {trwa.title}
          </Link>
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">{meta(trwa)}</span>
        <Progress
          aria-label="Upłynęło czasu bloku"
          value={procent}
          className="mt-3 h-1.5 bg-[#eef3ef] [&>*]:rounded-full [&>*]:bg-[#3f7350] [&>*]:duration-[600ms] motion-reduce:[&>*]:transition-none"
        />
        {lista.length > 0 && (
          <ul className="m-0 mt-3 flex list-none flex-col gap-2 rounded-[10px] bg-[#fafafa] px-3 py-2.5">
            {lista.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-[13px]">
                <Checkbox
                  checked={t.done}
                  aria-label={`${t.done ? "Odznacz" : "Zaznacz"}: ${t.title}`}
                  onCheckedChange={() => onToggleTask(t.id, !t.done)}
                  className="size-[18px] flex-none cursor-pointer rounded-[6px] border-[1.5px] border-field-border bg-white shadow-none focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white [&_svg]:size-[11px] [&_svg]:stroke-3"
                />
                <span className={cn(t.done && "text-[#71717a] line-through")}>{t.title}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button className={cn(BTN, BTN_P, "flex-1")} disabled={zajety} onClick={() => void status(trwa, "done")}>
            <Check aria-hidden="true" />
            Zakończ
          </Button>
          <Button variant="outline" className={cn(BTN, BTN_OBW)} disabled={zajety} onClick={() => void status(trwa, "missed")}>
            Pomiń
          </Button>
        </div>
      </Card>
    );
  } else if (pytamy) {
    const s = suggestion(pytamy);
    karta = (
      <Card className={cn(AC, "border-[#ecd77d] bg-white shadow-[0_0_0_3px_rgba(246,231,166,.45)]")}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[#7a5a06]">
          <span aria-hidden="true" className="size-2 flex-none rounded-full bg-[#e2b93b]" />
          {`JAK POSZŁO? · skończył się o ${godz(pytamy.startMin + pytamy.durationMin)}`}
        </div>
        <h3 className="mt-2 mb-0.5 text-[17px] leading-6 font-semibold tracking-[-.01em]">{pytamy.title}</h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">{meta(pytamy)}</span>
        <div className="mt-3 flex items-start gap-2 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
          <Star size={15} aria-hidden="true" className="mt-px flex-none" />
          <span>
            <b>{`Sugestia: ${s.verdict}.`}</b> <span>{`${s.detail.charAt(0).toUpperCase()}${s.detail.slice(1)}.`}</span>
          </span>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button
            className={cn(BTN, BTN_P, "flex-1")}
            disabled={zajete.has(pytamy.key)}
            onClick={() => void status(pytamy, "done")}
          >
            <Check aria-hidden="true" />
            Zrobione
          </Button>
          <Button variant="outline" className={cn(BTN, BTN_OBW)} aria-haspopup="dialog" onClick={() => onReject(pytamy)}>
            Niezrobione
          </Button>
          <Button variant="ghost" className={cn(BTN, BTN_G)} onClick={() => setPozniej(new Set(pozniej).add(pytamy.key))}>
            Później
          </Button>
        </div>
      </Card>
    );
  } else {
    // Wolne, koniec dnia, wolny dzień i nowe konto: ta sama karta .ac z innym tłem
    let k = decyzja;
    // W stanie „wolne” zawsze jest następny blok dziś (bez niego to koniec dnia albo wolny dzień)
    const nastepny = zaplanowane[0];
    const doGodz = nastepny ? godz(nastepny.startMin) : "";
    const poOstatnim = !!ostatni && !przedCzasem;
    let tytul = poOstatnim ? `Wolne do ${doGodz}` : "Masz chwilę oddechu";
    let opis = !nastepny
      ? ""
      : poOstatnim
        ? `Następny: ${nastepny.title}.`
        : `Wolne do ${doGodz}. Następny: ${nastepny.title}.`;
    let przycisk: ReactNode = (
      <Button variant="outline" className={cn(BTN, BTN_OBW)} onClick={() => onAddBlock(wolnyStart)}>
        Wstaw coś w wolny czas
      </Button>
    );
    if (newAccount) {
      k = "NIC TERAZ NIE TRWA";
      tytul = "Zaplanuj pierwszy blok";
      opis = "Tutaj zobaczysz, co robisz, ile zostało i listę zadań na ten blok.";
      przycisk = (
        <Button className={cn(BTN, BTN_P, "flex-1")} onClick={() => onAddBlock(null)}>
          Dodaj blok
        </Button>
      );
    } else if (koniecDnia) {
      k = `KONIEC DNIA · ${godz(nowMin)}`;
      tytul = nPending > 0 ? "Czas na podsumowanie" : "Dzień podsumowany";
      const czeka = rowsForm(nPending) === "few" ? "czekają" : "czeka";
      opis =
        nPending > 0
          ? `${blocksCountLabel(nPending)} ${czeka} na decyzję. Zajmie to minutę.`
          : jutro
            ? `Dobranoc. Jutro o ${godz(jutro.startMin)}: ${jutro.title}.`
            : "Dobranoc.";
      przycisk =
        nPending > 0 ? (
          <Button className={cn(BTN, BTN_P, "flex-1")} aria-haspopup="dialog" onClick={onSummary}>
            Podsumuj dzień
          </Button>
        ) : null;
    } else if (dzis.length === 0) {
      k = "NIC TERAZ NIE TRWA";
      tytul = "Masz wolny dzień";
      opis = "";
    }
    karta = (
      <Card
        className={cn(AC, newAccount ? "border-dashed border-[#e4e4e7] bg-[#fafafa]" : "border-[#d6e6da] bg-[#f6faf7]")}
      >
        {k && (
          <div className={cn("flex items-center gap-2 text-xs font-semibold", newAccount ? "text-[#71717a]" : "text-[#2f5239]")}>
            {k}
          </div>
        )}
        <h3 className="mt-2 mb-0.5 text-[17px] leading-6 font-semibold tracking-[-.01em]">{tytul}</h3>
        {opis && <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">{opis}</span>}
        {przycisk && <div className="mt-3.5 flex flex-wrap gap-2">{przycisk}</div>}
      </Card>
    );
  }

  return (
    <RuchomaKarta
      role="region"
      aria-labelledby={`${id}-teraz`}
      className="block gap-0 rounded-[14px] border-[#ececef] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,.04)]"
      data-wejscie="" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
    >
      <CardHeader className="mb-3 flex items-center justify-between gap-2 px-0">
        <CardTitle
          id={`${id}-teraz`}
          role="heading"
          aria-level={2}
          className="m-0 flex items-center text-[15px] leading-5 font-semibold"
        >
          Teraz
          {!newAccount && <Badge className={CNT}>{licznik}</Badge>}
        </CardTitle>
        <CardAction className="self-center text-xs leading-4 text-[#52525b] tabular-nums">
          {newAccount ? godz(nowMin) : "do końca dnia"}
        </CardAction>
      </CardHeader>

      {karta}

      <section aria-labelledby={`${id}-dalej`} className="mt-[18px]">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 id={`${id}-dalej`} className={SEC_H}>
            Dalej dziś
          </h2>
          <Link href="/kalendarz" className="text-xs leading-4 font-medium text-[#2f5239] underline hover:text-[#1f3a28]">
            Kalendarz
          </Link>
        </div>
        {zaplanowane.length > 0 ? (
          zaplanowane.map((b) => {
            const za = b.startMin - nowMin;
            const pora = za <= 180 ? `za ${czas(za)}` : b.startMin < 720 ? "rano" : b.startMin < 1080 ? "po południu" : "wieczór";
            return (
              <div key={b.key} className={IT}>
                {chip(b)}
                <span className="min-w-0 flex-1">
                  <b className="block overflow-hidden font-medium text-ellipsis whitespace-nowrap text-[#18181b]">{b.title}</b>
                  <span className="block overflow-hidden text-xs text-ellipsis whitespace-nowrap text-[#71717a] tabular-nums">
                    {`${odDo(b)}${zadania(b)}`}
                  </span>
                </span>
                <Badge className={cn(PILL, za <= 180 ? "bg-[#eef2fd] text-[#2643a8]" : "bg-[#f4f4f5] text-[#52525b]")}>
                  {pora}
                </Badge>
              </div>
            );
          })
        ) : newAccount ? (
          <Empty className="flex-row items-center justify-start gap-2.5 rounded-none p-[10px_4px] text-left md:p-[10px_4px]">
            <EmptyMedia aria-hidden="true" className={cn(IT_C, "mb-0 bg-[#f4f4f5] text-[#a1a1aa]")}>
              <Calendar size={14} />
            </EmptyMedia>
            <div className="min-w-0 flex-1">
              <EmptyTitle className="truncate text-sm font-medium tracking-normal text-[#52525b]">Nic zaplanowanego</EmptyTitle>
              <EmptyDescription className="truncate text-xs text-[#71717a]">
                Najbliższy blok pojawi się tu z godziną i przypomnieniem.
              </EmptyDescription>
            </div>
          </Empty>
        ) : (
          <p className="mx-1 my-1.5 text-[13px] leading-[18px] text-[#52525b]">
            {jutro && jutro.day !== today
              ? `Na dziś to wszystko. Jutro o ${godz(jutro.startMin)}: ${jutro.title}.`
              : "Na dziś to wszystko."}
          </p>
        )}
      </section>

      <section aria-labelledby={`${id}-potw`} className="mt-[18px]">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 id={`${id}-potw`} className={SEC_H}>
            Do potwierdzenia
            <Badge className={CNT}>{doPotw.length}</Badge>
          </h2>
          {doPotw.length > 0 && (
            <Button
              variant="link"
              aria-haspopup="dialog"
              onClick={onSummary}
              className="h-auto p-0 text-xs font-medium text-[#2f5239] underline underline-offset-[3px]"
            >
              Podsumuj wszystkie
            </Button>
          )}
        </div>
        {doPotw.map((b) => (
          <div key={b.key} className={IT}>
            {chip(b)}
            <span className="min-w-0 flex-1">
              <b className="block overflow-hidden font-medium text-ellipsis whitespace-nowrap text-[#18181b]">{b.title}</b>
              <span className="block overflow-hidden text-xs text-ellipsis whitespace-nowrap text-[#71717a] tabular-nums">
                {`${dzien(b.day)} ${odDo(b)}${zadania(b)}`}
              </span>
            </span>
            <span className="flex gap-1.5">
              <Button
                variant="outline"
                size="icon-sm"
                className={cn(BTN_S, BTN_OBW)}
                aria-label={`Oznacz „${b.title}” jako zrobione`}
                title="Zrobione"
                disabled={zajete.has(b.key)}
                onClick={() => void status(b, "done")}
              >
                <Check size={16} strokeWidth={2.5} color="#2f5239" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                className={cn(BTN_S, BTN_OBW)}
                aria-label={`Niezrobione: „${b.title}” — zostaw albo przenieś`}
                title="Niezrobione — zostaw albo przenieś"
                aria-haspopup="dialog"
                onClick={() => onReject(b)}
              >
                <X size={16} strokeWidth={2.5} color="#b42318" aria-hidden="true" />
              </Button>
            </span>
          </div>
        ))}
        {doPotw.length === 0 && (
          <p className="mx-1 my-1.5 text-[13px] leading-[18px] text-[#52525b]">
            {newAccount ? "Po skończonym bloku zapytamy, jak poszło." : "Wszystko potwierdzone."}
          </p>
        )}
        {last && (
          <div className="mt-3.5 flex items-center justify-between gap-2 rounded-[10px] bg-[#fafafa] px-3 py-2.5 text-xs text-[#52525b]">
            <span className="tabular-nums">{last.text}</span>
            {last.canUndo && (
              <Button
                variant="ghost"
                size="xs"
                onClick={onUndo}
                className="h-auto gap-1 p-0 text-xs font-semibold text-[#2f5239] hover:bg-transparent hover:text-[#1f3a28] has-[>svg]:px-0 [&_svg:not([class*='size-'])]:size-[13px]"
              >
                <Undo2 aria-hidden="true" />
                Cofnij
              </Button>
            )}
          </div>
        )}
      </section>
    </RuchomaKarta>
  );
}
