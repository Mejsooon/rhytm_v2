"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

import { KpiRow, type Kpi } from "@/components/kpi-row";
import { HEADING_BUTTON, HeadingPanel, PageHeading } from "@/components/page-heading";
import { SectionCard } from "@/components/section-card";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { addDays } from "@/features/calendar/view-range";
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
import { askSport } from "./link-request";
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
import { shortDay } from "./week-model";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-9 border-b border-black/[.07] px-3 text-left font-mono text-xs font-normal tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase";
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
  const [, mm, dd] = day.split("-");
  const minutesOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const clock = (iso: string) => formatClockTime(Math.floor(minutesOf(iso) / 60), minutesOf(iso) % 60, profile.clock);
  const durationMin = session.end_local ? Math.round((Date.parse(`${session.end_local}Z`) - Date.parse(`${session.start_local}Z`)) / 60000) : null;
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
  const dropSets = doneSets.filter((s) => s.set_type === "D").length;

  const total = volumeOf(doneSets);
  const difference = total - previousVolume;
  const percent = previousVolume > 0 ? Math.round((difference / previousVolume) * 100) : 0;
  const kcal = session.kcal ?? metKcal(gymMet(session.difficulty), durationMin === null ? null : durationMin * 60, profile.weightKg);
  const kpis: Kpi[] = [
    {
      name: "Czas treningu",
      value: durationMin === null ? "—" : formatMinutes(durationMin),
      text: [
        session.end_local ? `od ${clock(session.start_local)} do ${clock(session.end_local)}` : `start ${clock(session.start_local)}`,
        kcal !== null ? `≈ ${kcal} kcal` : durationMin === null ? "uzupełnij czas" : "bez kcal",
      ].filter(Boolean).join(", "),
    },
    {
      name: "Objętość treningu",
      value: `${formatVolume(total)} kg`,
      // A previous one without volume (only sets without a weight) gives no comparison
      text: !previous ? "pierwszy taki trening" : previousVolume > 0 ? `poprzedni ${name} ${formatVolume(previousVolume)} kg` : `poprzedni ${name} bez ciężarów`,
      ...(previous &&
        previousVolume > 0 && {
          tri: {
            dir: percent > 0 ? ("up" as const) : percent < 0 ? ("dn" as const) : ("eq" as const),
            h: percent > 0 ? `+${percent}% więcej niż poprzedni ${name}` : percent < 0 ? `${-percent}% mniej niż poprzedni ${name}` : `Tyle samo co poprzedni ${name}`,
            d: `Poprzedni ${name}: ${formatVolume(previousVolume)} kg, ten trening: ${formatVolume(total)} kg.`,
          },
        }),
    },
    { name: "Nowe rekordy", value: String(records.length), text: records.length > 0 ? records.map((c) => c.name).join(", ") : "tym razem bez rekordu" },
    {
      name: "Trudność",
      value: session.difficulty === null ? "—" : `${session.difficulty} z 10`,
      text: session.difficulty === null ? "bez oceny" : difficultyText(session.difficulty),
    },
  ];

  // Target from the last set of the first template exercise; without data there is no target
  const firstItem = data.templateItems[0];
  const firstExercise = firstItem ? data.exercises.find((e) => e.id === firstItem.exercise_id) : undefined;
  const target =
    data.next && firstItem && firstExercise
      ? nextGoal(exerciseSessions(data.history, firstItem.exercise_id, kindOf(firstExercise), profile.weightKg).at(-1), firstItem.reps_text, kindOf(firstExercise))
      : null;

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
                <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:bg-[#fdecec] focus:text-[#b42318]")} onSelect={() => {
                  askSport(`usun:s:${session.id}`);
                  router.push(`${backHref}&usun=s:${session.id}`);
                }}>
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
        <PageHeading label={`01 · Sport · podsumowanie · ${shortDay(day)}`} title={session.title} after="zakończony" spaceBelow>
          <HeadingPanel
            label="Rekordy"
            count={records.length}
            emptyReason={records.length ? undefined : "W tym treningu nie ma nowych rekordów"}
            title={
              <>
                <b>Rekordy</b> · ten trening
              </>
            }
            ask={{ detail: records.map((c) => `${c.name} ${c.description}`).join(", ") }}
            className="w-[400px]"
          >
            <ul className="m-0 list-none px-5 pt-1 pb-2">
              {records.map((c) => (
                <li key={c.id} className="flex h-[52px] items-center justify-between gap-3 border-t border-black/[.07] first:border-t-0">
                  <span className="min-w-0">
                    <b className="block truncate font-medium">{c.name}</b>
                    <small className="block truncate font-mono text-xs leading-4 text-muted-foreground">{c.description}</small>
                  </span>
                  <span className="font-mono text-[12.5px] whitespace-nowrap text-[#2f5239]">{c.gain}</span>
                </li>
              ))}
            </ul>
          </HeadingPanel>
          <HeadingPanel
            label={`Następny ${name}`}
            emptyReason={data.next ? undefined : session.template_id ? "Brak w planie na najbliższe 14 dni" : "Działa tylko dla treningów z szablonu"}
            title={
              <>
                <b>Następny {name}</b>
                {data.next && ` · ${shortDay(data.next.date)}`}
              </>
            }
            ask={{ detail: data.next ? shortDay(data.next.date) : "" }}
            className="w-[400px]"
          >
            <div className="flex flex-col gap-1.5 px-5 pt-4 pb-5">
              {target && (
                <>
                  <span className="kk-12">Cel · ostatnia seria</span>
                  <span className="flex items-baseline gap-1 whitespace-nowrap">
                    <b className="text-[26px] leading-[30px] font-semibold tracking-[-.03em] tabular-nums">{target.goal}</b>
                    <small className="font-mono text-xs text-muted-foreground">{target.change}</small>
                  </span>
                  <span className="text-[13px] leading-[18px] text-[#52525b]">{firstExercise?.name}</span>
                </>
              )}
              <Button asChild variant="outline" size="sm" className="mt-2 w-fit border-black/10 bg-white text-[13.5px]">
                <Link href="/sport">Zobacz plan tygodnia</Link>
              </Button>
            </div>
          </HeadingPanel>
          {session.show_in_calendar && (
            <Button asChild variant="outline" className={HEADING_BUTTON} title="W Kalendarzu trening jest tylko do odczytu, zmiany robisz tutaj">
              <Link href={`/kalendarz?widok=dzien&data=${day}`}>W Kalendarzu</Link>
            </Button>
          )}
        </PageHeading>

        <div className={ENTRANCE} style={{ animationDelay: "60ms" }}>
          <KpiRow label="Odczyt treningu" items={kpis} />
        </div>

        <SectionCard
          num="02"
          name="Ćwiczenia"
          meta={`${plPlural(exercises.length, "ćwiczenie", "ćwiczenia", "ćwiczeń")} · ${plPlural(doneSets.length, "seria", "serie", "serii")}`}
          side={
            <span className="kk-12 inline-flex gap-3">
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
          }
          className={ENTRANCE}
          style={{ animationDelay: "120ms" }}
        >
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
                            {c.record && <span className="inline-flex h-[18px] items-center rounded-[4px] bg-[#e8f1ea] px-1.5 font-mono text-xs tracking-[.04em] text-[#2f5239]">rekord</span>}
                          </span>
                          {c.plan && <small className="font-mono text-xs leading-4 whitespace-nowrap text-muted-foreground">{c.plan}</small>}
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
                            <small className="text-xs text-muted-foreground">{label}</small>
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
          {session.note && (
            <div className="flex items-baseline gap-4 border-t border-black/[.07] px-6 py-4">
              <span className="kk-12">Notatka</span>
              <p className="m-0 min-w-0 text-sm leading-5 wrap-anywhere">{session.note}</p>
            </div>
          )}
        </SectionCard>

        {bars.length > 0 && (
          <SectionCard
            num="03"
            name="Objętość wg ćwiczenia"
            meta="kg"
            side={
              <span className="kk-12 inline-flex gap-3">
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
            }
            className={ENTRANCE}
            style={{ animationDelay: "160ms" }}
          >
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
          </SectionCard>
        )}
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
