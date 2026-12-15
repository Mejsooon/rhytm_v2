"use client";

// 02 · Kontynuuj naukę (CMLearnCourses .kn): kafel kursu, następna lekcja, postęp i cztery kolejne lekcje.
import Link from "next/link";
import { Calendar, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { lessonName } from "./course-model";
import { blockLabel, courseInitials, PLATFORM_ICON, type Course, type LearnData } from "./model";

// Stała funkcja: nowa przy każdym renderze uruchamiałaby efekty licznika
const PROCENT = (v: number) => `${v}%`;
const TH = "h-10 bg-[#fafafa] text-left font-mono text-[11px] font-medium tracking-[.07em] text-muted-foreground uppercase first:pl-6 last:pr-6";
const LICZBA = "font-mono text-[12.5px] tabular-nums";

export function CourseFeature({
  data,
  course: c,
  onPick,
  onNext,
  onOpen,
  onAdd,
}: {
  data: LearnData;
  course: Course | undefined;
  onPick: (id: string) => void;
  onNext: (c: Course) => void;
  onOpen: (c: Course) => void;
  onAdd: () => void;
}) {
  const wTrakcie = data.courses.filter((x) => x.status === "active");
  const pct = c ? Math.round((c.done / c.lessons.length) * 100) : 0;

  return (
    <section aria-labelledby="kn-t" className="rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="kn-t" className="kk flex-none whitespace-nowrap">
          {":: 02 · "}
          <b>Kontynuuj naukę</b>
        </span>
        {c && (
          // Przy wielu kursach przyciski schodzą do kolejnych rzędów; linie między nimi to tło w odstępach
          <ToggleGroup
            type="single"
            aria-label="Kurs do kontynuowania"
            value={c.id}
            onValueChange={(v) => v && onPick(v)}
            className={cn(SEG, "min-w-0 flex-wrap gap-px bg-[#e5e5e5] bg-clip-padding")}
          >
            {wTrakcie.map((x) => (
              <ToggleGroupItem key={x.id} value={x.id} title={x.title} className={cn(SEG_ITEM, "h-7 flex-auto gap-[7px] border-l-0 bg-white px-2.5 text-[13px] hover:bg-[#f7f7f7] data-[state=on]:bg-[#f0f0f0]")}>
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: PLATFORM_ICON[x.platform].color }} />
                <span className="max-w-[154px] truncate">{x.title}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>

      {!c ? (
        <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
          <b>Nie masz kursu w trakcie</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            {data.courses.length === 0 ? "Dodaj pierwszy, a pojawi się tutaj." : "Zacznij jeden z planowanych albo dodaj nowy."}
          </span>
          <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={onAdd}>
            Dodaj kurs
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[136px_minmax(0,1fr)] gap-6 px-6 py-5">
            <div
              aria-hidden="true"
              className="relative flex h-[136px] flex-col justify-between overflow-hidden rounded-[8px] p-3.5 text-white after:absolute after:-right-5 after:-bottom-5 after:size-[76px] after:rotate-14 after:rounded-[8px] after:bg-white/10"
              style={{ background: `linear-gradient(150deg, ${PLATFORM_ICON[c.platform].color}, ${PLATFORM_ICON[c.platform].color}d9)` }}
            >
              <span className="text-[30px] leading-[34px] font-bold tracking-[-.02em]">{courseInitials(c)}</span>
              <span className="relative z-1 font-mono text-[11px] leading-5 tracking-[.04em] opacity-90">{c.platform}</span>
            </div>
            <div className="flex min-w-0 flex-col">
              <h3 title={c.title} className="m-0 truncate font-[family-name:var(--font-dm-sans)] text-[22px] leading-7 font-medium tracking-[-.02em]">
                {c.title}
              </h3>
              <span className="truncate text-[13.5px] leading-5 text-[#52525b]">{`${c.platform} · ${plPlural(c.lessons.length, "lekcja", "lekcje", "lekcji")}`}</span>
              <div className="mt-3 flex flex-col gap-1 rounded-md border border-black/[.07] bg-[#fafaf8] px-3 py-2.5">
                <span className="kk">
                  {"Następna lekcja · "}
                  <b>{`${c.done + 1} z ${c.lessons.length}`}</b>
                </span>
                {/* Klucz z numeru: nowa lekcja wsuwa się w miejsce ukończonej */}
                <b key={`${c.id}|${c.done}`} title={c.lessons[c.done] || undefined} className="animate-[rh-pc_.35s_cubic-bezier(.16,1,.3,1)] truncate text-sm leading-5 font-semibold">
                  {c.lessons[c.done] ? `Lekcja ${c.done + 1}: ${c.lessons[c.done]}` : lessonName(c, c.done)}
                </b>
                <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] leading-5 text-[#52525b]">
                  <Calendar aria-hidden="true" className="size-3 flex-none" />
                  <span className="truncate">{`ok. ${c.lessonMin} min · ${c.nextBlock ? `blok w Kalendarzu: ${blockLabel(c.nextBlock, data)}` : "bez bloku w Kalendarzu"}`}</span>
                </span>
              </div>
              <div className="mt-3.5 flex items-center gap-3">
                <Progress
                  value={pct}
                  aria-label="Postęp kursu"
                  className="min-w-0 flex-1 bg-black/[.06] *:data-[slot=progress-indicator]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-500"
                />
                <span className="font-mono text-xs leading-5 whitespace-nowrap text-[#52525b] [&_b]:font-medium [&_b]:text-[#18181b]">
                  {"lekcja "}
                  <b>
                    <NumberTicker value={c.done} format={String} />
                  </b>
                  {` z ${c.lessons.length} · `}
                  <b>
                    <NumberTicker value={pct} format={PROCENT} />
                  </b>
                </span>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => onNext(c)}>
                  <Check aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
                  Ukończ lekcję
                </Button>
                <Button variant="outline" className="border-black/10 bg-white hover:bg-[#f6f6f6]" onClick={() => onOpen(c)}>
                  Wszystkie lekcje
                </Button>
              </div>
            </div>
          </div>

          <table className="w-full table-fixed border-collapse border-t border-black/[.07] text-sm">
            <thead>
              <tr>
                <th className={cn(TH, "w-[68px]")}>Nr</th>
                <th className={TH}>Dalej w kursie</th>
                <th className={cn(TH, "w-[90px] text-right")}>Czas</th>
              </tr>
            </thead>
            <tbody>
              {c.lessons.slice(c.done + 1, c.done + 5).map((_, i) => {
                const nr = c.done + 1 + i;
                return (
                  <tr key={`${c.id}|${nr}`} className="group/l animate-[rh-rise_.4s_cubic-bezier(.16,1,.3,1)_both] border-t border-black/[.07] hover:bg-[#fcfcfb]">
                    <td className={cn(LICZBA, "h-11 pl-6 text-muted-foreground group-first/l:text-[#2f5239]")}>{String(nr + 1).padStart(2, "0")}</td>
                    <td className="h-11 truncate group-first/l:font-medium" title={lessonName(c, nr)}>
                      {lessonName(c, nr)}
                    </td>
                    <td className={cn(LICZBA, "h-11 pr-6 text-right whitespace-nowrap")}>{`${c.lessonMin} min`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {c.lessons.length - c.done <= 1 && (
            <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">To już ostatnia lekcja tego kursu.</p>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
            <span>
              {"Ukończona lekcja to "}
              <b className="font-medium text-[#18181b]">{`${c.lessonMin} min`}</b>
              {" nauki · bloki „Kursy” w Kalendarzu liczą się same"}
            </span>
            <Link
              href="/kalendarz"
              className="flex-none rounded-sm font-sans text-[13px] font-medium text-[#2f5239] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
            >
              Kalendarz →
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
