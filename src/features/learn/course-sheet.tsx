"use client";

// At most one form is open; Escape closes it first, then the sheet
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { useReturnFocus } from "@/components/use-return-focus";
import { INPUT, SEG, useSave } from "@/features/sport/sport-dialog";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { BlocksForm, blocksPlan, blocksValue, DAYS_ID, TIME_ID, type BlocksValue } from "./blocks-form";
import { loadStudyBusy, type CourseResult } from "./course-actions";
import { cleanLessons, courseChange, lessonName, planLabel, suggestPlan, type BusySlot, type CourseChange } from "./course-model";
import { LINK } from "./courses-side";
import { LABEL } from "./genres-dialog";
import { LIST_ID, LessonListField, LESSON_LIMIT } from "./lesson-list-field";
import { blockLabel, COURSE_STATUS, courseInitials, PLATFORM_ICON, type Course, type LearnData, type Term } from "./model";
import { TermForm, type TermActions } from "./term-form";

// `name` and `count` from the moment the field was opened: they show that the list shifted under it
type NameEdit = { kind: "lesson"; index: number; name: string; count: number };
type Edit = NameEdit | { kind: "list" } | { kind: "blocks" } | { kind: "term"; term: Term | null };
type ChangeFn = (ch: CourseChange, text: string, seen?: string) => Promise<CourseResult | null>;

const CARD = "flex flex-none flex-col gap-2 rounded-[8px] border border-black/[.07] p-3.5";
const SMALL = "border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]";
const REMOVE = "text-[13.5px] text-[#b42318] hover:text-[#b42318]";
const ROW = "group/row flex min-h-[34px] items-center gap-2.5 rounded-md px-1 hover:bg-[#fafaf8]";
const NAME =
  "h-7 min-w-0 flex-1 cursor-text truncate rounded-[4px] border-0 bg-transparent px-1.5 text-left text-sm outline-none hover:bg-[#f0f0ee] focus-visible:shadow-focus-inset group-data-[done=true]/row:text-muted-foreground group-data-[done=true]/row:line-through";
const ICON =
  "grid size-7 flex-none cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-[#f0f0ee] hover:text-[#18181b] focus-visible:opacity-100 focus-visible:shadow-focus-inset";
const TRASH = cn(ICON, "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:text-[#b42318]");
const BADGE = "inline-flex h-6 flex-none items-center rounded-md px-[9px] text-xs font-medium whitespace-nowrap";

const nameId = (i: number) => `lesson-${i}`;

export function CourseSheet({
  data,
  course,
  terms,
  onNext,
  onChange,
  onEdit,
  onClose,
}: {
  data: LearnData;
  course: Course;
  terms: TermActions;
  onNext: (c: Course) => void;
  // Saves through useCourseActions: the course queue, a toast with "Cofnij" and the error message
  onChange: (c: Course, ch: CourseChange, text?: string, seen?: string) => Promise<CourseResult | null>;
  onEdit: (c: Course) => void;
  onClose: () => void;
}) {
  const returnFocus = useReturnFocus();
  const [edit, setEdit] = useState<Edit | null>(null);
  const n = course.lessons.length;
  // Only this form: the next one may already be open after the save
  const close = () => setEdit((e) => (e === edit ? null : e));

  const change: ChangeFn = (ch, text, seen) => {
    const { status } = courseChange(course, ch, data.today).course;
    const effect = status === "fin" ? " · kurs ukończony" : status === "active" ? " · kurs wraca do „W trakcie”" : "";
    return onChange(course, ch, text + effect, seen);
  };

  const pct = Math.round((course.done / n) * 100);
  const openTerms = course.terms.filter((t) => !t.done).length;
  const hasNames = course.lessons.some(Boolean);
  const blocks =
    course.status === "fin"
      ? "brak, kurs ukończony"
      : course.plan
        ? `${planLabel(course.plan, data.clock)} · ${course.plan.durationMin} min${course.status === "plan" ? " · od startu kursu" : ""}`
        : // One block moved in the Calendar may be left of the series
          course.nextBlock
          ? `tylko ${blockLabel(course.nextBlock, data)}`
          : "brak";

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (o) return;
        // A click on the backdrop closes the sheet before the name field loses focus and saves
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        onClose();
      }}
    >
      <SheetContent
        {...returnFocus}
        onOpenAutoFocus={(e) => {
          returnFocus.onOpenAutoFocus(e);
          // Focus on the sheet, not on the status switch, where an arrow key would change the course status
          e.preventDefault();
          (e.target as HTMLElement).focus();
        }}
        onEscapeKeyDown={(e) => {
          if (!edit) return;
          e.preventDefault();
          setEdit(null);
          if (edit.kind === "lesson") focusName(edit.index);
        }}
        className="border-black/[.07] bg-white text-sm leading-5 text-[#18181b]"
      >
        <div className="flex flex-none items-center gap-3 border-b border-black/[.07] px-6 pt-5 pb-4">
          <span
            aria-hidden="true"
            className="mt-1 grid size-[52px] flex-none place-items-center rounded-[8px] text-lg font-bold tracking-[-.02em] text-white"
            style={{ background: PLATFORM_ICON[course.platform].color }}
          >
            {courseInitials(course)}
          </span>
          <div className="min-w-0">
            <SheetTitle className="m-0 pr-5 font-[family-name:var(--font-dm-sans)] tracking-[-.01em] break-words">{course.title}</SheetTitle>
            <SheetDescription className="m-0 leading-5">{`${course.platform} · ${plPlural(n, "lekcja", "lekcje", "lekcji")}`}</SheetDescription>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-6 py-[18px]">
          <div className="flex flex-none flex-col gap-1.5">
            <span className={LABEL}>Status</span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label="Status"
              value={course.status}
              onValueChange={(v) => v && void onChange(course, { kind: "status", to: v as Course["status"] })}
              className="w-full"
            >
              {(Object.keys(COURSE_STATUS) as Course["status"][]).map((s) => (
                <ToggleGroupItem key={s} value={s} className={cn(SEG, "h-[34px] flex-auto px-2")}>
                  {COURSE_STATUS[s]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex flex-none items-center justify-between gap-3">
            <dl className="m-0 grid min-w-0 flex-1 grid-cols-2 gap-3 text-[13px] leading-[18px] [&_dd]:m-0 [&_dt]:mb-1">
              <div>
                <dt className={LABEL}>Platforma</dt>
                <dd>{course.platform}</dd>
              </div>
              <div>
                <dt className={LABEL}>Ukończ do</dt>
                <dd className="font-mono tabular-nums">
                  {course.due ? formatDatePl(course.due) : course.finishedOn ? `ukończony ${formatDatePl(course.finishedOn)}` : "bez terminu"}
                </dd>
              </div>
            </dl>
            <Button size="sm" variant="outline" className={SMALL} onClick={() => onEdit(course)}>
              Edytuj
            </Button>
          </div>

          {edit?.kind === "blocks" && course.status !== "fin" ? (
            <BlocksEdit data={data} course={course} change={change} onClose={close} />
          ) : (
            <div className="flex flex-none items-center justify-between gap-3">
              <div className="min-w-0">
                <span className={LABEL}>Bloki nauki</span>
                <span className="mt-1 block text-[13px] leading-[18px]">{blocks}</span>
              </div>
              {course.status !== "fin" && (
                <Button size="sm" variant="outline" className={SMALL} onClick={() => setEdit({ kind: "blocks" })}>
                  {course.plan ? "Zmień" : "Zaplanuj"}
                </Button>
              )}
            </div>
          )}

          <section aria-labelledby="sh-terms" className={CARD}>
            <Heading id="sh-terms" title="Terminy">
              {course.terms.length === 0 ? "brak" : openTerms > 0 ? `${openTerms} do odhaczenia` : "wszystkie odhaczone"}
            </Heading>
            {course.terms.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {course.terms.map((t) => (
                  <li key={t.id} data-done={t.done} className={ROW}>
                    <Tick checked={t.done} label={`${t.done ? "Cofnij odhaczenie" : "Odhacz termin"}: ${t.name}`} onToggle={() => terms.setDone(t, !t.done)} />
                    <span className="w-10 flex-none font-mono text-xs leading-4 text-[#52525b] tabular-nums">{formatDatePl(t.date).slice(0, 5)}</span>
                    <button
                      type="button"
                      aria-label={`Edytuj termin: ${t.name}`}
                      title={t.name}
                      className={NAME}
                      // Another click on the edited term keeps the same form
                      onClick={() => (edit?.kind === "term" && edit.term?.id === t.id) || setEdit({ kind: "term", term: t })}
                    >
                      {`${t.name}${t.startMin === null ? "" : ` · ${formatClockTime(Math.floor(t.startMin / 60), t.startMin % 60, data.clock)}`}`}
                    </button>
                    {!t.done && t.date < data.today && <span className={cn(BADGE, "bg-[#fdecec] text-[#b42318]")}>po terminie</span>}
                    <button
                      type="button"
                      aria-label={`Usuń termin: ${t.name}`}
                      className={TRASH}
                      onClick={() => {
                        if (edit?.kind === "term" && edit.term?.id === t.id) setEdit(null);
                        terms.remove(t);
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {edit?.kind === "term" ? (
              <TermForm
                key={edit.term?.id ?? "new"}
                value={edit.term}
                data={data}
                onSave={async (t) => {
                  const result = await terms.save(course.id, edit.term, t);
                  if (result.ok) close();
                  return result;
                }}
                onCancel={close}
              />
            ) : (
              course.status !== "fin" && (
                <Button size="sm" variant="ghost" className="self-start text-[13.5px] has-[>svg]:px-3" onClick={() => setEdit({ kind: "term", term: null })}>
                  <Plus aria-hidden="true" className="size-[13px]" />
                  Dodaj termin
                </Button>
              )
            )}
          </section>

          <section aria-labelledby="sh-lessons" className={CARD}>
            <Heading id="sh-lessons" title="Lekcje">
              {`${course.done} z ${n} · ${pct}%`}
            </Heading>
            <Progress
              value={pct}
              aria-label="Postęp kursu"
              className="bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-500 *:data-[slot=progress-indicator]:ease-[cubic-bezier(.16,1,.3,1)]"
            />
            {edit?.kind === "list" ? (
              <ListEdit course={course} change={change} onClose={close} />
            ) : (
              <>
                <button type="button" className={cn(LINK, "mt-0.5 self-start text-sm font-normal")} onClick={() => setEdit({ kind: "list" })}>
                  {hasNames ? "Edytuj całą listę" : "Wklej listę lekcji"}
                </button>
                <p className="m-0 mt-0.5 text-xs leading-4 text-[#52525b]">
                  Zaznacz lekcję, żeby oznaczyć ją i wszystkie wcześniejsze jako ukończone. Kliknij nazwę, żeby ją zmienić.
                </p>
                <Lessons
                  course={course}
                  edited={edit?.kind === "lesson" ? edit : null}
                  onEdit={setEdit}
                  onProgress={(to) => void onChange(course, { kind: "progress", to })}
                  change={change}
                />
              </>
            )}
          </section>
        </div>

        <div className="flex flex-none justify-between border-t border-black/[.07] px-6 py-3.5">
          <Button
            size="sm"
            variant="ghost"
            className={REMOVE}
            onClick={() => {
              onClose();
              void onChange(course, { kind: "delete" });
            }}
          >
            Usuń kurs
          </Button>
          <Button size="sm" className="text-[13.5px] has-[>svg]:px-3" disabled={course.status === "fin"} onClick={() => onNext(course)}>
            <Check aria-hidden="true" className="size-3" strokeWidth={2.5} />
            Ukończ następną
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Heading({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between">
      <b id={id} className="text-[13px] leading-[18px] font-semibold">
        {title}
      </b>
      <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">{children}</span>
    </div>
  );
}

// The tick jumps after checking, but not when the sheet opens
function Tick({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  const [state, setState] = useState({ checked, changed: false });
  if (state.checked !== checked) setState({ checked, changed: true });
  return (
    <Checkbox
      checked={checked}
      onCheckedChange={onToggle}
      aria-label={label}
      className={cn(
        "size-5 cursor-pointer bg-white hover:border-[#3f7350] data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] [&_svg]:size-[11px] [&_svg]:stroke-3",
        state.changed && "[&_svg]:animate-[rh-pop_.35s_cubic-bezier(.34,1.56,.64,1)]",
      )}
    />
  );
}

const focusName = (i: number) => setTimeout(() => document.getElementById(nameId(i))?.focus(), 0);

const LIST_CHANGED = "Lista lekcji się zmieniła. Spróbuj ponownie.";

type LessonAction = "check" | "edit" | "remove" | "type" | "save" | "cancel";

function Lessons({
  course,
  edited,
  onEdit,
  onProgress,
  change,
}: {
  course: Course;
  edited: NameEdit | null;
  onEdit: (e: NameEdit | null) => void;
  onProgress: (to: number) => void;
  change: ChangeFn;
}) {
  const { lessons, done } = course;
  // Text of a name field that may disappear together with its lesson
  const typed = useRef<string | null>(null);

  function run(action: LessonAction, i: number, name = "") {
    if (action === "check") return onProgress(i < done ? i : i + 1);
    if (action === "type") return void (typed.current = name);
    if (action === "edit") return onEdit({ kind: "lesson", index: i, name: lessons[i], count: lessons.length });
    if (action === "remove") return void change({ kind: "removeLesson", index: i }, `Usunięto lekcję „${lessonName(course, i)}”`);
    onEdit(null);
    const trimmed = name.trim();
    if (action === "cancel" || !edited || trimmed === edited.name) return;
    if (lessons[i] !== edited.name || lessons.length !== edited.count) return void toast.error(LIST_CHANGED);
    void change(
      { kind: "lessons", lessons: lessons.map((x, j) => (j === i ? trimmed : x)) },
      trimmed ? `Zmieniono nazwę lekcji ${i + 1}` : `Lekcja ${i + 1} jest bez nazwy`,
    );
  }
  // The rows get one constant function, so with 500 lessons only the changed ones render
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  // The lesson left from under the open field (a refresh or a failed addition)
  const vanished = edited !== null && edited.index >= lessons.length;
  useEffect(() => {
    if (!vanished) return;
    if (typed.current !== null && typed.current.trim() !== edited?.name) toast.error(LIST_CHANGED);
    onEdit(null);
  }, [vanished, edited, onEdit]);
  // A new field starts without typed text
  useEffect(() => {
    typed.current = null;
  }, [edited]);
  const onAction = useCallback((action: LessonAction, i: number, name?: string) => latest.current(action, i, name), []);

  return (
    <>
      <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
        {lessons.map((name, i) => (
          <LessonRow
            key={i}
            index={i}
            name={name}
            done={i < done}
            next={i === done}
            only={lessons.length === 1}
            edited={i === edited?.index}
            onAction={onAction}
          />
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        className="self-start text-[13.5px] has-[>svg]:px-3"
        onClick={() => {
          if (lessons.length >= LESSON_LIMIT) return void toast(`Kurs może mieć najwyżej ${LESSON_LIMIT} lekcji.`);
          void change({ kind: "lessons", lessons: [...lessons, ""] }, `Dodano lekcję ${lessons.length + 1}`);
          onEdit({ kind: "lesson", index: lessons.length, name: "", count: lessons.length + 1 });
        }}
      >
        <Plus aria-hidden="true" className="size-[13px]" />
        Dodaj lekcję
      </Button>
    </>
  );
}

const LessonRow = memo(function LessonRow({
  index: i,
  name,
  done,
  next,
  only,
  edited,
  onAction,
}: {
  index: number;
  name: string;
  done: boolean;
  next: boolean;
  only: boolean;
  edited: boolean;
  onAction: (action: LessonAction, i: number, name?: string) => void;
}) {
  const label = `Zmień nazwę lekcji ${i + 1}`;
  const shown = name || `Lekcja ${i + 1}`;
  return (
    <li data-done={done} className={cn(ROW, "[contain-intrinsic-size:auto_34px] [content-visibility:auto]")}>
      <Tick checked={done} label={shown} onToggle={() => onAction("check", i)} />
      <span className="min-w-5 flex-none text-right font-mono text-xs leading-4 text-[#52525b] tabular-nums">{i + 1}</span>
      {edited ? (
        <NameField label={label} placeholder={`Lekcja ${i + 1}`} name={name} onEnd={(action, typed) => onAction(action, i, typed)} onType={(text) => onAction("type", i, text)} index={i} />
      ) : (
        <>
          <button
            type="button"
            id={nameId(i)}
            aria-label={name ? `${label}: ${name}` : label}
            title={shown}
            className={cn(NAME, !name && "text-muted-foreground")}
            onClick={() => onAction("edit", i)}
          >
            {shown}
          </button>
          {next && <span className={cn(BADGE, "bg-[#eef2fd] text-[#2643a8]")}>następna</span>}
          {!only && (
            <button
              type="button"
              aria-label={`Usuń lekcję ${i + 1}`}
              className={TRASH}
              // After the first click the next lesson stands here, so the second click of a double one does nothing
              onClick={(e) => e.detail <= 1 && onAction("remove", i)}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </>
      )}
    </li>
  );
});

// Enter, ✓ and leaving the field save; the sheet handles Escape
function NameField({
  label,
  placeholder,
  name,
  index,
  onEnd,
  onType,
}: {
  label: string;
  placeholder: string;
  name: string;
  index: number;
  onEnd: (action: "save" | "cancel", typed: string) => void;
  onType: (text: string) => void;
}) {
  const [typed, setTyped] = useState(name);
  const end = (action: "save" | "cancel") => {
    onEnd(action, typed);
    focusName(index);
  };
  return (
    <>
      <Input
        autoFocus
        aria-label={label}
        autoComplete="off"
        placeholder={placeholder}
        maxLength={200}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          onType(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) end("save");
        }}
        onBlur={(e) => {
          // Moving to another window (the field stays active) and to ✓ or ✕ next to it does not end the edit
          if (document.activeElement === e.target || e.relatedTarget?.parentElement === e.target.parentElement) return;
          onEnd("save", typed);
        }}
        className={cn(INPUT, "h-7 min-w-0 flex-1 px-1.5 font-sans")}
      />
      <button type="button" aria-label="Zapisz nazwę" className={ICON} onClick={() => end("save")}>
        <Check aria-hidden="true" className="size-3.5" />
      </button>
      <button type="button" aria-label="Anuluj zmianę" className={ICON} onClick={() => end("cancel")}>
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </>
  );
}

function ListEdit({ course, change, onClose }: { course: Course; change: ChangeFn; onClose: () => void }) {
  // Empty lines drop out of the list, so unnamed lessons carry a number
  const [text, setText] = useState(() => (course.lessons.some(Boolean) ? course.lessons.map((_, i) => lessonName(course, i)).join("\n") : ""));
  // The text comes from these lessons, so it must not overwrite newer ones; a change of progress or status is fine
  const [opened] = useState({ lessons: course.lessons, version: course.updatedAt });
  const [tried, setTried] = useState(false);
  const { pending, save: send } = useSave();
  const lessons = cleanLessons(text);
  const n = lessons.length;
  const warning =
    n === 0 || n > LESSON_LIMIT
      ? ""
      : n < course.done
        ? `Masz ukończone ${plPlural(course.done, "lekcję", "lekcje", "lekcji")}, a lista ma ${n}. Po zapisie kurs będzie ukończony.`
        : n === course.done && course.status !== "fin"
          ? "Lista ma tyle lekcji, ile masz ukończonych. Po zapisie kurs będzie ukończony."
          : "";

  useEffect(() => document.getElementById(LIST_ID)?.focus(), []);

  async function save() {
    setTried(true);
    if (n === 0 || n > LESSON_LIMIT) return document.getElementById(LIST_ID)?.focus();
    const differs = JSON.stringify(course.lessons) !== JSON.stringify(opened.lessons);
    const result = await send(
      async () => (await change({ kind: "lessons", lessons }, `Zapisano listę: ${plPlural(n, "lekcja", "lekcje", "lekcji")}`, differs ? opened.version : undefined)) ?? { ok: false as const },
    );
    if (result?.ok) onClose();
  }

  return (
    <div className="mt-1 flex flex-col gap-2">
      <LessonListField value={text} onChange={setText} tried={tried} />
      {warning && (
        <p role="status" className="m-0 text-xs leading-[18px] text-[#7a5a06]">
          {warning}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className={SMALL} onClick={onClose}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void save()}>
          Zapisz listę
        </Button>
      </div>
    </div>
  );
}

function BlocksEdit({ data, course, change, onClose }: { data: LearnData; course: Course; change: ChangeFn; onClose: () => void }) {
  // Default times until the Calendar answers
  const [blocks, setBlocks] = useState<BlocksValue>(() => (course.plan ? blocksValue(course.plan) : { days: [2, 4], time: "19:00", durationMin: 45 }));
  const [busy, setBusy] = useState<BusySlot[] | null>(null);
  // A late suggestion does not change times that already exist or that the user has chosen
  const blocksChosen = useRef(course.plan !== null);
  const [tried, setTried] = useState(false);
  const { pending, save: send } = useSave();

  useEffect(() => document.getElementById(DAYS_ID)?.querySelector("button")?.focus(), []);

  const { today } = data;
  useEffect(() => {
    let current = true;
    loadStudyBusy(course.id).then(
      (result) => {
        if (!current || !result.ok) return;
        setBusy(result.busy);
        if (!blocksChosen.current) setBlocks(blocksValue(suggestPlan(result.busy, today)));
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [course.id, today]);

  async function save(remove: boolean) {
    const plan = remove ? null : blocksPlan(blocks);
    if (!remove && !plan) {
      setTried(true);
      return (blocks.days.length === 0 ? document.getElementById(DAYS_ID)?.querySelector("button") : document.getElementById(TIME_ID))?.focus();
    }
    const text = plan
      ? `Bloki nauki: ${planLabel(plan, data.clock)}${course.status === "plan" ? ", od startu kursu" : ""}`
      : `Usunięto przyszłe bloki kursu „${course.title}”`;
    const result = await send(async () => (await change({ kind: "plan", plan }, text)) ?? { ok: false as const });
    if (result?.ok) onClose();
  }

  return (
    <div className={cn(CARD, "gap-3")}>
      <b className="text-[13px] leading-[18px] font-semibold">Bloki nauki</b>
      <div
        role="presentation"
        className="*:border-0 *:p-0"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void save(false);
        }}
      >
        <BlocksForm
          value={blocks}
          onChange={(v) => {
            blocksChosen.current = true;
            setBlocks(v);
          }}
          busy={busy}
          tried={tried}
          today={today}
          nowMin={data.nowMin}
          clock={data.clock}
          weekStart={data.weekStart}
          starts={course.status === "active" ? "now" : "later"}
        />
      </div>
      <div className="flex items-center gap-2">
        {(course.plan || course.nextBlock) && (
          <Button size="sm" variant="ghost" className={REMOVE} disabled={pending} onClick={() => void save(true)}>
            Usuń bloki
          </Button>
        )}
        <Button size="sm" variant="outline" className={cn(SMALL, "ml-auto")} onClick={onClose}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void save(false)}>
          Zapisz termin
        </Button>
      </div>
    </div>
  );
}
