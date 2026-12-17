"use client";

// 03 · Moje kursy (CMLearnCourses .ct2): zakładki statusów, szukanie, tabela i menu wiersza.
import { useState } from "react";
import { Check, Ellipsis, Search } from "lucide-react";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { bezOgonkow } from "@/features/pages/table-model";
import type { CourseChange } from "./course-model";
import { COURSE_STATUS, courseInitials, PLATFORM_ICON, type Course, type LearnData } from "./model";

const STATUSY = Object.keys(COURSE_STATUS) as Course["status"][];
const PUSTE: Record<Course["status"], string> = {
  active: "Nie masz kursów w trakcie.",
  plan: "Nie masz planowanych kursów.",
  fin: "Jeszcze żaden kurs nie jest ukończony.",
};
const POZYCJA = "gap-2.5 rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-4";
const TD = "h-11 border-t border-black/[.07] px-2 py-0 whitespace-nowrap group-first/k:border-t-0 first:pl-6 last:pr-4";
// Wąska karta: platformę widać w kafelku, następną lekcję w panelu, a przyciski muszą się zmieścić
const SZEROKO = "@max-[700px]/kursy:hidden";
const PRZYCISK = "h-7 gap-1.5 border-black/10 bg-white px-2.5 text-[13px] hover:bg-[#f6f6f6] has-[>svg]:px-2.5";

function nastepna(c: Course): string {
  if (c.status === "fin") return c.finishedOn ? formatDatePl(c.finishedOn) : "—";
  if (c.status === "plan") return c.due ? `przed ${formatDatePl(c.due).slice(0, 5)}` : "bez terminu";
  return c.lessons[c.done] ? `${c.done + 1}. ${c.lessons[c.done]}` : `Lekcja ${c.done + 1} z ${c.lessons.length}`;
}

export function CoursesTable({
  data,
  tab,
  addedId,
  onHighlighted,
  onTab,
  onNext,
  onStart,
  onChange,
  onOpen,
  onEdit,
  onAdd,
}: {
  data: LearnData;
  tab: Course["status"];
  // Kurs dodany przed chwilą błyska, także gdy zasłaniało go szukanie
  addedId: string | null;
  onHighlighted: () => void;
  onTab: (s: Course["status"]) => void;
  onNext: (c: Course) => void;
  onStart: (c: Course) => void;
  onChange: (c: Course, ch: CourseChange) => void;
  onOpen: (c: Course) => void;
  onEdit: (c: Course) => void;
  onAdd: () => void;
}) {
  const [szukane, setSzukane] = useState("");
  const [poprzedni, setPoprzedni] = useState(addedId);
  if (addedId !== poprzedni) {
    setPoprzedni(addedId);
    if (addedId !== null) setSzukane("");
  }
  const fraza = szukane.trim();
  const wszystkie = data.courses.length;
  const pokazane = data.courses.filter((c) => c.status === tab && bezOgonkow(`${c.title} ${c.platform}`).includes(bezOgonkow(fraza)));

  return (
    <section aria-labelledby="mk-t" className="@container/kursy min-w-0 rounded-[12px] border border-black/[.07] bg-white shadow-xs">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
        <span id="mk-t" className="kk whitespace-nowrap">
          {":: 03 · "}
          <b>Moje kursy</b>
          {` · ${wszystkie}`}
        </span>
        <label className="flex h-8 w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
          <Search aria-hidden="true" className="size-3.5 flex-none" />
          <input
            placeholder="Szukaj kursu"
            aria-label="Szukaj kursu"
            value={szukane}
            onChange={(e) => setSzukane(e.target.value)}
            className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>

      <Tabs value={tab} onValueChange={(v) => onTab(v as Course["status"])} className="gap-0">
        <div className="border-b border-black/[.07] px-6 py-3">
          <TabsList aria-label="Status kursów" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {STATUSY.map((s) => (
              <TabsTrigger
                key={s}
                value={s}
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {`${COURSE_STATUS[s]} `}
                <span className="ml-0.5 font-mono text-[11px] text-muted-foreground">{data.courses.filter((c) => c.status === s).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value={tab}>
          {pokazane.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-6 py-7 text-center">
              <b>Nic tu nie ma</b>
              <span className="text-[13px] leading-[18px] text-[#52525b]">{fraza ? `Brak kursów pasujących do „${fraza}”.` : PUSTE[tab]}</span>
              {wszystkie === 0 && (
                <Button size="sm" variant="outline" className="mt-1 border-black/10 bg-white text-[13.5px]" onClick={onAdd}>
                  Dodaj kurs
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Nazwa</th>
                    <th className={cn(TH, SZEROKO, "w-[108px]")}>Platforma</th>
                    <th className={cn(TH, "w-[112px]")}>Postęp</th>
                    {/* Na szerokim oknie więcej miejsca na nazwę lekcji */}
                    <th className={cn(TH, SZEROKO, "w-[17.5%] @min-[1000px]/kursy:w-[30%]")}>{tab === "fin" ? "Ukończony" : tab === "plan" ? "Start" : "Następna lekcja"}</th>
                    <th className={cn(TH, "w-[61px]")}>Termin</th>
                    <th className={cn(TH, "w-[138px]")}>
                      <span className="sr-only">Akcje</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pokazane.map((c) => {
                    const pct = Math.round((c.done / c.lessons.length) * 100);
                    return (
                      <tr
                        key={c.id}
                        onAnimationEnd={(e) => e.animationName === "rh-hl" && onHighlighted()}
                        className={cn("group/k hover:bg-[#fcfcfb]", c.id === addedId && "animate-[rh-hl_1.6s_ease-out]")}
                      >
                        <td className={TD}>
                          <button
                            type="button"
                            aria-label={`Otwórz kurs: ${c.title}`}
                            onClick={() => onOpen(c)}
                            className="group/n flex max-w-full cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent p-0 text-left outline-none focus-visible:shadow-focus"
                          >
                            <span
                              aria-hidden="true"
                              className="grid size-7 flex-none place-items-center rounded-md text-[11px] font-bold tracking-[-.02em] text-white"
                              style={{ background: PLATFORM_ICON[c.platform].color }}
                            >
                              {courseInitials(c)}
                            </span>
                            <b title={c.title} className="min-w-0 truncate font-medium underline-offset-3 group-hover/n:underline">
                              {c.title}
                            </b>
                          </button>
                        </td>
                        <td className={cn(TD, SZEROKO, "text-[13px] text-[#52525b]")}>{c.platform}</td>
                        <td className={TD}>
                          <span className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "block h-2 w-14 flex-none overflow-hidden rounded-full bg-black/[.06]",
                                c.status === "plan" && "bg-transparent bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.06)_0_4px,rgba(0,0,0,.025)_4px_8px)]",
                              )}
                            >
                              <i
                                className={cn("block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]", c.status === "fin" ? "bg-[#2f5239]" : "bg-[#3f7350]")}
                                style={{ width: `${pct}%` }}
                              />
                            </span>
                            <span className="min-w-8 text-right font-mono text-xs text-[#52525b] tabular-nums">{`${pct}%`}</span>
                          </span>
                        </td>
                        <td className={cn(TD, SZEROKO, "truncate text-[13px] text-[#52525b]")} title={nastepna(c)}>
                          {nastepna(c)}
                        </td>
                        <td className={cn(TD, "font-mono text-[12.5px] tabular-nums", !c.due && "text-muted-foreground")}>{c.due ? formatDatePl(c.due).slice(0, 5) : "—"}</td>
                        <td className={TD}>
                          <span className="flex items-center justify-end gap-1">
                            {c.status === "active" && (
                              <Button variant="outline" size="sm" aria-label={`Ukończ lekcję: ${c.title}`} className={PRZYCISK} onClick={() => onNext(c)}>
                                <Check aria-hidden="true" className="size-3" strokeWidth={2.5} />
                                Lekcja
                              </Button>
                            )}
                            {c.status === "plan" && (
                              <Button variant="outline" size="sm" aria-label={`Zacznij: ${c.title}`} className={PRZYCISK} onClick={() => onStart(c)}>
                                Zacznij
                              </Button>
                            )}
                            {c.status === "fin" && (
                              <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-[#ecf5ee] px-[9px] text-xs font-medium text-[#2f5239]">
                                <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
                                certyfikat
                              </span>
                            )}
                            {/* modal={false}: „Otwórz kurs” i „Edytuj” otwierają okno, a menu modalne blokowałoby kliknięcia pod nim */}
                            <DropdownMenu modal={false}>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${c.title}`} className="size-7 flex-none rounded-md text-[#18181b]">
                                  <Ellipsis aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                sideOffset={6}
                                className="flex w-[210px] flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
                              >
                                <DropdownMenuItem className={POZYCJA} onSelect={() => onOpen(c)}>
                                  Otwórz kurs
                                </DropdownMenuItem>
                                <DropdownMenuItem className={POZYCJA} onSelect={() => onEdit(c)}>
                                  Edytuj
                                </DropdownMenuItem>
                                <DropdownMenuLabel className="px-2 pt-1.5 pb-0.5 text-xs leading-4 font-normal text-[#52525b]">Przenieś do</DropdownMenuLabel>
                                {(["active", "plan"] as const)
                                  .filter((s) => s !== c.status)
                                  .map((s) => (
                                    <DropdownMenuItem key={s} className={POZYCJA} onSelect={() => onChange(c, { kind: "status", to: s })}>
                                      {COURSE_STATUS[s]}
                                    </DropdownMenuItem>
                                  ))}
                                <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                                <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => onChange(c, { kind: "delete" })}>
                                  Usuń kurs
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <p className="m-0 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground">
        {`${pokazane.length} z ${wszystkie} ${wszystkie === 1 ? "kursu" : "kursów"} · ${COURSE_STATUS[tab].toLowerCase()}${fraza ? ` · szukasz „${fraza}”` : ""}`}
      </p>
    </section>
  );
}
