"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, viewRange } from "@/features/calendar/view-range";
import { LABEL } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, INPUT, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { DESCRIPTION, OptionalDate } from "./add-project-dialog";
import { AreaField, focusUnsavedArea, NEW_AREA_ID } from "./area-field";
import { NO_ROOM, duration } from "./blocks-model";
import { LeaveDialog } from "./leave-dialog";
import { condition, dm, PROJECT_STATUS, type Project, type ProjectsData, type ProjectStatus } from "./model";
import { describeChange } from "./portfolio-view";
import { changeProject, undoProject } from "./project-actions";
import { leaveQuestion, type LeaveChoice, type ProjectInput } from "./project-change";
import { HoursStepper, SeriesForm, useSeries } from "./series-form";

const GRID = "grid grid-cols-[28px_minmax(0,1fr)_124px_124px_60px_32px] items-center gap-2 border-t border-black/[.07] pr-2 pl-3 first:border-t-0";

export function EditProjectDialog({ project, data, onClose, onSaved }: { project: Project; data: ProjectsData; onClose: () => void; onSaved: (p: ProjectInput) => void }) {
  // The version from when the dialog opened: the fields come from it, so a newer change made elsewhere has to reject
  // the save
  const [p] = useState(project);
  const [name, setName] = useState(p.title);
  const [area, setArea] = useState(p.areaId);
  const [addingArea, setAddingArea] = useState(false);
  const [state, setState] = useState<ProjectStatus>(p.status);
  const [start, setStart] = useState(p.start);
  const [due, setDue] = useState(p.due);
  const [repo, setRepo] = useState(p.repo);
  const [description, setDescription] = useState(p.description);
  const [milestones, setMilestones] = useState<{ key: string; id: string | null; name: string; from: IsoDate; to: IsoDate }[]>(() => p.milestones.map((m) => ({ ...m, key: m.id })));
  // For "W toku" the switch shows what is in the calendar; otherwise the remembered plan
  const series = useSeries({
    // After the due date is extended, a finished series is created again, with the length from the plan
    saved: p.series?.ended && due !== p.due ? { ...p.series, durationMin: undefined } : (p.series ?? p.plan),
    enabled: (p.status === "wip" ? p.series : p.plan) !== null,
    planHours: p.planHours,
    today: data.today,
    projectId: p.id,
  });
  const [removalError, setRemovalError] = useState("");
  const [question, setQuestion] = useState<"done" | "hold" | "plan" | null>(null);
  const [lostCount, setLostCount] = useState(0);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const title = name.trim();
  const badMilestone = milestones.flatMap((m, i) => {
    const reason = m.name.trim() === "" ? "wpisz nazwę." : m.to < m.from ? "„do” jest przed „od”." : start !== null && m.from < start ? "zaczyna się przed startem projektu." : "";
    return reason ? [{ number: i + 1, key: m.key, field: m.name.trim() === "" ? ("name" as const) : m.to < m.from ? ("to" as const) : ("from" as const), text: `Kamień ${i + 1}: ${reason}` }] : [];
  })[0];
  const errors = {
    name: title === "",
    due: start !== null && due !== null && due < start,
    // A repo taken over from the old table may stay as it was
    repo: repo.trim() !== p.repo && /\s/.test(repo.trim()),
    milestones: badMilestone !== undefined,
    ...(state !== "done" && series.errors),
  };
  const invalid = (field: keyof typeof errors) => tried && errors[field];

  function toggleAddingArea(v: boolean) {
    setAddingArea(v);
    if (!v) document.getElementById(NEW_AREA_ID)?.focus();
  }
  const changeMilestone = (key: string, changes: { name?: string; from?: IsoDate; to?: IsoDate }) => setMilestones((l) => l.map((m) => (m.key === key ? { ...m, ...changes } : m)));
  const taskCount = (id: string | null) => (id === null ? 0 : project.tasks.filter((t) => t.milestoneId === id).length);

  function addMilestone() {
    const last = milestones.at(-1);
    const from = last ? addDays(last.to, 1) : (start ?? data.today);
    setMilestones([...milestones, { key: crypto.randomUUID(), id: null, name: "", from, to: addDays(from, 6) }]);
    setRemovalError("");
  }

  function removeMilestone(m: (typeof milestones)[number]) {
    const n = taskCount(m.id);
    if (n > 0) return setRemovalError(`Kamień „${m.name.trim() || "bez nazwy"}” ma ${plPlural(n, "zadanie", "zadania", "zadań")}. Przenieś je do innego kamienia, zanim go usuniesz.`);
    setMilestones(milestones.filter((x) => x.key !== m.key));
    setRemovalError("");
  }

  async function submitChange(leave?: LeaveChoice, acceptLost = 0) {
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
      series: state === "done" ? null : series.value,
      milestones: milestones.map((m) => ({ id: m.id, name: m.name.trim(), from: m.from, to: m.to })),
    };
    const result = await send(() => changeProject(p.id, { kind: "edit", values, ...(leave && { leave }) }, p.updatedAt, acceptLost));
    if (!result) return;
    if ("confirmLost" in result && result.confirmLost) return setLostCount(result.confirmLost);
    if (!result.ok) return setError(result.message);

    const { undo, notice } = "undo" in result ? result : {};
    const c = condition({ ...project, status: state, start, due, resumedOn: state === "wip" && p.status !== "wip" ? data.today : p.resumedOn }, data.today);
    const text =
      state !== p.status && state !== "wip"
        ? describeChange({ ...project, title }, { kind: "status", to: state, leave }, data, result, false)
        : `Zapisano projekt · ${c.key === "none" ? PROJECT_STATUS[state] : c.label}${c.forecast && due ? ` · prognoza ${dm(c.forecast)} · termin ${dm(due)}` : ""}${notice ? NO_ROOM : ""}`;
    undoToast(text, undo === undefined ? undefined : () => undoProject(undo));
    onSaved(values);
    onClose();
  }

  function save() {
    if (pending) return;
    setTried(true);
    if (focusUnsavedArea()) return;
    if (errors.name) return document.getElementById("pj-name")?.focus();
    if (errors.days || errors.time) return series.focusError();
    if (errors.due) return document.querySelector<HTMLElement>('[aria-label^="Termin projektu"]')?.focus();
    if (errors.repo) return document.getElementById("pj-repo")?.focus();
    if (badMilestone) {
      const fieldName = { name: "Nazwa kamienia", from: "Początek kamienia", to: "Koniec kamienia" }[badMilestone.field];
      return document.querySelector<HTMLElement>(`[aria-label="${fieldName} ${badMilestone.number}"], [aria-label^="${fieldName} ${badMilestone.number}: "]`)?.focus();
    }
    if (state !== p.status && state !== "wip" && leaveQuestion(project, state)) return setQuestion(state);
    void submitChange();
  }

  const manual = project.future.filter((b) => b.origin !== "series" && b.date <= viewRange("tydzien", data.today, data.weekStart).to);
  const manualText = `${plPlural(manual.length, "blok", "bloki", "bloków")}, ${duration(manual.reduce((a, b) => a + b.endMin - b.startMin, 0))}`;

  return (
    <SportDialog
      wide
      title="Edytuj projekt"
      description="Termin, kamienie i plan czasu przeliczają kondycję i prognozę po zapisie."
      pending={pending}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (!addingArea) return;
        e.preventDefault();
        toggleAddingArea(false);
      }}
      info={
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {error}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={save}>
          Zapisz projekt
        </Button>
      }
    >
      <div
        role="presentation"
        className="flex flex-none flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) save();
        }}
      >
        <div className={FLD}>
          <label htmlFor="pj-name" className={LABEL}>
            Nazwa
          </label>
          <Input
            id="pj-name"
            aria-label="Nazwa projektu"
            autoComplete="off"
            maxLength={120}
            placeholder="np. rhytm v3"
            value={name}
            aria-invalid={invalid("name")}
            aria-describedby={invalid("name") ? "pj-name-error" : undefined}
            onChange={(e) => setName(e.target.value)}
            className={cn(INPUT, "font-sans")}
          />
          {invalid("name") && (
            <span id="pj-name-error" role="alert" className={FERR}>
              Wpisz nazwę projektu.
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 items-start gap-4">
          <AreaField areas={data.areas} value={area} onChange={setArea} adding={addingArea} onAdding={toggleAddingArea} />
          <div className={FLD}>
            <span className={LABEL}>Plan czasu</span>
            <HoursStepper series={series} />
          </div>
        </div>

        <div className={FLD}>
          <span className={LABEL}>Stan</span>
          <ToggleGroup type="single" variant="outline" aria-label="Stan projektu" value={state} onValueChange={(v) => v && setState(v as ProjectStatus)}>
            {(["plan", "wip", "hold", "done"] as const).map((s) => (
              <ToggleGroupItem key={s} value={s} className={SEG}>
                {PROJECT_STATUS[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {state !== "done" && (
          <div className={FLD}>
            <span className={LABEL}>Bloki w Kalendarzu</span>
            <SwitchRow
              label="Stałe bloki co tydzień"
              hint={
                manual.length > 0
                  ? `${series.on ? "Dodatkowo do pojedynczych bloków: jeszcze" : "Pojedyncze w tym tygodniu: jeszcze"} ${manualText}`
                  : series.on
                    ? "Blok cykliczny przypięty do projektu"
                    : "Bloki dodasz ręcznie w Kalendarzu"
              }
              checked={series.on}
              onChange={series.toggle}
            />
            {series.on && <SeriesForm series={series} tried={tried} active={state === "wip"} start={start} due={due} data={data} />}
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
          <OptionalDate name="Start" label="Start projektu" value={start} onChange={setStart} data={data} />
          {/* A past due date may stay, a new one cannot be picked */}
          <OptionalDate
            name="Termin"
            label="Termin projektu"
            value={due}
            onChange={setDue}
            min={data.today}
            keep={p.due}
            error={invalid("due") && "Termin nie może być przed startem."}
            data={data}
          />
          <div className={FLD}>
            <label htmlFor="pj-repo" className={LABEL}>
              Repozytorium
            </label>
            <Input
              id="pj-repo"
              autoComplete="off"
              maxLength={500}
              placeholder="np. rhytm-v3"
              value={repo}
              aria-invalid={invalid("repo")}
              aria-describedby={invalid("repo") ? "pj-repo-error" : undefined}
              onChange={(e) => setRepo(e.target.value)}
              className={cn(INPUT, "font-sans")}
            />
            {invalid("repo") && (
              <span id="pj-repo-error" role="alert" className={FERR}>
                Bez spacji, np. rhytm-v3.
              </span>
            )}
          </div>
        </div>

        <div className={FLD}>
          <label htmlFor="pj-description" className={LABEL}>
            Opis
          </label>
          <Textarea
            id="pj-description"
            aria-label="Opis projektu"
            maxLength={2000}
            placeholder="Po co jest ten projekt"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={cn(DESCRIPTION, "min-h-[72px]")}
          />
        </div>

        <div className={FLD}>
          <span className={LABEL}>Kamienie milowe</span>
          {milestones.length > 0 && (
            <div className="flex flex-col overflow-hidden rounded-[8px] border border-black/[.07]">
              <div aria-hidden="true" className={cn(GRID, "h-8 bg-[#fafafa] font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase")}>
                <span>Nr</span>
                <span>Nazwa</span>
                <span>Od</span>
                <span>Do</span>
                <span>Zadania</span>
                <span />
              </div>
              {milestones.map((m, i) => {
                const n = taskCount(m.id);
                const badField = tried && badMilestone?.key === m.key ? badMilestone.field : "";
                return (
                  <div key={m.key} role="group" aria-label={`Kamień ${i + 1}`} className={cn(GRID, "py-1.5")}>
                    <span aria-hidden="true" className="font-mono text-xs text-muted-foreground">
                      {i + 1}
                    </span>
                    <Input
                      aria-label={`Nazwa kamienia ${i + 1}`}
                      autoFocus={m.id === null}
                      autoComplete="off"
                      maxLength={80}
                      placeholder="Nazwa kamienia"
                      value={m.name}
                      aria-invalid={badField === "name"}
                      aria-describedby={badField ? "pj-milestones-error" : undefined}
                      onChange={(e) => changeMilestone(m.key, { name: e.target.value })}
                      className={cn(INPUT, "h-8 font-sans text-[13px] md:text-[13px]")}
                    />
                    {(["from", "to"] as const).map((field) => (
                      <DateField
                        key={field}
                        full
                        label={`${field === "from" ? "Początek" : "Koniec"} kamienia ${i + 1}`}
                        value={m[field]}
                        onChange={(d) => changeMilestone(m.key, { [field]: d })}
                        today={data.today}
                        weekStart={data.weekStart}
                        shortcuts={[]}
                        invalid={badField === field}
                        describedBy={badField ? "pj-milestones-error" : undefined}
                        className="h-8"
                      />
                    ))}
                    <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{n > 0 ? `${n} zad.` : "pusty"}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Usuń kamień ${i + 1}`} className="size-8 rounded-md" onClick={() => removeMilestone(m)}>
                      <X aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          {removalError && (
            <span role="alert" className={FERR}>
              {removalError}
            </span>
          )}
          {invalid("milestones") && (
            <span id="pj-milestones-error" role="alert" className={FERR}>
              {badMilestone?.text}
            </span>
          )}
          <Button variant="ghost" size="sm" className="self-start rounded-md px-2 text-[13px] font-normal text-[#52525b] has-[>svg]:px-2" onClick={addMilestone}>
            <Plus aria-hidden="true" className="size-3.5" />
            Dodaj kamień
          </Button>
        </div>
      </div>

      {question && (
        <LeaveDialog
          project={{ ...project, title }}
          mode={question}
          onCancel={() => setQuestion(null)}
          onConfirm={(choice) => {
            setQuestion(null);
            void submitChange(choice);
          }}
        />
      )}
      {lostCount > 0 && (
        <SportDialog
          alert
          title="Zmienić stały blok?"
          description={`${plPlural(lostCount, "zadanie wpisane", "zadania wpisane", "zadań wpisanych")} do tych bloków ${plPlural(lostCount, "zniknie", "znikną", "zniknie").split(" ")[1]} z Kalendarza. Nie należą do tego projektu, więc nigdzie indziej ich nie ma.`}
          cancelLabel="Wróć"
          pending={false}
          onClose={() => setLostCount(0)}
          actions={
            <Button
              className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]"
              onClick={() => {
                setLostCount(0);
                void submitChange(undefined, lostCount);
              }}
            >
              Zmień mimo to
            </Button>
          }
        />
      )}
    </SportDialog>
  );
}
