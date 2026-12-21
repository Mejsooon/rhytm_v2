"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { showLimit } from "@/features/plan/limits";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { copyWorkout, deleteTemplate, saveSessionAsTemplate } from "./actions";
import { exerciseSessions, nextGoal } from "./exercise-stats";
import { openGymLog } from "./gym-actions";
import { ExerciseIcon } from "./gym-dialogs";
import { historyWithWorkout } from "./gym-log";
import { gymMet, metKcal } from "./kcal";
import { exerciseCatalog } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  effectiveKg,
  epley1rm,
  formatDuration,
  formatKg,
  formatKm,
  formatMinutes,
  formatRest,
  formatSet,
  formatVolume,
  historyOrder,
  isBodyweightKind,
  kindOf,
  plPlural,
  previousSets,
  recordSetIds,
  sessionVolume,
  setLabels,
  type IsoDate,
} from "./model";
import { undoSession } from "./session-actions";
import { SAVE_ERROR, BTN, DateField, SportDialog, difficultyText, useUndoToast } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";
import type { Readout } from "./stats-model";
import { shortDay } from "./week-model";

const LONG_DAYS = ["", "poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-9 border-b border-black/[.07] px-3 text-left font-mono text-[11px] font-normal tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase";
const MENU_ITEM = "gap-2.5 rounded-lg px-2 py-1.5 text-foreground focus:bg-[#f4f4f5]";
const CHIP = "inline-flex h-6 items-center gap-[5px] rounded-[4px] border px-1.5 font-mono text-xs tracking-[-.02em] whitespace-nowrap tabular-nums";
const CHIP_TYPE = {
  N: "border-black/[.07] bg-[#fafafa]",
  F: "border-black/[.07] bg-[#fafafa]",
  W: "border-dashed border-black/15 bg-white text-muted-foreground",
  D: "border-[#f0d6a6] bg-[#fbf0dc] text-[#7a4f0c] [&>small]:text-[#8a5608]",
  pr: "border-[#c9dccd] bg-[#e8f1ea] text-[#2f5239] [&>small]:text-[#3f7350]",
} as const;

// 3.6000000001 → 3.6 (a kilogram difference of floating point numbers)
const round = (x: number) => Math.round(x * 100) / 100;

export function GymSummary({ data, onEdit }: { data: WorkoutData; onEdit: () => void }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { session, profile, today } = data;
  const [dialog, setDialog] = useState(false);
  const [copyDay, setCopyDay] = useState<IsoDate>(addDays(today, 1));
  const [waiting, setWaiting] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]);

  const day = session.start_local.slice(0, 10);
  const [year, mm, dd] = day.split("-");
  const minutesOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const clock = (iso: string) => formatClockTime(Math.floor(minutesOf(iso) / 60), minutesOf(iso) % 60, profile.clock);
  const durationMin = session.end_local ? Math.round((Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`)) / 60000) : null;
  const timeRange = session.end_local ? `${clock(session.start_local)}–${clock(session.end_local)}` : clock(session.start_local);
  const name = data.templateName ?? session.title;
  const backHref = `/sport?miesiac=${day.slice(0, 7)}`;

  const catalog = exerciseCatalog(data.exercises);
  const history = historyWithWorkout(data, data.sets);
  const withBodyweight = new Set(data.exercises.filter((e) => isBodyweightKind(kindOf(e))).map((e) => e.id));
  const volumeOf = (sets: WorkoutData["sets"]) => sessionVolume(sets, withBodyweight, profile.weightKg);
  const doneSets = data.sets.filter((s) => s.done);
  const current = { sessionId: session.id, startLocal: session.start_local };

  // The last earlier finished workout of the same template (without a template: of the same name)
  const previous = data.history
    .filter(
      (h) =>
        h.completed &&
        h.sessionId !== session.id &&
        historyOrder(h, current) < 0 &&
        (session.template_id ? h.templateId === session.template_id : h.title === session.title),
    )
    .sort(historyOrder)
    .at(-1);
  const previousVolume = previous ? volumeOf(previous.sets.filter((s) => s.done)) : 0;

  const exercises = [...new Set(doneSets.map((s) => s.exercise_id))].map((id) => {
    const e = data.exercises.find((x) => x.id === id);
    const kind = e ? kindOf(e) : ("wr" as const);
    const bw = isBodyweightKind(kind);
    const all = data.sets.filter((s) => s.exercise_id === id);
    const labels = setLabels(all);
    const sets = all.flatMap((s, i) => (s.done ? [{ s, label: labels[i] }] : []));
    const templateItem = data.templateItems.find((i) => i.exercise_id === id);
    const workingSets = sets.map((x) => x.s).filter((s) => s.set_type !== "W" && s.set_type !== "D");

    // Record: a heavier set than in all earlier workouts; bodyweight: more reps
    const earlier = history
      .filter((h) => h.completed && historyOrder(h, current) < 0)
      .flatMap((h) => h.sets)
      .filter((s) => s.exercise_id === id && s.done && s.set_type !== "W" && s.set_type !== "D");
    let record: (typeof workingSets)[number] | null = null;
    let gain = "";
    if (kind === "wr" || kind === "wbw") {
      const ids = recordSetIds(history, id, bw, profile.weightKg);
      record = workingSets.find((s) => ids.has(s.id)) ?? null;
      const bestBefore = Math.max(...earlier.map((s) => effectiveKg(s.weight_kg, bw, profile.weightKg) ?? -Infinity));
      const kg = record ? effectiveKg(record.weight_kg, bw, profile.weightKg) : null;
      if (record && kg !== null && Number.isFinite(bestBefore)) gain = `+${formatKg(round(kg - bestBefore))} kg`;
    } else if (kind === "bw") {
      const bestBefore = Math.max(0, ...earlier.map((s) => s.reps ?? 0));
      const best = workingSets.reduce<(typeof workingSets)[number] | null>((a, s) => ((s.reps ?? 0) > (a?.reps ?? 0) ? s : a), null);
      if (best && bestBefore > 0 && (best.reps ?? 0) > bestBefore) {
        record = best;
        gain = `+${best.reps! - bestBefore} powt.`;
      }
    }
    const rm = kind === "wr" ? Math.max(0, ...workingSets.map((s) => (s.weight_kg !== null && s.reps ? epley1rm(s.weight_kg, s.reps) : 0))) : 0;
    const description = !record
      ? ""
      : kind === "wr"
        ? `${formatKg(record.weight_kg)} kg × ${record.reps} · szac. 1RM ${formatKg(epley1rm(record.weight_kg ?? 0, record.reps ?? 0))} kg`
        : kind === "bw"
          ? `mc × ${record.reps} · najwięcej powtórzeń`
          : (formatSet(record, kind) ?? "");

    const totalReps = sets.reduce((a, x) => a + (x.s.set_type === "W" ? 0 : (x.s.reps ?? 0)), 0);
    const before = previousSets(history, session.id, id).filter((s) => s.set_type !== "W");
    const difference = totalReps - before.reduce((a, s) => a + (s.reps ?? 0), 0);
    const totalTime = sets.reduce((a, x) => a + (x.s.duration_s ?? 0), 0);
    const distance = sets.reduce((a, x) => a + (x.s.distance_km ?? 0), 0);
    const detail = [
      rm > 0 && `szac. 1RM ${formatKg(rm)} kg`,
      kind === "bw" && plPlural(totalReps, "powtórzenie", "powtórzenia", "powtórzeń"),
      kind === "bw" && before.length > 0 && difference !== 0 && `o ${Math.abs(difference)} ${difference > 0 ? "więcej" : "mniej"} niż poprzednio`,
      kind === "dur" && `łącznie ${formatDuration(totalTime)}`,
      kind === "dist" && `łącznie ${formatKm(distance)} km`,
      templateItem && `przerwy ${formatRest(templateItem.rest_s)}`,
    ].filter(Boolean);

    const kg = volumeOf(sets.map((x) => x.s));
    const inPrevious = previous ? volumeOf(previous.sets.filter((s) => s.exercise_id === id && s.done)) : 0;
    return {
      id,
      name: e?.name ?? "Usunięte ćwiczenie",
      kind,
      sets,
      plan: templateItem ? `plan ${templateItem.sets_count} × ${templateItem.reps_text}` : null,
      record,
      description,
      gain,
      detail: detail.join(" · "),
      kg,
      inPrevious,
      volumeText:
        kind === "dur" ? formatDuration(totalTime) : kind === "dist" ? `${formatKm(distance)} km` : kg > 0 ? `${formatVolume(kg)} kg` : bw ? "masa ciała" : "—",
      group: catalog.find((k) => k.name.toLowerCase() === (e?.name ?? "Usunięte ćwiczenie").toLowerCase())?.group ?? "Inne",
    };
  });
  const records = exercises.filter((c) => c.record);
  const bars = exercises.filter((c) => c.kg > 0 || c.inPrevious > 0);
  const max = Math.max(1, ...bars.flatMap((c) => [c.kg, c.inPrevious]));
  const warmups = doneSets.filter((s) => s.set_type === "W").length;
  const dropSets = doneSets.filter((s) => s.set_type === "D").length;

  const total = volumeOf(doneSets);
  const difference = total - previousVolume;
  const percent = previousVolume > 0 ? Math.round((difference / previousVolume) * 100) : 0;
  const kcal = session.kcal ?? metKcal(gymMet(session.difficulty), durationMin === null ? null : durationMin * 60, profile.weightKg);
  const readoutItems: Readout[] = [
    {
      k: "Czas",
      v: durationMin === null ? "—" : formatMinutes(durationMin).replace(/ min$/, ""),
      u: durationMin === null ? "" : "min",
      sub: timeRange,
    },
    {
      k: "Objętość",
      v: formatVolume(total),
      u: "kg",
      // A previous one without volume (only sets without a weight) gives no comparison
      sub: !previous ? "pierwszy taki trening" : previousVolume > 0 ? `poprzedni ${name}: ${formatVolume(previousVolume)} kg` : "",
      ...(previous &&
        previousVolume > 0 && {
          tri: {
            dir: percent > 0 ? ("up" as const) : percent < 0 ? ("dn" as const) : ("eq" as const),
            h: percent > 0 ? `+${percent}% więcej niż poprzedni ${name}` : percent < 0 ? `${-percent}% mniej niż poprzedni ${name}` : `Tyle samo co poprzedni ${name}`,
            d: `Poprzedni ${name}: ${formatVolume(previousVolume)} kg, ten trening: ${formatVolume(total)} kg.`,
          },
        }),
    },
    {
      k: "Serie",
      v: String(doneSets.length),
      u: "",
      sub: [warmups > 0 && plPlural(warmups, "rozgrzewkowa", "rozgrzewkowe", "rozgrzewkowych"), dropSets > 0 && plPlural(dropSets, "drop set", "drop sety", "drop setów")]
        .filter(Boolean)
        .join(", "),
    },
    {
      k: "Trudność",
      v: session.difficulty === null ? "—" : String(session.difficulty),
      u: session.difficulty === null ? "" : "/ 10",
      sub: session.difficulty === null ? "" : difficultyText(session.difficulty),
      ...(session.difficulty !== null && { bar: { done: session.difficulty * 10, planned: 0 } }),
    },
    {
      k: "Kcal",
      v: kcal === null ? "—" : `≈ ${kcal}`,
      u: "",
      sub: kcal !== null ? "ponad spoczynek" : durationMin === null ? "uzupełnij czas" : "brak wagi w profilu",
    },
    {
      k: "Rekordy",
      v: records.length > 0 ? String(records.length) : "—",
      u: records.length > 0 ? "nowe" : "",
      sub: records.map((c) => c.name).join(" · "),
    },
  ];

  // Target from the last set of the first template exercise; without data there is no card
  const firstItem = data.templateItems[0];
  const firstExercise = firstItem ? data.exercises.find((e) => e.id === firstItem.exercise_id) : undefined;
  const target =
    data.next && firstItem && firstExercise
      ? nextGoal(exerciseSessions(data.history, firstItem.exercise_id, kindOf(firstExercise), profile.weightKg).at(-1), firstItem.reps_text, kindOf(firstExercise))
      : null;

  // The numbers of the right column continue the left one (02 exercises, 03 volume)
  const rightCards = [records.length > 0, Boolean(session.note), session.show_in_calendar, Boolean(data.next && target)];
  const sectionNo = (i: number) => String(2 + (bars.length > 0 ? 2 : 1) + rightCards.slice(0, i).filter(Boolean).length).padStart(2, "0");

  async function saveAsTemplate() {
    const templateTitle = `${session.title} (${Number(dd)}.${mm})`;
    const result = await saveSessionAsTemplate(session.id, templateTitle).catch(() => null);
    if (!result?.ok) {
      if (!showLimit(result)) toast.error(result && !result.ok ? result.message : SAVE_ERROR);
      return;
    }
    const id = result.id;
    undoToast(`Zapisano szablon „${templateTitle}”`, id ? () => deleteTemplate(id) : undefined);
  }

  async function copy() {
    setWaiting(true);
    const result = await copyWorkout(session.id, copyDay).catch(() => null);
    setWaiting(false);
    if (!result?.ok || !result.id) {
      if (!showLimit(result)) toast.error(result && !result.ok ? result.message : SAVE_ERROR);
      return;
    }
    const id = result.id;
    setDialog(false);
    undoToast(`Zaplanowano „${session.title}” · ${shortDay(copyDay)}`, () => undoSession(id, null));
  }

  async function logNext() {
    setWaiting(true);
    const result = await openGymLog({ date: today, ...(session.template_id && { templateId: session.template_id }) }).catch(() => null);
    if (result?.ok && result.id) {
      router.push(`/sport/trening/${result.id}`);
      return;
    }
    setWaiting(false);
    if (!showLimit(result)) toast.error(result && !result.ok ? result.message : SAVE_ERROR);
  }

  return (
    <div data-testid="gym" className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title={`${session.title} · ${shortDay(day)}`}
        webParent="Sport"
        webParentHref={backHref}
        webAction={
          <>
            {/* modal={false}: the items open a dialog or leave the screen, and a modal menu would block clicks below them */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Więcej" className="border-black/10 bg-white">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="w-[230px] rounded-lg border-black/[.07] p-1.5 shadow-lg">
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => void saveAsTemplate()}>
                  <span className="flex flex-col">
                    <b className="text-[13px] leading-5 font-medium">Zapisz jako szablon</b>
                    <small className="text-xs leading-4 text-muted-foreground">ćwiczenia i liczba serii</small>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => setDialog(true)}>
                  <b className="text-[13px] leading-5 font-medium">Duplikuj na inny dzień</b>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:bg-[#fdecec] focus:text-[#b42318]")} onSelect={() => router.push(`${backHref}&usun=s:${session.id}`)}>
                  <b className="text-[13px] leading-5 font-medium">Usuń trening</b>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" className={BTN} onClick={onEdit}>
              Edytuj
            </Button>
            <Button className="px-4" disabled={waiting} onClick={() => void logNext()}>
              Zapisz kolejny trening
            </Button>
          </>
        }
      />

      <div data-testid="gym-summary" className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk">{`:: 01 · Sport · podsumowanie · ${shortDay(day)}`}</span>
            <h2 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {session.title}
              <span className="text-[#8a8a86]"> / zakończony</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {[`${LONG_DAYS[weekdayOf(day)]} ${dd}.${mm}.${year}`, timeRange, data.templateName && `z szablonu ${data.templateName}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <span className="inline-flex h-6 items-center gap-1.5 rounded-[4px] bg-[#ecf5ee] px-2.5 text-xs font-medium whitespace-nowrap text-[#2f5239]">
            <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
            zakończony
          </span>
        </div>

        <div className={ENTRANCE} style={{ animationDelay: "60ms" }}>
          <SportReadouts goals={[]} month={readoutItems} label="Odczyt treningu" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ex-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "120ms" }}>
              <div className={HEADER}>
                <h2 id="ex-t" className="kk m-0 font-normal">
                  :: 02 · <b>Ćwiczenia</b> · {plPlural(exercises.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")} · {plPlural(doneSets.length, "seria", "serie", "serii")}
                </h2>
                <span className="kk inline-flex gap-3">
                  {records.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] border border-[#9fc0a8] bg-[#e8f1ea]" />
                      rekord
                    </span>
                  )}
                  {dropSets > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] border border-[#e8c58a] bg-[#fbf0dc]" />
                      drop set
                    </span>
                  )}
                </span>
              </div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={cn(TH, "pl-6")}>Ćwiczenie</th>
                    <th className={TH}>Serie</th>
                    <th className={cn(TH, "text-right")}>Objętość</th>
                    <th className={cn(TH, "w-[52px]")}>
                      <span className="sr-only">Szczegóły</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {exercises.map((c) => {
                    const isOpen = expanded.includes(c.id);
                    return [
                      <tr key={c.id} className="border-b border-black/[.07] last:border-b-0 hover:bg-black/[.015]">
                        <td className="h-14 py-2.5 pr-2 pl-6">
                          <div className="flex items-center gap-3">
                            <ExerciseIcon name={c.name} group={c.group} />
                            <span className="flex min-w-0 flex-col">
                              <span className="flex items-center gap-2">
                                <Link href={`/sport/cwiczenia/${c.id}`} className="rounded-sm font-medium whitespace-nowrap text-foreground no-underline outline-none hover:underline focus-visible:shadow-focus">
                                  {c.name}
                                </Link>
                                {c.record && <span className="inline-flex h-[18px] items-center rounded-[4px] bg-[#e8f1ea] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#2f5239]">rekord</span>}
                              </span>
                              {c.plan && <small className="font-mono text-[11.5px] leading-4 whitespace-nowrap text-muted-foreground">{c.plan}</small>}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {c.sets.map(({ s, label }) => (
                              <span
                                key={s.id}
                                className={cn(CHIP, c.record?.id === s.id ? CHIP_TYPE.pr : (CHIP_TYPE[s.set_type as keyof typeof CHIP_TYPE] ?? CHIP_TYPE.N))}
                              >
                                <small className="text-[11px] text-muted-foreground">{label}</small>
                                {(c.kind === "bw" || (c.kind === "wbw" && !s.weight_kg)) && s.reps !== null ? `mc × ${s.reps}` : (formatSet(s, c.kind) ?? "—")}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[12.5px] whitespace-nowrap">{c.volumeText}</td>
                        <td className="py-2.5 pr-4 pl-3 text-right">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setExpanded(isOpen ? expanded.filter((x) => x !== c.id) : [...expanded, c.id])}
                            className="inline-grid size-[30px] cursor-pointer place-items-center rounded-[6px] text-muted-foreground outline-none hover:bg-black/[.05] hover:text-foreground focus-visible:shadow-focus"
                          >
                            <span className="sr-only">{`Szczegóły: ${c.name}`}</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", isOpen && "rotate-180")}>
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </button>
                        </td>
                      </tr>,
                      isOpen && (
                        <tr key={`${c.id}-detail`} className="border-b border-black/[.07] last:border-b-0">
                          <td colSpan={4} className="bg-[#fafafa] py-2.5 pr-4 pl-[66px] font-mono text-xs text-[#52525b]">
                            {c.detail && `${c.detail} · `}
                            <Link href={`/sport/cwiczenia/${c.id}`} className="text-[#2f5239] underline underline-offset-2">
                              historia i rekordy →
                            </Link>
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </tbody>
              </table>
            </section>

            {bars.length > 0 && (
              <section aria-labelledby="vc-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "160ms" }}>
                <div className={HEADER}>
                  <h2 id="vc-t" className="kk m-0 font-normal">
                    :: 03 · <b>Objętość wg ćwiczenia</b> · kg
                  </h2>
                  <span className="kk inline-flex gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#3f7350]" />
                      {day === today ? "dziś" : "ten trening"}
                    </span>
                    {previous && bars.some((c) => c.inPrevious > 0) && (
                      <span className="inline-flex items-center gap-1.5">
                        <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#c9dccd]" />
                        {`poprzedni ${name} (${Number(previous.startLocal.slice(8, 10))}.${previous.startLocal.slice(5, 7)})`}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex flex-col gap-4 px-6 py-5">
                  {bars.map((c) => (
                    <div key={c.id} className="grid grid-cols-[180px_minmax(0,1fr)_72px] items-center gap-4">
                      <span className="truncate text-sm">{c.name}</span>
                      <div role="img" aria-label={`${c.name}: ${formatVolume(c.kg)} kg${c.inPrevious > 0 ? `, poprzednio ${formatVolume(c.inPrevious)} kg` : ""}`} className="flex flex-col gap-[3px] py-0.5">
                        <i className="block h-[9px] rounded-[2px] bg-[#3f7350]" style={{ width: `${(c.kg / max) * 100}%` }} />
                        {c.inPrevious > 0 && <i className="block h-[9px] rounded-[2px] bg-[#c9dccd]" style={{ width: `${(c.inPrevious / max) * 100}%` }} />}
                      </div>
                      <b className="text-right font-mono text-[12.5px] font-medium">{`${Math.round(c.kg)} kg`}</b>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            {rightCards[0] && (
              <section aria-labelledby="pr-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "140ms" }}>
                <div className={HEADER}>
                  <h2 id="pr-t" className="kk m-0 font-normal">
                    :: {sectionNo(0)} · <b>Rekordy</b> · ten trening
                  </h2>
                  <span className="inline-grid h-5 min-w-[22px] place-items-center rounded-[4px] bg-[#e8f1ea] px-1.5 font-mono text-[11.5px] text-[#2f5239]">{records.length}</span>
                </div>
                <ul className="m-0 list-none px-6 pt-1 pb-2">
                  {records.map((c) => (
                    <li key={c.id} className="flex h-[52px] items-center justify-between gap-3 border-t border-black/[.07] first:border-t-0">
                      <span className="min-w-0">
                        <b className="block truncate font-medium">{c.name}</b>
                        <small className="block truncate font-mono text-[11.5px] leading-4 text-muted-foreground">{c.description}</small>
                      </span>
                      <span className="font-mono text-[12.5px] whitespace-nowrap text-[#2f5239]">{c.gain}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {rightCards[1] && (
              <section aria-labelledby="nt-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "180ms" }}>
                <div className={HEADER}>
                  <h2 id="nt-t" className="kk m-0 font-normal">
                    :: {sectionNo(1)} · <b>Notatka</b>
                  </h2>
                  {session.difficulty !== null && <span className="kk">{`trudność ${session.difficulty}/10`}</span>}
                </div>
                <p className="m-0 px-6 py-4 text-[13px] leading-[18px] break-words">{session.note}</p>
              </section>
            )}

            {rightCards[2] && (
              <section aria-labelledby="kc-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "220ms" }}>
                <div className={HEADER}>
                  <h2 id="kc-t" className="kk m-0 font-normal">
                    :: {sectionNo(2)} · <b>W kalendarzu</b>
                  </h2>
                  <Link href={`/kalendarz?widok=dzien&data=${day}`} className="kk rounded-sm text-[#2f5239] underline underline-offset-[3px] outline-none focus-visible:shadow-focus">
                    Otwórz →
                  </Link>
                </div>
                <div className="px-6 py-4">
                  <div className="flex justify-between gap-3 rounded-[6px] bg-[#fff1e8] px-2.5 py-2 text-[13px] text-[#9a3412] shadow-[inset_3px_0_0_#d0682a]">
                    <b className="font-semibold">{session.title}</b>
                    <span className="font-mono text-xs tabular-nums">{timeRange}</span>
                  </div>
                  <p className="kk m-0 mt-2">{`${shortDay(day)} · kategoria Sport`}</p>
                  <p className="m-0 mt-2 text-xs leading-4 text-[#52525b]">W Kalendarzu trening jest tylko do odczytu. Zmiany robisz tutaj.</p>
                </div>
              </section>
            )}

            {rightCards[3] && data.next && target && (
              <section aria-labelledby="nx-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "260ms" }}>
                <div className={HEADER}>
                  <h2 id="nx-t" className="kk m-0 font-normal">
                    :: {sectionNo(3)} · <b>Następny {name}</b>
                  </h2>
                  <span className="kk">{shortDay(data.next.date)}</span>
                </div>
                <div className="flex flex-col gap-1.5 px-6 py-4">
                  <span className="kk">Cel · ostatnia seria</span>
                  <span className="flex items-baseline gap-1 whitespace-nowrap">
                    <b className="text-[26px] leading-[30px] font-semibold tracking-[-.03em] tabular-nums">{target.goal}</b>
                    <small className="font-mono text-xs text-muted-foreground">{target.change}</small>
                  </span>
                  <span className="text-xs leading-4 text-[#52525b]">{firstExercise?.name}</span>
                  <Button asChild variant="outline" size="sm" className="mt-2 w-fit border-black/10 bg-white">
                    <Link href="/sport">Zobacz plan tygodnia</Link>
                  </Button>
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      {dialog && (
        <SportDialog
          title="Duplikuj na inny dzień"
          description="Ćwiczenia i serie trafią do planu wybranego dnia, bez wartości."
          pending={waiting}
          onClose={() => setDialog(false)}
          actions={
            <Button className="px-4" disabled={waiting} onClick={() => void copy()}>
              Duplikuj
            </Button>
          }
        >
          <div className="w-fit">
            <DateField
              value={copyDay}
              onChange={setCopyDay}
              today={today}
              weekStart={profile.weekStart}
              min={today}
              shortcuts={[
                { label: "Dziś", date: today },
                { label: "Jutro", date: addDays(today, 1) },
              ]}
            />
          </div>
        </SportDialog>
      )}
    </div>
  );
}
