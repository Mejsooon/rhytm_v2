"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LINK } from "@/features/learn/courses-side";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, INPUT, SEG, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { AreaField, focusUnsavedArea, NEW_AREA_ID, LABEL } from "./area-field";
import { NO_ROOM, seriesLabel } from "./blocks-model";
import { axisPct, dm, daysBetween, timelineAxis, timelineMonths, type ProjectsData } from "./model";
import { addProject, undoProject } from "./project-actions";
import { milestoneStarts, type ProjectInput } from "./project-change";
import { repoOk, BAD_REPO } from "./schemas";
import { HoursStepper, SeriesForm, useSeries } from "./series-form";

export const DESCRIPTION = "max-h-60 resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5";
const milestonesLabel = (n: number) => plPlural(n, "kamień", "kamienie", "kamieni");

export function OptionalDate({
  name,
  label,
  hint,
  value,
  onChange,
  min,
  max,
  keep,
  error,
  data,
}: {
  name: string;
  label: string;
  hint?: string;
  value: IsoDate | null;
  onChange: (d: IsoDate | null) => void;
  min?: IsoDate;
  max?: IsoDate;
  // A saved date from before `min`: it can be picked again after "Wyczyść"
  keep?: IsoDate | null;
  error?: string | false;
  data: ProjectsData;
}) {
  const id = `pj-${name.toLowerCase()}-error`;
  return (
    <div className={FLD}>
      <span className="flex items-baseline justify-between gap-2">
        <span className={LABEL}>
          {name}
          {hint && value === null && <span className="text-[#18181b]">{` ${hint}`}</span>}
        </span>
        {value !== null && (
          <button type="button" aria-label={`Wyczyść ${name.toLowerCase()}`} className={cn(LINK, "text-xs leading-4")} onClick={() => onChange(null)}>
            Wyczyść
          </button>
        )}
      </span>
      <DateField
        full
        label={label}
        value={value}
        onChange={onChange}
        today={data.today}
        weekStart={data.weekStart}
        min={min}
        max={max}
        keep={keep}
        shortcuts={[]}
        invalid={Boolean(error)}
        describedBy={error ? id : undefined}
        className="w-full"
      />
      {error && (
        <span id={id} role="alert" className={FERR}>
          {error}
        </span>
      )}
    </div>
  );
}

export function AddProjectDialog({
  data,
  areaId,
  onClose,
  onSaved,
}: {
  data: ProjectsData;
  areaId: string | null;
  onClose: () => void;
  onSaved: (p: ProjectInput) => void;
}) {
  const [name, setName] = useState("");
  const [area, setArea] = useState(
    () => (data.areas.find((a) => a.id === (areaId ?? data.lastAreaId)) ?? data.areas.find((a) => a.name === "Własne") ?? data.areas[0])?.id ?? "",
  );
  const [addingArea, setAddingArea] = useState(false);
  const [state, setState] = useState<"plan" | "wip">("plan");
  const [start, setStart] = useState<IsoDate | null>(data.today);
  const [due, setDue] = useState<IsoDate | null>(null);
  const [repo, setRepo] = useState("");
  const [description, setDescription] = useState("");
  const [milestones, setMilestones] = useState<{ key: number; name: string; to: IsoDate | null }[]>([{ key: 0, name: "", to: null }]);
  const series = useSeries({ saved: null, enabled: false, planHours: 3, today: data.today });
  // Empty fields turn red only after an attempt to go on, and only the step on the screen is checked
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const title = name.trim();
  const rows = milestones.map((m) => ({
    ...m,
    name: m.name.trim(),
    problem:
      m.name.trim() === "" && m.to === null
        ? null
        : m.name.trim() === ""
          ? ("name" as const)
          : m.to === null
            ? ("missing" as const)
            : (start !== null && m.to < start) || (due !== null && m.to > due)
              ? ("range" as const)
              : null,
  }));
  const valid = rows.flatMap((m) => (m.name !== "" && m.to !== null && m.problem === null ? [{ key: m.key, name: m.name, to: m.to }] : []));
  const errors = {
    name: title === "",
    dates: start !== null && due !== null && due < start,
    repo: repo.trim() !== "" && !repoOk(repo.trim()),
    milestones: rows.some((m) => m.problem),
    ...series.errors,
  };
  const invalid = (field: keyof typeof errors) => tried && errors[field];
  const milestoneError = rows.some((m) => m.problem === "name")
    ? "Każdy kamień z datą potrzebuje nazwy."
    : rows.some((m) => m.problem === "missing")
      ? "Wybierz datę każdego kamienia."
      : "Kamienie muszą mieścić się między startem a terminem.";

  function toggleAddingArea(v: boolean) {
    setAddingArea(v);
    if (!v) document.getElementById(NEW_AREA_ID)?.focus();
  }
  const changeMilestone = (key: number, changes: { name?: string; to?: IsoDate }) => setMilestones((l) => l.map((m) => (m.key === key ? { ...m, ...changes } : m)));

  // The first field of the step that is wrong, focused; true = the step is ready
  function check(n: number): boolean {
    if (n === 1) {
      if (focusUnsavedArea()) return false;
      if (errors.name) return void document.getElementById("pj-name")?.focus(), false;
    }
    if (n === 2) {
      if (errors.dates) return void document.querySelector<HTMLElement>('[aria-label^="Termin projektu"]')?.focus(), false;
      const index = rows.findIndex((m) => m.problem);
      if (index >= 0) return void document.querySelector<HTMLElement>(`[aria-label^="Kamień ${index + 1} — ${rows[index].problem === "name" ? "nazwa" : "data: "}"]`)?.focus(), false;
    }
    if (n === 3) {
      if (errors.days || errors.time) return series.focusError(), false;
      if (errors.repo) return void document.getElementById("pj-repo")?.focus(), false;
    }
    return true;
  }

  function next() {
    const ready = check(step);
    setTried(!ready);
    if (!ready) return;
    // An empty new-area field (it did not hold the step) closes with it
    setAddingArea(false);
    setStep(step + 1);
  }

  async function save() {
    setTried(true);
    if (!check(3)) return;
    setError("");
    const values: ProjectInput = {
      title,
      areaId: area,
      status: state,
      start,
      due,
      repo: repo.trim(),
      description: description.trim(),
      planHours: series.hours,
      series: series.value,
      milestones: milestoneStarts(valid, start).map((m) => ({ id: null, ...m })),
    };
    const result = await send(() => addProject(values));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { undo, notice } = "undo" in result ? result : {};
    const blocks = notice ? NO_ROOM : values.series ? ` · bloki: ${seriesLabel(values.series)}${state === "plan" ? ", od startu" : ""}` : "";
    undoToast(`Dodano „${title}”${valid.length > 0 ? ` · ${milestonesLabel(valid.length)}` : ""}${blocks}`, undo === undefined ? undefined : () => undoProject(undo));
    onSaved(values);
    onClose();
  }

  const axis = timelineAxis(data.today);
  const bar = start !== null && due !== null && due >= start ? { start, due, left: Math.min(99, axisPct(axis, start)) } : null;

  const datesText = `${start ? dm(start) : "bez startu"}${due ? `–${dm(due)}` : ", bez terminu"}`;
  const fields = [
    <>
          <div className={FLD}>
            <label htmlFor="pj-name" className={LABEL}>
              Nazwa
            </label>
            <Input
              id="pj-name"
              data-step-focus=""
              aria-label="Nazwa projektu"
              autoComplete="off"
              maxLength={120}
              placeholder="np. Projekt z sieci komputerowych"
              value={name}
              aria-invalid={invalid("name")}
              aria-describedby={invalid("name") ? "pj-name-error" : undefined}
              onChange={(e) => setName(e.target.value)}
              className={cn(INPUT, "font-sans")}
            />
            {invalid("name") && (
              <span id="pj-name-error" role="alert" className={FERR}>
                Podaj nazwę projektu.
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 items-start gap-4">
            <AreaField areas={data.areas} value={area} onChange={setArea} adding={addingArea} onAdding={toggleAddingArea} />
            <div className={FLD}>
              <span className={LABEL}>Stan</span>
              <ToggleGroup type="single" variant="outline" aria-label="Stan projektu" value={state} onValueChange={(v) => v && setState(v as "plan" | "wip")}>
                <ToggleGroupItem value="plan" className={SEG}>
                  Planowany
                </ToggleGroupItem>
                <ToggleGroupItem value="wip" className={SEG}>
                  W toku
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>

          <div className={FLD}>
            <label htmlFor="pj-description" className={LABEL}>
              Opis
            </label>
            <Textarea
              id="pj-description"
              aria-label="Opis projektu"
              rows={2}
              maxLength={2000}
              placeholder="Jednym zdaniem: co ma powstać?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={cn(DESCRIPTION, "min-h-[58px]")}
            />
          </div>
    </>,
    <>
          <div className="grid grid-cols-2 items-start gap-4">
            <OptionalDate name="Start" label="Start projektu" value={start} onChange={setStart} data={data} />
            <OptionalDate
              name="Termin"
              label="Termin projektu"
              hint="opcjonalnie"
              value={due}
              onChange={setDue}
              min={data.today}
              error={invalid("dates") && "Termin nie może być przed startem."}
              data={data}
            />
          </div>

          <div className={FLD}>
            <span className={LABEL}>{`Kamienie milowe · ${valid.length}`}</span>
            {rows.length > 0 && (
              <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                {milestones.map((m, i) => {
                  const { problem } = rows[i];
                  return (
                    <li key={m.key} className="grid grid-cols-[24px_minmax(0,1fr)_132px_32px] items-center gap-2">
                      <span aria-hidden="true" className="grid size-6 place-items-center rounded border border-black/[.07] text-xs text-muted-foreground tabular-nums">
                        {i + 1}
                      </span>
                      <Input
                        aria-label={`Kamień ${i + 1} — nazwa`}
                        // A row from "Dodaj kamień" waits for its name; the first one is there since the dialog opened
                        autoFocus={m.key > 0}
                        autoComplete="off"
                        maxLength={80}
                        placeholder="Nazwa kamienia"
                        value={m.name}
                        aria-invalid={tried && problem === "name"}
                        aria-describedby={tried && problem ? "pj-milestones-error" : undefined}
                        onChange={(e) => changeMilestone(m.key, { name: e.target.value })}
                        className={cn(INPUT, "font-sans")}
                      />
                      <DateField
                        full
                        label={`Kamień ${i + 1} — data`}
                        value={m.to}
                        onChange={(to) => changeMilestone(m.key, { to })}
                        today={data.today}
                        weekStart={data.weekStart}
                        shortcuts={[]}
                        invalid={tried && (problem === "missing" || problem === "range")}
                        describedBy={tried && problem ? "pj-milestones-error" : undefined}
                      />
                      <Button variant="ghost" size="icon-sm" aria-label={`Usuń kamień ${i + 1}`} className="size-8 rounded-md" onClick={() => setMilestones(milestones.filter((x) => x.key !== m.key))}>
                        <X aria-hidden="true" className="size-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ol>
            )}
            {invalid("milestones") && (
              <span id="pj-milestones-error" role="alert" className={FERR}>
                {milestoneError}
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              className="self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
              onClick={() => setMilestones([...milestones, { key: Math.max(0, ...milestones.map((m) => m.key)) + 1, name: "", to: null }])}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Dodaj kamień
            </Button>
          </div>

          <div className={FLD}>
            <span className={LABEL}>Podgląd na osi czasu</span>
            <div className="flex flex-col gap-1.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5">
              <div aria-hidden="true" className="relative h-3.5">
                {timelineMonths(data.today).map((m) => (
                  <span
                    key={m.label}
                    className="absolute top-0 border-l border-black/[.12] pl-1 font-mono text-xs leading-[14px] tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase"
                    style={{ left: `${m.left}%` }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>
              <div aria-hidden="true" className="relative h-[22px] overflow-hidden">
                <span className="absolute inset-y-0 z-3 w-0 border-l border-dashed border-[#18181b]" style={{ left: `${axisPct(axis, data.today, data.nowMin / 1440)}%` }} />
                {bar && (
                  <>
                    <span
                      className={cn(
                        "absolute top-1/2 -mt-1.5 h-3 rounded-full",
                        state === "plan" ? "bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.09)_0_4px,rgba(0,0,0,.035)_4px_8px)]" : "bg-[#d5e4d9]",
                      )}
                      style={{ left: `${bar.left}%`, width: `${Math.max(1, axisPct(axis, bar.due, 1) - bar.left)}%` }}
                    />
                    {valid
                      .filter((m) => m.to >= axis.from && m.to <= axis.to)
                      .map((m) => (
                        <span
                          key={m.key}
                          className="absolute top-1/2 z-1 -mt-1 -ml-1 size-2 rounded-[2px] border-[1.5px] border-[#71717a] bg-white"
                          style={{ left: `${axisPct(axis, m.to, 0.5)}%` }}
                        />
                      ))}
                  </>
                )}
              </div>
              <span className="font-mono text-xs leading-5 break-words text-muted-foreground">
                {bar
                  ? `${title || "Nowy projekt"} · ${dm(bar.start)} → ${dm(bar.due)} · ${plPlural(daysBetween(bar.start, bar.due) + 1, "dzień", "dni", "dni")}${valid.length > 0 ? ` · ${milestonesLabel(valid.length)}` : ""}`
                  : "Wpisz start i termin, żeby zobaczyć pasek na osi czasu."}
              </span>
            </div>
          </div>
    </>,
    <>
          <div className={FLD}>
            <span className={LABEL}>Plan czasu</span>
            <div className="flex items-center gap-3 rounded-[8px] border border-black/[.07] pr-2 [&>label]:w-auto [&>label]:flex-1 [&>label]:border-0 [&>span]:self-center">
              <SwitchRow
                label="Zaplanuj bloki w Kalendarzu"
                hint={series.on ? "Blok cykliczny przypięty do projektu" : `Bez stałych bloków. Plan ${series.hours} h zostaje, bloki dodasz ręcznie.`}
                checked={series.on}
                onChange={series.toggle}
              />
              <HoursStepper series={series} />
            </div>
            {series.on && <SeriesForm series={series} tried={tried} active={state === "wip"} start={start} due={due} data={data} />}
          </div>

          <div className={FLD}>
            <label htmlFor="pj-repo" className={LABEL}>
              Repozytorium<span className="text-[#18181b]"> opcjonalnie</span>
            </label>
            <Input
              id="pj-repo"
              aria-label="Repozytorium"
              autoComplete="off"
              maxLength={500}
              placeholder="nazwa, właściciel/nazwa albo adres"
              value={repo}
              aria-invalid={invalid("repo")}
              aria-describedby={invalid("repo") ? "pj-repo-error" : undefined}
              onChange={(e) => setRepo(e.target.value)}
              className={INPUT}
            />
            {invalid("repo") && (
              <span id="pj-repo-error" role="alert" className={FERR}>
                {BAD_REPO}
              </span>
            )}
          </div>
    </>,
  ];

  return (
    <StepDialog
      kick="nowy projekt"
      step={step}
      of={3}
      title={["Co to za projekt?", "Od kiedy do kiedy?", "Ile czasu w tygodniu?"][step - 1]}
      crumbs={[title, datesText].slice(0, step - 1)}
      error={error || undefined}
      pending={pending}
      onStep={(n) => {
        setAddingArea(false);
        setTried(false);
        setError("");
        setStep(n);
      }}
      onClose={() => {
        // Only on the step where the new-area field is on screen
        if (step === 1 && addingArea) return toggleAddingArea(false);
        onClose();
      }}
      actions={
        <Button className="px-4" disabled={pending} onClick={() => (step < 3 ? next() : void save())}>
          {step < 3 ? "Dalej" : "Dodaj projekt"}
        </Button>
      }
    >
      <div
        role="presentation"
        className="flex flex-col gap-3.5"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
          e.preventDefault();
          if (step < 3) next();
          else void save();
        }}
      >
        {fields[step - 1]}
      </div>
    </StepDialog>
  );
}
