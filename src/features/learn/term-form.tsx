"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { hhmm, parseHour } from "@/features/sport/model";
import { SAVE_ERROR, DateField, FERR, FLD, INPUT, LBL_12 as LABEL, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { deleteTerm, restoreTerm, saveTerm, setTermDone, undoTerm } from "./course-actions";
import { DIALOG_CHIP } from "./genres-dialog";
import { PLATFORM_ICON, type Course, type LearnData, type Term } from "./model";

type TermFields = Pick<Term, "name" | "date" | "startMin">;
// null = deleted, a whole term = new or restored
type TermUpdate = { seq: number; id: string; courseId: string; after: Term | Partial<TermFields & { done: boolean }> | null; saved: boolean };

export type TermActions = ReturnType<typeof useTermActions>;

// Changes show at once, and saves of one term go one by one. A failed one disappears, a saved one waits for new data.
export function useTermActions(data: LearnData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const [state, setState] = useState<{ source: LearnData; changes: TermUpdate[] }>({ source: data, changes: [] });
  let current = state;
  if (state.source !== data) {
    current = { source: data, changes: state.changes.filter((change) => !change.saved) };
    setState(current);
  }
  const counter = useRef(0);
  const queue = useRef(new Map<string, Promise<unknown>>());

  const description = (t: TermFields) =>
    `„${t.name}” · ${formatDatePl(t.date).slice(0, 5)}${t.startMin === null ? "" : `, ${formatClockTime(Math.floor(t.startMin / 60), t.startMin % 60, data.clock)}`}`;

  async function send<T extends ActionResult>(t: Pick<Term, "id" | "courseId">, after: TermUpdate["after"], action: () => Promise<T>) {
    const seq = ++counter.current;
    setState((s) => ({ ...s, changes: [...s.changes, { seq, id: t.id, courseId: t.courseId, after, saved: false }] }));
    const pendingSave = (queue.current.get(t.id) ?? Promise.resolve()).then(action).catch(() => ({ ok: false as const, message: SAVE_ERROR }));
    queue.current.set(t.id, pendingSave);
    const result = await pendingSave;
    setState((s) => ({ ...s, changes: result.ok ? s.changes.map((change) => (change.seq === seq ? { ...change, saved: true } : change)) : s.changes.filter((change) => change.seq !== seq) }));
    return result;
  }

  async function withToast(t: Term, after: TermUpdate["after"], action: () => Promise<ActionResult>, text: string, undo: () => Promise<ActionResult>) {
    const result = await send(t, after, action);
    if (result.ok) return undoToast(text, undo);
    toast.error(result.message);
    router.refresh();
  }

  return {
    apply: (courses: Course[]): Course[] =>
      courses.map((c) => ({
        ...c,
        terms: current.changes
          .filter((change) => change.courseId === c.id)
          .reduce((list, { id, after }) => {
            const previous = list.find((t) => t.id === id);
            const rest = list.filter((t) => t.id !== id);
            if (after === null) return rest;
            return previous ? [...rest, { ...previous, ...after }] : "id" in after ? [...rest, after] : list;
          }, c.terms)
          .toSorted((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 1440) - (b.startMin ?? 1440)),
      })),

    // The form shows the error (a toast once it is closed). `previous` null = new
    save: async (courseId: string, previous: Term | null, t: TermFields): Promise<ActionResult> => {
      if (!previous) {
        const result = await saveTerm({ id: null, courseId, ...t }).catch(() => ({ ok: false as const, message: SAVE_ERROR }));
        if (!result.ok) return result;
        const id = "id" in result ? result.id : undefined;
        if (id === undefined) return result;
        const newTerm = { id, courseId, ...t, done: false };
        setState((s) => ({ ...s, changes: [...s.changes, { seq: ++counter.current, id, courseId, after: newTerm, saved: true }] }));
        undoToast(`Dodano termin ${description(t)}`, () => send(newTerm, null, () => deleteTerm(id)));
        return result;
      }
      if (previous.name === t.name && previous.date === t.date && previous.startMin === t.startMin) return { ok: true };
      const result = await send(previous, t, () => saveTerm({ id: previous.id, courseId, ...t }));
      if (!result.ok) return result;
      const before = ("before" in result && result.before) || previous;
      undoToast(`Zapisano termin ${description(t)}`, () =>
        send(before, { name: before.name, date: before.date, startMin: before.startMin }, () => undoTerm(before)),
      );
      return result;
    },

    setDone: (t: Term, done: boolean) =>
      void withToast(t, { done }, () => setTermDone(t.id, done), `${done ? "Odhaczono" : "Cofnięto"} „${t.name}”`, () =>
        send(t, { done: !done }, () => setTermDone(t.id, !done)),
      ),

    remove: (t: Term) => void withToast(t, null, () => deleteTerm(t.id), `Usunięto termin „${t.name}”`, () => send(t, t, () => restoreTerm(t.id))),
  };
}

const FORM_ID = "term";

export function TermForm({
  value,
  data,
  onSave,
  onCancel,
}: {
  value: Term | null;
  data: Pick<LearnData, "today" | "weekStart">;
  onSave: (t: TermFields) => Promise<ActionResult>;
  // Without it the dialog has the buttons: "Dodaj termin" submits the FORM_ID form
  onCancel?: () => void;
}) {
  const [typedName, setTypedName] = useState(value?.name ?? "");
  const [date, setDate] = useState<IsoDate | null>(value?.date ?? null);
  const [time, setTime] = useState(value && value.startMin !== null ? hhmm(value.startMin) : "");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState("");
  const { pending, save: send } = useSave();
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const name = typedName.trim();
  const startMin = parseHour(time);
  const badName = name === "";
  // A past term may keep its date
  const badDate = date === null || (date < data.today && date !== value?.date);
  const badTime = time.trim() !== "" && startMin === null;

  async function save() {
    setTried(true);
    if (badName) return document.getElementById("tf-name")?.focus();
    if (badDate) return document.getElementById("tf-date")?.querySelector("button")?.focus();
    if (badTime) return document.getElementById("tf-time")?.focus();
    setServerError("");
    const result = await send(() => onSave({ name, date, startMin }));
    if (!result || result.ok) return;
    if (isOpen.current) setServerError(result.message);
    else toast.error(result.message);
  }

  return (
    <form
      id={FORM_ID}
      noValidate
      className="flex flex-none flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className={FLD}>
        <label htmlFor="tf-name" className={LABEL}>
          Nazwa
        </label>
        <Input
          id="tf-name"
          autoFocus={onCancel !== undefined}
          autoComplete="off"
          maxLength={80}
          placeholder="np. Test modułu 8"
          value={typedName}
          aria-invalid={tried && badName}
          aria-describedby={tried && badName ? "tf-name-error" : undefined}
          onChange={(e) => setTypedName(e.target.value)}
          className={cn(INPUT, "font-sans")}
        />
        {tried && badName && (
          <span id="tf-name-error" role="alert" className={FERR}>
            Wpisz nazwę terminu.
          </span>
        )}
      </div>
      <div className="grid grid-cols-[1fr_110px] gap-3">
        <div id="tf-date" className={FLD}>
          <span className={LABEL}>Data</span>
          <DateField
            value={date}
            onChange={setDate}
            today={data.today}
            weekStart={data.weekStart}
            min={data.today}
            shortcuts={[]}
            invalid={tried && badDate}
            describedBy={tried && badDate ? "tf-date-error" : undefined}
          />
        </div>
        <div className={FLD}>
          <label htmlFor="tf-time" className={LABEL}>
            Godzina
          </label>
          <Input
            id="tf-time"
            autoComplete="off"
            maxLength={5}
            placeholder="opcjonalnie"
            value={time}
            aria-invalid={tried && badTime}
            aria-describedby={tried && badTime ? "tf-time-error" : undefined}
            onChange={(e) => setTime(e.target.value)}
            className={cn(INPUT, "font-sans")}
          />
        </div>
      </div>
      {tried && badDate && (
        <span id="tf-date-error" role="alert" className={FERR}>
          Wybierz datę, nie wcześniej niż dziś.
        </span>
      )}
      {tried && badTime && (
        <span id="tf-time-error" role="alert" className={FERR}>
          Wpisz godzinę jako gg:mm albo zostaw puste.
        </span>
      )}
      <p className="m-0 text-xs leading-4 text-[#52525b]">W Kalendarzu widać go na górze dnia. Nie zajmuje czasu w planie.</p>
      {serverError && (
        <p role="alert" className={FERR}>
          {serverError}
        </p>
      )}
      {onCancel && (
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" onClick={onCancel}>
            Anuluj
          </Button>
          <Button type="submit" size="sm" className="text-[13.5px]" disabled={pending}>
            {value ? "Zapisz termin" : "Dodaj termin"}
          </Button>
        </div>
      )}
    </form>
  );
}

export function TermDialog({
  data,
  courseId,
  onSave,
  onClose,
}: {
  data: LearnData;
  courseId?: string;
  onSave: TermActions["save"];
  onClose: () => void;
}) {
  const courses = data.courses.filter((c) => c.status !== "fin");
  const [selected, setSelected] = useState(courseId ?? courses[0]?.id);
  const [pending, setPending] = useState(false);
  return (
    <SportDialog
      narrow
      title="Dodaj termin"
      description="Test, egzamin albo oddanie projektu w kursie."
      pending={pending}
      onClose={onClose}
      actions={
        <Button type="submit" form={FORM_ID} className="px-4" disabled={pending}>
          Dodaj termin
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Kurs</span>
        <ToggleGroup type="single" aria-label="Kurs" value={selected} onValueChange={(v) => v && setSelected(v)} spacing={1.5} className="w-full flex-wrap">
          {courses.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id} className={cn(DIALOG_CHIP, "group/k max-w-full gap-1.5")}>
              <i
                aria-hidden="true"
                className="size-2 flex-none rounded-[2px] group-data-[state=on]/k:shadow-[0_0_0_1.5px_#fff]"
                style={{ background: PLATFORM_ICON[c.platform].color }}
              />
              <span className="truncate">{c.title}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <TermForm
        value={null}
        data={data}
        onSave={async (t) => {
          setPending(true);
          const result = await onSave(selected, null, t);
          if (result.ok) onClose();
          else setPending(false);
          return result;
        }}
      />
    </SportDialog>
  );
}
