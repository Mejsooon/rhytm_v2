"use client";

import { useState, type KeyboardEvent } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { hhmm, parseHour } from "@/features/sport/model";
import { DateField, FERR, FLD, INPUT, SEG, SportDialog, SwitchRow, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { LABEL } from "./area-field";
import { DESCRIPTION, OptionalDate } from "./add-project-dialog";
import { dm, type Priority, type Project, type ProjectsData, type Task, type TaskStatus } from "./model";
import { taskInputSchema } from "./schemas";
import type { TaskInput } from "./task-actions";
import { PRIORITY, STATUSES, TASK_STATUS } from "./tasks-board";

const NO_MILESTONE = "none";
const BAD_TIMES = "Podaj godziny gg:mm, koniec po początku.";

function Choice<T extends string>({ name, options, value, onChange }: { name: string; options: { id: T; label: string; color?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={FLD}>
      <span className={LABEL}>{name}</span>
      <ToggleGroup type="single" variant="outline" spacing={0} aria-label={name} value={value} onValueChange={(v) => v && onChange(v as T)} className="max-w-full flex-wrap">
        {options.map((o) => (
          <ToggleGroupItem key={o.id} value={o.id} className={cn(SEG, "h-[34px] max-w-full gap-[7px]")}>
            {o.color && <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: o.color }} />}
            <span className="truncate">{o.label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

// There may be many milestones with any names: separate buttons wrap evenly, and a very long name ends with "…"
function MilestonePicker({ options, value, onChange }: { options: { id: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className={FLD}>
      <span className={LABEL}>Kamień milowy</span>
      <ToggleGroup type="single" spacing={1.5} aria-label="Kamień milowy" value={value} onValueChange={(v) => v && onChange(v)} className="w-full flex-wrap">
        {options.map((o) => (
          <ToggleGroupItem
            key={o.id}
            value={o.id}
            title={o.label}
            className="h-[30px] max-w-full min-w-0 shrink rounded-[6px] border border-black/10 bg-white px-2.5 text-[13px] font-medium text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.05)] hover:bg-black/[.04] hover:text-[#3f3f46] data-[state=on]:border-[#18181b] data-[state=on]:bg-[#18181b] data-[state=on]:text-white"
          >
            <span className="truncate">{o.label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function TaskDialog({
  project: p,
  task: t,
  data,
  milestoneId,
  onSave,
  onDelete,
  onClose,
}: {
  project: Project;
  // The task from when the dialog opened: the fields come from it, so refreshed data does not change them. null = new
  task: Task | null;
  data: ProjectsData;
  milestoneId: string | null;
  // false = not saved, the reason goes to `onError`
  onSave: (i: TaskInput, onError: (message: string) => void) => Promise<boolean>;
  onDelete: (t: Task) => void;
  onClose: () => void;
}) {
  // Without past and reversed project dates, because then no day could be picked
  const max = p.due !== null && p.due >= data.today && p.due >= (p.start ?? "") ? p.due : undefined;
  const dayAfterTomorrow = addDays(data.today, 2);

  const [name, setName] = useState(t?.title ?? "");
  const [milestone, setMilestone] = useState(t ? t.milestoneId : milestoneId);
  const [status, setStatus] = useState<TaskStatus>(t?.status ?? "todo");
  const [priority, setPriority] = useState<Priority>(t?.priority ?? "mid");
  const [due, setDue] = useState(t?.due ?? null);
  const [note, setNote] = useState(t?.note ?? "");
  const [withBlock, setWithBlock] = useState(Boolean(t?.block));
  const [day, setDay] = useState<IsoDate>(t?.block?.date ?? (max && max < dayAfterTomorrow ? max : dayAfterTomorrow));
  const [startTime, setStartTime] = useState(hhmm(t?.block?.startMin ?? 1080));
  const [endTime, setEndTime] = useState(hhmm(t?.block?.endMin ?? 1200));
  // A new task is added in two steps; only the step on the screen is checked
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();

  const title = name.trim();
  const startMin = parseHour(startTime);
  const block = withBlock ? { date: day, startMin: startMin ?? -1, endMin: endTime.trim() === "24:00" ? 1440 : (parseHour(endTime) ?? -1) } : null;
  const validBlock = taskInputSchema.shape.block.safeParse(block);
  const touched = block !== null && !(t?.block && block.date === t.block.date && block.startMin === t.block.startMin && block.endMin === t.block.endMin);
  // "Now" is from when the page loaded; the server checks the exact one
  const past = touched && startMin !== null && (block.date < data.today || (block.date === data.today && startMin <= data.nowMin));
  const reason = validBlock.error?.issues[0]?.message;
  const blockError = past
    ? `Blok w przeszłości: teraz jest ${dm(data.today)}, ${hhmm(data.nowMin)}.`
    : reason === BAD_TIMES && max
      ? `Podaj dzień do ${formatDatePl(max)} i godziny gg:mm, koniec po początku.`
      : reason;
  const badBlock = tried && blockError !== undefined;

  async function save() {
    if (pending) return;
    setTried(true);
    if (!title) return document.getElementById("task-name")?.focus();
    if (blockError !== undefined) return document.getElementById("task-from")?.focus();
    setError("");
    const result = await send(async () => ({ ok: await onSave({ title, milestoneId: milestone, status, priority, due, note, block }, setError) }));
    if (result?.ok) onClose();
  }

  function next() {
    setTried(!title);
    if (!title) return document.getElementById("task-name")?.focus();
    setStep(2);
  }

  const milestoneOptions = [...p.milestones.map((m) => ({ id: m.id, label: m.name })), { id: NO_MILESTONE, label: "Bez kamienia" }];

  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (!t && step === 1) next();
    else void save();
  };
  const what = (
    <>
          <div className={FLD}>
            <label htmlFor="task-name" className={LABEL}>
              Nazwa
            </label>
            <Input
              id="task-name"
            data-step-focus=""
              aria-label="Nazwa zadania"
              autoComplete="off"
              maxLength={200}
              placeholder="np. Ustawienia i kosz"
              value={name}
              aria-invalid={tried && !title}
              aria-describedby={tried && !title ? "task-name-error" : undefined}
              onChange={(e) => setName(e.target.value)}
              className={cn(INPUT, "font-sans")}
            />
            {tried && !title && (
              <span id="task-name-error" role="alert" className={FERR}>
                Wpisz nazwę zadania.
              </span>
            )}
          </div>

          {p.milestones.length > 0 && <MilestonePicker options={milestoneOptions} value={milestone ?? NO_MILESTONE} onChange={(v) => setMilestone(v === NO_MILESTONE ? null : v)} />}
          <Choice name="Priorytet" options={(Object.keys(PRIORITY) as Priority[]).map((id) => ({ id, ...PRIORITY[id] }))} value={priority} onChange={setPriority} />
          <div className={FLD}>
            <label htmlFor="task-note" className={LABEL}>
              Notatka
            </label>
            <Textarea id="task-note" maxLength={5000} placeholder="Co trzeba zrobić, linki, ustalenia" value={note} onChange={(e) => setNote(e.target.value)} className={cn(DESCRIPTION, "min-h-[72px]")} />
          </div>
    </>
  );
  const when = (
    <>
          <Choice name="Status" options={STATUSES.map((id) => ({ id, ...TASK_STATUS[id] }))} value={status} onChange={setStatus} />
          <OptionalDate name="Termin" label="Termin zadania" hint="opcjonalnie" value={due} onChange={setDue} min={p.start ?? undefined} max={max} keep={t?.due} data={data} />
          <SwitchRow label="Zaplanuj blok w Kalendarzu" hint={`Liczy się do czasu projektu (plan ${p.planHours} h w tygodniu)`} checked={withBlock} onChange={setWithBlock} />
          {withBlock && (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
                <div className={FLD}>
                  <span className={LABEL}>Dzień</span>
                  <DateField
                    full
                    label="Dzień bloku"
                    value={day}
                    onChange={setDay}
                    today={data.today}
                    weekStart={data.weekStart}
                    min={data.today}
                    max={max}
                    shortcuts={[]}
                    invalid={badBlock}
                    describedBy={badBlock ? "task-block-error" : undefined}
                    className="w-full"
                  />
                </div>
                {(
                  [
                    ["task-from", "Od", "Początek bloku", startTime, setStartTime],
                    ["task-to", "Do", "Koniec bloku", endTime, setEndTime],
                  ] as const
                ).map(([id, ariaLabel, label, value, onChange]) => (
                  <div key={id} className={FLD}>
                    <label htmlFor={id} className={LABEL}>
                      {ariaLabel}
                    </label>
                    <Input
                      id={id}
                      aria-label={label}
                      autoComplete="off"
                      maxLength={5}
                      placeholder="gg:mm"
                      value={value}
                      aria-invalid={badBlock}
                      aria-describedby={badBlock ? "task-block-error" : undefined}
                      onChange={(e) => onChange(e.target.value)}
                      className={cn(INPUT, "font-sans")}
                    />
                  </div>
                ))}
              </div>
              {badBlock && (
                <span id="task-block-error" role="alert" className={FERR}>
                  {blockError}
                </span>
              )}
            </div>
          )}
    </>
  );

  if (!t)
    return (
      <StepDialog
        kick="nowe zadanie"
        step={step}
        of={2}
        title={step === 1 ? "Co jest do zrobienia?" : "Na kiedy?"}
        crumbs={step === 2 ? [title] : []}
        error={error || undefined}
        pending={pending}
        onStep={(n) => {
          setTried(false);
          setError("");
          setStep(n);
        }}
        onClose={onClose}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step === 1 ? next() : void save())}>
            {step === 1 ? "Dalej" : "Dodaj zadanie"}
          </Button>
        }
      >
        <div role="presentation" className="flex flex-col gap-3.5" onKeyDown={enter}>
          {step === 1 ? what : when}
        </div>
      </StepDialog>
    );

  return (
    <SportDialog
      title="Zadanie"
      description={`${p.title} · ${p.milestones.find((m) => m.id === t.milestoneId)?.name ?? "bez kamienia"}`}
      pending={pending}
      onClose={onClose}
      info={
        <>
          {error && (
            <p role="alert" className={cn(FERR, "w-full")}>
              {error}
            </p>
          )}
          <Button variant="ghost" disabled={pending} className="mr-auto px-4 font-normal text-[#b42318] hover:bg-[#fdecec] hover:text-[#b42318]" onClick={() => onDelete(t)}>
            Usuń zadanie
          </Button>
        </>
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          Zapisz
        </Button>
      }
    >
      <div role="presentation" className="flex flex-none flex-col gap-2" onKeyDown={enter}>
        <div className={FLD}>
          <label htmlFor="task-name" className={LABEL}>
            Nazwa
          </label>
          <Input
            id="task-name"
            aria-label="Nazwa zadania"
            autoComplete="off"
            maxLength={200}
            placeholder="np. Ustawienia i kosz"
            value={name}
            aria-invalid={tried && !title}
            aria-describedby={tried && !title ? "task-name-error" : undefined}
            onChange={(e) => setName(e.target.value)}
            className={cn(INPUT, "font-sans")}
          />
          {tried && !title && (
            <span id="task-name-error" role="alert" className={FERR}>
              Wpisz nazwę zadania.
            </span>
          )}
        </div>

        {p.milestones.length > 0 && <MilestonePicker options={milestoneOptions} value={milestone ?? NO_MILESTONE} onChange={(v) => setMilestone(v === NO_MILESTONE ? null : v)} />}
        <Choice name="Status" options={STATUSES.map((id) => ({ id, ...TASK_STATUS[id] }))} value={status} onChange={setStatus} />
        <Choice name="Priorytet" options={(Object.keys(PRIORITY) as Priority[]).map((id) => ({ id, ...PRIORITY[id] }))} value={priority} onChange={setPriority} />
        <OptionalDate name="Termin" label="Termin zadania" hint="opcjonalnie" value={due} onChange={setDue} min={p.start ?? undefined} max={max} keep={t?.due} data={data} />

        <SwitchRow label="Zaplanuj blok w Kalendarzu" hint={`Liczy się do czasu projektu (plan ${p.planHours} h w tygodniu)`} checked={withBlock} onChange={setWithBlock} />
        {withBlock && (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
              <div className={FLD}>
                <span className={LABEL}>Dzień</span>
                <DateField
                  full
                  label="Dzień bloku"
                  value={day}
                  onChange={setDay}
                  today={data.today}
                  weekStart={data.weekStart}
                  min={data.today}
                  max={max}
                  shortcuts={[]}
                  invalid={badBlock}
                  describedBy={badBlock ? "task-block-error" : undefined}
                  className="w-full"
                />
              </div>
              {(
                [
                  ["task-from", "Od", "Początek bloku", startTime, setStartTime],
                  ["task-to", "Do", "Koniec bloku", endTime, setEndTime],
                ] as const
              ).map(([id, ariaLabel, label, value, onChange]) => (
                <div key={id} className={FLD}>
                  <label htmlFor={id} className={LABEL}>
                    {ariaLabel}
                  </label>
                  <Input
                    id={id}
                    aria-label={label}
                    autoComplete="off"
                    maxLength={5}
                    placeholder="gg:mm"
                    value={value}
                    aria-invalid={badBlock}
                    aria-describedby={badBlock ? "task-block-error" : undefined}
                    onChange={(e) => onChange(e.target.value)}
                    className={cn(INPUT, "font-sans")}
                  />
                </div>
              ))}
            </div>
            {badBlock && (
              <span id="task-block-error" role="alert" className={FERR}>
                {blockError}
              </span>
            )}
          </div>
        )}

        <div className={FLD}>
          <label htmlFor="task-note" className={LABEL}>
            Notatka
          </label>
          <Textarea id="task-note" maxLength={5000} placeholder="Co trzeba zrobić, linki, ustalenia" value={note} onChange={(e) => setNote(e.target.value)} className={cn(DESCRIPTION, "min-h-[72px]")} />
        </div>
      </div>
    </SportDialog>
  );
}
