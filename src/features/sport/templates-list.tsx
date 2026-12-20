"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DumbbellIcon, MoreHorizontal, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";

import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { cn } from "@/lib/utils";
import { deleteTemplate, saveTemplate } from "./actions";
import { openGymLog } from "./gym-actions";
import { ExerciseIcon } from "./gym-dialogs";
import type { TemplatesData, TemplateWithItems } from "./load-sport";
import { estimateMinutes, formatLastUsed, plPlural } from "./model";
import { SAVE_ERROR } from "./sport-dialog";
import { SEG_ITEM } from "./sport-filters";
import { plainText } from "./sport-table-model";
import { weekRange } from "./sport-week";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";

const DAYS = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];
const FULL_DAYS = ["", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle first:pl-6 last:pr-6";
const NUMBERS = "text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums";

type Deletion = { id: string; name: string };
const wordFor = (n: number, a: string, b: string, c: string) => plPlural(n, a, b, c).replace(/^\d+ /, "");

export function TemplatesList({
  data,
  deleteId,
}: {
  data: TemplatesData;
  // `?usun={id}` from the editor: the template disappears here, with undo in the toast
  deleteId: string | null;
}) {
  const router = useRouter();
  const { profile, today } = data;

  const deferred = useDeferredDelete<Deletion>({
    delayMs: 6000,
    commit: async ({ id }) => {
      try {
        return await deleteTemplate(id);
      } finally {
        // Also after an error: the template may have been deleted
        router.refresh();
      }
    },
  });
  const hidden = useMemo(() => new Set([...deferred.hidden.map((j) => j.id), ...(deleteId ? [deleteId] : [])]), [deferred.hidden, deleteId]);
  const templates = useMemo(() => data.templates.filter((t) => !hidden.has(t.id)), [data.templates, hidden]);

  function remove(t: TemplateWithItems) {
    deferred.schedule({ id: t.id, name: t.name }, `Usunięto szablon „${t.name}”`);
  }

  // `?usun=`: one deferred deletion and a clean address. After the current step, because in development React runs
  // effects twice, and unmounting performs deferred deletions at once. The template may be gone (refreshed address).
  const handledDelete = useRef<string | null>(null);
  useEffect(() => {
    if (deleteId === null) {
      handledDelete.current = null;
      return;
    }
    if (handledDelete.current === deleteId) return;
    const t = window.setTimeout(() => {
      handledDelete.current = deleteId;
      const template = data.templates.find((x) => x.id === deleteId);
      if (template) remove(template);
      router.replace("/sport/szablony", { scroll: false });
    });
    return () => window.clearTimeout(t);
    // remove only calls the stable `schedule`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteId, data.templates, router]);

  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "with-day" | "without-day">("all");
  const query = plainText(search.trim());
  const withDay = templates.filter((t) => t.weekdays.length > 0);
  const withoutDay = templates.filter((t) => t.weekdays.length === 0);
  const visible = (tab === "with-day" ? withDay : tab === "without-day" ? withoutDay : templates).filter(
    (t) => query === "" || plainText(t.name).includes(query) || t.items.some((i) => plainText(i.exerciseName).includes(query)),
  );

  const order = profile.weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6];
  const todayWeekday = weekdayOf(today);
  const weekStartDay = addDays(today, -order.indexOf(todayWeekday));
  const week = order.map((d, i) => ({ d, date: addDays(weekStartDay, i), templates: templates.filter((t) => t.weekdays.includes(d)) }));
  const weekEndDay = addDays(weekStartDay, 6);

  // The time counts only templates with exercises (without them there is nothing to count from)
  const plannedDays = week.filter((x) => x.templates.length > 0).length;
  const freeDays = week.filter((x) => x.templates.length === 0).map((x) => DAYS[x.d]);
  const exerciseCount = templates.reduce((a, t) => a + t.items.length, 0);
  const setCount = templates.reduce((a, t) => a + t.items.reduce((b, i) => b + i.sets_count, 0), 0);
  const durations = templates.filter((t) => t.items.length > 0).map((t) => ({ name: t.name, min: estimateMinutes(t.items) }));
  const longest = durations.reduce<(typeof durations)[number] | null>((a, c) => (a === null || c.min > a.min ? c : a), null);
  const readoutItems: Readout[] = [
    {
      k: "Szablony",
      v: String(templates.length),
      u: wordFor(templates.length, "szablon", "szablony", "szablonów"),
      sub: "",
      note: `z dniem ${withDay.length} · bez dnia ${withoutDay.length}`,
    },
    {
      k: "Dni z planem",
      v: String(plannedDays),
      u: "/ 7 dni",
      sub: freeDays.length > 0 ? `wolne: ${freeDays.join(", ")}` : "każdy dzień z planem",
      bar: { done: (plannedDays / 7) * 100, planned: 0 },
    },
    { k: "Ćwiczeń razem", v: String(exerciseCount), u: "ćw.", sub: "", note: `${plPlural(setCount, "seria", "serie", "serii")} we wszystkich` },
    {
      k: "Śr. czas",
      v: durations.length > 0 ? String(Math.round(durations.reduce((a, c) => a + c.min, 0) / durations.length)) : "—",
      u: durations.length > 0 ? "min" : "",
      sub: "",
      ...(longest && { note: `najdłuższy: ${longest.name} · ${longest.min} min` }),
    },
  ];

  // On a template day this is its occurrence of today (the server returns the existing session of that day instead of a
  // second one), on another day a regular log from the template. The ref protects from a double click before the next
  // render.
  const inProgress = useRef(false);
  const [starting, setStarting] = useState<string | null>(null);
  async function logWorkout(key: string, t: TemplateWithItems | null) {
    if (inProgress.current) return;
    inProgress.current = true;
    setStarting(key);
    try {
      const forToday = t !== null && t.weekdays.includes(todayWeekday) && t.plan_since <= today;
      const result = await openGymLog({ date: today, ...(t && { templateId: t.id }), ...(forToday && { occurrenceDate: today }) });
      if (result.ok && result.id) {
        // Stay locked until the log screen opens
        router.push(`/sport/trening/${result.id}`);
        return;
      }
      toast.error(result.ok ? SAVE_ERROR : result.message);
    } catch {
      toast.error(SAVE_ERROR);
    }
    inProgress.current = false;
    setStarting(null);
  }

  // A copy without days, at the end of the list; saveTemplate handles the Free plan limit
  const copying = useRef(false);
  async function duplicate(t: TemplateWithItems) {
    if (copying.current) return;
    copying.current = true;
    const name = `${t.name.slice(0, 52)} (kopia)`;
    try {
      const result = await saveTemplate({
        name,
        weekdays: [],
        startTime: t.start_time.slice(0, 5),
        items: t.items.map((i) => ({ exerciseName: i.exerciseName, setsCount: i.sets_count, repsText: i.reps_text, restS: i.rest_s })),
      });
      if (result.ok) {
        const id = result.id;
        toast(`Zduplikowano „${t.name}”`, {
          duration: 6000,
          action: {
            label: "Cofnij",
            onClick: async () => {
              const result = id ? await deleteTemplate(id).catch(() => null) : null;
              if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
              router.refresh();
            },
          },
        });
        router.refresh();
      } else if (!showLimit(result)) {
        toast.error(result.message);
      }
    } catch {
      toast.error(SAVE_ERROR);
    }
    copying.current = false;
  }

  return (
    <div className="flex min-w-0 flex-col">
      <header data-ask-keep="" className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
        <nav aria-label="Okruszki" className="flex items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link href="/dzis" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            rhytm
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/sport" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Sport
          </Link>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">Szablony treningów</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          <Button asChild variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
            <Link href="/sport/cwiczenia">Ćwiczenia</Link>
          </Button>
          <Button variant="outline" className="border-black/10 bg-white hover:bg-[#f4f4f5]" disabled={starting !== null} onClick={() => void logWorkout("none", null)}>
            Trening bez szablonu
          </Button>
          <Button asChild>
            <Link href="/sport/szablony/nowy">
              <PlusIcon aria-hidden="true" />
              Nowy szablon
            </Link>
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("pb-4", ENTRANCE)}>
          <span className="kk">:: 01 · Sport · szablony treningów</span>
          <h1 className="m-0 mt-1.5 -mb-1 pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Szablony
            {templates.length > 0 && (
              <span aria-hidden="true" className="text-[#8a8a86]">
                {" "}
                / {plPlural(templates.length, "szablon", "szablony", "szablonów")}
              </span>
            )}
          </h1>
          {templates.length > 0 && (
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${plPlural(templates.length, "szablon", "szablony", "szablonów")} · ${plPlural(plannedDays, "dzień", "dni", "dni")} w tygodniu z planem`}
            </p>
          )}
        </div>

        {templates.length === 0 ? (
          <section aria-label="Brak szablonów" className={cn(CARD, ENTRANCE, "flex flex-col items-center gap-3 px-6 py-16 text-center")}>
            <span className="grid size-10 place-items-center rounded-lg bg-muted text-foreground">
              <DumbbellIcon aria-hidden="true" className="size-5" />
            </span>
            <h2 className="m-0 text-base font-semibold">Nie masz jeszcze szablonów</h2>
            <p className="m-0 max-w-sm text-sm text-[#52525b]">Szablon to gotowa lista ćwiczeń, serii i przerw. Z niego zapiszesz trening jednym kliknięciem.</p>
            <Button asChild className="mt-1">
              <Link href="/sport/szablony/nowy">
                <PlusIcon aria-hidden="true" />
                Nowy szablon
              </Link>
            </Button>
          </section>
        ) : (
          <>
            <div className={cn(ENTRANCE, "mb-4")} style={{ animationDelay: "30ms" }}>
              <SportReadouts goals={[]} month={readoutItems} label="Odczyty szablonów" />
            </div>

            <section aria-labelledby="tpl-week" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "60ms" }}>
              <div className={HEADER}>
                <h2 id="tpl-week" className="kk m-0 font-normal">
                  :: 02 · <b>Plan tygodnia</b> · {weekRange(weekStartDay, weekEndDay)}
                </h2>
                <span className="kk">dni przypisane w szablonach · dziś {FULL_DAYS[todayWeekday]}</span>
              </div>
              <div className="px-6 py-4">
                <div className="grid grid-cols-7 overflow-hidden rounded-md border border-black/[.07]">
                  {week.map((x) => (
                    <div
                      key={x.d}
                      data-today={x.d === todayWeekday ? "" : undefined}
                      className={cn(
                        "flex min-h-[112px] min-w-0 flex-col gap-2 border-l border-black/[.07] bg-white p-2.5 first:border-l-0",
                        x.d === todayWeekday && "bg-[#f6faf7] shadow-[inset_0_2px_0_#3f7350]",
                      )}
                    >
                      <span className={cn("kk", x.d === todayWeekday && "text-[#2f5239]")}>{`${DAYS[x.d]} · ${x.date.slice(8)}.${x.date.slice(5, 7)}`}</span>
                      {x.templates.map((t) => (
                        <span key={t.id} className="block truncate rounded-[4px] border-l-[3px] border-[#3f7350] bg-[#eef1f5] px-2 py-1.5 text-[13px] leading-4 font-medium text-[#334155]">
                          {t.name}
                        </span>
                      ))}
                      {x.templates.length === 0 && <span className="kk m-auto">wolne</span>}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <Tabs asChild className="gap-0" value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
              <section aria-labelledby="tpl-templates" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "90ms" }}>
                <div className={cn(HEADER, "flex-wrap")}>
                  <div className="flex flex-wrap items-center gap-4">
                    <h2 id="tpl-templates" className="kk m-0 font-normal">
                      :: 03 · <b>Szablony</b>
                    </h2>
                    <TabsList aria-label="Filtr szablonów" className="h-8 gap-0 overflow-hidden rounded-md border border-black/10 bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
                      {(
                        [
                          ["all", "Wszystkie", templates.length],
                          ["with-day", "Z dniem", withDay.length],
                          ["without-day", "Bez dnia", withoutDay.length],
                        ] as const
                      ).map(([key, name, count]) => (
                        <TabsTrigger
                          key={key}
                          value={key}
                          className={cn(SEG_ITEM, "flex-none rounded-none border-0 border-l border-black/10 first:border-l-0 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:bg-black/[.06] data-[state=active]:text-[#18181b]")}
                        >
                          {name}
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{count}</span>
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </div>
                  <label className="flex h-9 w-[260px] items-center gap-1.5 rounded-md border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <SearchIcon aria-hidden="true" className="size-3.5 flex-none" />
                    <input
                      type="search"
                      aria-label="Szukaj szablonu"
                      placeholder="Szukaj szablonu lub ćwiczenia"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full min-w-0 border-0 bg-transparent text-[13px] text-[#18181b] outline-none"
                    />
                  </label>
                </div>

                <TabsContent value={tab} tabIndex={-1}>
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className={TH}>Szablon · ćwiczenia</th>
                        <th scope="col" className={TH}>Dni</th>
                        <th scope="col" className={cn(TH, "text-right")}>Ćw.</th>
                        <th scope="col" className={cn(TH, "text-right")}>Serie</th>
                        <th scope="col" className={cn(TH, "text-right")}>Czas</th>
                        <th scope="col" className={TH}>Ostatnio</th>
                        <th scope="col" className={TH}>
                          <span className="sr-only">Akcje</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((t) => {
                        const headingId = `template-${t.id}`;
                        const days = [...t.weekdays].sort((a, b) => order.indexOf(a) - order.indexOf(b));
                        return (
                          <tr key={t.id} aria-labelledby={headingId} className="hover:bg-[#fcfcfb]">
                            <td className={cn(TD, "w-full max-w-0")}>
                              <span className="flex min-w-0 items-center gap-2.5">
                                <ExerciseIcon name={t.name} group="Szablon" />
                                <span className="min-w-0">
                                  <b id={headingId} className="block truncate font-medium">
                                    {t.name}
                                  </b>
                                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                                    {t.items.slice(0, 4).map((i, idx) => (
                                      <span key={idx} className="whitespace-nowrap before:mx-[7px] before:text-muted-foreground before:content-['·'] first:before:content-none">
                                        {i.exerciseName} <i className="text-[11.5px] text-muted-foreground not-italic tabular-nums">{`${i.sets_count} × ${i.reps_text}`}</i>
                                      </span>
                                    ))}
                                    {t.items.length > 4 && (
                                      <span className="whitespace-nowrap before:mx-[7px] before:text-muted-foreground before:content-['·']">{`+ ${t.items.length - 4} więcej`}</span>
                                    )}
                                    {t.items.length === 0 && "Brak ćwiczeń"}
                                  </span>
                                </span>
                              </span>
                            </td>
                            <td className={TD}>
                              <span className="flex flex-nowrap gap-1">
                                {days.map((d) => (
                                  <span key={d} className="inline-flex h-[22px] items-center rounded-[4px] bg-[#ecf5ee] px-[7px] font-mono text-[11px] tracking-[.07em] text-[#2f5239] uppercase">
                                    {DAYS[d]}
                                  </span>
                                ))}
                                {days.length === 0 && <span className="kk">bez dnia</span>}
                              </span>
                            </td>
                            <td className={cn(TD, NUMBERS)}>{t.items.length}</td>
                            <td className={cn(TD, NUMBERS)}>{t.items.reduce((a, i) => a + i.sets_count, 0)}</td>
                            <td className={cn(TD, NUMBERS)}>{t.items.length > 0 ? `ok. ${estimateMinutes(t.items)} min` : "—"}</td>
                            <td className={cn(TD, "font-mono text-[12.5px] whitespace-nowrap text-[#52525b] tabular-nums")}>
                              {t.last_used_at ? `ostatnio ${formatLastUsed(t.last_used_at, profile.timezone).replace(" ", ". ")}` : "jeszcze nieużywany"}
                            </td>
                            <td className={TD}>
                              <span className="flex items-center justify-end gap-1.5">
                                <Button asChild variant="outline" size="sm" className="border-black/10 bg-white hover:bg-[#f4f4f5]">
                                  <Link href={`/sport/szablony/${t.id}`}>Edytuj</Link>
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={starting !== null}
                                  aria-busy={starting === t.id ? true : undefined}
                                  onClick={() => void logWorkout(t.id, t)}
                                >
                                  Zapisz trening
                                </Button>
                                <DropdownMenu modal={false}>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon-sm" aria-label={`Opcje: ${t.name}`}>
                                      <MoreHorizontal aria-hidden="true" className="size-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" sideOffset={6} className="w-[180px] rounded-[12px] border-black/10 p-1.5 shadow-lg">
                                    <DropdownMenuItem asChild className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium">
                                      <Link href={`/sport/szablony/${t.id}`}>Edytuj</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium" onSelect={() => void duplicate(t)}>
                                      Duplikuj
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      className="cursor-pointer rounded-[8px] px-2 py-1.5 text-sm font-medium text-[#b42318] focus:text-[#b42318]"
                                      onSelect={() => remove(t)}
                                    >
                                      Usuń szablon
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
                  {visible.length === 0 && (
                    <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13px] text-[#52525b]">
                      {query !== "" ? `Nic nie pasuje do „${search.trim()}”.` : "W tej zakładce nie ma szablonów."}
                    </p>
                  )}
                </TabsContent>
                <Link
                  href="/sport/szablony/nowy"
                  className="flex h-12 items-center gap-2.5 rounded-b-[12px] border-t border-dashed border-black/[.14] px-6 text-sm text-[#18181b] no-underline outline-none hover:bg-[#f6faf7] focus-visible:shadow-focus-inset"
                >
                  <PlusIcon aria-hidden="true" className="size-4 text-[#3f7350]" />
                  <b className="font-medium">Nowy szablon</b>
                  <span className="kk">np. Full body, Góra / Dół</span>
                </Link>
              </section>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}
