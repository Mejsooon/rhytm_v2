"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { plPlural } from "@/features/sport/model";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { changeCourse, completeNext, dropLessonTime, setLearnGoal, undoCourse, type CourseResult } from "./course-actions";
import { CourseDialog } from "./course-dialog";
import { CourseFeature } from "./course-feature";
import { courseChange, firstPlanDay, lessonName, planLabel, type CourseChange } from "./course-model";
import { CourseSheet } from "./course-sheet";
import { CoursesSide } from "./courses-side";
import { CoursesTable } from "./courses-table";
import { coursesReadout, COURSE_STATUS, featuredCourse, hmLong, type Course, type LearnData } from "./model";
import { LearnReadouts, LearnSwitch } from "./readouts";
import { TermDialog, useTermActions } from "./term-form";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export type CoursesDialog = { kind: "add" } | { kind: "edit"; course: Course } | { kind: "term" };

// "next" is one lesson more than in the database, not a number from the screen
type Step = CourseChange | { kind: "next" };

// The course after the change, the way the server will count it; null = deleted
function afterStep(c: Course, step: Step, d: LearnData): Course | null {
  const { course, blocks } = courseChange(c, step.kind === "next" ? { kind: "progress", to: c.done + 1 } : step, d.today);
  const { deleted, ...changed } = course;
  if (deleted) return null;
  const updated = { ...c, ...changed };
  if (blocks) updated.nextBlock = blocks !== "end" && updated.plan ? { date: firstPlanDay(updated.plan, d.today, d.nowMin), startMin: updated.plan.startMin } : null;
  return updated;
}

function stepText(c: Course, step: Step, d: LearnData, result: CourseResult): string {
  const updated = afterStep(c, step, d);
  if (!updated) return `Usunięto kurs „${c.title}”${c.status === "active" && c.nextBlock ? " i przyszłe bloki" : ""}`;
  const count = updated.done - c.done;
  // Only a jump of several lessons mentions the time
  const today = result.grew === undefined || count <= 1 ? "" : ` · +${hmLong(result.grew)} dziś`;
  if (updated.status === "fin" && c.status !== "fin")
    return `Ukończono kurs „${c.title}” — certyfikat dodany${c.nextBlock ? ", przyszłe bloki usunięte" : ""}${today}`;
  if (step.kind === "status") return `„${c.title}” → ${COURSE_STATUS[updated.status]}`;
  if (count > 1) return `Ukończono ${plPlural(count, "lekcję", "lekcje", "lekcji")}${today}`;
  return count === 1 ? `Ukończono: ${lessonName(c, c.done)}` : `Cofnięto postęp w „${c.title}”`;
}

export function useCourseActions(data: LearnData) {
  const router = useRouter();
  const undoToast = useUndoToast();
  // `wanted` = changes being saved, `saved` = confirmed courses, before new data arrives (null = deleted)
  const [state, setState] = useState<{ source: LearnData; wanted: { seq: number; id: string; step: Step }[]; saved: Record<string, Course | null> }>({
    source: data,
    wanted: [],
    saved: {},
  });
  let current = state;
  if (state.source !== data) {
    current = { source: data, wanted: state.wanted, saved: {} };
    setState(current);
  }
  const courses = data.courses.flatMap((c) => {
    const course = current.wanted.reduce<Course | null>(
      (k, x) => (k && x.id === c.id ? afterStep(k, x.step, data) : k),
      c.id in current.saved ? current.saved[c.id] : c,
    );
    return course ? [course] : [];
  });

  const counter = useRef(0);
  // The last save of a course: its content and a promise of the course version after it
  const queue = useRef(new Map<string, { key: string; version: Promise<string | undefined> }>());

  function enqueue<T extends ActionResult & { updatedAt?: string }>(id: string, key: string, action: (version: string | undefined) => Promise<T>): Promise<T | null> {
    const seen = courses.find((c) => c.id === id)?.updatedAt;
    const pendingSave = (queue.current.get(id)?.version ?? Promise.resolve(seen)).then(async (version) => {
      const result = await action(version).catch(() => null);
      // After a failure the next ones in the queue were counted on a state that does not exist: an empty version, until
      // the queue ends, makes the server refuse
      return { result, version: result?.ok && version !== "" ? (result.updatedAt ?? version) : "" };
    });
    const entry = { key, version: pendingSave.then((r) => r.version) };
    queue.current.set(id, entry);
    return pendingSave.then(({ result }) => {
      if (queue.current.get(id) === entry) queue.current.delete(id);
      return result;
    });
  }

  // null = a repeated click, no save. `seen`: the version the change was based on, when it is older than the screen
  async function save(c: Course, step: Step, text?: string, seen?: string): Promise<CourseResult | null> {
    const key = JSON.stringify(step);
    // A second click on the same thing (for example in a closing menu); lessons count every time
    if (step.kind !== "next" && step.kind !== "removeLesson" && queue.current.get(c.id)?.key === key) return null;
    const seq = ++counter.current;
    setState((s) => ({ ...s, wanted: [...s.wanted, { seq, id: c.id, step }] }));
    const result = await enqueue(c.id, key, (version) => (step.kind === "next" ? completeNext(c.id) : changeCourse(c.id, step, seen ?? version)));
    setState((s) => {
      const wanted = s.wanted.filter((x) => x.seq !== seq);
      const base = c.id in s.saved ? s.saved[c.id] : s.source.courses.find((x) => x.id === c.id);
      // The same version: new data arrived before the answer and already has this change
      if (!result?.ok || !result.undo || !base || base.updatedAt === result.updatedAt) return { ...s, wanted };
      const updated = afterStep(base, step, s.source);
      return { ...s, wanted, saved: { ...s.saved, [c.id]: updated && { ...updated, updatedAt: result.updatedAt ?? updated.updatedAt } } };
    });
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      // The server refused, so the screen may be showing a stale course
      if (result) router.refresh();
      return result ?? { ok: false, message: SAVE_ERROR };
    }
    const { undo, logIds } = result;
    if (!undo) {
      // Nothing to change: the database already differs from the screen
      router.refresh();
      return result;
    }

    const undoChange = async (): Promise<ActionResult> => {
      // Changes made while undoing were counted on the list from before it: an empty version makes the server reject
      // them
      const u = await enqueue(c.id, "", async () => ({ ...(await undoCourse(undo)), updatedAt: "" }));
      if (u?.ok) setState((s) => ({ ...s, saved: Object.fromEntries(Object.entries(s.saved).filter(([id]) => id !== c.id)) }));
      return u ?? { ok: false, message: SAVE_ERROR };
    };
    const several = step.kind === "progress" && step.to - c.done > 1;
    const announce = () =>
      undoToast(
        text ?? stepText(c, step, data, result),
        undoChange,
        several && logIds
          ? {
              label: "Nie licz czasu",
              onClick: async () => {
                const u = await enqueue(c.id, "", () => dropLessonTime(logIds));
                if (u?.ok) return undoToast("Czas tych lekcji nie jest liczony", undoChange);
                toast.error(u?.message ?? SAVE_ERROR);
                announce();
              },
            }
          : undefined,
      );
    announce();
    return result;
  }

  return {
    courses,
    next: (c: Course) => save(c, { kind: "next" }),
    // `text` is for changes that stepText does not know: the lesson list, the course details, the block times
    change: (c: Course, ch: CourseChange, text?: string, seen?: string) => save(c, ch, text, seen),
  };
}

// Saves go one by one, and only the newest waiting one is sent
function useGoal(data: LearnData) {
  const [goal, setGoal] = useState<{ source: LearnData; hours: number | null; pending: boolean }>({ source: data, hours: null, pending: false });
  if (goal.source !== data) setGoal({ ...goal, source: data, hours: goal.pending ? goal.hours : null });
  const waiting = useRef<number | null>(null);
  const pending = useRef(false);

  async function change(n: number) {
    setGoal((s) => ({ ...s, hours: n, pending: true }));
    waiting.current = n;
    if (pending.current) return;
    pending.current = true;
    let confirmed: number | null = null;
    let result: ActionResult | null = null;
    while (waiting.current !== null) {
      const sent: number = waiting.current;
      waiting.current = null;
      result = await setLearnGoal(sent).catch(() => null);
      if (result?.ok) confirmed = sent;
    }
    pending.current = false;
    setGoal((s) => ({ ...s, hours: confirmed, pending: false }));
    if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
  }
  return [goal.hours ?? data.goalHours, change] as const;
}

// `?kurs=<id>` opens the sheet, also on an already open screen; closing it and an unknown course clear the address, and
// going back to an address without a course closes the sheet that this address opened.
export function useCoursePanel(openCourse: string | null, courses: Course[]) {
  const { replace } = useRouter();
  const [state, setState] = useState({ path: openCourse, panel: openCourse });
  if (state.path !== openCourse) setState({ path: openCourse, panel: openCourse ?? (state.panel === state.path ? null : state.panel) });
  const unknown = openCourse !== null && courses.every((c) => c.id !== openCourse);
  useEffect(() => {
    if (unknown) replace("/nauka/kursy", { scroll: false });
  }, [unknown, replace]);
  return {
    panel: courses.find((c) => c.id === state.panel),
    openPanel: (id: string) => setState((s) => ({ ...s, panel: id })),
    closePanel: () => {
      setState((s) => ({ ...s, panel: null }));
      if (openCourse !== null) replace("/nauka/kursy", { scroll: false });
    },
  };
}

export function CoursesView({ data: serverData, openCourse }: { data: LearnData; openCourse: string | null }) {
  const { courses: saved, next, change } = useCourseActions(serverData);
  const terms = useTermActions(serverData);
  const courses = terms.apply(saved);
  const [goalHours, changeGoal] = useGoal(serverData);
  const data: LearnData = { ...serverData, courses, goalHours };

  const { panel, openPanel, closePanel } = useCoursePanel(openCourse, courses);
  const [dialog, setDialog] = useState<CoursesDialog | null>(null);
  const add = () => setDialog({ kind: "add" });
  const open = (c: Course) => openPanel(c.id);

  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Course["status"]>("active");
  const [addedId, setAddedId] = useState<string | null>(null);
  const course = featuredCourse(courses, selected);

  async function start(c: Course) {
    setSelected(c.id);
    setTab("active");
    const result = await change(c, { kind: "status", to: "active" }, `Zaczynasz „${c.title}”${c.plan ? ` · bloki: ${planLabel(c.plan, data.clock)}` : ""}`);
    if (!result || result.ok) return;
    // It did not start: the previous choice returns unless the user changed it in the meantime
    setSelected((id) => (id === c.id ? selected : id));
    setTab((t) => (t === "active" ? tab : t));
  }

  const active = courses.filter((c) => c.status === "active").length;
  const certificates = courses.filter((c) => c.status === "fin").length;

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Kursy"
        webParent="Nauka"
        webParentHref="/nauka"
        webAction={
          <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={add}>
            <Plus aria-hidden="true" className="size-[15px]" />
            Dodaj kurs
          </Button>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", ENTRANCE)}>
          <div>
            <span className="kk">:: 01 · Nauka · kursy</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Nauka<span className="text-[#8a8a86]"> / kursy</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">
              {`${plPlural(active, "kurs", "kursy", "kursów")} w trakcie · ${plPlural(certificates, "certyfikat", "certyfikaty", "certyfikatów")} · lekcje i bloki z Kalendarza liczą się do wspólnego celu nauki`}
            </p>
          </div>
          <LearnSwitch active="courses" />
        </div>

        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <LearnReadouts items={coursesReadout(data, course?.id)} label="Odczyt nauki" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <div className={cn("[animation-delay:80ms]", ENTRANCE)}>
              <CourseFeature data={data} course={course} onPick={setSelected} onNext={(c) => void next(c)} onOpen={open} onAdd={add} />
            </div>
            <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
              <CoursesTable
                data={data}
                tab={tab}
                addedId={addedId}
                onHighlighted={() => setAddedId(null)}
                onTab={setTab}
                onNext={(c) => void next(c)}
                onStart={(c) => void start(c)}
                onChange={(c, ch) => void change(c, ch)}
                onOpen={open}
                onEdit={(course) => setDialog({ kind: "edit", course })}
                onAdd={add}
              />
            </div>
          </div>
          <CoursesSide data={data} onGoal={(n) => void changeGoal(n)} onOpen={open} onAddTerm={() => setDialog({ kind: "term" })} />
        </div>
      </div>
      {panel && (
        <CourseSheet
          key={panel.id}
          data={data}
          course={panel}
          terms={terms}
          onNext={(c) => void next(c)}
          onChange={change}
          onEdit={(course) => setDialog({ kind: "edit", course })}
          onClose={closePanel}
        />
      )}
      {(dialog?.kind === "add" || dialog?.kind === "edit") && (
        <CourseDialog
          data={data}
          course={dialog.kind === "edit" ? dialog.course : null}
          onClose={() => setDialog(null)}
          onChange={change}
          onAdded={(id, status) => {
            setAddedId(id);
            setTab(status);
            if (status === "active") setSelected(id);
          }}
        />
      )}
      {dialog?.kind === "term" && <TermDialog data={data} courseId={course?.id} onSave={terms.save} onClose={() => setDialog(null)} />}
    </div>
  );
}
