"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";

import { HeaderSidebarToggle } from "@/components/shell/header-tools";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { weekdayOf } from "@/features/calendar/view-range";
import { NotificationBell } from "@/features/notifications/inbox";
import { showLimit } from "@/features/plan/limits";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { setExerciseBodyweight } from "./actions";
import { ExerciseChart } from "./exercise-chart";
import { ExerciseDialog } from "./exercise-dialog";
import { calcKind, exerciseReadouts, exerciseRecords, exerciseSessions, inRange, metrics, nextGoal, type ExerciseSession, type Range } from "./exercise-stats";
import { openGymLog } from "./gym-actions";
import { ExerciseIcon } from "./gym-dialogs";
import { exerciseCatalog } from "./library";
import type { ExerciseData } from "./load-sport";
import {
  DEFAULT_REST_S,
  EXERCISE_KINDS,
  effectiveKg,
  formatDuration,
  formatKg,
  formatRest,
  formatSet,
  formatVolume,
  hhmm,
  isBodyweightKind,
  kindOf,
  plPlural,
  setLabels,
  type ExerciseKind,
} from "./model";
import { SAVE_ERROR, BTN } from "./sport-dialog";
import { SportReadouts } from "./sport-readouts";

const DAYS = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];
const CARD = "rounded-[12px] border border-black/[.07] bg-white shadow-xs";
const HEADER = "flex items-center justify-between gap-3 border-b border-black/[.07] px-6 py-4";
const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH = "h-10 border-b border-black/[.07] px-3 text-left text-[13px] font-medium whitespace-nowrap text-[#52525b]";
const RANGES: { value: Range; label: string }[] = [
  { value: "3m", label: "3 mies." },
  { value: "6m", label: "6 mies." },
  { value: "all", label: "Wszystko" },
];
const GROUP =
  "inline-flex overflow-hidden rounded-md border border-input bg-white shadow-xs [&>button]:h-8 [&>button]:cursor-pointer [&>button]:border-0 [&>button]:border-l [&>button]:border-input [&>button]:bg-white [&>button]:px-3 [&>button]:text-[13.5px] [&>button]:text-[#52525b] [&>button]:outline-none [&>button]:first:border-l-0 [&>button]:focus-visible:shadow-focus [&>button[aria-pressed=true]]:bg-black/[.06] [&>button[aria-pressed=true]]:font-medium [&>button[aria-pressed=true]]:text-[#18181b]";
const BADGE = "inline-flex h-[18px] items-center rounded-[4px] bg-[#fbeed6] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#8a5a0f]";

// "72,5 × 5" → "72,5×5", "12 powt." → "12"
const compact = (t: string | null) => (t ?? "—").replace(" × ", "×").replace(/ powt\.$/, "");

export function ExerciseDetail({ data }: { data: ExerciseData }) {
  const router = useRouter();
  const { exercise, today, profile } = data;
  const [range, setRange] = useState<Range>("3m");
  const [metricKey, setMetricKey] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState(false);
  const [starting, setStarting] = useState(false);
  const [dialog, setDialog] = useState(false);
  // A left screen stays in <Activity> with its state, so close the dialog here
  useLayoutEffect(() => () => setDialog(false), []);

  // The bodyweight switch is optimistic: it changes at once and an error reverts it. New server data (another value of
  // the flag) becomes the new state, as in use-gym-store.
  const serverKind = kindOf(exercise);
  const flag = isBodyweightKind(serverKind);
  const [withBodyweight, setWithBodyweight] = useState(flag);
  const savingBodyweight = useRef(false);
  const [serverFlag, setServerFlag] = useState(flag);
  if (serverFlag !== flag) {
    setServerFlag(flag);
    setWithBodyweight(flag);
  }
  const kind: ExerciseKind = withBodyweight === flag ? serverKind : withBodyweight ? "wbw" : "wr";
  // Without a weight in the profile bodyweight has no kilograms: the numbers use reps
  const calculatedKind = calcKind(kind, profile.weightKg);
  const withWeight = calculatedKind === "wr" || calculatedKind === "wbw";

  const sessions = exerciseSessions(data.history, exercise.id, calculatedKind, profile.weightKg);
  const rows = [...sessions].reverse();
  const currentYear = today.slice(0, 4);
  const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const dayText = (d: string) => `${dm(d)}${d.slice(0, 4) === currentYear ? "" : `.${d.slice(0, 4)}`}`;
  const monthText = (d: string) =>
    new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" }).formatToParts(new Date(`${d}T00:00:00Z`)).find((p) => p.type === "month")?.value ?? "";

  // A range without data for this metric falls back to the whole history with a short notice
  const available = metrics(calculatedKind);
  const m = available.find((x) => x.key === metricKey) ?? available[0];
  const pointsFrom = (list: ExerciseSession[]) =>
    list.flatMap((s) => {
      const v = m.value(s);
      return v === null
        ? []
        : [{ id: s.id, label: dm(s.day), date: `${DAYS[weekdayOf(s.day)]} ${dayText(s.day)}`, value: v, detail: s.working.map((x) => compact(formatSet(x, kind))).join(" · ") }];
    });
  let points = pointsFrom(inRange(sessions, today, range));
  let notice: string | null = null;
  if (points.length === 0 && range !== "all") {
    points = pointsFrom(sessions);
    if (points.length > 0) notice = `Brak treningów w ostatnich ${range === "3m" ? "3 miesiącach" : "6 miesiącach"}, więc pokazuję całą historię.`;
  }
  const last = points.at(-1);
  // The difference as shown on the screen: "+0,0" means no change, also in the color
  const rawDifference = last && points.length > 1 ? last.value - points[0].value : null;
  const difference = rawDifference !== null && m.bare(Math.abs(rawDifference)) === m.bare(0) ? 0 : rawDifference;

  const readoutItems = exerciseReadouts(sessions, calculatedKind, kind);
  const records = exerciseRecords(sessions, calculatedKind);
  const target = nextGoal(sessions.at(-1), data.repsText, kind);
  const catalog = exerciseCatalog([exercise]);
  const meta = catalog.find((x) => x.id === exercise.id)!;
  const subtitle = [
    meta.group,
    meta.equipment.toLowerCase(),
    !withWeight && EXERCISE_KINDS[kind].label.toLowerCase() !== meta.equipment.toLowerCase() ? EXERCISE_KINDS[kind].label.toLowerCase() : null,
    `przerwa ${formatRest(meta.restS ?? DEFAULT_REST_S)}`,
    sessions.length ? `${plPlural(sessions.length, "trening", "treningi", "treningów")} od ${monthText(sessions[0].day)}` : "brak treningów",
    data.templateName ? `w szablonie „${data.templateName}”` : null,
    kind === "wbw" && profile.weightKg !== null ? `liczone z masą ciała (${formatKg(profile.weightKg)} kg)` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const historyColumns: { h: string; f: (s: ExerciseSession) => string }[] = withWeight
    ? [
        { h: "Szac. 1RM", f: (s) => (s.rm === null ? "—" : available[0].format(s.rm)) },
        { h: "Objętość", f: (s) => `${formatVolume(s.volume)} kg` },
      ]
    : calculatedKind === "bw"
      ? [
          { h: "Najwięcej powt.", f: (s) => (s.reps === null ? "—" : `${s.reps} powt.`) },
          { h: "Powt. razem", f: (s) => `${s.totalReps} powt.` },
        ]
      : calculatedKind === "dur"
        ? [
            { h: "Najdłużej", f: (s) => (s.longestS === null ? "—" : formatDuration(s.longestS)) },
            { h: "Łączny czas", f: (s) => (s.totalS ? formatDuration(s.totalS) : "—") },
          ]
        : [
            { h: "Dystans", f: (s) => available[1].format(s.totalKm) },
            { h: "Łączny czas", f: (s) => (s.totalS ? formatDuration(s.totalS) : "—") },
          ];
  const setColumns = withWeight ? ["Ciężar", "Powt.", "Objętość"] : calculatedKind === "bw" ? (kind === "wbw" ? ["Dociążenie", "Powt."] : ["Powt."]) : calculatedKind === "dur" ? ["Czas"] : ["Dystans", "Czas"];
  const setCells = (x: ExerciseSession["shown"][number]) => {
    const kg = effectiveKg(x.weight_kg, isBodyweightKind(kind), profile.weightKg);
    const weight = kind === "wbw" ? `${formatKg(x.weight_kg, true)}${x.weight_kg ? " kg" : ""}` : x.weight_kg === null ? "—" : `${formatKg(x.weight_kg)} kg`;
    const reps = String(x.reps ?? "—");
    // A warm-up does not count for the volume of the workout
    if (withWeight) return [weight, reps, x.set_type === "W" || kg === null || x.reps === null ? "—" : `${formatVolume(kg * x.reps)} kg`];
    if (calculatedKind === "bw") return kind === "wbw" ? [weight, reps] : [reps];
    const timeText = x.duration_s === null ? "—" : formatDuration(x.duration_s);
    return calculatedKind === "dur" ? [timeText] : [x.distance_km === null ? "—" : `${formatKg(x.distance_km)} km`, timeText];
  };

  // The numbers of the right column continue the left one (02 chart, 03 history)
  const next = data.next;
  const rightCards = [Boolean(next), sessions.length > 0, withWeight && sessions.length > 0];
  const leftCards = sessions.length > 0 ? 2 : 1;
  const sectionNo = (i: number) => String(2 + leftCards + rightCards.slice(0, i).filter(Boolean).length).padStart(2, "0");

  async function logWorkout(input: Parameters<typeof openGymLog>[0]) {
    if (starting) return;
    setStarting(true);
    const result = await openGymLog(input).catch(() => null);
    if (result?.ok && result.id) {
      router.push(`/sport/trening/${result.id}`);
      return;
    }
    setStarting(false);
    if (!showLimit(result)) toast.error(result && !result.ok ? result.message : SAVE_ERROR);
  }

  async function toggleBodyweight(enabled: boolean) {
    // Further clicks while saving are ignored, so that a revert after an error does not hit a wrong state
    if (savingBodyweight.current) return;
    savingBodyweight.current = true;
    setWithBodyweight(enabled);
    const result = await setExerciseBodyweight(exercise.id, enabled).catch(() => null);
    savingBodyweight.current = false;
    if (result?.ok) {
      router.refresh();
      return;
    }
    setWithBodyweight(!enabled);
    toast.error(SAVE_ERROR);
  }

  return (
    <div data-testid="exercise" className="flex min-w-0 flex-col">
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
          <Link href="/sport/cwiczenia" className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
            Ćwiczenia
          </Link>
          <span aria-hidden="true">/</span>
          <b className="font-medium text-foreground">{exercise.name}</b>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          {(kind === "wr" || kind === "wbw") && (
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-black/10 bg-white px-3 text-sm font-medium shadow-xs hover:bg-[#f6f6f6]">
              <Switch checked={withBodyweight} onCheckedChange={(v) => void toggleBodyweight(v)} aria-label="Z masą ciała" />
              Z masą ciała
            </label>
          )}
          <Button variant="outline" className={BTN} onClick={() => setDialog(true)}>
            Edytuj
          </Button>
        </div>
      </header>

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4 pb-4", ENTRANCE)}>
          <div className="min-w-0">
            <span className="kk inline-flex items-center gap-2">
              <ExerciseIcon name={exercise.name} group={meta.group} className="size-[22px] rounded-[4px] text-[11px]" />
              {`:: 01 · Sport · ćwiczenie · ${meta.group}`}
            </span>
            <h1 className="m-0 mt-1.5 -mb-1 truncate pb-1 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              {exercise.name}
              <span aria-hidden="true" className="text-[#8a8a86]">
                {" "}
                / historia i rekordy
              </span>
            </h1>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{subtitle}</p>
            {meta.note && <p className="m-0 mt-1.5 text-[13px] leading-[18px] wrap-anywhere text-[#52525b]">{`Notatka: ${meta.note}`}</p>}
          </div>
          {sessions.length > 0 && (
            <Button className="px-4" disabled={starting} onClick={() => void logWorkout({ date: today, ...(data.templateId && { templateId: data.templateId }) })}>
              Zapisz trening
            </Button>
          )}
        </div>

        {kind === "wbw" && profile.weightKg === null && (
          <p className="m-0 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
            Żeby liczyć 1RM i objętość z masą ciała, uzupełnij wagę w{" "}
            <Link href="/ustawienia/ogolne" className="font-medium text-[#5c4605] underline underline-offset-2">
              profilu
            </Link>
            . Do tego czasu pokazujemy same powtórzenia.
          </p>
        )}

        {sessions.length > 0 && (
          <div className={ENTRANCE} style={{ animationDelay: "60ms" }}>
            <SportReadouts goals={[]} month={readoutItems} label="Podsumowanie" />
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            {sessions.length === 0 ? (
              <section aria-labelledby="hi-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "120ms" }}>
                <div className={HEADER}>
                  <h2 id="hi-t" className="kk m-0 font-normal">
                    :: 02 · <b>Historia</b>
                  </h2>
                </div>
                <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                  <p className="m-0 text-sm text-[#52525b]">Nie ma jeszcze zapisanego treningu z tym ćwiczeniem. Po pierwszym pojawią się tu wykres, historia i rekordy.</p>
                  <Button className="px-4" disabled={starting} onClick={() => void logWorkout({ date: today, ...(data.templateId && { templateId: data.templateId }) })}>
                    Zapisz trening
                  </Button>
                </div>
              </section>
            ) : (
              <>
                <section aria-labelledby="wy-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "120ms" }}>
                  <div className={HEADER}>
                    <span className="kk whitespace-nowrap">
                      :: 02 · <b>Wykres</b>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <div role="group" aria-label="Miara" className={GROUP}>
                        {available.map((x) => (
                          <button key={x.key} type="button" aria-pressed={x.key === m.key} onClick={() => setMetricKey(x.key)}>
                            {x.label}
                          </button>
                        ))}
                      </div>
                      <div role="group" aria-label="Zakres" className={GROUP}>
                        {RANGES.map((r) => (
                          <button key={r.value} type="button" aria-pressed={r.value === range} onClick={() => setRange(r.value)}>
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {last ? (
                    <>
                      <div className="flex flex-wrap items-baseline gap-3 px-6 pt-5">
                        <h2 id="wy-t" className="kk m-0 mr-1 font-normal">
                          {m.unit}
                        </h2>
                        <span className="flex items-baseline gap-1 whitespace-nowrap">
                          <b data-testid="chart-value" className="text-[36px] leading-10 font-semibold tracking-[-.03em] tabular-nums">
                            {m.bare(last.value)}
                          </b>
                          {m.u && <small className="font-mono text-xs text-muted-foreground">{m.u}</small>}
                        </span>
                        {difference !== null && (
                          <span data-testid="chart-change" className={cn("font-mono text-[13px] tabular-nums", difference > 0 ? "text-[#2f5239]" : "text-[#52525b]")}>
                            {difference === 0 ? `bez zmian od ${points[0].label}` : `${difference > 0 ? "+" : "−"}${m.bare(Math.abs(difference))} od ${points[0].label}`}
                          </span>
                        )}
                      </div>
                      {notice && <p className="m-0 px-6 pt-1 text-xs leading-4 text-muted-foreground">{notice}</p>}
                      <ExerciseChart key={`${m.key}-${range}`} points={points} format={m.format} bare={m.bare} />
                    </>
                  ) : (
                    <div className="px-6 py-14 text-center">
                      <h2 id="wy-t" className="sr-only">
                        Wykres
                      </h2>
                      <p className="m-0 text-sm text-[#52525b]">Za mało danych, żeby narysować wykres tej miary.</p>
                    </div>
                  )}
                </section>

                <section aria-labelledby="hi-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "180ms" }}>
                  <div className={HEADER}>
                    <h2 id="hi-t" className="kk m-0 font-normal">
                      :: 03 · <b>Historia</b> · serie i {withWeight ? "objętość" : "wyniki"}
                    </h2>
                    <span className="kk">{plPlural(rows.length, "trening", "treningi", "treningów")}</span>
                  </div>
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={cn(TH, "pl-6")}>Data</th>
                        <th className={TH}>Serie</th>
                        {historyColumns.map((k) => (
                          <th key={k.h} className={cn(TH, "text-right")}>
                            {k.h}
                          </th>
                        ))}
                        <th className={cn(TH, "w-[44px] pr-4")}>
                          <span className="sr-only">Rozwiń</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(all ? rows : rows.slice(0, 5)).map((s, i) => {
                        const isOpen = expanded[s.id] ?? i === 0;
                        const labels = setLabels(s.shown);
                        return [
                          <tr key={s.id} className="hover:bg-[#fafafa]">
                            <td className="h-10 border-t border-black/[.07] py-0 pr-3 pl-6 whitespace-nowrap">
                              <b className="font-mono text-[12.5px] font-medium">{dm(s.day)}</b> <span className="text-xs text-muted-foreground tabular-nums">{DAYS[weekdayOf(s.day)]}</span>
                            </td>
                            <td className="h-10 border-t border-black/[.07] px-3 py-0 font-mono text-[12.5px] whitespace-nowrap text-[#3f3f46] tabular-nums [word-spacing:4px]">
                              {s.shown.map((x, j) => `${/^\d+$/.test(labels[j]) ? "" : `${labels[j]} `}${compact(formatSet(x, kind))}`).join("  ")}
                            </td>
                            {historyColumns.map((k, j) => (
                              <td key={k.h} className="h-10 border-t border-black/[.07] px-3 py-0 text-right font-mono text-[12.5px] whitespace-nowrap tabular-nums">
                                {j === 0 && s.record && <span className={cn(BADGE, "mr-1.5")}>rekord</span>}
                                {k.f(s)}
                              </td>
                            ))}
                            <td className="h-10 border-t border-black/[.07] py-0 pr-4 text-right">
                              <button
                                type="button"
                                aria-label={`Pokaż serie ${dm(s.day)}`}
                                aria-expanded={isOpen}
                                onClick={() => setExpanded({ ...expanded, [s.id]: !isOpen })}
                                className="inline-grid size-7 cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent text-muted-foreground outline-none hover:bg-black/[.05] hover:text-foreground focus-visible:shadow-focus"
                              >
                                <ChevronDown aria-hidden="true" size={16} className={cn("transition-transform motion-reduce:transition-none", isOpen && "rotate-180")} />
                              </button>
                            </td>
                          </tr>,
                          isOpen && (
                            <tr key={`${s.id}-sets`}>
                              <td colSpan={historyColumns.length + 3} className="bg-[#fcfcfb] pt-0 pr-4 pb-4 pl-6">
                                <div className="flex flex-col gap-2 rounded-[6px] border border-black/[.07] bg-white px-4 py-3">
                                  <table className="w-full border-collapse text-xs">
                                    <thead>
                                      <tr>
                                        {["Seria", ...setColumns].map((n) => (
                                          <th key={n} scope="col" className="h-8 border-b border-black/[.07] pr-3 text-left font-medium text-[#52525b]">
                                            {n}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {s.shown.map((x, j) => (
                                        <tr key={x.id}>
                                          {[labels[j], ...setCells(x)].map((k, c) => (
                                            <td key={c} className="h-8 border-b border-black/[.04] pr-3 font-mono tabular-nums">
                                              {k}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  <p className="m-0 text-xs leading-5 text-muted-foreground">
                                    {s.note ?? "Bez notatki"} ·{" "}
                                    <Link href={`/sport/trening/${s.id}`} className="text-[#2f5239] underline underline-offset-2">
                                      pokaż trening
                                    </Link>
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ),
                        ];
                      })}
                    </tbody>
                  </table>
                  {rows.length > 5 && (
                    <div className="border-t border-black/[.07] px-6 py-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAll(!all);
                          setExpanded({});
                        }}
                      >
                        {all ? "Pokaż mniej" : `Pokaż wszystkie (${rows.length})`}
                      </Button>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          {rightCards.some(Boolean) && (
            <aside className="flex min-w-0 flex-col gap-4">
              {next && (
                <section aria-labelledby="nx-t" className={cn(CARD, "border-[#e3c9b5]", ENTRANCE)} style={{ animationDelay: "100ms" }}>
                  <div className={HEADER}>
                    <h2 id="nx-t" className="kk m-0 font-normal">
                      :: {sectionNo(0)} · <b>Następny trening</b>
                    </h2>
                    <span className="kk text-[#3f7350]">● {data.nextLive ? "trwa" : "zaplanowany"}</span>
                  </div>
                  <div className="px-6 py-4">
                    <b className="block text-[22px] leading-7 font-semibold tracking-[-.02em]">{next.title}</b>
                    <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                      {`${new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${next.date}T00:00:00Z`))} · ${formatClockTime(Math.floor(next.startMin / 60), next.startMin % 60, profile.clock)}`}
                    </span>
                    {target && (
                      <div data-testid="target" className="my-4 flex flex-col gap-1.5 rounded-[6px] border border-black/[.07] border-l-[3px] border-l-[#d0682a] bg-[#fdfaf7] p-4">
                        <span className="kk">Cel na ostatnią serię</span>
                        <b className="text-[28px] leading-8 font-semibold tracking-[-.03em] tabular-nums">{target.goal}</b>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">{`ostatnio ${target.last} · ${target.change}`}</span>
                      </div>
                    )}
                    {next.sessionId ? (
                      <Button asChild size="sm" className={cn("w-full justify-center", !target && "mt-4")}>
                        <Link href={`/sport/trening/${next.sessionId}`}>Zapisz trening</Link>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className={cn("w-full justify-center", !target && "mt-4")}
                        disabled={starting}
                        onClick={() =>
                          void logWorkout({
                            date: next.date,
                            start: hhmm(next.startMin),
                            ...(next.templateId && { templateId: next.templateId, occurrenceDate: next.date }),
                          })
                        }
                      >
                        Zapisz trening
                      </Button>
                    )}
                  </div>
                </section>
              )}

              {rightCards[1] && (
                <section aria-labelledby="pr-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "140ms" }}>
                  <div className={HEADER}>
                    <h2 id="pr-t" className="kk m-0 font-normal">
                      :: {sectionNo(1)} · <b>Rekordy</b>
                    </h2>
                    <span className="kk">najlepsze wyniki</span>
                  </div>
                  {records.length === 0 ? (
                    <p className="m-0 px-6 py-4 text-sm text-[#52525b]">Jeszcze brak.</p>
                  ) : (
                    <ul className="m-0 list-none px-6 pt-1 pb-2">
                      {records.map((r) => (
                        <li key={r.label} className="flex h-[52px] items-center justify-between gap-3 border-t border-black/[.07] first:border-t-0">
                          <span className="min-w-0">
                            <span className="block text-xs leading-4 text-muted-foreground">{r.label}</span>
                            <b className="block font-mono font-medium tabular-nums">{r.value}</b>
                          </span>
                          <span className="flex items-center gap-2 font-mono text-[12.5px] whitespace-nowrap">
                            {r.fresh && <span className={BADGE}>nowy</span>}
                            {dayText(r.day)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {rightCards[2] && (
                <section aria-labelledby="rm-t" className={cn(CARD, ENTRANCE)} style={{ animationDelay: "180ms" }}>
                  <div className={HEADER}>
                    <h2 id="rm-t" className="kk m-0 font-normal">
                      :: {sectionNo(2)} · <b>Jak liczymy 1RM?</b>
                    </h2>
                  </div>
                  <p className="m-0 px-6 py-4 text-[13px] leading-5 text-[#52525b]">
                    Wzór Epleya: ciężar × (1 + powtórzenia / 30), z najlepszej serii treningu. Serie rozgrzewkowe pomijamy.
                    {kind === "wbw" && " Ciężar to waga z profilu plus dociążenie."}
                  </p>
                </section>
              )}
            </aside>
          )}
        </div>
      </div>

      {dialog && (
        <ExerciseDialog
          item={meta}
          used={data.history.some((h) => h.sets.some((s) => s.done))}
          catalog={catalog}
          onSaved={(saved) => {
            setDialog(false);
            toast(`Zapisano „${saved.name}”`);
            router.refresh();
          }}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
  );
}
