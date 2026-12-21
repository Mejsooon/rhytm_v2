"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { plPlural } from "@/features/sport/model";
import { StepDialog } from "@/components/step-dialog";
import { DateField, FERR, FLD, INPUT, LBL_12 as LABEL_12, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { BlocksForm, blocksPlan, blocksValue, DAYS_ID, TIME_ID, type BlocksValue } from "./blocks-form";
import { addCourse, loadStudyBusy, undoCourse, type CourseResult } from "./course-actions";
import { cleanLessons, planLabel, suggestPlan, type BusySlot, type CourseChange } from "./course-model";
import { LINK } from "./courses-side";
import { DIALOG_CHIP } from "./genres-dialog";
import { LIST_ID, LessonListField, LESSON_LIMIT } from "./lesson-list-field";
import { courseInitials, PLATFORM_ICON, PLATFORMS, type Course, type LearnData, type Platform } from "./model";

const STATUS = {
  plan: { label: "Planowany", color: "bg-[#f4f4f5] text-[#52525b]" },
  active: { label: "W trakcie", color: "bg-[#eef2fd] text-[#2643a8]" },
  fin: { label: "Ukończony", color: "bg-[#ecf5ee] text-[#2f5239]" },
};
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 4);

export function CourseDialog({
  data,
  course,
  onClose,
  onChange,
  onAdded,
}: {
  data: LearnData;
  course: Course | null;
  onClose: () => void;
  // Saves an edit through useCourseActions: the course queue, a toast with "Cofnij" and the error message
  onChange: (c: Course, ch: CourseChange, text: string) => Promise<CourseResult | null>;
  onAdded?: (id: string, status: "plan" | "active") => void;
}) {
  const [name, setName] = useState(course?.title ?? "");
  const [platform, setPlatform] = useState<Platform>(course?.platform ?? "Udemy");
  const [countText, setCountText] = useState("");
  const [fromList, setFromList] = useState(false);
  const [list, setList] = useState("");
  const [length, setLength] = useState(String(course?.lessonMin ?? 30));
  const [due, setDue] = useState<IsoDate | null>(course?.due ?? null);
  const [status, setStatus] = useState<"plan" | "active">("plan");
  const [withBlocks, setWithBlocks] = useState(false);
  // Default times until the Calendar answers
  const [blocks, setBlocks] = useState<BlocksValue>({ days: [2, 4], time: "19:00", durationMin: 45 });
  const [busy, setBusy] = useState<BusySlot[] | null>(null);
  // A late suggestion does not change times the user has already chosen
  const blocksChosen = useRef(false);
  const loadingBusy = useRef(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const title = name.trim();
  const parsed = fromList ? cleanLessons(list) : [];
  const count = course ? course.lessons.length : fromList ? parsed.length : Number(countText);
  const countOk = count >= 1 && count <= LESSON_LIMIT;
  const minutes = Number(length);
  const plan = withBlocks ? blocksPlan(blocks) : null;

  async function toggleBlocks(on: boolean) {
    setWithBlocks(on);
    if (!on || busy || loadingBusy.current) return;
    loadingBusy.current = true;
    const result = await loadStudyBusy().catch(() => null);
    loadingBusy.current = false;
    if (!result?.ok) return;
    setBusy(result.busy);
    if (!blocksChosen.current) setBlocks(blocksValue(suggestPlan(result.busy, data.today)));
  }

  const errors = {
    name: title === "",
    countText: !countOk && !fromList,
    length: minutes < 5 || minutes > 480,
    list: !countOk && fromList,
    days: withBlocks && blocks.days.length === 0,
    time: withBlocks && plan === null && blocks.days.length > 0,
  };
  const invalid = (field: keyof typeof errors) => tried && errors[field];

  async function save() {
    setTried(true);
    if (errors.name) return document.getElementById("ku-name")?.focus();
    if (errors.countText) return document.getElementById("ku-count")?.focus();
    if (errors.length) return document.getElementById("ku-length")?.focus();
    if (errors.list) return document.getElementById(LIST_ID)?.focus();
    if (errors.days) return document.getElementById(DAYS_ID)?.querySelector("button")?.focus();
    if (errors.time) return document.getElementById(TIME_ID)?.focus();
    setError("");
    const details = { title, platform, lessonMin: minutes, due };

    if (course) {
      // onChange already shows the error
      const result = await send(async () => (await onChange(course, { kind: "details", ...details }, `Zapisano „${title}”`)) ?? { ok: false as const });
      if (result?.ok) onClose();
      return;
    }
    const result = await send(() => addCourse({ ...details, lessons: fromList ? parsed : Array.from({ length: count }, () => ""), status, plan }));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { id, undo } = "id" in result ? result : {};
    const blocksText = plan ? ` · bloki: ${planLabel(plan, data.clock)}${status === "plan" ? ", od startu kursu" : ""}` : "";
    undoToast(`Dodano kurs „${title}”${blocksText}`, undo === undefined ? undefined : () => undoCourse(undo));
    if (id !== undefined) onAdded?.(id, status);
    onClose();
  }

  const badge = STATUS[course?.status ?? status];

  // Adding goes in three steps; only the step on the screen is checked
  const [step, setStep] = useState(1);
  function next() {
    const missing =
      step === 1
        ? errors.name && "ku-name"
        : errors.countText
          ? "ku-count"
          : errors.length
            ? "ku-length"
            : errors.list && LIST_ID;
    setTried(!!missing);
    if (missing) return document.getElementById(missing)?.focus();
    setStep(step + 1);
  }
  // Enter goes on (or saves) from every single-line field, also in the study block
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (!course && step < 3) next();
    else void save();
  };

  const nameFields = (
    <>
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="ku-name" className={LABEL_12}>
          Nazwa kursu
        </label>
        <Input
          id="ku-name"
          autoComplete="off"
          maxLength={120}
          placeholder="np. Python od podstaw"
          value={name}
          aria-invalid={invalid("name")}
          aria-describedby={invalid("name") ? "ku-name-error" : undefined}
          onChange={(e) => setName(e.target.value)}
          className={cn(INPUT, "font-sans")}
        />
        {invalid("name") && (
          <span id="ku-name-error" role="alert" className={FERR}>
            Wpisz nazwę kursu.
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL_12}>Platforma</span>
        <ToggleGroup type="single" aria-label="Platforma" value={platform} onValueChange={(v) => v && setPlatform(v as Platform)} spacing={1.5} className="w-full flex-wrap">
          {PLATFORMS.map((p) => (
            <ToggleGroupItem key={p} value={p} className={cn(DIALOG_CHIP, "group/p gap-1.5")}>
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px] group-data-[state=on]/p:shadow-[0_0_0_1.5px_#fff]" style={{ background: PLATFORM_ICON[p].color }} />
              {p}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </>
  );

  const lessonFields = (
    <>
      {/* Adding: the count and the due date side by side as in the mockup, the lesson length below */}
      <div className="grid flex-none grid-cols-2 items-start gap-4">
        {!course && (
          <div className={FLD}>
            <label htmlFor="ku-count" className={LABEL_12}>
              Liczba lekcji
            </label>
            <Input
              id="ku-count"
              inputMode="numeric"
              autoComplete="off"
              placeholder="np. 20"
              disabled={fromList}
              value={fromList ? parsed.length || "" : countText}
              aria-invalid={invalid("countText")}
              aria-describedby={invalid("countText") ? "ku-count-error" : undefined}
              onChange={(e) => setCountText(digits(e.target.value))}
              className={cn(INPUT, "font-sans disabled:bg-[#f4f4f5] disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none")}
            />
            {invalid("countText") && (
              <span id="ku-count-error" role="alert" className={FERR}>
                Podaj liczbę od 1 do 500.
              </span>
            )}
          </div>
        )}
        <div className={cn(FLD, !course && "order-last")}>
          <label htmlFor="ku-length" className={LABEL_12}>
            Długość lekcji
          </label>
          <span className="relative block">
            <Input
              id="ku-length"
              inputMode="numeric"
              autoComplete="off"
              placeholder="np. 30"
              value={length}
              aria-invalid={invalid("length")}
              aria-describedby={invalid("length") ? "ku-length-error" : undefined}
              onChange={(e) => setLength(digits(e.target.value))}
              className={cn(INPUT, "pr-10 font-sans")}
            />
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
              min
            </span>
          </span>
          {invalid("length") && (
            <span id="ku-length-error" role="alert" className={FERR}>
              Podaj od 5 do 480 minut.
            </span>
          )}
        </div>
        <div className={FLD}>
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn(LABEL_12, "whitespace-nowrap")}>
              Ukończ do
              {due === null && <span className="text-[#18181b]"> opcjonalnie</span>}
            </span>
            {due !== null && (
              <button type="button" aria-label="Wyczyść „Ukończ do”" className={cn(LINK, "text-xs leading-4")} onClick={() => setDue(null)}>
                Wyczyść
              </button>
            )}
          </span>
          {/* A past due date of an edited course may stay, a new one cannot be picked */}
          <DateField value={due} onChange={setDue} today={data.today} weekStart={data.weekStart} min={data.today} shortcuts={[]} />
        </div>
      </div>

      {!course &&
        (fromList ? (
          <>
            <div className="flex flex-none items-baseline justify-between gap-3">
              <span className={LABEL_12}>Lista lekcji</span>
              <button
                type="button"
                className={LINK}
                onClick={() => {
                  if (parsed.length > 0) setCountText(String(parsed.length));
                  setFromList(false);
                }}
              >
                Podam samą liczbę
              </button>
            </div>
            <LessonListField value={list} onChange={setList} tried={tried} />
          </>
        ) : (
          <button type="button" className={cn(LINK, "flex-none self-start leading-5")} onClick={() => setFromList(true)}>
            Wklej listę lekcji
          </button>
        ))}
    </>
  );

  const preview = (
    <div className={cn(FLD, "flex-none")}>
      <span className={LABEL_12}>Podgląd wiersza</span>
      <div role="group" aria-label="Podgląd wiersza" className="flex items-center gap-3 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
        <span
          aria-hidden="true"
          className="grid size-9 flex-none place-items-center rounded-md text-[13px] font-bold tracking-[-.02em] text-white"
          style={{ background: PLATFORM_ICON[platform].color }}
        >
          {courseInitials({ platform, title })}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate font-semibold">{title || "Nazwa kursu"}</b>
          <span className="truncate text-xs leading-4 text-[#52525b]">
            {`${platform} · ${countOk ? plPlural(count, "lekcja", "lekcje", "lekcji") : "? lekcji"}${due ? ` · do ${formatDatePl(due)}` : ""}`}
          </span>
        </span>
        <span className={cn("inline-flex h-6 flex-none items-center gap-1.5 rounded-md px-[9px] text-xs font-medium", badge.color)}>
          <i aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
          {badge.label}
        </span>
      </div>
    </div>
  );

  if (!course)
    return (
      <StepDialog
        kick="nowy kurs"
        step={step}
        of={3}
        title={["Jaki to kurs?", "Ile ma lekcji?", "Kiedy się uczysz?"][step - 1]}
        crumbs={[title, `${plPlural(count, "lekcja", "lekcje", "lekcji")}${due ? `, do ${formatDatePl(due)}` : ""}`].slice(0, step - 1)}
        error={error || undefined}
        pending={pending}
        onStep={(s) => {
          setTried(false);
          setError("");
          setStep(s);
        }}
        onClose={onClose}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step < 3 ? next() : void save())}>
            {step < 3 ? "Dalej" : "Dodaj kurs"}
          </Button>
        }
      >
        <div role="presentation" className="contents" onKeyDown={enter}>
          {step === 1 && nameFields}
          {step === 2 && lessonFields}
          {step === 3 && (
            <>
              <div className={cn(FLD, "flex-none")}>
                <span className={LABEL_12}>Status</span>
                <ToggleGroup type="single" variant="outline" aria-label="Status" value={status} onValueChange={(v) => v && setStatus(v as "plan" | "active")}>
                  <ToggleGroupItem value="plan" className={SEG}>
                    Planowany
                  </ToggleGroupItem>
                  <ToggleGroupItem value="active" className={SEG}>
                    Zaczynam teraz
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <SwitchRow
                label="Zaplanuj bloki nauki w Kalendarzu"
                hint="Blok cykliczny z nazwą kursu, kategoria Kursy"
                checked={withBlocks}
                onChange={(v) => void toggleBlocks(v)}
              />
              {withBlocks && (
                <BlocksForm
                  value={blocks}
                  onChange={(v) => {
                    blocksChosen.current = true;
                    setBlocks(v);
                  }}
                  busy={busy}
                  tried={tried}
                  today={data.today}
                  nowMin={data.nowMin}
                  clock={data.clock}
                  weekStart={data.weekStart}
                  starts={status === "active" ? "now" : "later"}
                />
              )}
              {preview}
            </>
          )}
        </div>
      </StepDialog>
    );

  return (
    <SportDialog
      title="Edytuj kurs"
      description="Postęp liczymy w lekcjach, czas nauki z lekcji i bloków w Kalendarzu."
      pending={pending}
      onClose={onClose}
      info={
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {error}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          Zapisz zmiany
        </Button>
      }
    >
      <div role="presentation" className="contents" onKeyDown={enter}>
        {nameFields}
        {lessonFields}
        {preview}
      </div>
    </SportDialog>
  );
}
